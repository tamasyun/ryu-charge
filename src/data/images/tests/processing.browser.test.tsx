import { detailPhoto } from '../../../../tests/support/detailPhoto'
import { afterEach, expect, it, vi } from 'vitest'
import { inspectImage, processImage, processImages } from '../imageProcessor'

async function photo(name: string, type: string) {
  const response = await fetch('/tests/fixtures/' + name)
  expect(response.ok).toBe(true)
  return new File([await response.blob()], name, { type })
}

afterEach(() => vi.restoreAllMocks())

it('converts a mixed batch in order, strips personal metadata and reuses verified output', async () => {
  const files = await Promise.all([photo('metadata.png', 'image/png'), photo('oriented.webp', 'image/webp')])
  const progress = vi.fn()
  const results = await processImages(files, progress)
  expect(progress.mock.calls).toEqual([1, 2].map(current => [{ phase: 'processing', current, total: 2 }]))
  expect(results.map(file => file.name.split('.')[0])).toEqual(['metadata', 'oriented'])
  for (const file of results) {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const info = inspectImage(bytes, file.type)
    expect(Math.max(info.width, info.height)).toBeLessThanOrEqual(1600)
    expect(new TextDecoder().decode(bytes)).not.toMatch(/eXIf|EXIF|GPSLatitude|2026:11:06/)
    expect(await processImage(file)).toBe(file)
  }
})

it('decodes HEIC through a real browser worker and produces a readable portrait', async () => {
  const file = await photo('portrait.heic', 'image/heic')
  const result = await processImage(file)
  const image = await createImageBitmap(result)
  try {
    expect(image.height).toBeGreaterThan(image.width)
    expect(image.height).toBeLessThanOrEqual(1600)
  } finally {
    image.close()
  }
}, 30000)

it('recovers the queue after a failed encoder and releases all object URLs', async () => {
  const file = await photo('metadata.png', 'image/png')
  const created = vi.spyOn(URL, 'createObjectURL')
  const released = vi.spyOn(URL, 'revokeObjectURL')
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementationOnce(done => done(null))
  const failed = processImage(file)
  const next = processImage(file)
  await expect(failed).rejects.toThrow(/metadata.png.*変換/)
  expect((await next).size).toBeGreaterThan(0)
  expect(created.mock.results.length).toBeGreaterThan(0)
  for (const result of created.mock.results) expect(released).toHaveBeenCalledWith(result.value)
})

it('uses the WebP worker when the canvas can only return PNG and releases the worker', async () => {
  const input = await photo('metadata.webp', 'image/webp')
  const encode = HTMLCanvasElement.prototype.toBlob
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, done) {
    encode.call(this, done, 'image/png')
  })
  const terminated = vi.spyOn(Worker.prototype, 'terminate')
  const output = await processImage(input)
  expect(output.type).toBe('image/webp')
  expect(terminated).toHaveBeenCalledTimes(1)
  const bitmap = await createImageBitmap(output)
  try {
    const original = inspectImage(new Uint8Array(await input.arrayBuffer()), input.type)
    expect(bitmap.width).toBe(1600)
    expect(bitmap.height * original.width).toBe(bitmap.width * original.height)
  } finally {
    bitmap.close()
  }
}, 30000)

it('rejects oversized input before reading the file into memory', async () => {
  const file = new File([new Uint8Array(30 * 1024 * 1024 + 1)], 'large.jpg', { type: 'image/jpeg' })
  const read = vi.spyOn(file, 'arrayBuffer')
  await expect(processImage(file)).rejects.toThrow(/30MB/)
  expect(read).not.toHaveBeenCalled()
})

