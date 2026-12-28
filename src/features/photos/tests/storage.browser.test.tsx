import { demoAccount } from '../../../data/demo/account'
import { afterEach, expect, it, vi } from 'vitest'
import { fetchRoomPhotos, uploadRoomPhotos } from '../RoomPhotos'

const journal = 'ryu-charge:photo-recovery'
const previous = localStorage.getItem(journal)
afterEach(() => {
  vi.restoreAllMocks()
  if (previous == null) localStorage.removeItem(journal)
  else localStorage.setItem(journal, previous)
})

async function storage(result: 'saved' | 'duplicate' | 'incomplete' | 'empty' | 'missing-url' | 'wrong-path' | 'duplicate-id') {
  const original = window.fetch.bind(window)
  const files = await Promise.all(['metadata.png', 'oriented.webp'].map(async name =>
    new File([await (await original('/tests/fixtures/' + name)).blob()], name)))
  const calls: Request[] = []
  const paths: string[] = []
  const existing = { id: 'previous', reason: 'cleanup-failed' }
  localStorage.setItem(journal, JSON.stringify([existing]))
  vi.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
    const req = new Request(input, init)
    const url = new URL(req.url)
    if (url.origin === location.origin) return original(req)
    calls.push(req)
    if (url.origin !== 'https://browser-test.invalid') throw new Error('Unexpected origin')
    if (req.method === 'GET' && url.searchParams.get('room_id') === 'in.(other)') return Response.json([])
    if (req.method === 'GET') return Response.json([
      { room_id: 'r', id: 'p', storage_path: 'r/safe.webp', image_url: 'https://untrusted.invalid/wrong' },
      { room_id: 'r', id: 'missing', storage_path: null, image_url: null },
    ])
    if (url.pathname.includes('/storage/v1/object/')) {
      if (result === 'duplicate') return Response.json({ statusCode: '409', message: 'Duplicate' }, { status: 409 })
      paths.push(url.pathname.split('room-photos/')[1])
      return Response.json({ Key: paths.at(-1), Id: String(paths.length) })
    }
    if (url.pathname.endsWith('/room_photos')) {
      const rows: {storage_path: string; image_url: string}[] = await req.clone().json()
      const records = rows.map((row, i) => ({ ...row, id: String(i) }))
      if (result === 'duplicate-id') return Response.json(records.map(row => ({ ...row, id: 'repeated' })))
      if (result === 'empty') return Response.json(null)
      if (result === 'missing-url') return Response.json(records.map(row => ({ ...row, image_url: null })))
      if (result === 'wrong-path') return Response.json(records.map(row => ({ ...row, storage_path: 'r/unrelated.webp' })))
      return Response.json(result === 'saved' ? records.reverse() : records.slice(1))
    }
    throw new Error('Unexpected endpoint')
  })
  return { calls, paths, existing, files }
}

it('restores selection order, keeps unrelated recovery entries and derives public URLs from storage paths', async () => {
  const { files, calls, paths, existing } = await storage('saved')
  const progress = vi.fn()
  const saved = await uploadRoomPhotos('r', files, progress)
  expect(saved.map(row => row.id)).toEqual(['0', '1'])
  expect(calls.map(req => req.method)).toEqual(['POST', 'POST', 'POST'])
  expect(await calls[2].json()).toEqual(paths.map(storage_path => ({
    storage_path, room_id: 'r', image_url: 'https://browser-test.invalid/storage/v1/object/public/room-photos/' + storage_path,
  })))
  expect(progress).toHaveBeenLastCalledWith({ phase: 'saving', current: 2, total: 2 })
  expect(JSON.parse(localStorage.getItem(journal) ?? 'null')).toEqual([existing])
  expect((await fetchRoomPhotos(['r'])).r).toMatchObject([
    { id: 'p', image_url: 'https://browser-test.invalid/storage/v1/object/public/room-photos/r/safe.webp' },
  ])
})

it('leaves an existing object untouched when Storage rejects a duplicate', async () => {
  const { files, calls, existing } = await storage('duplicate')
  await expect(uploadRoomPhotos('r', files.slice(0, 1))).rejects.toMatchObject({ message: 'Duplicate' })
  expect(calls.map(req => req.method)).toEqual(['POST'])
  expect(JSON.parse(localStorage.getItem(journal) ?? 'null')).toEqual([existing])
})

it('journals both files when the database returns only one row without attempting unsafe deletion', async () => {
  const { files, calls, paths, existing } = await storage('incomplete')
  const report = vi.spyOn(console, 'error').mockImplementation(() => {})
  await expect(uploadRoomPhotos('r', files)).rejects.toThrow('再読み込み')
  expect(calls.map(req => req.method)).toEqual(['POST', 'POST', 'POST'])
  expect(paths).toHaveLength(2)
  expect(JSON.parse(localStorage.getItem(journal) ?? 'null')).toMatchObject([
    existing, { paths, reason: 'database-result-unknown', table: 'room_photos' },
  ])
  expect(report).toHaveBeenCalledWith(expect.stringContaining('回収'), expect.objectContaining({ paths }))
})

it('preserves a malformed recovery journal and reports the local failure separately from a saved upload', async () => {
  const { files } = await storage('saved')
  localStorage.setItem(journal, '{}')
  const report = vi.spyOn(console, 'error').mockImplementation(() => {})
  const saved = await uploadRoomPhotos('r', files)
  expect(saved.map(row => row.id)).toEqual(['0', '1'])
  expect(localStorage.getItem(journal)).toBe('{}')
  expect(report).toHaveBeenCalledWith(expect.stringContaining('端末に保存'), expect.objectContaining({
    message: '写真の回収情報の形式が不正です。',
  }))
})

it('keeps demo photos local, scopes them by room and clears them on logout', async () => {
  const { files, calls } = await storage('saved')
  demoAccount.signIn()
  try {
    const saved = await uploadRoomPhotos('r', files.slice(0, 1))
    expect(saved[0].image_url).toMatch(/^data:image\//)
    expect((await fetchRoomPhotos(['r'])).r.map(row => row.id)).toContain(saved[0].id)
    expect(await fetchRoomPhotos(['other'])).toEqual({})
    demoAccount.signOut()
    expect((await fetchRoomPhotos(['r'])).r.map(row => row.id)).toEqual(['p'])
    expect(calls.every(req => req.method === 'GET')).toBe(true)
  } finally {
    if (demoAccount.isActive()) demoAccount.signOut()
  }
})

it.each(['empty', 'wrong-path', 'duplicate-id'] as const)('keeps recovery information after a successful insert with %s response', async result => {
  const { files, calls, paths } = await storage(result)
  const report = vi.spyOn(console, 'error').mockImplementation(() => {})
  await expect(uploadRoomPhotos('r', files)).rejects.toThrow('保存結果を確認できません')
  expect(calls.map(req => req.method)).toEqual(['POST', 'POST', 'POST'])
  expect(report).toHaveBeenCalledWith(expect.stringContaining('回収'), expect.objectContaining({ paths }))
  expect(JSON.parse(localStorage.getItem(journal) ?? 'null')).toContainEqual(expect.objectContaining({
    paths, reason: 'database-result-unknown',
  }))
})

it('does not append a broken preview or delete an already registered object if the URL is missing', async () => {
  const { files, calls } = await storage('missing-url')
  await expect(uploadRoomPhotos('r', files)).rejects.toThrow('保存した写真のURLを確認できません')
  expect(calls.map(req => req.method)).toEqual(['POST', 'POST', 'POST'])
})
