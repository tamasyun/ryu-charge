// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import AuthProvider from '../../../app/providers/AuthProvider'
import { useAuth } from '../../auth/AuthContext'
import { useAccountDialogs } from '../useAccountDialogs'
import ProfileDialog from '../ProfileDialog'

const mock = vi.hoisted(() => ({
  user: { id: 'legacy', email: 'legacy@u-ryukyu.ac.jp' },
  read: vi.fn(), upsert: vi.fn(), update: vi.fn(), faculties: vi.fn(), changed: vi.fn(),
}))
vi.mock('../../../data/supabase', () => ({
  appAuth: {
    onAuthStateChange(callback: (event: string, session: { user: { id: string } | null } | null) => void) {
      callback('SIGNED_IN', { user: mock.user })
      return { data: { subscription: { unsubscribe() {} } } }
    },
  },
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: mock.read }) }),
      update: mock.update, upsert: mock.upsert,
    }),
  },
}))
vi.mock('../../room-access/roomAccess', () => ({ fetchAcademicUnits: mock.faculties }))

function Setup() {
  const { canPost, profile } = useAuth()
  const { dialogProps } = useAccountDialogs({ onLoginRequested: vi.fn(), onAccountDeleted: vi.fn(), onError: vi.fn(), onProfileChanged: mock.changed })
  return <>
    {canPost && <p>投稿可能：{profile?.nickname}</p>}
    {dialogProps.profileSetup?.open && <ProfileDialog {...dialogProps.profileSetup} />}
  </>
}

function login(profile: import('../../auth/AuthContext').Profile) {
  mock.read.mockResolvedValue({ data: profile })
  render(<QueryClientProvider client={new QueryClient()}>
    <AuthProvider><Setup /></AuthProvider>
  </QueryClientProvider>)
}

afterEach(() => { cleanup(); vi.clearAllMocks() })

