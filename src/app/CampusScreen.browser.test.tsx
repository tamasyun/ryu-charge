import { sessionFixture } from '../../tests/support/session'
import CampusScreen from './CampusScreen'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { TileLayer } from 'leaflet'
import { afterEach, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import AppStartup from './startup/AppStartup'
import { DEMO_STORAGE_KEY } from '../data/demo/session'
import '../index.css'

const initialUrl = location.href
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  history.replaceState(null, '', initialUrl)
  sessionStorage.removeItem(DEMO_STORAGE_KEY)
})

function serveCampus(available = false) {
  vi.spyOn(TileLayer.prototype, 'getTileUrl').mockReturnValue('data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=')
  vi.spyOn(navigator.permissions, 'query').mockRejectedValue(new Error('unavailable'))
  const calls: Request[] = []
  const originalFetch = window.fetch.bind(window)
  vi.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    if (url.origin === location.origin) return originalFetch(request)
    calls.push(request)
    if (url.origin !== 'https://browser-test.invalid' || request.method !== 'GET') {
      throw new Error('Unexpected external request')
    }
    if (available && url.pathname.endsWith('/room_access_posts')) {
      const periods = Array.from({ length: 7 }, (_, i) => ({
        day: i + 1, available: true, start: 0, end: 1440, updatedAt: 1,
      }))
      return Response.json([{ id: 'all-week', room_id: 'r', periods }])
    }
    if (url.pathname.endsWith('/buildings')) {
      return Response.json([{ id: 'b', name: '本館', latitude: 26.25, longitude: 127.76,
        rooms: [{ id: 'r', name: '講義室', floor: 1, user_id: null, location_detail: '東側',
          outlets: available ? [{ id: 'o', ac_ports: 1, location_detail: '入口', user_id: null }] : [] }],
      }])
    }
    return Response.json([])
  })
  return calls
}

const click = (name: string) => page.getByRole('button', { name, exact: true }).click({ timeout: 4000 })

async function signInDemo() {
  const login = await screen.findByRole('dialog', { name: 'ログイン' })
  fireEvent.change(within(login).getByLabelText('大学のメールアドレス'), { target: { value: 'demo@example.com' } })
  const form = login.querySelector('form')
  if (!form) throw new Error('ログインフォームがありません')
  fireEvent.click(within(form).getByRole('button', { name: 'ログイン' }))
  const notice = await screen.findByRole('dialog', { name: 'デモアカウントのご案内' })
  fireEvent.click(within(notice).getByRole('button', { name: '閉じる' }))
}

it('resumes the selected review after demo sign-in, updates and deletes it locally, then discards the trial on logout', async () => {
  const calls = serveCampus()
  const url = new URL(location.href)
  url.searchParams.set('building', 'b')
  url.searchParams.set('room', 'r')
  history.replaceState(null, '', url)
  render(<AppStartup />)
  const reviews = await waitFor(() => {
    const section = document.querySelector<HTMLElement>('.room-reviews')
    if (!section) throw new Error('教室のレビュー欄を待機中')
    return within(section)
  }, { timeout: 5000 })
  fireEvent.click(await reviews.findByRole('button', { name: 'ログインして投稿' }))
  await signInDemo()
  await click('5つ星')
  await page.getByLabelText('コメント（任意）').fill('試用の感想')
  await click('投稿する')
  await screen.findByText('このタブに保存しました。')
  await screen.findByText('試用の感想', { selector: 'article p' })
  await click('レビューの操作')
  await page.getByRole('menuitem', { name: '編集' }).click()
  await page.getByLabelText('コメント（任意）').fill('編集後の感想')
  await click('保存する')
  await screen.findByText('編集後の感想', { selector: 'article p' })
  expect(screen.queryByText('試用の感想')).toBeNull()
  await click('レビューの操作')
  await page.getByRole('menuitem', { name: '削除' }).click()
  await click('削除する')
  await waitFor(() => expect(screen.queryByText('編集後の感想')).toBeNull())
  expect(sessionStorage.getItem(DEMO_STORAGE_KEY)).toBeTruthy()
  await click('ログアウト')
  await screen.findByRole('button', { name: 'ログイン' })
  expect(sessionStorage.getItem(DEMO_STORAGE_KEY)).toBeNull()
  expect(calls.length).toBeGreaterThan(0)
  expect(calls.every(req => req.method === 'GET' && new URL(req.url).origin === 'https://browser-test.invalid')).toBe(true)
}, 20000)

