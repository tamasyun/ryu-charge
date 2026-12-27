import type { Tables } from '../../shared/lib/database.types'

export type RequestBuilding = Tables<'buildings'> & {
  rooms: (Omit<Tables<'rooms'>, 'building_id'> & { outlets: Omit<Tables<'outlets'>, 'room_id'>[] })[]
}

export type RequestTarget = {
  id?: string
  admin?: boolean
  kind?: string
  action?: string
  buildingId?: string | null
  roomId?: string
  outletId?: string
}

export type View = RequestTarget & {
  page?: number
  archived?: boolean
  notice?: string
  history?: boolean
  version?: number
}

export type RequestProps = {
  userId: string
  admin: boolean
  busy: boolean
  buildings: RequestBuilding[]
  refresh: () => Promise<void>
  show: (next: View) => void
  run: (task: () => Promise<void>) => Promise<void>
}