it('keeps posting paused until the existing owner saves a faculty, including after retry', async () => {
  const profile = { id: mock.user.id, nickname: '既存の名前', faculty_id: null }
  const saved = { ...profile, faculty_id: 'science', faculty: { name: '理学部' } }
  mock.faculties.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([
    { id: 'science', name: '理学部', parent_id: null },
  ])
  const single = vi.fn().mockResolvedValueOnce({ error: new Error('denied') }).mockResolvedValue({ data: saved })
  const eq = vi.fn(() => ({ select: () => ({ single }) }))
  mock.update.mockReturnValue({ eq })
  login(profile)
  fireEvent.click(await screen.findByRole<HTMLButtonElement>('button', { name: '再試行' }))
  await screen.findByRole('option', { name: '理学部' })
  expect(screen.queryByLabelText('ニックネーム')).toBeNull()
  const save = screen.getByRole<HTMLButtonElement>('button', { name: '保存して続ける' })
  expect(save.disabled).toBe(true)
  fireEvent.change(screen.getByLabelText('所属学部'), { target: { value: 'science' } })
  await act(async () => fireEvent.click(save))
  expect(screen.getByRole('alert').textContent).toContain('保存できません')
  expect(screen.queryByText(/投稿可能/)).toBeNull()
  expect(mock.changed).not.toHaveBeenCalled()
  await act(async () => fireEvent.click(save))
  expect(mock.update).toHaveBeenCalledWith({ faculty_id: 'science' })
  expect(eq).toHaveBeenCalledWith('id', mock.user.id)
  expect(mock.changed).toHaveBeenCalledWith(saved)
  expect(await screen.findByText('投稿可能：既存の名前')).toBeTruthy()
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('does not prompt users who already selected a faculty', async () => {
  login({ id: mock.user.id, nickname: '設定済み', faculty_id: 'science' })
  expect(await screen.findByText('投稿可能：設定済み')).toBeTruthy()
  expect(mock.faculties).not.toHaveBeenCalled()
})

it('keeps unsaved setup available after a failed logout and refuses a blank nickname', async () => {
  const signOut = vi.fn(async () => false)
  const onSaved = vi.fn()
  mock.faculties.mockResolvedValue([{ id: 's', name: '理学部', parent_id: null }])
  render(<ProfileDialog open user={{ ...mock.user, app_metadata: {}, user_metadata: {} }}
    onRequestDeletion={vi.fn()} onSignOut={signOut} onSaved={onSaved} signingOut={false} />)
  await screen.findByRole('option', { name: '理学部' })
  fireEvent.change(screen.getByLabelText('所属学部'), { target: { value: 's' } })
  fireEvent.change(screen.getByLabelText('ニックネーム'), { target: { value: '　' } })
  await act(async () => fireEvent.click(screen.getByText('保存して続ける')))
  expect(screen.getByRole('alert').textContent).toContain('保存できません')
  await act(async () => fireEvent.click(screen.getByText('ログアウト')))
  expect(screen.getByRole('alert').textContent).toContain('ログアウトできません')
  expect(onSaved).not.toHaveBeenCalled()
})

it('allows a legacy user to request deletion instead of publishing a faculty', async () => {
  mock.faculties.mockResolvedValue([])
  login({ id: mock.user.id, nickname: '既存の名前', faculty_id: null })
  fireEvent.click(await screen.findByText('アカウント削除'))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(mock.changed).not.toHaveBeenCalled()
})

it('publishes the confirmed profile only after the initial insert and read succeed', async () => {
  const onSaved = vi.fn()
  const profile = { id: mock.user.id, nickname: '学生', faculty_id: 's' }
  mock.faculties.mockResolvedValue([{ id: 's', name: '理学部', parent_id: null }])
  mock.upsert.mockResolvedValue({ error: null })
  mock.read.mockResolvedValue({ data: profile })
  render(<ProfileDialog open user={{ ...mock.user, app_metadata: {}, user_metadata: { nickname: ' 学生 ' } }}
    onRequestDeletion={vi.fn()} onSignOut={vi.fn()} onSaved={onSaved} signingOut={false} />)
  await screen.findByRole('option', { name: '理学部' })
  fireEvent.change(screen.getByLabelText('所属学部'), { target: { value: 's' } })
  await act(async () => fireEvent.click(screen.getByText('保存して続ける')))
  expect(mock.upsert).toHaveBeenCalledWith(profile, { onConflict: 'id', ignoreDuplicates: true })
  expect(onSaved).toHaveBeenCalledWith(profile)
})

it('does not submit without an eligible faculty and permits leaving through sign-out', async () => {
  mock.faculties.mockResolvedValue([{ id: 's', name: '理学部', parent_id: null }])
  const signOut = vi.fn().mockResolvedValue(true)
  const saved = vi.fn()
  render(<ProfileDialog open user={{ ...mock.user, app_metadata: {}, user_metadata: { nickname: '学生' } }}
    onRequestDeletion={vi.fn()} onSignOut={signOut} onSaved={saved} signingOut={false} />)
  await screen.findByRole('option', { name: '理学部' })
  const select = screen.getByLabelText<HTMLSelectElement>('所属学部')
  fireEvent.change(select, { target: { value: 'retired-faculty' } })
  if (!select.form) throw new Error('Missing form')
  fireEvent.submit(select.form)
  expect(saved).not.toHaveBeenCalled()
  expect(mock.upsert).not.toHaveBeenCalled()
  await act(async () => fireEvent.click(screen.getByText('ログアウト')))
  expect(signOut).toHaveBeenCalledOnce()
  expect(screen.queryByRole('alert')).toBeNull()
})

it('does not show a failed faculty load from a previous profile after reopening', async () => {
  const pending = Promise.withResolvers<never>()
  mock.faculties.mockReturnValueOnce(pending.promise).mockResolvedValue([{ id: 's', name: '理学部', parent_id: null }])
  const dialog = <ProfileDialog open user={{ ...mock.user, app_metadata: {}, user_metadata: {} }}
    onRequestDeletion={vi.fn()} onSignOut={vi.fn()} onSaved={vi.fn()} signingOut={false} />
  render(dialog).unmount()
  render(dialog)
  await screen.findByRole('option', { name: '理学部' })
  await act(async () => pending.reject(new Error('previous account failed')))
  expect(screen.getByRole('option', { name: '理学部' })).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
})
