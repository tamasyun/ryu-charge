import React from 'react'
import { createRoot } from 'react-dom/client'
import BuildingRooms from '../../src/features/campus/BuildingRooms.tsx'
export { React, createRoot, BuildingRooms }

export const roomDefaults = { floor: null, user_id: null, location_detail: '', created_at: '2026-11-07T00:00:00Z' }
export const buildingDefaults = {
  latitude: 26.25, longitude: 127.76, equippedCount: 0,
  availableRoomIds: new Set<string>(), availableCount: null,
}
export const roomViewDefaults = {
  onSelectRoom() {}, availabilityFilter: { checked: false, message: '', onChange() {} },
  split: false, roomAccess: null, async onChangeRecord() {}, roomPhotos: {}, uploadingRoomId: null,
  photoProgress: null, async onAddPhotos() {}, openRequest: null, canPost: false, onStartEdit() {},
  onAddRoomAccess() {}, roomContent: null,
}
