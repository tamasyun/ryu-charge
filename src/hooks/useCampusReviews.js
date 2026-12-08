import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/AuthContext'
import { campusKey } from '../lib/campusQueries'
import { useReviewOverview } from './useReviewOverview'

export function useCampusReviews(building) {
  const { authState, isDemo, isCurrentSession } = useAuth()
  const { userId } = authState.scope
  const queryClient = useQueryClient()
  const [editor, setEditor] = useState(null)
  const [savedDemoRoom, setSavedDemoRoom] = useState(null)
  const overview = useReviewOverview(building, userId)

  function reset() {
    setSavedDemoRoom(null)
    closeEditor()
  }

  function openEditor(roomId, review = null) {
    setSavedDemoRoom(null)
    setEditor({ roomId, review })
  }

  function closeEditor() {
    setEditor(null)
  }

  function refreshReviews() {
    if (isCurrentSession()) void queryClient.invalidateQueries({ queryKey: campusKey(userId, 'reviews') })
  }

  function handleSubmitted(saved) {
    if (!isCurrentSession()) return
    if (isDemo && saved) {
      const { roomId } = editor
      queryClient.setQueryData(campusKey(userId, 'reviews', 'list', roomId), (reviews = []) => {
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
