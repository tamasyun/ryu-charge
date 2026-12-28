import type { WebpResult } from './workerMessages'
const worker: DedicatedWorkerGlobalScope = self
import encode, { init } from '@jsquash/webp/encode.js'
import wasmUrl from '@jsquash/webp/codec/enc/webp_enc.wasm?url'
import simdWasmUrl from '@jsquash/webp/codec/enc/webp_enc_simd.wasm?url'

worker.onmessage = async ({ data }: MessageEvent<ImageData>) => {
  try {
    await init({ locateFile: (path: string) => path.endsWith('_simd.wasm') ? simdWasmUrl : wasmUrl })
    const buffer = await encode(data, { quality: 80 })
    worker.postMessage({ buffer } satisfies WebpResult, [buffer])
  } catch {
    worker.postMessage({ error: true } satisfies WebpResult)
  }
}
