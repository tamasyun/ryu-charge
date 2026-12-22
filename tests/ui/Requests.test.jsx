// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import Requests from '../../src/components/requests/Requests'
import { fetchRequests, resolveRequest, roomHasDependencies, submitRequest } from '../../src/services/changeRequests'

vi.mock('../../src/services/changeRequests', () => ({
  fetchRequests: vi.fn(), resolveRequest: vi.fn(), submitRequest: vi.fn(), roomHasDependencies: vi.fn(),
}))

afterEach(() => { cleanup(); vi.resetAllMocks() })

const room = { id: 'r', name: '講義室', user_id: 'me', created_at: new Date().toISOString(), outlets: [] }
const props = { userId: 'me', buildings: [{ id: 'b', name: '本館', rooms: [room] }], setBusy: vi.fn() }
const click = name => fireEvent.click(screen.getByRole('button', { name }))
const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

it('offers deletion by request when linked records block direct deletion of a recent own room', async () => {
  roomHasDependencies.mockResolvedValue(true)
  submitRequest.mockResolvedValue('req')
  fetchRequests.mockResolvedValue([{ id: 'req', reply: '', status: 'pending', kind: 'room', action: 'delete' }])
  render(<Requests {...props} />)
  click('教室情報')
  fill(/建物/, 'b')
  fill(/教室/, 'r')
  await screen.findByRole('option', { name: '削除' })
  expect(screen.queryByRole('option', { name: '名称変更' })).toBeNull()
  fill(/リクエスト内容/, 'delete')
  fill('変更理由', '重複')
  click('内容を確認する')
  await screen.findByText('本館 / 講義室 ／ 削除')
  expect(submitRequest).not.toHaveBeenCalled()
  click('申請する')
  await screen.findByText('申請を受け付けました。')
  expect(submitRequest).toHaveBeenCalledWith(expect.objectContaining({ kind: 'room', action: 'delete', target: 'r', reason: '重複' }))
  await screen.findByText('申請を取り消す')
  click('申請を取り消す')
  click('「申請を取り消す」を確定')
  expect(resolveRequest).toHaveBeenCalledWith('req', 'cancel', '')
})

it('requires a reply for rejection and keeps manual completion separate from approval', async () => {
  fetchRequests.mockResolvedValue([{ id: 'req', reply: '', status: 'working', kind: 'building', action: 'delete' }])
  render(<Requests {...props} admin initial={{ id: 'req' }} />)
  await screen.findByText('手動対応を完了')
  expect(screen.queryByText('承認して反映')).toBeNull()
  expect(screen.getByText('却下').disabled).toBe(true)
  fill(/返信コメント/, '関連投稿を確認してください')
  click('却下')
  click('「却下」を確定')
  await waitFor(() => expect(resolveRequest).toHaveBeenCalledWith('req', 'reject', '関連投稿を確認してください'))
})

it('does not offer cancellation after an administrator starts work', async () => {
  fetchRequests.mockResolvedValue([{ id: 'req', reply: '', status: 'working', kind: 'other', action: 'other' }])
  render(<Requests {...props} initial={{ id: 'req' }} />)
  await screen.findByText(/対応中/)
  expect(screen.queryByText('申請を取り消す')).toBeNull()
})