it('opens a room from search and restores search and URL state on history navigation', async () => {
  serveCampus()
  render(<AppStartup />)
  const search = await screen.findByRole<HTMLInputElement>('searchbox')
  fireEvent.change(search, { target: { value: '講義' } })
  await page.getByRole('button', { name: /^講義室/ }).click()
  expect(new URL(location.href).searchParams.get('room')).toBe('r')
  await click('検索結果に戻る')
  expect(new URL(location.href).searchParams.has('building')).toBe(false)
  expect(search.value).toBe('講義')
  history.back()
  await screen.findByRole('button', { name: '教室詳細を閉じる' })
  expect(new URL(location.href).searchParams.get('room')).toBe('r')
  history.forward()
  await waitFor(() => expect(screen.queryByRole('button', { name: '教室詳細を閉じる' })).toBeNull())
  await click('クリア')
  fireEvent.click(screen.getByTitle('本館'))
  expect(new URL(location.href).searchParams.get('building')).toBe('b')
  await click('詳細を閉じる')
  await click('一覧を閉じる')
  await click('一覧を開く')
  expect(screen.getByRole('searchbox')).toBe(search)
}, 20000)

it('resumes a room hours post and protects drafts until the user confirms navigation', async () => {
  const calls = serveCampus()
  const url = new URL(location.href)
  url.searchParams.set('building', 'b')
  url.searchParams.set('room', 'r')
  history.replaceState(null, '', url)
  render(<AppStartup />)
  const hours = await screen.findByRole('region', { name: '曜日別の利用状況' })
  fireEvent.click(await within(hours).findByRole('button', { name: 'ログインして投稿' }))
  await signInDemo()
  expect((await screen.findByLabelText<HTMLSelectElement>('追加するもの')).value).toBe('room-access')
  expect(screen.getByLabelText<HTMLSelectElement>('教室 *').value).toBe('r')
  const initialReads = calls.filter(req => req.url.includes('/buildings')).length
  window.dispatchEvent(new Event('focus'))
  await waitFor(() => expect(calls.filter(req => req.url.includes('/buildings')).length).toBeGreaterThan(initialReads))
  await click('月曜日の利用可能')
  await click('投稿を閉じる')
  await click('編集を続ける')
  expect(screen.getByLabelText('月曜日の利用可能').getAttribute('aria-pressed')).toBe('true')
  await click('投稿を閉じる')
  await click('破棄して移動')
  expect(screen.queryByLabelText('追加するもの')).toBeNull()
  await click('利用時間を投稿')
  expect((await screen.findByLabelText<HTMLSelectElement>('追加するもの')).value).toBe('room-access')
  fireEvent.change(screen.getByLabelText('追加するもの'), { target: { value: 'room' } })
  await screen.findByLabelText('教室名 *')
  await click('投稿を閉じる')
  await click('レビューを投稿')
  await screen.findByLabelText('コメント（任意）')
  await click('投稿を閉じる')
  await click('教室詳細を閉じる')
  expect(new URL(location.href).searchParams.has('room')).toBe(false)
  await click('＋ 追加')
  await screen.findByLabelText('追加するもの')
  await click('投稿を閉じる')
  await click('琉CHARGE 地図全体に戻る')
  expect(new URL(location.href).searchParams.has('building')).toBe(false)
  expect(calls.every(request => request.method === 'GET')).toBe(true)
}, 20000)

it.each([
  ['unknown', 'r', '指定された建物が見つかりません。'],
  ['b', 'absent', '指定された教室が見つかりません。'],
])('reports an invalid deep link for %s / %s and recovers from the overview', async (building, room, error) => {
  serveCampus()
  const url = new URL(location.href)
  url.searchParams.set('building', building)
  url.searchParams.set('room', room)
  history.replaceState(null, '', url)
  render(<AppStartup />)
  await screen.findByText(error)
  await click('琉CHARGE 地図全体に戻る')
  expect(screen.queryByText(error)).toBeNull()
  fireEvent.click(screen.getByLabelText('現在利用可能な教室のみ'))
  await screen.findByText('該当する教室はありません')
  await click('クリア')
  expect(screen.getByLabelText<HTMLInputElement>('現在利用可能な教室のみ').checked).toBe(false)
})

