import { afterEach, expect, it, vi } from 'vitest'
import { demoAccount } from './account'
import { createRoom, createOutlet, changeBuildingRecord } from '../../features/campus/buildings'
import { saveRoomAccess, deleteRoomAccess } from '../../features/room-access/roomAccess'

afterEach(() => {
  demoAccount.signOut()
  vi.restoreAllMocks()
})

it('protects a local room until its hours and outlets are removed without sending any mutations', async () => {
  demoAccount.signIn()
  const fetcher = vi.spyOn(window, 'fetch').mockRejectedValue(new Error('No network expected'))
  await createRoom({ id: 'r', building_id: 'b', name: '実験室' })
  await createOutlet({ id: 'o', room_id: 'r', location_detail: '入口' })
  await changeBuildingRecord('outlets', 'o', { location_detail: '窓際' })
  expect(demoAccount.rows('outlets')).toMatchObject([{ id: 'o', location_detail: '窓際' }])
  await expect(changeBuildingRecord('rooms', 'r')).rejects.toThrow('削除できません')
  await changeBuildingRecord('outlets', 'o')
  await saveRoomAccess({ room_id: 'r', periods: [{ day: 1, start: 540, end: 600, available: true, updatedAt: 1 }] })
  await expect(changeBuildingRecord('rooms', 'r')).rejects.toThrow('削除できません')
  await deleteRoomAccess(demoAccount.rows('room_access_posts')[0].id)
  await changeBuildingRecord('rooms', 'r')
  expect(demoAccount.rows('rooms')).toEqual([])
  expect(demoAccount.rows('outlets')).toEqual([])
  expect(demoAccount.rows('room_access_posts')).toEqual([])
  expect(fetcher).not.toHaveBeenCalled()
})
