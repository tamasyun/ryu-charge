import { expect, test } from 'vitest'
import { reply, requests } from '../../../../tests/support/rest'
import { changeBuildingRecord, createOutlet, createRoom, fetchBuildings } from '../buildings'

test('教室とコンセントの投稿者をまとめて取得し、階数順で返す', async () => {
  reply([{ id: 'b', rooms: [
    { id: 'r2', floor: 2, user_id: 'u', outlets: [{ user_id: 'u' }] },
    { id: 'r1', floor: null, user_id: null, outlets: [] },
  ] }])
  reply([{ id: 'u', nickname: '学生', faculty: { name: '工学部' } }])
  const buildings = await fetchBuildings()
  expect(buildings[0].rooms).toMatchObject([
    { id: 'r1' }, { id: 'r2', author_nickname: '学生', outlets: [{ author_faculty: '工学部' }] },
  ])
  expect(requests).toHaveLength(2)
  expect(new URL(requests[1].url).searchParams.get('id')).toBe('in.(u)')
})

test('教室とコンセントの登録・変更時に対象と結果を確認する', async () => {
  const room = { building_id: 'b', id: 'r', name: '101' }
  reply([])
  await createRoom(room)
  expect(await requests[0].json()).toEqual(room)
  reply([])
  await createOutlet({ id: 'o', room_id: 'r', location_detail: '前' })
  expect(requests[1].method).toBe('POST')
  reply([{ id: 'r' }])
  await changeBuildingRecord('rooms', 'r', { name: '102' })
  expect(requests[2].method).toBe('PATCH')
  expect(new URL(requests[2].url).searchParams.get('id')).toBe('eq.r')
  reply([])
  await expect(changeBuildingRecord('rooms', 'r')).rejects.toThrow('期限')
  reply([{ id: 'other' }])
  await expect(changeBuildingRecord('outlets', 'o')).rejects.toThrow('投稿者')
  reply({ code: '23503' }, 409)
  await expect(changeBuildingRecord('rooms', 'r')).rejects.toThrow('登録されている教室')
})

test('読み込み・書き込みの権限拒否を空データや保存成功として扱わない', async () => {
  for (const run of [fetchBuildings, () => createRoom({ building_id: 'b', id: 'r', name: 'A' }),
    () => createOutlet({ id: 'o', room_id: 'r', location_detail: '前' }), () => changeBuildingRecord('outlets', 'o')]) {
    reply({ code: '42501', message: 'permission denied' }, 403)
    await expect(run()).rejects.toMatchObject({ code: '42501' })
  }
})

test('入れ子の取得結果が空でも建物を保持し、階数不明の教室を名前順に並べる', async () => {
  reply([{ id: 'empty', rooms: null }, { id: 'main', rooms: [
    { id: 'b', floor: null, name: 'B', outlets: null },
    { id: 'a', floor: null, name: 'A', outlets: [{ user_id: null }] },
  ] }])
  const [empty, building] = await fetchBuildings()
  expect(empty.rooms).toEqual([])
  expect(building.rooms.map(room => room.name)).toEqual(['A', 'B'])
  expect(building.rooms[1].outlets).toEqual([])
  expect(requests).toHaveLength(1)
  reply(null)
  expect(await fetchBuildings()).toEqual([])
})
