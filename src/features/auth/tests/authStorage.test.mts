import assert from 'node:assert/strict'
import { test } from 'vitest'
import { createAuthStorage } from '../authStorage.ts'

const key = 'sb-example-auth-token'

function storage() {
  const values = new Map<string, string>()
  return {
    getItem(name: string) { return values.get(name) ?? null },
    setItem(name: string, value: string) { values.set(name, value) },
    removeItem(name: string) { values.delete(name) },
  }
}

test('existing local session stays available after adding the storage adapter', () => {
  const local = storage()
  const session = storage()
  local.setItem(key, 'old-token')

  const auth = createAuthStorage(key, local, session)
  assert.equal(auth.storage.getItem(key), 'old-token')
  auth.storage.setItem(key, 'refreshed-token')
  assert.equal(local.getItem(key), 'refreshed-token')
  assert.equal(session.getItem(key), null)
})

test('session choice survives reload and refresh, then can move to persistent storage', () => {
  const local = storage()
  const session = storage()
  const auth = createAuthStorage(key, local, session)

  auth.setKeepSignedIn(false)
  auth.storage.setItem(key, 'tab-token')
  assert.equal(local.getItem(key), null)
  assert.equal(session.getItem(key), 'tab-token')

  const reloaded = createAuthStorage(key, local, session)
  assert.equal(reloaded.storage.getItem(key), 'tab-token')
  reloaded.storage.setItem(key, 'refreshed-token')
  assert.equal(local.getItem(key), null)
  assert.equal(session.getItem(key), 'refreshed-token')

  reloaded.setKeepSignedIn(true)
  reloaded.storage.setItem(key, 'saved-token')
  assert.equal(local.getItem(key), 'saved-token')
  assert.equal(session.getItem(key), null)
})

test('sign-out clears both storage areas', () => {
  const local = storage()
  const session = storage()
  local.setItem(key, 'old-token')
  session.setItem(key, 'tab-token')

  const auth = createAuthStorage(key, local, session)
  auth.storage.removeItem(key)
  assert.equal(local.getItem(key), null)
  assert.equal(session.getItem(key), null)
})

test('a login choice is not overwritten by an older saved session', () => {
  const local = storage()
  const session = storage()
  local.setItem(key, 'old-token')

  const auth = createAuthStorage(key, local, session)
  auth.setKeepSignedIn(false)
  assert.equal(auth.storage.getItem(key), 'old-token')
  auth.storage.setItem(key, 'new-token')
  assert.equal(local.getItem(key), null)
  assert.equal(session.getItem(key), 'new-token')
})

test('保存がブロックされた場合はメモリに退避し、ログアウトで破棄する', () => {
  function blocked(): never { throw new Error('denied') }
  const storage = { getItem: blocked, setItem: blocked, removeItem: blocked }
  const auth = createAuthStorage(key, storage, storage)
  assert.equal(auth.storage.getItem(key), null)
  auth.storage.setItem(key, 'temporary')
  assert.equal(auth.storage.getItem(key), 'temporary')
  auth.storage.removeItem(key)
  assert.equal(auth.storage.getItem(key), null)
})

test('認証補助キーは優先保存先が空ならもう一方から取得する', () => {
  const tab = storage()
  tab.setItem('code-verifier', 'abc')
  const auth = createAuthStorage(key, null, tab)
  assert.equal(auth.storage.getItem('code-verifier'), 'abc')
  auth.setKeepSignedIn(false)
  assert.equal(auth.storage.getItem('code-verifier'), 'abc')
})

test('reading a previous tab-only token preserves an explicit choice to persist the next sign-in', () => {
  const local = storage()
  const tab = storage()
  tab.setItem(key, 'previous')
  const auth = createAuthStorage(key, local, tab)
  auth.setKeepSignedIn(true)
  assert.equal(auth.storage.getItem(key), 'previous')
  auth.storage.setItem(key, 'renewed')
  assert.equal(local.getItem(key), 'renewed')
  assert.equal(tab.getItem(key), null)
})