it('opens login and signup from the header and dismisses each without a request for a code', async () => {
  const calls = serveCampus()
  render(<AppStartup />)
  for (const name of ['ログイン', '新規登録']) {
    await click(name)
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('button', { name, pressed: true })).toBeTruthy()
    fireEvent.click(within(dialog).getByLabelText('閉じる'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  }
  expect(calls.every(req => req.method === 'GET')).toBe(true)
})

it('navigates the desktop columns and deselects a building by clicking the active marker', async () => {
  serveCampus()
  render(<AppStartup />)
  const directory = await screen.findByRole('complementary')
  fireEvent.click(await within(directory).findByRole('button', { name: '本館' }))
  await page.getByRole('button', { name: /^講義室/ }).click()
  expect(new URL(location.href).searchParams.get('room')).toBe('r')
  await click('建物一覧に戻る')
  expect(new URL(location.href).searchParams.get('building')).toBe('b')
  expect(new URL(location.href).searchParams.has('room')).toBe(false)
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '本館' } })
  await click('← 検索結果に戻る')
  expect(new URL(location.href).searchParams.has('building')).toBe(false)
  fireEvent.click(screen.getByTitle('本館'))
  const marker = await waitFor(() => {
    const element = document.querySelector('.building-marker-selected')
    if (!element) throw new Error('建物選択を待機中')
    return element
  })
  fireEvent.click(marker)
  await waitFor(() => expect(new URL(location.href).searchParams.has('building')).toBe(false))
})

it('saves hours and adds a room in demo mode without writing to the public API', async () => {
  const calls = serveCampus()
  const url = new URL(location.href)
  url.searchParams.set('building', 'b')
  url.searchParams.set('room', 'r')
  history.replaceState(null, '', url)
  render(<AppStartup />)
  const hours = await screen.findByRole('region', { name: '曜日別の利用状況' })
  fireEvent.click(await within(hours).findByRole('button', { name: 'ログインして投稿' }))
  await signInDemo()
  await click('月曜日の利用可能')
  await click('投稿する')
  await waitFor(() => expect(screen.queryByLabelText('追加するもの')).toBeNull())
  expect(new URL(location.href).searchParams.get('room')).toBe('r')
  await click('レビューを投稿')
  await click('← 教室に戻る')
  expect(screen.queryByLabelText('コメント（任意）')).toBeNull()
  await click('教室詳細を閉じる')
  await click('＋ 追加')
  fireEvent.change(await screen.findByLabelText('追加するもの'), { target: { value: 'room' } })
  fireEvent.change(await screen.findByLabelText('教室名 *'), { target: { value: '実験室A' } })
  await click('追加する')
  await screen.findByRole('button', { name: /実験室A/ })
  expect(calls.every(request => request.method === 'GET')).toBe(true)
}, 20000)

it.each(['利用時間を投稿', 'レビューを投稿', '追加できません'])('rejects %s for a signed-in non-university account', async name => {
  const calls = serveCampus()
  const { wrapper, session } = sessionFixture('external', 'idle', false)
  const url = new URL(location.href)
  url.searchParams.set('building', 'b')
  url.searchParams.set('room', 'r')
  history.replaceState(null, '', url)
  render(<CampusScreen />, { wrapper })
  await click(name)
  await screen.findByText('大学メール以外のアカウントでは投稿できません。ログアウトしてください。')
  expect(session.reloadProfile).not.toHaveBeenCalled()
  expect(screen.queryByLabelText('追加するもの')).toBeNull()
  expect(calls.every(request => request.method === 'GET')).toBe(true)
})

