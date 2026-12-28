import { processImages } from '../images/imageProcessor.ts'
import { readImageDataUrl } from '../images/readImageDataUrl'

export async function prepareDemoPhotos(files: File[], onProgress?: Parameters<typeof processImages>[1]) {
  const converted = await processImages(files, onProgress)
  return Promise.all(converted.map(readImageDataUrl))
}
