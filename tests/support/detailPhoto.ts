// 同じ乱数列で高精細な画像を作り、実際の変換後サイズで上限を検証する。
export async function detailPhoto(side: number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = side
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Missing canvas context')
  const image = context.createImageData(canvas.width, canvas.height)
  let seed = 1
  for (let i = 0; i < image.data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    image.data[i] = seed >>> 24
  }
  context.putImageData(image, 0, 0)
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve))
  if (!blob) throw new Error('Missing PNG')
  return new File([blob], 'detail.png', { type: 'image/png' })
}
