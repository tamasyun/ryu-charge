import type { getDataAccess } from '../lib/supabase'

type DataAccess = Awaited<ReturnType<typeof getDataAccess>>

// 投稿ごとに通信せず、必要な投稿者だけをまとめて取得する。
export async function fetchAuthorNames(userIds: (string | null | undefined)[], { client, demo, check }: DataAccess) {
  check?.()
  const names: Map<string, string> = demo?.authorNames() ?? new Map()
  const ids = [...new Set(userIds.filter((id): id is string => Boolean(id && !names.has(id))))]
  for (let offset = 0; offset < ids.length; offset += 200) {
    const { data, error } = await client.from('profiles')
      .select('id, nickname').in('id', ids.slice(offset, offset + 200))
    if (error) throw error
    for (const profile of data ?? []) names.set(profile.id, profile.nickname)
  }
  return names
}
