import type { SupabaseClient } from '@supabase/supabase-js'
import type { ClientDatabase } from '../../shared/lib/clientDatabase'
import type { TablesInsert } from '../../shared/lib/database.types'
import type { PhotoProgress } from '../../data/images/imageProcessor'
import { removePhotoObjects } from './photoRemoval.ts'

const RECOVERY_KEY = 'ryu-charge:photo-recovery'
type Journal = { id: string; bucket: string; paths: string[]; table: string; reason: string }
type Upload = {
  bucket: string
  folder: string
  files: File[]
  table: 'room_reviews' | 'room_photos'
  makeRecord: (path: string, url: string) => TablesInsert<'room_reviews'> | TablesInsert<'room_photos'>
  onProgress?: (value: PhotoProgress) => void
}
const PHOTO_BUCKETS = new Map<Upload['table'], string>([
  ['room_photos', 'room-photos'],
  ['room_reviews', 'review-images'],
])
const RETURN_COLUMNS = {
  room_reviews: 'id,room_id,rating,comment,image_url,user_id,created_at',
  room_photos: 'id,room_id,storage_path,image_url,user_id,created_at',
} as const

// アップロード前から記録し、タブが閉じられた場合も管理者が回収を追跡できる。
// 自動削除には使わない（DBの遅延コミット・別端末の利用を考慮）。
function trackUpload(entry: Journal, complete = false) {
  try {
    const previous: unknown = JSON.parse(localStorage.getItem(RECOVERY_KEY) || '[]')
    if (!Array.isArray(previous)) throw new Error('写真の回収情報の形式が不正です。')
    const remaining: unknown[] = previous.filter((item: unknown) => !item || typeof item !== 'object' || !('id' in item) || item.id !== entry.id)
    localStorage.setItem(RECOVERY_KEY, JSON.stringify(complete ? remaining : [...remaining, { ...entry, at: new Date().toISOString() }]))
  } catch (error) {
    console.error('写真の回収情報を端末に保存できませんでした:', error)
  }
}

export function rememberRecovery(entry: Journal) {
  trackUpload(entry)
  console.error('写真の保存状態の確認・回収が必要です:', entry)
}

function isDefiniteRejection(error: unknown) {
  if (!error || typeof error !== 'object' || !('code' in error) || typeof error.code !== 'string') return false
  // SQLの拒否、PostgRESTの検証エラーはトランザクション未成立。
  // タイムアウト・接続断・5xxではサーバー側のコミット有無が分からない。
  return /^(22|23|42|44|P0)/.test(error.code) || /^PGRST(1|2)/.test(error.code)
}

type PhotoRecord = ReturnType<Upload['makeRecord']>

// 複数の写真も1つのINSERTにし、部分的なDB登録を避ける。
function insertBatch(client: SupabaseClient<ClientDatabase>, table: Upload['table'], records: PhotoRecord[]) {
  if (table === 'room_photos') {
    return client.from(table).insert(records.filter(row => 'storage_path' in row)).select(RETURN_COLUMNS.room_photos)
  }
  return client.from(table).insert(records.filter(row => 'rating' in row)).select(RETURN_COLUMNS.room_reviews)
}

// 応答の順序に依存せず、すべての登録結果が選択した写真と一対一で対応することを確認する。
function orderedPhotos(records: PhotoRecord[], result: Awaited<ReturnType<typeof insertBatch>>) {
  if (result.error) throw result.error
  const rows = result.data
  if (!Array.isArray(rows) || rows.length !== records.length) {
    throw new Error('写真の保存結果が不完全です。')
  }
  const ordered = records.map(record => {
    const saved = rows.find(row => 'storage_path' in record
      ? 'storage_path' in row && row.storage_path === record.storage_path
      : row.image_url === record.image_url)
    if (!saved) throw new Error('写真の保存結果が不完全です。')
    return saved
  })
  if (new Set(ordered.map(row => row.id)).size !== records.length) {
    throw new Error('写真の保存結果が不完全です。')
  }
  return ordered
}

export function createPhotoUploader(client: SupabaseClient<ClientDatabase>, {
  prepare, recordRecovery = rememberRecovery, track = trackUpload, verifyAbsent,
}: {
  prepare?: typeof import('../../data/images/imageProcessor').processImages
  recordRecovery?: typeof rememberRecovery
  track?: typeof trackUpload
  verifyAbsent?: (url: string) => Promise<void>
} = {}) {
  return async function uploadPhotos({ bucket, folder, files, table, makeRecord, onProgress = () => {} }: Upload) {
    if (PHOTO_BUCKETS.get(table) !== bucket) throw new Error('写真の保存先が不正です。')
    // 5枚すべてを変換できるまでStorage/DBを変更しない。
    const { extensionForType, processImages } = await import('../../data/images/imageProcessor.ts')
    const converted = await (prepare ?? processImages)(files, onProgress)
    const paths: string[] = []
    const records: PhotoRecord[] = []
    const id = crypto.randomUUID()
    const journal = (reason: string) => ({ id, bucket, paths: [...paths], table, reason })
    let savingDatabase = false
    try {
      for (const [index, file] of converted.entries()) {
        const path = `${folder}/${id}-${String(index + 1).padStart(2, '0')}.${extensionForType(file.type)}`
        // 通信断でアップロード成功の応答だけ失われた場合も回収対象に含める。
        paths.push(path)
        track(journal('uploading'))
        onProgress({ phase: 'uploading', current: index + 1, total: files.length })
        const { error } = await client.storage.from(bucket).upload(path, file, {
          contentType: file.type, cacheControl: '31536000', upsert: false,
        })
        if (error) {
          // upsert:falseの重複エラーで既存ファイルを削除してはいけない。
          if (['400', '401', '403', '409', '413'].includes(String('statusCode' in error ? error.statusCode : ''))) paths.pop()
          throw error
        }
        const { data } = client.storage.from(bucket).getPublicUrl(path)
        records.push(makeRecord(path, data.publicUrl))
      }
      onProgress({ phase: 'saving', current: files.length, total: files.length })
      track(journal('saving'))
      if (records.some(row => table === 'room_photos' ? !('storage_path' in row) : !('rating' in row))) {
        throw new Error('写真の登録内容が不正です。')
      }
      savingDatabase = true
      const result = await insertBatch(client, table, records)
      const saved = orderedPhotos(records, result)
      track(journal('complete'), true)
      return saved
    } catch (error) {
      if (savingDatabase && !isDefiniteRejection(error)) {
        recordRecovery(journal('database-result-unknown'))
        throw new Error('通信が途切れ、写真の保存結果を確認できませんでした。再投稿する前に画面を再読み込みしてください。', { cause: error })
      }
      if (paths.length) {
        try {
          await removePhotoObjects(client, bucket, paths, { verifyAbsent })
        } catch (cleanupError) {
          recordRecovery(journal('cleanup-failed'))
          throw new Error('投稿に失敗し、写真ファイルの回収も確認できませんでした。管理者にお問い合わせください。', { cause: cleanupError })
        }
      }
      track(journal('complete'), true)
      throw error
    }
  }
}