it.each(['loading', 'error'] as const)('prevents posting while the student profile is %s', async status => {
  serveCampus()
  const { wrapper, session } = sessionFixture('student', status)
  const url = new URL(location.href)
  url.searchParams.set('building', 'b')
  history.replaceState(null, '', url)
  render(<CampusScreen />, { wrapper })
  const button = await screen.findByRole<HTMLButtonElement>('button', { name: status === 'loading' ? '確認中...' : '＋ 追加' })
  expect(button.disabled).toBe(status === 'loading')
  fireEvent.click(button)
  expect(session.reloadProfile).toHaveBeenCalledTimes(status === 'error' ? 1 : 0)
  expect(screen.queryByLabelText('追加するもの')).toBeNull()
})

it('requires profile setup before a new university account can add a room', async () => {
  const calls = serveCampus()
  const { wrapper } = sessionFixture('student', 'missing')
  const url = new URL(location.href)
  url.searchParams.set('building', 'b')
  history.replaceState(null, '', url)
  render(<CampusScreen />, { wrapper })
  await screen.findByRole('dialog', { name: 'プロフィールを設定' })
  expect(screen.queryByLabelText('追加するもの')).toBeNull()
  expect(calls.every(request => request.method === 'GET')).toBe(true)
})

it('retains the matching building marker while filtering for currently available rooms', async () => {
  serveCampus(true)
  render(<AppStartup />)
  fireEvent.click(await screen.findByLabelText('現在利用可能な教室のみ'))
  await screen.findByRole('button', { name: /^講義室/ })
  fireEvent.click(await screen.findByTitle('本館'))
  await waitFor(() => expect(new URL(location.href).searchParams.get('building')).toBe('b'))
})

it('reports an unmatched search and restores an unfiltered list after toggling availability twice', async () => {
  serveCampus()
  render(<AppStartup />)
  const search = await screen.findByLabelText('建物名・教室名で検索')
  fireEvent.change(search, { target: { value: '存在しない教室' } })
  await screen.findByText('該当する建物・教室はありません')
  await click('クリア')
  const filter = screen.getByLabelText('現在利用可能な教室のみ')
  fireEvent.click(filter)
  await screen.findByText('該当する教室はありません')
  fireEvent.click(filter)
  expect(screen.queryByText('該当する教室はありません')).toBeNull()
  expect(screen.getByTitle('本館')).toBeTruthy()
})

it('blocks repeat logout while the session is being revoked and surfaces a rejected sign-out', async () => {
  serveCampus()
  const { wrapper, session } = sessionFixture()
  const pending = Promise.withResolvers<{ error: Error }>()
  session.signOut.mockReturnValueOnce(pending.promise)
  render(<CampusScreen />, { wrapper })
  await click('ログアウト')
  const waiting = await screen.findByRole<HTMLButtonElement>('button', { name: '処理中...' })
  expect(waiting.disabled).toBe(true)
  fireEvent.click(waiting)
  expect(session.signOut).toHaveBeenCalledOnce()
  pending.resolve({ error: new Error('ログアウトを再試行してください') })
  await screen.findByText('ログアウトを再試行してください')
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'ログアウト' }).disabled).toBe(false)
})

it('collapses the mobile list and clears the building link when closing details', async () => {
  await page.viewport(390, 844)
  try {
    serveCampus()
    render(<AppStartup />)
    fireEvent.click(await screen.findByTitle('本館'))
    await waitFor(() => expect(new URL(location.href).searchParams.get('building')).toBe('b'))
    await click('詳細を閉じる')
    await waitFor(() => expect(new URL(location.href).searchParams.has('building')).toBe(false))
    await waitFor(() => expect(document.querySelector('.map-layout')?.classList.contains('sheet-collapsed')).toBe(true))
  } finally {
    cleanup()
    await page.viewport(1280, 850)
  }
})

it('returns to the same search results from a room in the single column layout', async () => {
  await page.viewport(990, 800)
  try {
    serveCampus()
    render(<AppStartup />)
    const search = await screen.findByRole('searchbox')
    fireEvent.change(search, { target: { value: '講義室' } })
    await page.getByRole('button', { name: /講義室/ }).click()
    await screen.findByRole('heading', { name: /講義室/ })
    await click('← 検索結果に戻る')
    expect(screen.getByRole<HTMLInputElement>('searchbox').value).toBe('講義室')
    expect(new URL(location.href).searchParams.has('room')).toBe(false)
    expect(new URL(location.href).searchParams.has('building')).toBe(false)
  } finally {
    await page.viewport(1280, 850)
  }
})
