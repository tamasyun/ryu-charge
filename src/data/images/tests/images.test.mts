import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { extensionForType, inspectImage, processImage } from '../imageProcessor'
import { stripImageMetadata } from '../imageMetadata'

const fixture = (file: string) => new Uint8Array(readFileSync('tests/fixtures/' + file))

for (const format of ['png', 'webp']) {
  for (const name of ['metadata', 'oriented']) {
    test(`${name}.${format} のメタデータ除去後も画像形式と寸法を維持する`, async () => {
      const bytes = fixture(name + '.' + format)
      const type = 'image/' + format
      const { width, height } = inspectImage(bytes, type)
      expect(() => inspectImage(bytes, 'image/jpeg')).toThrow('MIME')
      const output = stripImageMetadata(bytes, type)
      const cleaned = new Uint8Array(await output.arrayBuffer())
      expect(inspectImage(cleaned)).toMatchObject({ width, height, type })
      expect(output.size).toBeLessThan(bytes.length)
      expect(new TextDecoder().decode(cleaned)).not.toMatch(/eXIf|EXIF|iTXt|tEXt|XMP /)
      const truncated = bytes.slice(0, -1)
      expect(() => stripImageMetadata(truncated, type)).toThrow()
    })
  }
}

test('HEICの実ファイルと途中で切れたファイルを区別する', () => {
  const bytes = fixture('portrait.heic')
  expect(inspectImage(bytes, 'image/heic').type).toBe('image/heif')
  expect(() => inspectImage(bytes.subarray(0, 64))).toThrow()
  expect(() => inspectImage(bytes, 'image/webp')).toThrow('MIME')
})

test('JPEGでは向きだけを取り除く場合にICCを残し、保存時は除去する', async () => {
  const bytes = new Uint8Array([255,216, 255,225,0,3,1, 255,226,0,3,2, 255,217])
  const clean = async (orientationOnly: boolean) => [...new Uint8Array(await stripImageMetadata(bytes, 'image/jpeg', orientationOnly).arrayBuffer())]
  expect(await clean(true)).toEqual([255,216,255,226,0,3,2,255,217])
  expect(await clean(false)).toEqual([255,216,255,217])
  for (const malformed of [[255,216,42], [255,216,255,225,0,1], [255,216,255,225,0,30]]) {
    expect(() => stripImageMetadata(new Uint8Array(malformed), 'image/jpeg')).toThrow('構造')
  }
})

test('形式偽装と空ファイルを拒否し、失敗しても次の処理を実行する', async () => {
  expect(extensionForType('image/jpeg')).toBe('jpg')
  expect(() => extensionForType('image/svg+xml')).toThrow('形式')
  await expect(processImage(new File([], 'empty.png'))).rejects.toThrow('空の写真')
  await expect(processImage(new File(['not an image'], 'wrong.png'))).rejects.toThrow('wrong.png')
})

function block(type: string, data: Uint8Array, size = data.length + 8) {
  const box = new Uint8Array(data.length + 8)
  new DataView(box.buffer).setUint32(0, size)
  box.set(new TextEncoder().encode(type), 4)
  box.set(data, 8)
  return box
}

test('HEIFの主画像だけでなく2枚目の寸法とクロップ結果も検証する', () => {
  const header = block('ftyp', new TextEncoder().encode('heic'))
  function dimensions(width: number, height: number) {
    const data = new Uint8Array(12)
    const view = new DataView(data.buffer)
    view.setUint32(4, width)
    view.setUint32(8, height)
    return block('ispe', data)
  }
  function inspect(secondWidth: number) {
    const clap = block('clap', new Uint8Array([0, 0, 0, 1, 0, 0, 0, 1]))
    const props = block('ipco', new Uint8Array([...dimensions(32, 24), ...dimensions(secondWidth, 8), ...clap]))
    const meta = block('meta', new Uint8Array([0, 0, 0, 0, ...block('iprp', props)]))
    return inspectImage(new Uint8Array([...header, ...meta]), 'image/heic')
  }
  expect(inspect(16).images).toEqual([{ width: 31, height: 24 }, { width: 15, height: 8 }])
  expect(() => inspect(1)).toThrow('5000万画素')
  expect(() => inspect(16385)).toThrow('5000万画素')
})

test('HEIFの切れたヘッダー、寸法欠落、再帰が深すぎるコンテナを拒否する', () => {
  const bytes = fixture('portrait.heic')
  const header = bytes.slice(0, new DataView(bytes.buffer).getUint32(0))
  const inspect = (tail: Uint8Array) => inspectImage(new Uint8Array([...header, ...tail]))
  const empty = new Uint8Array()
  expect(() => inspect(block('free', new Uint8Array(5), 0))).toThrow('画素数を確認')
  let nested = block('free', empty)
  for (let i = 0; i < 5; i++) nested = block('ipco', nested)
  for (const invalid of [new Uint8Array(7), block('free', empty, 1), block('ispe', empty), nested]) {
    expect(() => inspect(invalid)).toThrow('HEIFの構造')
  }
})

test('寸法の上限と総画素数をデコード前に確認する', () => {
  const bytes = fixture('metadata.png')
  const view = new DataView(bytes.buffer)
  function inspect(width: number, height: number) {
    view.setUint32(16, width)
    view.setUint32(20, height)
    return inspectImage(bytes, 'application/octet-stream')
  }
  expect(inspect(16384, 1)).toMatchObject({ width: 16384, height: 1 })
  expect(inspect(10000, 5000)).toMatchObject({ width: 10000, height: 5000 })
  for (const [width, height] of [[16385, 1], [1, 16385], [10000, 5001], [0, 1], [1, 0]]) {
    expect(() => inspect(width, height)).toThrow('5000万画素')
  }
})

test('壊れたチャンク長や不完全な終端からメタデータ除去済みの画像を生成しない', () => {
  const png = fixture('metadata.png')
  new DataView(png.buffer).setUint32(8, png.byteLength)
  expect(() => stripImageMetadata(png, 'image/png')).toThrow('PNGの構造')
  const webp = fixture('metadata.webp')
  new DataView(webp.buffer).setUint32(16, webp.byteLength, true)
  expect(() => stripImageMetadata(webp, 'image/webp')).toThrow('WebPの構造')
  expect(() => stripImageMetadata(webp.slice(0, 16), 'image/webp')).toThrow('WebPの構造')
  expect(() => stripImageMetadata(new Uint8Array([255, 216]), 'image/jpeg')).toThrow('除去できません')
})

test('refuses metadata stripping for unsupported formats instead of returning the original bytes', () => {
  const source = new TextEncoder().encode('<svg><metadata>private</metadata></svg>')
  expect(() => stripImageMetadata(source, 'image/svg+xml')).toThrow('メタデータを除去できません')
})

test('removes JPEG metadata even when marker fill bytes precede the EXIF segment', async () => {
  const bytes = new Uint8Array([255, 216, 255, 255, 255, 225, 0, 4, 42, 43, 255, 217])
  const cleaned = stripImageMetadata(bytes, 'image/jpeg')
  expect([...new Uint8Array(await cleaned.arrayBuffer())]).toEqual([255, 216, 255, 217])
})
