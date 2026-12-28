// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { reply, requests } from '../../../../tests/support/rest'
import { required } from '../../../../tests/support/required.mts'
import ReviewForm from '../ReviewForm'

afterEach(cleanup)

it('rejects unauthorized and incomplete submissions, retries a duplicate without losing the draft', async () => {
  const onSubmitted = vi.fn()
  const props = { roomId: 'r', roomName: '101', onSubmitted }
  const view = render(<ReviewForm {...props} canPost={false} />)
  const submit = screen.getByRole<HTMLButtonElement>('button', { name: '投稿する' })
  const form = required(submit.form)
  fireEvent.submit(form)
  expect(screen.getByRole('alert').textContent).toContain('ログイン')
  view.rerender(<ReviewForm {...props} canPost />)
  fireEvent.submit(form)
  fireEvent.click(screen.getByRole('button', { name: '5つ星' }))
  const comment = screen.getByRole<HTMLTextAreaElement>('textbox')
  fireEvent.change(comment, { target: { value: 'あ'.repeat(501) } })
  expect(submit.disabled).toBe(true)
  fireEvent.submit(form)
  expect(requests).toHaveLength(0)
  const valid = 'あ'.repeat(500)
  fireEvent.change(comment, { target: { value: valid } })
  reply({ code: '23505' }, 409)
  fireEvent.click(submit)
  fireEvent.submit(form)
  await screen.findByText(/すでにレビュー/)
  expect(requests).toHaveLength(1)
  expect(onSubmitted).not.toHaveBeenCalled()
  expect(comment.value).toBe(valid)
  reply([])
  fireEvent.click(submit)
  await waitFor(() => expect(onSubmitted).toHaveBeenCalledTimes(1))
  expect(await requests[1].json()).toEqual({ room_id: 'r', rating: 5, comment: valid, image_url: null })
})

it('keeps the editor open on a zero-row update and sends null for a cleared comment', async () => {
  const onSubmitted = vi.fn()
  const review = { id: 'p', rating: 2, comment: '以前', image_url: null, user_id: 'u', created_at: '2026-01-01' }
  render(<ReviewForm roomId="r" roomName="101" canPost review={review} onSubmitted={onSubmitted} />)
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '　 ' } })
  const save = screen.getByRole('button', { name: '保存する' })
  reply([])
  fireEvent.click(save)
  await screen.findByText(/編集できません/)
  expect(onSubmitted).not.toHaveBeenCalled()
  reply([{ id: 'p' }])
  fireEvent.click(save)
  await waitFor(() => expect(onSubmitted).toHaveBeenCalledTimes(1))
  expect(requests[1].method).toBe('PATCH')
  expect(await requests[1].json()).toEqual({ rating: 2, comment: null })
})
