import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import PasskeyRow from '../PasskeyRow'
import AccountSettingsDialog from '../AccountSettingsDialog'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function mount(admin: boolean, linked: boolean | 'own' = false) {
  const original = window.fetch.bind(window)
  const calls: Request[] = []
  let attempts = 0
  const faculty = { id: 's', name: '理学部', parent_id: null }
  const profile = { id: 'student', nickname: '利用者', faculty_id: 'e' }
  const saved = vi.fn()
  vi.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
    const req = new Request(input, init)
    const url = new URL(req.url)
    if (url.origin === location.origin) return original(req)
    if (url.origin !== 'https://browser-test.invalid') throw new Error('Unexpected origin')
    calls.push(req)
    if (url.pathname.endsWith('/admins')) return Response.json(admin ? [{ user_id: profile.id }] : [])
    if (url.pathname.endsWith('/delete-account')) return Response.json({ pending: false })
    if (url.pathname.endsWith('/academic_units')) return Response.json([
      faculty, { id: 'e', name: '工学部', parent_id: null }, { id: 'department', name: '学科', parent_id: 's' },
    ])
    if (url.pathname.endsWith('/profiles') && req.method === 'PATCH') {
      if (++attempts === 1) return Response.json({ message: 'denied' }, { status: 403 })
      return Response.json({ ...profile, faculty_id: faculty.id, faculty })
    }
    if (url.pathname.endsWith('/change_requests')) return Response.json([])
    throw new Error('Unexpected endpoint')
  })
  const user = { id: profile.id, email: 'student@ie.u-ryukyu.ac.jp', user_metadata: {}, app_metadata: {} }
  render(<AccountSettingsDialog open deletionOnly={false} requestTarget={linked ? { admin: linked !== 'own', id: 'r' } : null} buildings={[]}
    refresh={vi.fn()} user={user} profile={profile} onClose={vi.fn()} onSaved={saved}
    onDeleted={vi.fn()} returnFocusRef={{ current: null }} />)
  return { saved, calls }
}

it('only offers top-level faculties, preserves a failed edit and updates the current user on retry', async () => {
  const { saved, calls } = mount(false)
  fireEvent.click(await screen.findByRole('button', { name: '所属学部の変更' }))
  await screen.findByRole('option', { name: '理学部' })
  expect(screen.queryByRole('option', { name: '学科' })).toBeNull()
  const select = screen.getByLabelText<HTMLSelectElement>('所属学部')
  const save = screen.getByText<HTMLButtonElement>('所属学部を保存')
  expect(save.disabled).toBe(true)
  const form = save.form
  if (!form) throw new Error('Missing faculty form')
  fireEvent.submit(form)
  fireEvent.change(select, { target: { value: 'e' } })
  fireEvent.submit(form)
  expect(calls.some(req => req.method === 'PATCH')).toBe(false)
  fireEvent.change(select, { target: { value: 's' } })
  fireEvent.click(save)
  expect((await screen.findByRole('alert')).textContent).toContain('保存できません')
  expect(saved).not.toHaveBeenCalled()
  expect(select.value).toBe('s')
  fireEvent.click(save)
  await screen.findByText('所属学部を保存しました。')
  expect(saved).toHaveBeenCalledWith(expect.objectContaining({ id: 'student', faculty_id: 's' }))
  const writes = calls.filter(req => req.method === 'PATCH')
  expect(writes).toHaveLength(2)
  for (const req of writes) {
    expect(new URL(req.url).searchParams.get('id')).toBe('eq.student')
    expect(await req.json()).toEqual({ faculty_id: 's' })
  }
})

it.each([true, false])('only reads the linked request after admin confirmation (%s)', async admin => {
  const { calls } = mount(admin, true)
  await screen.findByText(admin ? '該当する申請はありません。' : '管理者権限を確認できません。', {}, { timeout: 5000 })
  const reads = calls.filter(req => req.url.includes('/change_requests'))
  expect(reads).toHaveLength(admin ? 1 : 0)
  if (admin) expect(new URL(reads[0].url).searchParams.get('id')).toBe('eq.r')
  fireEvent.click(screen.getByLabelText('アカウント設定に戻る'))
  await waitFor(() => expect(Boolean(screen.queryByRole('button', { name: '管理者メニュー' }))).toBe(admin))
})

it('opens a personal request link scoped to the signed-in applicant', async () => {
  const { calls } = mount(false, 'own')
  await screen.findByText('該当する申請はありません。')
  const reads = calls.filter(req => req.url.includes('/change_requests'))
  expect(reads).toHaveLength(1)
  const query = new URL(reads[0].url).searchParams
  expect(query.get('id')).toBe('eq.r')
  expect(query.get('applicant')).toBe('eq.student')
})

it('associates each credential label with its own input when two names are being edited', async () => {
  const onRename = vi.fn().mockResolvedValue(true)
  const onRemove = vi.fn()
  render(<ul>{['phone', 'laptop'].map(id => <PasskeyRow key={id} busy={false}
    passkey={{ id, friendly_name: id, created_at: '2026-12-27T00:00:00Z' }}
    onRename={onRename} onRemove={onRemove} />)}</ul>)
  for (const button of screen.getAllByText('名前を変更')) fireEvent.click(button)
  const [first, second] = screen.getAllByLabelText<HTMLInputElement>('パスキーの名前')
  expect(first.id).not.toBe(second.id)
  expect(first.labels?.[0].control).toBe(first)
  expect(second.labels?.[0].control).toBe(second)
  fireEvent.change(second, { target: { value: '自宅PC' } })
  fireEvent.click(screen.getAllByText('名前を保存')[1])
  await waitFor(() => expect(screen.getByLabelText('パスキーの名前')).toBe(first))
  expect(onRename).toHaveBeenCalledExactlyOnceWith('laptop', '自宅PC')
  expect(first.value).toBe('phone')
  expect(onRemove).not.toHaveBeenCalled()
})
