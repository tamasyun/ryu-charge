import type { getDataAccess } from '../lib/supabase'

type DataAccess = Awaited<ReturnType<typeof getDataAccess>>
type Author = { author_nickname: string, author_faculty?: string }

// 投稿ごとに通信せず、必要な投稿者と現在の学部名をまとめて取得する。
export async function fetchAuthors(userIds: (string | null | undefined)[], { client, demo, check }: DataAccess) {
  check?.()
  const authors = new Map<string, Author>()
  if (demo) authors.set(demo.profile().id, demo.author())
  const ids = [...new Set(userIds.filter((id): id is string => Boolean(id && !authors.has(id))))]
  for (let offset = 0; offset < ids.length; offset += 200) {
    const { data, error } = await client.from('profiles')
      .select('id, nickname, faculty:academic_units(name)').in('id', ids.slice(offset, offset + 200))
    if (error) throw error
    for (const profile of data ?? []) {
      authors.set(profile.id, { author_nickname: profile.nickname, author_faculty: profile.faculty?.name })
    }
  }
  return authors
}
