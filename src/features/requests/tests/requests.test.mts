import { automatic, availableActions } from '../options'
import { expect, test } from 'vitest'
import { requests, reply } from '../../../../tests/support/rest'
import { isAdmin, fetchRequests, resolveRequest, roomHasDependencies, fetchPhoto } from '../changeRequests'

test('管理者権限の有無と通信失敗を区別する', async () => {
  reply([])
  expect(await isAdmin('me')).toBe(false)
  reply([{ user_id: 'me' }])
  expect(await isAdmin('me')).toBe(true)
  reply({ message: 'internal' }, 500)
  await expect(isAdmin('me')).rejects.toThrow('再試行')
})

test('本人の申請は申請者で、管理一覧は状態で絞る', async () => {
  const options = { userId: 'u', page: 1, admin: false, archived: false }
  for (const extra of [{}, { admin: true }, { admin: true, archived: true }, { id: 'target' }]) {
    reply([])
    await fetchRequests({ ...options, ...extra })
  }
  const params = requests.map(request => new URL(request.url).searchParams)
  expect(params[0].get('applicant')).toBe('eq.u')
  expect(params[0].get('offset')).toBe('20')
  expect(params[1].get('status')).toBe('in.(pending,working)')
  expect(params[2].get('status')).toBe('in.(done,rejected,cancelled)')
  expect(params[3].get('id')).toBe('eq.target')
  expect(params[3].get('applicant')).toBe('eq.u')
})

test('依存情報・添付・競合の応答を処理する', async () => {
  reply(true)
  expect(await roomHasDependencies('r')).toBe(true)
  reply({ image: 'photo' })
  expect(await fetchPhoto('id')).toBe('photo')
  reply({ message: 'already_handled' }, 409)
  await expect(resolveRequest('id', 'done', '')).rejects.toThrow('状態が変更')
})

test('添付の参照先が消えた場合は空のプレビューを返さない', async () => {
  reply(null)
  await expect(fetchPhoto('missing')).rejects.toThrow('写真を取得できません')
})

test('直接編集できるコンセントは種類変更とその他だけを申請できる', () => {
  expect(availableActions('outlet', true, false)).toEqual(['type', 'other'])
  expect(availableActions('outlet', false, false)).toContain('position')
  expect(automatic('outlet', 'position')).toBe(true)
  expect(automatic('building', 'position')).toBe(false)
  expect(automatic('outlet', 'type')).toBe(false)
})
