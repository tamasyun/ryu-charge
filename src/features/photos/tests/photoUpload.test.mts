import { testClient } from '../../../../tests/support/client'
import assert from 'node:assert/strict'
import { test } from 'vitest'
import { createPhotoUploader } from '../photoUpload.ts'

function fixture({ conversionError, uploadAt = -1, databaseError, cleanupError, cleanupEmpty = false, afterCommit = false, incomplete = false, absenceError }: {
  conversionError?: Error; uploadAt?: number; databaseError?: {code: string; message?: string}
  cleanupError?: Error; cleanupEmpty?: boolean; afterCommit?: boolean; incomplete?: boolean; absenceError?: Error
} = {}) {
  const files = Array.from({ length: 5 }, () => new File(['encoded'], 'photo.webp', { type: 'image/webp' }))
  const uploaded: string[] = [], removed: string[] = [], batches: object[][] = []
  const recovery: {reason: string; paths: string[]}[] = [], progress: {phase: string}[] = []
  let count = 0
  const client = {
    storage: { from(bucket: string) {
      assert.equal(bucket, 'room-photos')
      return {
        async upload(path: string, file: File, options: object) {
          assert.deepEqual(options, { contentType: file.type, cacheControl: '31536000', upsert: false })
          assert.match(path, /^room-1\/[\w-]+\.webp$/)
          uploaded.push(path)
          return { error: count++ === uploadAt ? new Error('offline') : null }
        },
        getPublicUrl(path: string) { return { data: { publicUrl: `https://example.test/${path}` } } },
        async remove(paths: string[]) { removed.push(...paths); return { data: cleanupEmpty ? [] : paths.map(name => ({ name })), error: cleanupError } },
      }
    } },
    from(table: string) {
      assert.equal(table, 'room_photos')
      return { insert(records: {image_url: string}[]) {
        batches.push(records)
        return { async select(columns: string) {
          assert.equal(columns, 'id,room_id,storage_path,image_url,user_id,created_at')
          if (afterCommit) throw new Error('connection lost after commit')
          return { data: (incomplete ? records.slice(1) : [...records].reverse()).map((record, id) => ({ ...record, id })), error: databaseError }
        } }
      } }
    },
  }
  const upload = createPhotoUploader(testClient(client), {
    prepare: async input => { assert.equal(input, files); if (conversionError) throw conversionError; return files },
    recordRecovery: entry => recovery.push(entry), track: () => {},
    verifyAbsent: async url => { assert.ok(uploaded.some(path => url.endsWith(path))); if (absenceError) throw absenceError },
  })
  return { uploaded, removed, batches, recovery, progress,
    run: (reviewRow = false, bucket = 'room-photos') => upload({ bucket, folder: 'room-1', files, table: 'room_photos',
      makeRecord: (storage_path, image_url) => reviewRow
        ? { room_id: 'room-1', rating: 5, image_url }
        : { room_id: 'room-1', storage_path, image_url },
      onProgress: value => progress.push(value),
    }),
  }
}

test('five photos use a single atomic DB insert, matching content types and selection order', async () => {
  const f = fixture()
  const result = await f.run()
  assert.equal(result.length, 5)
  assert.deepEqual(result.map(row => 'storage_path' in row && row.storage_path), f.uploaded)
  assert.equal(f.batches.length, 1)
  assert.equal(f.batches[0].length, 5)
  assert.equal(f.removed.length, 0)
  assert.equal(f.progress.at(-1)?.phase, 'saving')
})
test('conversion failure changes neither storage nor DB', async () => {
  const f = fixture({ conversionError: new Error('bad HEIC') })
  await assert.rejects(f.run(), /bad HEIC/)
  assert.equal(f.uploaded.length, 0)
  assert.equal(f.batches.length, 0)
})
test('upload failure recovers all attempted paths, including a lost upload response', async () => {
  const f = fixture({ uploadAt: 2 })
  await assert.rejects(f.run(), /offline/)
  assert.deepEqual(f.removed, f.uploaded)
  assert.equal(f.removed.length, 3)
  assert.equal(f.batches.length, 0)
})
test('definitive DB rejection recovers the batch', async () => {
  const f = fixture({ databaseError: { code: '42501', message: 'RLS denied' } })
  await assert.rejects(f.run())
  assert.equal(f.removed.length, 5)
})
test('DB response lost after commit never deletes potentially referenced images', async () => {
  const f = fixture({ afterCommit: true })
  await assert.rejects(f.run(), /保存結果/)
  assert.equal(f.removed.length, 0)
  assert.equal(f.recovery[0].reason, 'database-result-unknown')
})
test('incomplete successful DB response is preserved for reconciliation, not silently accepted or deleted', async () => {
  const f = fixture({ incomplete: true })
  await assert.rejects(f.run(), /保存結果/)
  assert.equal(f.removed.length, 0)
  assert.equal(f.recovery[0].reason, 'database-result-unknown')
})
for (const failure of [{ cleanupError: new Error('RLS') }, { cleanupEmpty: true }, { absenceError: new Error('still exists') }]) {
  test(`cleanup ${failure.cleanupEmpty ? 'empty response' : 'failure'} is reported and journaled`, async () => {
    const f = fixture({ databaseError: { code: '23505' }, ...failure })
    await assert.rejects(f.run(), /回収/)
    assert.equal(f.recovery[0].paths.length, 5)
  })
}

