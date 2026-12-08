import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/AuthContext'
import { campusKey } from '../lib/campusQueries'
import { changeBuildingRecord, createRoom, createOutlet } from '../services/buildings'
import { deleteRoomAccess, fetchAcademicUnits, fetchRegisteredRoomIds, fetchRoomAccess, saveRoomAccess } from '../services/roomAccess'

export function useBuildingPosts({ building, room, refreshBuildings, onSelectRoom, requestLogin, onError }) {
  const { authState, canPost, isCurrentSession } = useAuth()
  const queryClient = useQueryClient()
  const roomAccessKey = campusKey(authState.scope.userId, 'room-access')
  const accessQuery = useQuery({
    queryKey: [...roomAccessKey, room?.id],
    queryFn: () => fetchRoomAccess(room.id),
    enabled: room != null,
  })
  const [isOpen, setIsOpen] = useState(false)
  const [mode, setMode] = useState('outlet')
  const [saving, setSaving] = useState(false)
  const saveLock = useRef(false)

  function refreshRoomAccess() {
    if (isCurrentSession()) return queryClient.invalidateQueries({ queryKey: roomAccessKey })
  }

  async function refreshBuildingPosts() {
    if (!isCurrentSession()) return
    try {
      await refreshBuildings()
    } catch {
      onError('変更を保存しました。最新の情報を表示するにはページを再読み込みしてください。')
    }
  }

  async function changeRecord(table, id, changes) {
    if (table === 'room_access_posts') {
      if (changes) await saveRoomAccess(changes, id)
      else await deleteRoomAccess(id)
      await refreshRoomAccess()
      return
    }
    await changeBuildingRecord(table, id, changes)
    await refreshBuildingPosts()
  }

  async function submit(fields) {
    if (!building || saveLock.current) return
    if (!canPost) {
      setIsOpen(false)
      requestLogin()
      return
    }

    saveLock.current = true
    setSaving(true)
    onError('')
    try {
      if (mode === 'room-access') {
        await saveRoomAccess(fields)
        await refreshRoomAccess()
        if (isCurrentSession()) onSelectRoom(fields.room_id)
      } else {
        const record = { id: `${mode}-${crypto.randomUUID()}`, ...fields }
        if (mode === 'room') await createRoom({ ...record, building_id: building.id })
        else await createOutlet(record)
        await refreshBuildingPosts()
      }
      setIsOpen(false)
    } catch (error) {
      onError(error instanceof Error ? error.message : '追加できませんでした。')
      return false
    } finally {
      saveLock.current = false
      setSaving(false)
    }
  }

  return {
    isOpen, setIsOpen, setMode, saving, refreshRoomAccess,
    formProps: {
      formMode: mode, onFormModeChange: setMode, onSubmit: submit, saving,
      defaultRoomId: room?.id, loadAcademicUnits: fetchAcademicUnits, loadRegisteredRoomIds: fetchRegisteredRoomIds,
    },
    roomProps: {
      roomAccess: room && { data: accessQuery.data, failed: accessQuery.isError },
      onChangeRecord: changeRecord, loadAcademicUnits: fetchAcademicUnits,
    },
  }
}
