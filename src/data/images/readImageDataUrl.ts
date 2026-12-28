export function readImageDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    const fail = () => reject(new Error('写真を読み込めませんでした。'))
    reader.onload = () => {
      if (typeof reader.result !== 'string') fail()
      else resolve(reader.result)
    }
    reader.onerror = fail
    reader.onabort = fail
    reader.readAsDataURL(file)
  })
}
