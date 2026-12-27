import { expect, it } from 'vitest'
import { reply, requests } from '../../tests/support/rest'
import { getDataAccess } from './supabase'
import { fetchAuthors } from './profiles'
import { authorLabel } from '../shared/utils/nickname'

it('deduplicates authors, splits at 200 IDs and displays the current affiliation', async () => {
  const ids = Array.from({ length: 201 }, (_, i) => 'student-' + i)
  reply([{ id: ids[0], nickname: ' 学生 ', faculty: { name: '理学部' } }])
  reply(null)
  const authors = await fetchAuthors([null, ...ids, ids[0], undefined], await getDataAccess())
  expect(requests.map(req => new URL(req.url).searchParams.get('id'))).toEqual([
    'in.(' + ids.slice(0, 200).join(',') + ')', 'in.(student-200)',
  ])
  expect(authors.size).toBe(1)
  expect(authorLabel(authors.get(ids[0]) ?? {})).toBe('学生（理学部）')
  expect(authorLabel(authors.get(ids[200]) ?? {})).toBe('投稿者不明')
})

it('does not return an incomplete author map when the second batch fails', async () => {
  reply([{ id: '0', nickname: '学生' }])
  reply({ message: 'forbidden' }, 403)
  await expect(fetchAuthors(Array.from({ length: 201 }, (_, i) => String(i)), await getDataAccess()))
    .rejects.toMatchObject({ message: 'forbidden' })
  expect(requests).toHaveLength(2)
})
