import test from 'node:test'
import assert from 'node:assert/strict'
import { createMailHandler } from '../../supabase/functions/request-mail/handler.js'

test('only cron can send, one recipient per job, retry failed delivery without disclosing addresses', async () => {
  const calls = [], sent = []
  const secret = 'x'.repeat(32)
  const client = { async rpc(name, params) {
    calls.push([name, params])
    return { data: ['new', 'done', 'rejected'].map((event, i) => ({
      event, request_id: 'r1', email: i ? 'user@example.com' : 'admin@example.com', mail_id: String(i),
    })) }
  } }
  const handler = createMailHandler({
    client, secret, appUrl: 'https://example.com/', from: 'test@example.com', apiKey: 'mock',
    send: async (_, options) => {
      sent.push(JSON.parse(options.body))
      assert.equal(options.headers['Idempotency-Key'], 'request/' + (sent.length - 1))
      return new Response(null, { status: sent.length === 2 ? 500 : 200 })
    },
  })
  const run = key => handler(new Request('https://example.com', { method: 'POST', headers: { 'x-request-secret': key } }))
  assert.equal((await run('invalid')).status, 403)
  assert.equal(calls.length, 0)
  const response = await run(secret)
  assert.equal(response.status, 503)
  assert.deepEqual(await response.json(), { claimed: 3, sent: 2 })
  assert.deepEqual(sent[0].to, ['admin@example.com'])
  assert.match(sent[0].text, /request=r1&reviewRequest=1/)
  assert.doesNotMatch(sent[1].text, /reviewRequest/)
  assert.match(sent[2].subject, /却下/)
  assert.deepEqual(calls.slice(1), [['ack_request_mail', { p_id: '0' }], ['ack_request_mail', { p_id: '2' }]])
})
