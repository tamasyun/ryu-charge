import { readImageDataUrl } from '../../data/images/readImageDataUrl'
import { supabase } from '../../data/supabase'

const messages: Record<string, string> = {
  direct_operation: 'この操作は詳細画面から直接行えます。',
  already_handled: '状態が変更されました。一覧を更新してください。',
  target_changed: '申請後に対象が変更または削除されました。最新の情報を確認してください。',
  request_limit: '申請は1時間に10件までです。時間をおいてお試しください。',
  unchanged: '現在と異なる値を入力してください。',
}

async function result<T>(query: PromiseLike<{ data: T; error: { message: string } | null }>) {
  const { data, error } = await query
  if (error) throw new Error(messages[error.message] || '処理できませんでした。ログイン状態と入力内容を確認し、再試行してください。')
  return data
}

export async function isAdmin(userId: string) {
  return Boolean(await result(supabase.from('admins').select('user_id').eq('user_id', userId).maybeSingle()))
}

export function roomHasDependencies(id: string) {
  return result(supabase.rpc('room_has_dependencies', { p_room: id }))
}

export async function preparePhoto(file: File) {
  const { processImage } = await import('../../data/images/imageProcessor')
  const image = await processImage(file)
  if (image.size > 1024 * 1024) throw new Error('変換後の写真が1MBを超えています。小さい写真を選択してください。')
  return readImageDataUrl(image)
}

export function submitRequest({ kind, target, action, proposed, reason, photo }: {
  kind: string; target: string | null; action: string; proposed: string; reason: string; photo?: string | null
}) {
  return result(supabase.rpc('submit_change_request', {
    p_kind: kind, p_target: target, p_action: action, p_proposed: proposed, p_reason: reason, p_photo: photo,
  }))
}

export function fetchRequests({ userId, admin, archived, id, page }: {
  userId: string; admin: boolean; archived: boolean; id?: string; page: number
}) {
  let query = supabase.from('change_requests').select('*')
  if (!admin) query = query.eq('applicant', userId)
  if (id) query = query.eq('id', id)
  else if (admin) query = query.in('status', archived ? ['done', 'rejected', 'cancelled'] : ['pending', 'working'])
  return result(query.order('updated_at', { ascending: false }).order('id').range(page * 20, page * 20 + 20))
}

export async function fetchPhoto(id: string) {
  const photo = await result(supabase.from('request_photos').select('image').eq('request_id', id).single())
  if (!photo) throw new Error('写真を取得できませんでした。')
  return photo.image
}

export function resolveRequest(id: string, action: string, reply: string) {
  return result(supabase.rpc('resolve_change_request', { p_id: id, p_action: action, p_reply: reply }))
}
