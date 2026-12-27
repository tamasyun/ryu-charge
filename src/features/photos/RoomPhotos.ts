import type { PhotoProgress } from '../../data/images/imageProcessor'

export type PhotoMap = Record<string, { id: string; image_url: string }[]>
import { getDataAccess } from '../../data/supabase'
import { createPhotoUploader } from './photoUpload.ts'
import { orderPhotoBatches } from './utils/photoOrder.ts'

const ROOM_PHOTO_BUCKET = 'room-photos'

export async function fetchRoomPhotos(roomIds: string[]): Promise<PhotoMap> {
  if (!roomIds?.length) return {}
  const { client, demo, check } = await getDataAccess()

  const { data, error } = await client
    .from('room_photos')
    .select('id, room_id, image_url, storage_path, created_at')
    .in('room_id', roomIds)
    .order('created_at', { ascending: true })

  if (error) throw error
  check?.()
  const local = demo ? demo.rows('photos').filter(photo => roomIds.includes(photo.room_id)) : []

  return orderPhotoBatches([...(data ?? []), ...local]).reduce<PhotoMap>((result, photo) => {
    // 常にstorage_pathと同じオブジェクトの公開URLを使用する。
    const imageUrl = (
      photo.storage_path
        ? client.storage.from(ROOM_PHOTO_BUCKET).getPublicUrl(photo.storage_path).data.publicUrl
        : photo.image_url
    )
    if (!imageUrl) return result

    if (!result[photo.room_id]) result[photo.room_id] = []
    result[photo.room_id].push({ ...photo, image_url: imageUrl })
    return result
  }, {})
}

export async function uploadRoomPhotos(roomId: string, files: File[], onProgress?: (progress: PhotoProgress) => void) {
  if (!roomId) throw new Error('教室を特定できませんでした。')
  if (!Array.isArray(files) || files.length === 0) return []
  if (files.length > 5) throw new Error('一度に追加できる写真は5枚までです。')
  const { client, demo, check } = await getDataAccess()
  if (check) {
    const { prepareDemoPhotos } = await import('../../data/demo/photos.ts')
    const urls = await prepareDemoPhotos(files, onProgress)
    onProgress?.({ phase: 'saving', current: files.length, total: files.length })
    check()
    return demo.add('photos', urls.map(image_url => ({ room_id: roomId, image_url, storage_path: null })))
  }

  const photos = await createPhotoUploader(client)({
    bucket: ROOM_PHOTO_BUCKET, folder: roomId, files, table: 'room_photos', onProgress,
    makeRecord: (storagePath, imageUrl) => ({ room_id: roomId, storage_path: storagePath, image_url: imageUrl }),
  })
  // DBの返却順ではなく、選択してアップロードした順に表示する。
  return photos.map(photo => {
    if (!photo.image_url) throw new Error('保存した写真のURLを確認できませんでした。')
    return { ...photo, image_url: photo.image_url }
  })
}
