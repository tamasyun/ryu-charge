// DBのcreated_atが同値でも、新しいバッチの写真を選択順に復元する。
// 既存のUUIDだけのファイル名には手を加えず、その表示位置を維持する。
export function orderPhotoBatches<T extends { storage_path?: string | null; created_at: string }>(photos: T[]) {
  const ordered = photos.slice()
  const groups = new Map<string, { indices: number[]; entries: { photo: T; position: number }[] }>()
  const keyFor = (photo: T) => {
    const match = photo.storage_path?.match(/\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})-(\d{2})\.(?:jpg|png|webp)$/i)
    return match ? { key: `${photo.created_at}:${match[1]}`, position: Number(match[2]) } : null
  }
  for (const [index, photo] of photos.entries()) {
    const batch = keyFor(photo)
    if (!batch) continue
    const group = groups.get(batch.key) ?? { indices: [], entries: [] }
    group.indices.push(index)
    group.entries.push({ photo, position: batch.position })
    groups.set(batch.key, group)
  }
  for (const { indices, entries } of groups.values()) {
    entries.sort((a, b) => a.position - b.position)
    for (const [i, entry] of entries.entries()) ordered[indices[i]] = entry.photo
  }
  return ordered
}
