import { expect, it, vi } from 'vitest'

// Worker 自体での変換は processing.browser で検証する。ここでは同じ受信処理を
// 計測可能なページ内で実行し、MessagePort を介して転送後の値も確認する。
const entries = import.meta.glob('../*.worker.ts')
async function channel(name: string) {
  const { port1, port2 } = new MessageChannel()
  try {
    vi.stubGlobal('self', port1)
    await entries['../' + name + '.worker.ts']()
  } finally {
    vi.unstubAllGlobals()
  }
  return {
    send(value: unknown) {
      return new Promise<unknown>((resolve, reject) => {
        port2.onmessage = (event: MessageEvent<unknown>) => resolve(event.data)
        port2.onmessageerror = reject
        port2.postMessage(value)
      })
    },
    close() {
      port1.close()
      port2.close()
    },
  }
}

it('returns a transferable bitmap after a malformed HEIC message', async () => {
  const decoder = await channel('heicDecoder')
  try {
    expect(await decoder.send(new Blob(['invalid']))).toEqual({ error: true })
    const file = await (await fetch('/tests/fixtures/portrait.heic')).blob()
    const response = await decoder.send(file)
    if (!response || typeof response !== 'object' || !('bitmap' in response) || !(response.bitmap instanceof ImageBitmap)) {
      throw new Error('画像を受信できませんでした')
    }
    expect(response.bitmap.height).toBeGreaterThan(response.bitmap.width)
    response.bitmap.close()
  } finally {
    decoder.close()
  }
}, 30000)

it('rejects missing pixels and returns a decodable WebP buffer on retry', async () => {
  const encoder = await channel('webpEncoder')
  try {
    expect(await encoder.send(null)).toEqual({ error: true })
    const response = await encoder.send(new ImageData(12, 9))
    if (!response || typeof response !== 'object' || !('buffer' in response) || !(response.buffer instanceof ArrayBuffer)) {
      throw new Error('WebPを受信できませんでした')
    }
    const bitmap = await createImageBitmap(new Blob([response.buffer], { type: 'image/webp' }))
    expect([bitmap.width, bitmap.height]).toEqual([12, 9])
    bitmap.close()

    // SIMD 非対応端末の機能検出だけを再現し、標準版の WASM でも実際にエンコードする。
    const validate = vi.spyOn(WebAssembly, 'validate').mockReturnValueOnce(false)
    try {
      const fallback = await encoder.send(new ImageData(7, 5))
      expect(validate).toHaveBeenCalled()
      if (!fallback || typeof fallback !== 'object' || !('buffer' in fallback) || !(fallback.buffer instanceof ArrayBuffer)) {
        throw new Error('標準版のWebPを受信できませんでした')
      }
      const decoded = await createImageBitmap(new Blob([fallback.buffer], { type: 'image/webp' }))
      expect([decoded.width, decoded.height]).toEqual([7, 5])
      decoded.close()
    } finally {
      validate.mockRestore()
    }
  } finally {
    encoder.close()
  }
}, 30000)
