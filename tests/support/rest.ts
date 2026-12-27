import { afterEach, beforeEach, vi } from 'vitest'

// 実際の Supabase クライアントで URL・絞り込み・HTTP 応答の処理まで通す。
vi.stubEnv('VITE_SUPABASE_URL', 'https://campus-test.invalid')
vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'test-public-key')

export const requests: Request[] = []
const replies: Response[] = []
export function reply(data: unknown, status = 200) {
  replies.push(Response.json(data, { status }))
}

beforeEach(() => {
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init)
    requests.push(request)
    const response = replies.shift()
    if (!response) throw new Error('テスト用の応答がありません')
    return response
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  requests.length = 0
  replies.length = 0
})
