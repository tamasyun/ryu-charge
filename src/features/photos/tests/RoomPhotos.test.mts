import { expect, it } from 'vitest'
import { reply, requests } from '../../../../tests/support/rest'
import { fetchRoomPhotos, uploadRoomPhotos } from '../RoomPhotos'

it('prefers the stored path over a mismatched URL and keeps legacy photos grouped by room', async () => {
  reply([
    { id: 'p', room_id: 'r', storage_path: 'r/p.webp', image_url: 'https://foreign.invalid/p' },
    { id: 'q', room_id: 's', storage_path: null, image_url: 'https://example.org/q' },
    { id: 'broken', room_id: 'r', storage_path: null, image_url: null },
  ])
  const photos = await fetchRoomPhotos(['r', 's'])
  expect(photos.r).toHaveLength(1)
  expect(photos.r[0].image_url).toBe('https://campus-test.invalid/storage/v1/object/public/room-photos/r/p.webp')
  expect(photos.s[0].image_url).toBe('https://example.org/q')
  expect(new URL(requests[0].url).searchParams.get('room_id')).toBe('in.(r,s)')
})

it('rejects an invalid batch before upload and reports denied reads', async () => {
  expect(await fetchRoomPhotos([])).toEqual({})
  expect(await uploadRoomPhotos('r', [])).toEqual([])
  await expect(uploadRoomPhotos('', [])).rejects.toThrow('教室')
  const files = Array.from({length: 6}, () => new File([], 'photo.jpg'))
  await expect(uploadRoomPhotos('r', files)).rejects.toThrow('5枚')
  expect(requests).toHaveLength(0)
  reply({ code: '42501' }, 403)
  await expect(fetchRoomPhotos(['r'])).rejects.toMatchObject({ code: '42501' })
})

it('treats a successful response without rows as an empty photo set', async () => {
  reply(null)
  expect(await fetchRoomPhotos(['r'])).toEqual({})
  expect(requests[0].method).toBe('GET')
})
