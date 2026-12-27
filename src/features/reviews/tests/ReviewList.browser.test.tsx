import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import { sessionFixture } from '../../../../tests/support/session'
import ReviewList from '../ReviewList'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const old = { id: 'own', user_id: 'student', comment: '窓側', image_url: '/tests/fixtures/metadata.png', rating: 4, created_at: '2026-11-01' }
const recent = { ...old, id: 'new', user_id: null, comment: '入口', image_url: null, rating: 3, created_at: '2026-11-02' }
const props = { roomId: 'r', reviews: [recent, old], loading: false, failed: false, currentUserId: 'student' }
const click = (name: string) => page.getByRole('button', { name, exact: true }).click()

it('sorts by likes then date, and falls back to newest when like summaries disappear', () => {
  const { wrapper } = sessionFixture()
  const { rerender } = render(<ReviewList {...props} likes={{ own: { count: 2, liked: false } }} />, { wrapper })
  const first = () => screen.getAllByRole('article')[0].querySelector('p')?.textContent
  expect(first()).toBe('窓側')
  expect(screen.getByAltText('レビュー写真').getAttribute('src')).toBe(old.image_url)
  const sort = screen.getByLabelText<HTMLSelectElement>('レビューの並び順')
  fireEvent.change(sort, { target: { value: 'newest' } })
  expect(first()).toBe('入口')
  fireEvent.change(sort, { target: { value: 'likes' } })
  expect(first()).toBe('窓側')
  rerender(<ReviewList {...props} />)
  expect(sort.disabled).toBe(true)
  expect(first()).toBe('入口')
  rerender(<ReviewList {...props} failed />)
  expect(screen.getByRole('alert').textContent).toContain('取得できません')
})

it('does not delete on cancel, and keeps the review visible after a rejected deletion', async () => {
  const calls: Request[] = []
  const original = window.fetch.bind(window)
  vi.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
    const req = new Request(input, init)
    if (new URL(req.url).origin === location.origin) return original(req)
    calls.push(req)
    return Response.json({ message: 'denied', code: '42501' }, { status: 403 })
  })
  const deleted = vi.fn()
  render(<ReviewList {...props} onDeleted={deleted} />, { wrapper: sessionFixture().wrapper })
  expect(screen.getAllByLabelText('レビューの操作')).toHaveLength(1)
  async function remove() {
    await click('レビューの操作')
    await page.getByRole('menuitem', { name: '削除' }).click()
  }
  await remove()
  await click('キャンセル')
  expect(calls).toHaveLength(0)
  await remove()
  await click('削除する')
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('削除できません'))
  expect(deleted).not.toHaveBeenCalled()
  expect(screen.getByText('窓側')).toBeTruthy()
  expect(calls).toHaveLength(1)
  expect(calls[0].method).toBe('DELETE')
  expect(new URL(calls[0].url).searchParams.get('id')).toBe('eq.own')
})

it('confirms deletion once and records pending cleanup when image references cannot be checked', async () => {
  const key = 'ryu-charge:photo-recovery'
  const previous = localStorage.getItem(key)
  const calls: Request[] = []
  const deleted = vi.fn()
  const report = vi.spyOn(console, 'error').mockImplementation(() => {})
  const original = window.fetch.bind(window)
  vi.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
    const req = new Request(input, init)
    if (new URL(req.url).origin === location.origin) return original(req)
    calls.push(req)
    if (req.method === 'DELETE') return Response.json([{ id: 'own',
      image_url: 'https://browser-test.invalid/storage/v1/object/public/review-images/reviews/own.webp' }])
    return Response.json({ message: 'denied' }, { status: 403 })
  })
  try {
    localStorage.removeItem(key)
    render(<ReviewList {...props} onDeleted={deleted} />, { wrapper: sessionFixture().wrapper })
    await click('レビューの操作')
    await page.getByRole('menuitem', { name: '削除' }).click()
    await click('削除する')
    await screen.findByText('レビューを削除しました。写真ファイルの回収は確認待ちです。')
    expect(deleted).toHaveBeenCalledOnce()
    expect(calls.map(req => req.method)).toEqual(['DELETE', 'GET'])
    expect(report).toHaveBeenCalledWith(expect.stringContaining('回収'), expect.objectContaining({ paths: ['reviews/own.webp'] }))
    expect(JSON.parse(localStorage.getItem(key) ?? 'null')).toMatchObject([
      { reason: 'review-deleted-cleanup-pending', paths: ['reviews/own.webp'] },
    ])
  } finally {
    if (previous === null) localStorage.removeItem(key)
    else localStorage.setItem(key, previous)
  }
})

it('coalesces rapid delete confirmations and keeps the review when RLS affects no rows', async () => {
  const calls: Request[] = []
  const original = window.fetch.bind(window)
  vi.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
    const req = new Request(input, init)
    if (new URL(req.url).origin === location.origin) return original(req)
    calls.push(req)
    return Response.json([])
  })
  const deleted = vi.fn()
  render(<ReviewList {...props} onDeleted={deleted} />, { wrapper: sessionFixture().wrapper })
  await click('レビューの操作')
  await page.getByRole('menuitem', { name: '削除' }).click()
  const confirm = screen.getByRole('button', { name: '削除する' })
  act(() => {
    confirm.click()
    confirm.click()
  })
  expect((await screen.findByRole('alert')).textContent).toContain('ログイン状態を確認')
  expect(calls.map(request => request.method)).toEqual(['DELETE'])
  expect(deleted).not.toHaveBeenCalled()
  expect(screen.getByText('窓側')).toBeTruthy()
})
