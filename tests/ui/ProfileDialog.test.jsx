// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import AuthProvider from '../../src/auth/AuthProvider'
import { useAuth } from '../../src/auth/AuthContext'
import { useAccountDialogs } from '../../src/hooks/useAccountDialogs'
import ProfileDialog from '../../src/components/auth/ProfileDialog'

const mock = vi.hoisted(() => ({
  user: { id: 'legacy', email: 'legacy@u-ryukyu.ac.jp' },
  read: vi.fn(), update: vi.fn(), faculties: vi.fn(), changed: vi.fn(),
}))
vi.mock('../../src/lib/supabase', () => ({
  appAuth: {
    onAuthStateChange(callback) {
      callback('SIGNED_IN', { user: mock.user })
      return { data: { subscription: { unsubscribe() {} } } }
    },
  },
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: mock.read }) }),
      update: mock.update,
    }),
  },
}))
vi.mock('../../src/services/roomAccess', () => ({ fetchAcademicUnits: mock.faculties }))

function Setup() {
  const { canPost, profile } = useAuth()
  const { dialogProps } = useAccountDialogs({ onProfileChanged: mock.changed })
  return <>
    {canPost && <p>投稿可能：{profile.nickname}</p>}
    {dialogProps.profileSetup?.open && <ProfileDialog {...dialogProps.profileSetup} />}
  </>
}

function login(profile) {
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
  fireEvent.click(await screen.findByRole('button', { name: '再試行' }))
  await screen.findByRole('option', { name: '理学部' })
  expect(screen.queryByLabelText('ニックネーム')).toBeNull()
  const save = screen.getByRole('button', { name: '保存して続ける' })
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
  expect(screen.getByText('投稿可能：既存の名前')).toBeTruthy()
})

it('does not prompt users who already selected a faculty', async () => {
  login({ id: mock.user.id, nickname: '設定済み', faculty_id: 'science' })
  expect(await screen.findByText('投稿可能：設定済み')).toBeTruthy()
  expect(mock.faculties).not.toHaveBeenCalled()
})
