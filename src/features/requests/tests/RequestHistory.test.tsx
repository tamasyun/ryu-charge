// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { reply, requests } from '../../../../tests/support/rest'
import RequestHistory from '../RequestHistory'
import type { View } from '../types'

afterEach(cleanup)
const row = {
  id: 'q', target_label: '東棟', kind: 'building', action: 'name', status: 'pending',
  has_photo: true, previous: '東棟', proposed: '東館', created_at: '2026-01-01',
}
const click = (label: string) => fireEvent.click(screen.getByText(label))

function mount(view: View, admin = true) {
  const show = vi.fn()
  const refresh = vi.fn<() => Promise<void>>()
  render(<RequestHistory view={view} admin={admin} show={show} refresh={refresh} busy={false}
    userId="student" buildings={[]} run={task => task()} />)
  return { show, refresh }
}

it('limits an applicant to their own requests and reports a rejected read', async () => {
  reply({ message: 'denied' }, 403)
  mount({}, false)
  expect((await screen.findByRole('alert')).textContent).toContain('取得できません')
  expect(new URL(requests[0].url).searchParams.get('applicant')).toBe('eq.student')
  expect(screen.queryByText('対応履歴')).toBeNull()
})

it('uses the extra row only for pagination and preserves the archive on navigation', async () => {
  reply(Array.from({ length: 21 }, (_, i) => ({ ...row, id: String(i), target_label: '棟' + i, status: 'done' })))
  const { show } = mount({ page: 1, archived: true })
  await screen.findByText('次へ')
  const params = new URL(requests[0].url).searchParams
  expect(params.get('offset')).toBe('20')
  expect(params.get('status')).toContain('done')
  expect(screen.queryByText(/棟20 ／/)).toBeNull()
  fireEvent.click(screen.getByText(/棟19 ／/))
  expect(show).toHaveBeenLastCalledWith({ id: '19', page: 1, archived: true })
  click('次へ')
  expect(show).toHaveBeenLastCalledWith({ history: true, page: 2, archived: true })
  click('前へ')
  expect(show).toHaveBeenLastCalledWith({ history: true, page: 0, archived: true })
  click('変更リクエスト')
  expect(show).toHaveBeenLastCalledWith({})
})

it('loads private attachments on demand and distinguishes approval from a failed map refresh', async () => {
  reply([row])
  reply({ image: 'data:image/png;base64,AAAA' })
  reply(null)
  const { show, refresh } = mount({ id: 'q' })
  refresh.mockRejectedValue(new Error('offline'))
  await screen.findByText('添付写真を表示')
  expect(requests).toHaveLength(1)
  click('添付写真を表示')
  expect((await screen.findByAltText('申請の添付写真')).getAttribute('src')).toContain('AAAA')
  expect(new URL(requests[1].url).searchParams.get('request_id')).toBe('eq.q')
  click('承認して反映')
  click('戻る')
  expect(requests).toHaveLength(2)
  click('承認して反映')
  click('「承認して反映」を確定')
  await waitFor(() => expect(show).toHaveBeenLastCalledWith({ id: 'q', notice: '対応済みです。地図は再読み込みしてください。' }))
  expect(await requests[2].json()).toEqual({ p_id: 'q', p_action: 'approve', p_reply: '' })
})

it('requires a nonblank reason for rejection and omits the map refresh', async () => {
  reply([{ ...row, action: 'delete', status: 'working' }])
  reply(null)
  const { show, refresh } = mount({ id: 'q' })
  const field = await screen.findByRole('textbox')
  fireEvent.change(field, { target: { value: '  ' } })
  expect(screen.getByText('却下').matches(':disabled')).toBe(true)
  expect(screen.queryByText('対応を開始')).toBeNull()
  fireEvent.change(field, { target: { value: ' 現地確認済 ' } })
  click('却下')
  click('「却下」を確定')
  await waitFor(() => expect(show).toHaveBeenCalledWith({ id: 'q', notice: '状態を更新しました。' }))
  expect(await requests[1].json()).toEqual({ p_id: 'q', p_action: 'reject', p_reply: '現地確認済' })
  expect(refresh).not.toHaveBeenCalled()
})

it('starts manual work without applying or refreshing a change', async () => {
  reply([{ ...row, target_id: 'b', action: 'delete', reply: '確認中' }])
  reply(null)
  const { show, refresh } = mount({ id: 'q' })
  await screen.findByText('対象ID b')
  click('対応を開始')
  await waitFor(() => expect(show).toHaveBeenCalledWith({ id: 'q', notice: '状態を更新しました。' }))
  expect(await requests[1].json()).toEqual({ p_id: 'q', p_action: 'start', p_reply: '確認中' })
  expect(refresh).not.toHaveBeenCalled()
})

it('keeps applicants out of the admin archive and returns to the selection menu', async () => {
  reply([])
  const { show } = mount({ page: 2 }, false)
  await screen.findByText('該当する申請はありません。')
  click('一覧を更新')
  expect(show).toHaveBeenLastCalledWith({ history: true, archived: false, page: 2 })
  click('項目選択に戻る')
  expect(show).toHaveBeenLastCalledWith({})
})

it('switches administrators from active requests to the archive', async () => {
  reply([])
  const { show } = mount({})
  await screen.findByText('該当する申請はありません。')
  click('対応履歴')
  expect(show).toHaveBeenCalledWith({ archived: true })
})

it('requires confirmation before completing manual work and refreshes the map afterwards', async () => {
  reply([{ ...row, status: 'working', action: 'delete' }])
  reply(null)
  const { show, refresh } = mount({ id: 'q' })
  await screen.findByText('手動対応を完了')
  expect(screen.queryByText('対応を開始')).toBeNull()
  click('手動対応を完了')
  expect(requests).toHaveLength(1)
  click('「手動対応を完了」を確定')
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce())
  expect(await requests[1].json()).toMatchObject({ p_id: 'q', p_action: 'complete' })
  expect(show).toHaveBeenCalledWith({ id: 'q', notice: '状態を更新しました。' })
})

it.each([200, 403])('does not replace a new request with a stale response (%s)', async status => {
  const pending = Promise.withResolvers<Response>()
  const fetcher = vi.fn<typeof fetch>().mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce(Response.json([{ ...row, id: 'next', target_label: '新館' }]))
  vi.stubGlobal('fetch', fetcher)
  const props = { admin: false, show: vi.fn(), refresh: vi.fn(), busy: false, userId: 'student',
    buildings: [], run: (task: () => Promise<void>) => task() }
  const view = render(<RequestHistory {...props} view={{ id: 'q' }} />)
  await waitFor(() => expect(fetcher).toHaveBeenCalledOnce())
  view.rerender(<RequestHistory {...props} view={{ id: 'next' }} />)
  await screen.findByText('新館')
  await act(async () => pending.resolve(Response.json(status === 200 ? [row] : { message: 'denied' }, { status })))
  expect(screen.getByText('新館')).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
})
