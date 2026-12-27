import type { Tables } from '../../shared/lib/database.types'
export type Review = Pick<Tables<'room_reviews'>, 'id' | 'comment' | 'rating' | 'user_id' | 'image_url' | 'created_at'> & {
  author_nickname?: string
  author_faculty?: string
}

import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth'
import { campusKey } from '../../shared/lib/campusQueries'
import { useReviewOverview } from './useReviewOverview'

export function useCampusReviews(building: Parameters<typeof useReviewOverview>[0]) {
  const { authState, isDemo, isCurrentSession } = useAuth()
  const { userId } = authState.scope
  const queryClient = useQueryClient()
  const [editor, setEditor] = useState<{ roomId: string; review: Review | null } | null>(null)
  const [savedDemoRoom, setSavedDemoRoom] = useState<string | null>(null)
  const overview = useReviewOverview(building, userId)

  function reset() {
    setSavedDemoRoom(null)
    closeEditor()
  }

  function openEditor(roomId: string, review: Review | null = null) {
    setSavedDemoRoom(null)
    setEditor({ roomId, review })
  }

  function closeEditor() {
    setEditor(null)
  }

  function refreshReviews() {
    if (isCurrentSession()) void queryClient.invalidateQueries({ queryKey: campusKey(userId, 'reviews') })
  }

  function handleSubmitted(saved?: Review) {
    if (!isCurrentSession()) return
    if (isDemo && saved && editor) {
      const { roomId } = editor
      queryClient.setQueryData<Review[]>(campusKey(userId, 'reviews', 'list', roomId), (reviews = []) => {
        return reviews.some(review => review.id === saved.id)
          ? reviews.map(review => review.id === saved.id ? saved : review)
          : [saved, ...reviews]
      })
      queryClient.setQueryData(campusKey(userId, 'reviews', 'posted', roomId), true)
      setSavedDemoRoom(roomId)
    }
    refreshReviews()
    setEditor(current => current === editor ? null : current)
  }

  function handleDeleted() {
    setSavedDemoRoom(null)
    refreshReviews()
  }

  return {
    editor, openEditor, closeEditor, reset, overview, savedDemoRoom, refreshReviews, handleSubmitted, handleDeleted,
  }
}
