import { testClient } from '../support/client'
import assert from 'node:assert/strict'
import { test, vi } from 'vitest'
import { createDemoAccount, DEMO_STORAGE_KEY, isDemoEmail } from '../../src/data/demo/account.ts'
import { createAppAuth } from '../../src/data/demo/auth.ts'
import { guardedFetch } from '../../src/data/demo/network.ts'

function memory() {
  const values = new Map<string,string>()
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) }
}

function fixture() {
  const storage = memory()
  let sequence = 0
  const options = { storage: () => storage, uuid: () => `local-${++sequence}` }
  return { demo: createDemoAccount(options), storage, options }
}

test('reserved email is exact; demo survives reload of its tab and resets on logout', () => {
  const f = fixture()
  assert.equal(isDemoEmail(' DEMO@EXAMPLE.COM '), true)
  for (const email of ['x-demo@example.com', 'demo@example.com.evil', 'demo@u-ryukyu.ac.jp', null]) assert.equal(isDemoEmail(email), false)
  const { user } = f.demo.signIn()
  assert.ok(user)
  assert.equal(user.user_metadata.nickname, 'デモアカウント')
  f.demo.add('rooms', [{ id: 'local-room', building_id: 'building', name: 'テスト教室' }])
  const reload = createDemoAccount(f.options)
  assert.equal(reload.getUser()?.id, user.id)
  assert.equal(reload.rows('rooms').length, 1)
  f.demo.signOut()
  assert.equal(reload.getUser(), null)
  assert.throws(() => reload.rows('rooms'))
  const fresh = reload.signIn()
  assert.notEqual(fresh.user?.id, user.id)
  assert.equal(reload.rows('rooms').length, 0)
  assert.equal(f.storage.getItem(DEMO_STORAGE_KEY)?.includes('local-room'), false)
  const otherBrowser = fixture()
  otherBrowser.demo.signIn()
  assert.equal(otherBrowser.demo.rows('rooms').length, 0)
})

test('fresh public records are overlaid, never frozen or modified; authors track the local nickname', () => {
  const { demo, storage } = fixture()
  demo.signIn()
  const fields = { floor: null, user_id: null, location_detail: '', created_at: '2026-01-01' }
  const live = [{ id: 'building', rooms: [{ ...fields, id: 'public-room', name: '公開教室', outlets: [] }] }]
  demo.add('rooms', [{ id: 'local-room', building_id: 'building', name: '試す教室' }])
  demo.add('outlets', [{ id: 'outlet', room_id: 'public-room', location_detail: '窓際' }])
  const before = structuredClone(live)
  const first = demo.mergeBuildings(live)
  assert.deepEqual(live, before)
  assert.equal(first[0].rooms.length, 2)
  assert.equal(first[0].rooms.find(room => room.id === 'public-room')?.outlets.length, 1)
  demo.updateNickname('試用ユーザー')
  live[0].rooms.push({ ...fields, id: 'latest-room', name: '最新教室', outlets: [] })
  const latest = demo.mergeBuildings(live)
  assert.equal(latest[0].rooms.length, 3)
  const local = latest[0].rooms.find(room => room.id === 'local-room')
  assert.ok(local && 'author_nickname' in local)
  assert.equal(local.author_nickname, '試用ユーザー')
  assert.equal(storage.getItem(DEMO_STORAGE_KEY)?.includes('最新教室'), false)
})

test('quota failures and in-flight mode changes never fall through', () => {
  const { demo, storage } = fixture()
  demo.signIn()
  const guard = demo.capture()
  demo.signOut()
  demo.signIn()
  assert.throws(guard, /ログイン状態/)
  storage.setItem = () => { throw new Error('quota') }
  assert.throws(() => demo.add('photos', [{ room_id: 'public-room', storage_path: null, image_url: 'data:image/png;base64,large' }]), /保存できません/)
  assert.equal(demo.rows('photos').length, 0)
})

