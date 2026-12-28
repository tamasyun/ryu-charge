import type { Building, Room } from './buildings'
import type { AccessInput } from '../room-access'
import type { Tables } from '../../shared/lib/database.types'

export type Mode = 'room' | 'outlet' | 'room-access'
export type Table = 'rooms' | 'outlets' | 'room_access_posts'
export type Fields = Pick<Room, 'name' | 'floor' | 'location_detail'> |
  Pick<Tables<'outlets'>, 'room_id' | 'ac_ports' | 'location_detail'> | AccessInput

import { useLayoutEffect, useRef, useState } from 'react'
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth'
import { campusKey } from '../../shared/lib/campusQueries'
import { changeBuildingRecord, createRoom, createOutlet } from './buildings'
import { deleteRoomAccess, fetchRoomAccess, saveRoomAccess } from '../room-access'

export function useBuildingPosts({ building, room, refreshBuildings, onSelectRoom, requestLogin, onError }: {
  building: Building | null
  room: Room | null
  refreshBuildings: () => Promise<void>
  onSelectRoom: (buildingId: string, roomId: string) => void
  requestLogin: (buildingId: string) => void
  onError: (message: string) => void
}) {
  const { authState, canPost, isCurrentSession } = useAuth()
  const queryClient = useQueryClient()
  const roomAccessKey = campusKey(authState.scope.userId, 'room-access')
  const accessQuery = useQuery({
    queryKey: [...roomAccessKey, room?.id],
    queryFn: room ? () => fetchRoomAccess(room.id) : skipToken,
  })
  const [isOpen, setIsOpen] = useState(false)
  const [mode, setMode] = useState<Mode>('outlet')
  const [saving, setSaving] = useState(false)
  const saveLock = useRef(false)
  const generation = useRef(0)

  // 戻って同じ教室やフォームを開き直しても、前回の応答で選択や表示を変えない。
  useLayoutEffect(() => () => {
    generation.current += 1
    saveLock.current = false
    setSaving(false)
  }, [authState.scope, building?.id, room?.id, isOpen, mode])

  function current(started: number) {
    return started === generation.current && isCurrentSession()
  }

  function refreshRoomAccess() {
    if (isCurrentSession()) return queryClient.invalidateQueries({ queryKey: roomAccessKey })
  }

  async function refreshBuildingPosts(started: number) {
    if (!isCurrentSession()) return
    try {
      await refreshBuildings()
    } catch {
      if (current(started)) onError('変更を保存しました。最新の情報を表示するにはページを再読み込みしてください。')
    }
  }

  async function changeRecord(table: Table, id: string, changes: Fields | null) {
    const started = generation.current
    if (table === 'room_access_posts') {
      if (changes && !('periods' in changes)) throw new Error('利用時間を確認してください。')
      if (changes) await saveRoomAccess(changes, id)
      else await deleteRoomAccess(id)
      await refreshRoomAccess()
      return
    }
    if (changes && 'periods' in changes) throw new Error('編集内容を確認してください。')
    await changeBuildingRecord(table, id, changes)
    await refreshBuildingPosts(started)
  }

  async function submit(fields: Fields) {
    if (!building || saveLock.current) return
    if (!canPost) {
      setIsOpen(false)
      requestLogin(building.id)
      return
    }

    const started = generation.current
    saveLock.current = true
    setSaving(true)
    onError('')
    try {
      if (mode === 'room-access') {
        if (!('periods' in fields)) throw new Error('利用時間を確認してください。')
        await saveRoomAccess(fields)
        await refreshRoomAccess()
        if (current(started)) onSelectRoom(building.id, fields.room_id)
      } else {
        const record = { id: `${mode}-${crypto.randomUUID()}`, ...fields }
        if (mode === 'room' && 'name' in record) await createRoom({ ...record, building_id: building.id })
        else if (mode === 'outlet' && 'ac_ports' in record) await createOutlet(record)
        else throw new Error('投稿内容を確認してください。')
        await refreshBuildingPosts(started)
      }
      if (current(started)) setIsOpen(false)
    } catch (error) {
      if (current(started)) onError(error instanceof Error ? error.message : '追加できませんでした。')
      return false
    } finally {
      if (generation.current === started) {
        saveLock.current = false
        setSaving(false)
      }
    }
  }

  return {
    isOpen, setIsOpen, setMode, saving, refreshRoomAccess,
    formProps: {
      formMode: mode, onFormModeChange: setMode, onSubmit: submit, saving,
      defaultRoomId: room?.id,
    },
    roomProps: {
      roomAccess: room && { data: accessQuery.data, failed: accessQuery.isError },
      onChangeRecord: changeRecord,
    },
  }
}
