import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.117.3'
import type { Database } from '../../../src/shared/lib/database.types.ts'

const notices = {
  new: '新しい変更リクエストが届きました',
  done: '変更リクエストへの対応が完了しました',
  rejected: '変更リクエストが却下されました',
}

// 申請理由・添付・返信をメールに転記せず、ログイン後の詳細画面へ案内する。
export function createMailHandler({ client, secret, appUrl, from, apiKey, send = fetch }: {
  client: SupabaseClient<Database>
  secret?: string
  appUrl?: string
  from?: string
  apiKey?: string
  send?: typeof fetch
}) {
  return async (request: Request) => {
    if (request.method !== 'POST' || !secret || secret.length < 32 ||
        request.headers.get('x-request-secret') !== secret) return new Response(null, { status: 403 })
    if (!apiKey || !from || !appUrl?.startsWith('https://')) return new Response(null, { status: 503 })
    const { data, error } = await client.rpc('claim_request_mail')
    if (error) return new Response(null, { status: 503 })
    let sent = 0
    for (const job of data) {
      const url = new URL(appUrl)
      url.searchParams.set('request', job.request_id)
      if (job.event === 'new') url.searchParams.set('reviewRequest', '1')
      if (job.event !== 'new' && job.event !== 'done' && job.event !== 'rejected') continue
      const subject = '【琉CHARGE】' + notices[job.event]
      try {
        const response = await send('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json',
            'Idempotency-Key': 'request/' + job.mail_id,
          },
          body: JSON.stringify({
            from, to: [job.email], subject,
            text: subject + '。\n\n琉CHARGEにログインして内容を確認してください。\n' + url.href,
          }),
          signal: AbortSignal.timeout(10000),
        })
        await response.body?.cancel()
        if (response.ok) {
          const acknowledged = await client.rpc('ack_request_mail', { p_id: job.mail_id })
          if (!acknowledged.error) sent++
        }
        if (response.status === 429) break
      } catch {
        // 宛先や応答本文をログに残さず、次回以降の実行で再送する。
      }
    }
    return Response.json({ claimed: data.length, sent }, { status: sent === data.length ? 200 : 503 })
  }
}
