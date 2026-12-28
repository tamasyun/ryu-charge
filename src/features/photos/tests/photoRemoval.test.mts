import { publicPhotoPath } from '../photoReferences'
import { testClient } from '../../../../tests/support/client'
import assert from 'node:assert/strict'
import { test } from 'vitest'
import { removePhotoObjects, verifyPublicPhotoAbsent } from '../photoRemoval.ts'

const base = 'https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/public/review-images/reviews/test.webp'
function clientWith(data: {name: string}[] | null, error?: Error) {
  return testClient({ storage: { from(bucket: string) {
    assert.equal(bucket, 'review-images')
    return { remove: async () => ({ data, error }), getPublicUrl: () => ({ data: { publicUrl: base } }) }
  } } })
}
test('removal validates exact paths/count and then checks public absence', async () => {
  const checked: string[] = []
  await removePhotoObjects(clientWith([{ name: 'reviews/test.webp' }]), 'review-images', ['reviews/test.webp'], { verifyAbsent: async url => { checked.push(url) } })
  assert.deepEqual(checked, [base])
})
for (const data of [[], [{ name: 'other.webp' }], [{ name: 'reviews/test.webp' }, { name: 'reviews/test.webp' }], [{ name: 'reviews/test.webp' }, { name: 'extra.webp' }]]) {
  test('empty, duplicate, extra or wrong-path removal results never confirm success', async () => {
    let checked = false
    await assert.rejects(removePhotoObjects(clientWith(data), 'review-images', ['reviews/test.webp'], { verifyAbsent: async () => { checked = true } }), /件数/)
    assert.equal(checked, false)
  })
}
test('Storage errors and absence-check failures propagate for recovery journaling', async () => {
  await assert.rejects(removePhotoObjects(clientWith(null, new Error('denied')), 'review-images', ['reviews/test.webp']), /denied/)
  await assert.rejects(removePhotoObjects(clientWith([{ name: 'reviews/test.webp' }]), 'review-images', ['reviews/test.webp'], { verifyAbsent: async () => { throw new Error('still exists') } }), /still exists/)
})
for (const status of [404, 400]) {
  test(`explicit ${status} Not Found confirms absence with cache bypass and no credentials`, async () => {
    await verifyPublicPhotoAbsent(base, { fetchImpl: async (url, options) => {
      assert.ok(new URL(url instanceof Request ? url.url : url).searchParams.get('cacheNonce'))
      assert.ok(options)
      assert.equal(options.cache, 'no-store'); assert.equal(options.credentials, 'omit')
      assert.equal(options.redirect, 'error'); assert.equal(new Headers(options.headers).get('Range'), 'bytes=0-0')
      return Response.json({ statusCode: '404', message: 'Object not found' }, { status })
    } })
  })
}
for (const status of [200, 206, 400, 401, 403, 500]) {
  test(`HTTP ${status} without explicit Not Found does not prove absence`, async () => {
    await assert.rejects(verifyPublicPhotoAbsent(base, { fetchImpl: async () => Response.json({ statusCode: 403, message: 'Unauthorized' }, { status }) }))
  })
}
test('network failure does not prove absence', async () => {
  await assert.rejects(verifyPublicPhotoAbsent(base, { fetchImpl: async () => { throw new Error('offline') } }), /offline/)
})

test('does not call Storage for an empty batch or one containing duplicate paths', async () => {
  const client = clientWith(null, new Error('Storage must not be called'))
  assert.deepEqual(await removePhotoObjects(client, 'review-images', []), [])
  const path = 'reviews/a.webp'
  await assert.rejects(removePhotoObjects(client, 'review-images', [path, path]), /パスが不正/)
  await assert.rejects(removePhotoObjects(clientWith(null), 'review-images', [path]), /件数/)
})

test('a malformed reference cannot identify an object for deletion', () => {
  for (const value of ['', null, 42, {}, [base]]) {
    assert.equal(publicPhotoPath(value, new URL(base).origin, 'review-images'), null)
  }
})

test('rejects invalid error payloads even when a status field could coerce to 404', async () => {
  for (const body of [null, 'not found', {}, { statusCode: 404 }, { statusCode: [404], message: 'Object not found' },
    { statusCode: 404, message: 'Request rejected' }]) {
    await assert.rejects(verifyPublicPhotoAbsent(base, { fetchImpl: async () => Response.json(body, { status: 400 }) }))
  }
  await verifyPublicPhotoAbsent(base, { fetchImpl: async () =>
    Response.json({ statusCode: 404, message: 'Object not found' }, { status: 400 }) })
})
