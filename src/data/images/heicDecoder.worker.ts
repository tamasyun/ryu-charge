import type { HeicResult } from './workerMessages'
const worker: DedicatedWorkerGlobalScope = self
import { heicTo } from 'heic-to/csp'

// bitmap経路はdocument/Canvasを使わないためWorkerでも動作する。
worker.onmessage = async ({ data: file }: MessageEvent<Blob>) => {
  try {
    const bitmap = await heicTo({ blob: file, type: 'bitmap' })
    worker.postMessage({ bitmap } satisfies HeicResult, [bitmap])
  } catch {
    worker.postMessage({ error: true } satisfies HeicResult)
  }
}
