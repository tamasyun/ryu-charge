type ImageResult<T> = { error: true } | (T & { error?: false })

export type HeicResult = ImageResult<{ bitmap: ImageBitmap }>
export type WebpResult = ImageResult<{ buffer: ArrayBuffer }>