test('review image remains in review-images/reviews and is recovered on SQL rejection', async () => {
  const files = [new File(['processed'], 'photo.png', { type: 'image/png' })]
  let uploaded = ''
  let removed: string[] = []
  let record: {image_url: string} | undefined
  const client = {
    storage: { from(bucket: string) {
      assert.equal(bucket, 'review-images')
      return {
        async upload(path: string, file: File, options: object) {
          uploaded = path
          assert.deepEqual(options, { contentType: file.type, cacheControl: '31536000', upsert: false })
          return {}
        },
        getPublicUrl(path: string) { return { data: { publicUrl: `https://example.test/${path}` } } },
        async remove(paths: string[]) { removed = paths; return { data: paths.map(name => ({ name })) } },
      }
    } },
    from(table: string) { assert.equal(table, 'room_reviews'); return { insert(records: {image_url: string}[]) {
      assert.equal(records.length, 1); record = records[0]
      return { async select(columns: string) {
        assert.equal(columns, 'id,room_id,rating,comment,image_url,user_id,created_at')
        assert.ok(!columns.includes('delete_key_hash'))
        return { error: { code: '23505', message: 'review exists' } }
      } }
    } } },
  }
  const upload = createPhotoUploader(testClient(client), { prepare: async () => files, track: () => {}, verifyAbsent: async () => {} })
  await assert.rejects(upload({ bucket: 'review-images', folder: 'reviews', table: 'room_reviews', files,
    makeRecord: (_path, image_url) => ({ room_id: 'room-1', rating: 4, comment: null, image_url }),
  }))
  assert.match(uploaded, /^reviews\/[\w-]+\.png$/)
  assert.deepEqual(removed, [uploaded])
  assert.equal(record?.image_url, `https://example.test/${uploaded}`)
})

test('batch selection order survives a reload without moving existing photos', async () => {
  const { orderPhotoBatches } = await import('../utils/photoOrder.ts')
  const prefix = '101/550e8400-e29b-41d4-a716-446655440000'
  const photos = [
    { id: 'legacy-1', storage_path: '101/old.jpg', created_at: 'old' },
    { id: 'third', storage_path: `${prefix}-03.webp`, created_at: 'new' },
    { id: 'legacy-2', storage_path: '101/existing.png', created_at: 'new' },
    { id: 'first', storage_path: `${prefix}-01.webp`, created_at: 'new' },
    { id: 'second', storage_path: `${prefix}-02.webp`, created_at: 'new' },
  ]
  assert.deepEqual(orderPhotoBatches(photos).map(photo => photo.id), ['legacy-1', 'first', 'legacy-2', 'second', 'third'])
  assert.equal(photos[1].id, 'third')
})

test('a review row in a photo batch rolls back storage before attempting a database insert', async () => {
  const f = fixture()
  await assert.rejects(f.run(true), /登録内容が不正/)
  assert.equal(f.uploaded.length, 5)
  assert.deepEqual(f.removed, f.uploaded)
  assert.deepEqual(f.batches, [])
  assert.deepEqual(f.recovery, [])
})

test('PostgREST validation rejection allows rollback but a gateway failure preserves all uploads', async () => {
  const invalid = fixture({ databaseError: { code: 'PGRST204' } })
  await assert.rejects(invalid.run(), { code: 'PGRST204' })
  assert.deepEqual(invalid.removed, invalid.uploaded)
  assert.equal(invalid.recovery.length, 0)
  const unknown = fixture({ databaseError: { code: '', message: 'Bad Gateway' } })
  await assert.rejects(unknown.run(), /保存結果/)
  assert.deepEqual(unknown.removed, [])
  assert.deepEqual(unknown.recovery[0].paths, unknown.uploaded)
})

test('a review bucket cannot receive a room photo, even before image preparation', async () => {
  const f = fixture({ conversionError: new Error('unexpected conversion') })
  await assert.rejects(f.run(false, 'review-images'), /写真の保存先が不正/)
  assert.deepEqual(f.uploaded, [])
  assert.deepEqual(f.batches, [])
  assert.deepEqual(f.recovery, [])
})