test('demo auth events overlay real auth, and demo logout never signs out or writes the real account', async () => {
  const { demo } = fixture()
  const realSession = { user: { id: 'real-user' } }
  let signouts = 0, unsubscribed = false
  type Callback = (event: string, session: typeof realSession) => void
  let realCallback: Callback = () => { throw new Error('Auth subscription missing') }
  const auth = createAppAuth(testClient({auth: {
    onAuthStateChange(callback: Callback) {
      realCallback = callback
      callback('INITIAL_SESSION', realSession)
      return { data: { subscription: { unsubscribe() { unsubscribed = true } } } }
    },
    async getUser() { return { data: realSession, error: null } },
    async signOut() { signouts++; return { error: null } },
  } }).auth, demo)
  const events: [string, string | undefined][] = []
  const { data: { subscription } } = auth.onAuthStateChange((event, session) => events.push([event, session?.user?.id]))
  const { user } = demo.signIn()
  assert.ok(user)
  realCallback('TOKEN_REFRESHED', realSession)
  assert.equal(events.at(-1)?.[1], user.id)
  assert.equal((await auth.getUser()).data.user?.id, user.id)
  await auth.signOut()
  assert.equal(signouts, 0)
  assert.equal(events.at(-1)?.[1], 'real-user')
  assert.equal((await auth.getUser()).data.user?.id, 'real-user')
  subscription.unsubscribe()
  assert.equal(unsubscribed, true)
  await auth.signOut()
  assert.equal(signouts, 1)
})

test('fetch guard blocks all mutation methods and Request objects before reaching the network', async () => {
  let demo = true
  const requests: Parameters<typeof fetch>[] = []
  const fetcher: typeof fetch = async (...args) => { requests.push(args); return new Response('[]') }
  const guarded = guardedFetch({ isDemo: () => demo, fetcher })
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    await assert.rejects(guarded('https://example.com', { method }), /変更できません/)
    await assert.rejects(guarded(new Request('https://example.com', { method })), /変更できません/)
  }
  assert.equal(requests.length, 0)
  await guarded('https://example.com', { method: 'GET' })
  demo = false
  await guarded('https://example.com', { method: 'POST' })
  assert.equal(requests.length, 2)
  const readOnly = guardedFetch({ readOnly: true, fetcher })
  await assert.rejects(readOnly('https://example.com', { method: 'POST' }))
})

test('logout removes only the trial data from the tab', () => {
  const { demo, storage } = fixture()
  storage.setItem('production-auth', 'untouched')
  demo.signIn()
  demo.updateNickname('試用の名前')
  demo.signOut()
  assert.equal(storage.getItem(DEMO_STORAGE_KEY), null)
  assert.equal(storage.getItem('production-auth'), 'untouched')
  assert.equal(demo.isActive(), false)
  demo.signIn()
  assert.equal(demo.profile().nickname, 'デモアカウント')
})

test('a Request method can be overridden by init and read-only mode checks the effective method', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('ok'))
  vi.stubGlobal('fetch', fetcher)
  try {
    const url = new URL('https://test.invalid/rest')
    const read = guardedFetch({ readOnly: true })
    await assert.rejects(read(new Request(url), { method: 'patch' }), /公開データ/)
    assert.equal(fetcher.mock.calls.length, 0)
    await read(new Request(url, { method: 'POST' }), { method: 'HEAD' })
    await read(url)
    await guardedFetch()(url, { method: 'POST' })
    assert.equal(fetcher.mock.calls.length, 3)
  } finally {
    vi.unstubAllGlobals()
  }
})

test('a second demo login shares the current identity, logout invalidates it for the next session', () => {
  const storage = memory()
  const account = createDemoAccount({ storage: () => storage })
  const first = account.signIn().user
  assert.ok(first)
  const check = account.capture()
  assert.equal(account.signIn().user?.id, first.id)
  check()
  account.signOut()
  const next = account.signIn().user
  assert.ok(next)
  assert.notEqual(next.id, first.id)
  assert.throws(check, /ログイン状態が変わりました/)
})