it.each(['heic', 'webp'])('releases a stalled %s worker and permits another conversion after timeout', async format => {
  const input = await photo(format === 'heic' ? 'portrait.heic' : 'metadata.webp', 'image/' + format)
  const next = await photo('metadata.png', 'image/png')
  const terminate = vi.fn()
  const started = Promise.withResolvers<void>()
  if (format === 'webp') {
    const encode = HTMLCanvasElement.prototype.toBlob
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementationOnce(function (this: HTMLCanvasElement, done) {
      encode.call(this, done, 'image/png')
    })
  }
  vi.stubGlobal('Worker', class {
    postMessage() { started.resolve() }
    terminate = terminate
  })
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  try {
    const failed = expect(processImage(input)).rejects.toThrow(/変換がタイムアウト/)
    await started.promise
    vi.advanceTimersByTime(59999)
    expect(terminate).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    await failed
    expect(terminate).toHaveBeenCalledTimes(1)
  } finally {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
  expect((await processImage(next)).size).toBeGreaterThan(0)
})

it.each(['heic', 'webp'])('releases %s workers after script load and conversion errors', async format => {
  const input = await photo(format === 'heic' ? 'portrait.heic' : 'metadata.webp', 'image/' + format)
  const terminate = vi.fn()
  if (format === 'webp') {
    const encode = HTMLCanvasElement.prototype.toBlob
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, done) {
      encode.call(this, done, 'image/png')
    })
  }
  let failedToStart = true
  vi.stubGlobal('Worker', class {
    onerror?: () => void
    onmessage?: (event: MessageEvent) => void
    postMessage() {
      if (failedToStart) this.onerror?.()
      else this.onmessage?.(new MessageEvent('message', { data: { error: true } }))
    }
    terminate = terminate
  })
  try {
    await expect(processImage(input)).rejects.toThrow('変換を開始できません')
    failedToStart = false
    await expect(processImage(input)).rejects.toThrow(/変換できません/)
    expect(terminate).toHaveBeenCalledTimes(2)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('rejects an encoded image with dimensions different from the original canvas', async () => {
  const input = await photo('metadata.webp', 'image/webp')
  const wrong = document.createElement('canvas')
  wrong.height = wrong.width = 8
  const encode = HTMLCanvasElement.prototype.toBlob
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementationOnce(done => encode.call(wrong, done, 'image/webp'))
  await expect(processImage(input)).rejects.toThrow('変換後の画像を検証')
})

it.each(['naturalWidth', 'naturalHeight'] as const)('rejects a decoded %s inconsistent with the file header before encoding', async dimension => {
  const input = await photo('metadata.png', 'image/png')
  vi.spyOn(HTMLImageElement.prototype, dimension, 'get').mockReturnValueOnce(1234)
  const encode = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob')
  const revoke = vi.spyOn(URL, 'revokeObjectURL')
  await expect(processImage(input)).rejects.toThrow('ヘッダーと読み込み結果が一致しません')
  expect(encode).not.toHaveBeenCalled()
  expect(revoke).toHaveBeenCalledOnce()
})

it('cancels a stalled image load at 30 seconds and releases its object URL', async () => {
  const input = await photo('metadata.png', 'image/png')
  const started = Promise.withResolvers<string>()
  const revoke = vi.spyOn(URL, 'revokeObjectURL')
  const sources: string[] = []
  vi.stubGlobal('Image', class {
    set src(value: string) {
      sources.push(value)
      started.resolve(value)
    }
  })
  vi.useFakeTimers()
  try {
    const failure = expect(processImage(input)).rejects.toThrow('読み込みがタイムアウト')
    const url = await started.promise
    vi.advanceTimersByTime(29999)
    expect(revoke).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    await failure
    expect(revoke).toHaveBeenCalledWith(url)
    expect(sources).toEqual([url, ''])
  } finally {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})

it('uses a safe name for unnamed files and recovers after a reader rejects without an Error', async () => {
  const png = await photo('metadata.png', 'image/png')
  const file = new File([png], '', { type: png.type })
  vi.spyOn(file, 'arrayBuffer').mockRejectedValueOnce(null)
  await expect(processImage(file)).rejects.toThrow('写真：写真の変換に失敗しました。')
  expect((await processImage(file)).name).toMatch(/^photo\.(png|webp)$/)
})

it('does not encode when a browser cannot allocate a drawing context', async () => {
  const file = await photo('metadata.png', 'image/png')
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValueOnce(null)
  const encode = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob')
  await expect(processImage(file)).rejects.toThrow('このブラウザでは写真を変換できません')
  expect(encode).not.toHaveBeenCalled()
})

it('rejects a browser encoder that produces an image beyond the maximum side length', async () => {
  const input = await photo('metadata.webp', 'image/webp')
  const tooWide = document.createElement('canvas')
  tooWide.width = 1601
  tooWide.height = 1
  const encode = HTMLCanvasElement.prototype.toBlob
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementationOnce(done => encode.call(tooWide, done, 'image/webp'))
  await expect(processImage(input)).rejects.toThrow('変換後の画像サイズが不正です')
})

it.each(['naturalWidth', 'naturalHeight'] as const)('detects a corrupted encoded result when its decoded %s changes', async dimension => {
  const input = await photo('metadata.png', 'image/png')
  const { width, height } = inspectImage(new Uint8Array(await input.arrayBuffer()), input.type)
  const expected = dimension === 'naturalWidth' ? width : height
  vi.spyOn(HTMLImageElement.prototype, dimension, 'get').mockReturnValueOnce(expected).mockReturnValueOnce(expected + 1)
  const revoke = vi.spyOn(URL, 'revokeObjectURL')
  await expect(processImage(input)).rejects.toThrow('変換後の写真を読み込めません')
  expect(revoke).toHaveBeenCalledTimes(2)
})

it('refuses a large lossless encode even when input dimensions are within bounds', async () => {
  const input = await detailPhoto(1600)
  const encode = HTMLCanvasElement.prototype.toBlob
  // Exercise an encoder that keeps all detail even when asked for lossy output.
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, done, type) {
    encode.call(this, done, type, 1)
  })
  await expect(processImage(input)).rejects.toThrow('圧縮後も写真が5MBを超えています')
}, 15000)

it('stops before starting the fallback worker if the canvas loses its context during encoding', async () => {
  const input = await photo('metadata.png', 'image/png')
  const encode = HTMLCanvasElement.prototype.toBlob
  const worker = vi.spyOn(Worker.prototype, 'postMessage')
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementationOnce(function (this: HTMLCanvasElement, done) {
    vi.spyOn(this, 'getContext').mockReturnValue(null)
    encode.call(this, done, 'image/png')
  })
  await expect(processImage(input)).rejects.toThrow('写真を変換できませんでした')
  expect(worker).not.toHaveBeenCalled()
})

it('checks the decoded element dimensions when intrinsic dimensions are unavailable', async () => {
  const file = await photo('metadata.png', 'image/png')
  const expected = inspectImage(new Uint8Array(await file.arrayBuffer()), file.type)
  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValueOnce(0)
  vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValueOnce(0)
  const output = await processImage(file)
  const bitmap = await createImageBitmap(output)
  try {
    expect([bitmap.width, bitmap.height]).toEqual([expected.width, expected.height])
  } finally {
    bitmap.close()
  }
})
