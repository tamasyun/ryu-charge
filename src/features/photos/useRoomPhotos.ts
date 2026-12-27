import type { PhotoMap } from './RoomPhotos'
import type { PhotoProgress } from '../../data/images/imageProcessor'
import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth'
import { campusKey } from '../../shared/lib/campusQueries'
import { fetchRoomPhotos, uploadRoomPhotos } from './RoomPhotos.ts'

export function useRoomPhotos(building: { rooms: { id: string }[] } | null, onError: (message: string) => void) {
  const { authState, canPost, isCurrentSession } = useAuth()
  const { userId } = authState.scope
  const queryClient = useQueryClient()
  const roomIds = building?.rooms.map(room => room.id).sort() ?? []
  const photosKey = campusKey(userId, 'photos', roomIds)
  const photos = useQuery({
    queryKey: photosKey,
    queryFn: () => fetchRoomPhotos(roomIds),
    enabled: roomIds.length > 0,
  })
  const [uploadingRoomId, setUploadingRoomId] = useState<string | null>(null)
  const [photoProgress, setPhotoProgress] = useState<PhotoProgress | null>(null)
  const uploadLock = useRef(false)

  async function addPhotos(roomId: string, files: File[]) {
    if (!canPost) {
      onError('写真を追加するには琉球大学の大学メールでログインしてください。')
      return
    }
    if (!roomIds.includes(roomId)) {
      onError('教室を確認できませんでした。画面を再読み込みしてください。')
      return
    }
    if (uploadLock.current) return
    uploadLock.current = true
    setUploadingRoomId(roomId)
    onError('')

    try {
      const uploadedPhotos = await uploadRoomPhotos(roomId, files, setPhotoProgress)
      if (!isCurrentSession()) return
      await queryClient.cancelQueries({ queryKey: photosKey, exact: true })
      if (!isCurrentSession()) return
      queryClient.setQueryData<PhotoMap>(photosKey, current => ({
        ...current,
        [roomId]: [...(current?.[roomId] ?? []), ...uploadedPhotos],
      }))
      void queryClient.invalidateQueries({ queryKey: campusKey(userId, 'photos') })
    } catch (error) {
      if (isCurrentSession()) {
        onError(error instanceof Error ? error.message : '写真を追加できませんでした。')
      }
    } finally {
      uploadLock.current = false
      setPhotoProgress(null)
      setUploadingRoomId(null)
    }
  }

  return {
    error: photos.isError ? photos.error?.message || '教室の写真を取得できませんでした。' : '',
    roomProps: { roomPhotos: photos.data, uploadingRoomId, photoProgress, onAddPhotos: addPhotos },
  }
}
