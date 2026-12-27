import { required } from '../support/required.mts'
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { createServer } from 'vite'
import { chromium, expect, webkit } from '@playwright/test'

let server: import('vite').ViteDevServer
let baseURL: string
before(async () => {
  server = await createServer({ cacheDir: 'node_modules/.vite-demo-tests', optimizeDeps: {
    noDiscovery: true, include: ['react', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime', '@base-ui/react/dialog', '@base-ui/react/alert-dialog', '@base-ui/react/drawer', '@base-ui/react/menu', '@base-ui/react/slider', 'leaflet', 'react-leaflet', '@supabase/supabase-js', '@tanstack/react-query', '@marsidev/react-turnstile'],
  }, server: { host: '127.0.0.1', port: 0, watch: null }, logLevel: 'error' })
  await server.listen()
  const address = server.httpServer?.address()
  assert.ok(address && typeof address !== 'string')
  baseURL = `http://localhost:${address.port}`
})
after(async () => { await server?.close() })

async function setup(browser: import('@playwright/test').Browser, viewport: { width: number; height: number },
  outlets: { id: string; location_detail: string; ac_ports: number | null }[] = []) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  page.setDefaultTimeout(12000)
  const writes: string[][] = []
  const reads: { path: string; anonymous: boolean }[] = []
  const notices: (string | null)[] = []
  const errors: string[] = []
  const buildings: {id: string; name: string; latitude: number; longitude: number; rooms: {id: string; name: string; floor?: number; location_detail?: string; outlets: typeof outlets; user_id?: null}[]}[] = [{ id: 'b1', name: 'テスト棟', latitude: 26.248, longitude: 127.766,
    rooms: [{ id: 'r1', name: '公開教室', floor: 1, location_detail: '公開の場所', outlets, user_id: null }] }]
  page.on('pageerror', error => errors.push(error.message))
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url())
    if (url.origin === new URL(baseURL).origin) return route.continue()
    // タイル・CAPTCHA等の外部通信はテスト中に使わない。
    if (!/\/(rest|auth|storage|functions)\/v1\//.test(url.pathname)) return route.abort()
    if (request.method() !== 'GET') { writes.push([request.method(), url.pathname]); return route.abort() }
    reads.push({ path: url.pathname, anonymous: request.headers().authorization === `Bearer ${request.headers().apikey}` })
    let data: unknown[] = []
    if (url.pathname.endsWith('/rpc/review_like_counts') && url.searchParams.get('p_room_id') === 'r1') {
      data = [{ review_id: 'public-review', like_count: 2, liked: false }]
    }
    if (url.pathname.endsWith('/buildings')) data = buildings
    if (url.pathname.endsWith('/academic_units')) {
      data = [
        { id: 'engineering', name: '工学部', parent_id: null },
        { id: 'engineering-department', name: '工学科', parent_id: 'engineering' },
        { id: 'mechanical', name: '機械工学コース', parent_id: 'engineering-department' },
        { id: 'computer-science', name: '知能情報コース', parent_id: 'engineering-department' },
        { id: 'science', name: '理学部', parent_id: null },
        { id: 'humanities', name: '人文社会学部', parent_id: null },
        { id: 'law-politics', name: '国際法政学科', parent_id: 'humanities' },
        { id: 'law', name: '法学プログラム', parent_id: 'law-politics' },
        { id: 'advanced-legal-practice', name: '特修法曹コース', parent_id: 'law' },
      ]
    }
    if (url.pathname.endsWith('/room_reviews') && !!url.searchParams.get('select')?.includes('comment') && url.searchParams.get('room_id') === 'eq.r1') {
      data = [{ id: 'public-review', rating: 3, comment: '公開レビュー', user_id: null, created_at: '2026-11-01T00:00:00Z' }]
    }
    await route.fulfill({ json: data })
  })
  await page.goto(baseURL)
  notices.push(await signInDemo(page))
  await page.getByRole('button', { name: 'デモアカウントのアカウント設定' }).waitFor().catch(async error => {
    throw new Error(JSON.stringify({ body: await page.locator('body').innerText(), errors, notices, writes }), { cause: error })
  })
  return { context, page, writes, reads, notices, errors, buildings }
}

async function signInDemo(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: 'ログイン', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'ログイン', exact: true })
  const email = dialog.getByLabel('大学のメールアドレス')
  await expect(email).toHaveValue('')
  await email.fill('demo@example.com')
  await expect(dialog.getByRole('button', { name: 'パスキーでログイン' })).toHaveCount(0)
  await dialog.locator('form').getByRole('button', { name: 'ログイン', exact: true }).click()
  return dismissDemoNotice(page)
}

async function dismissDemoNotice(page: import('@playwright/test').Page) {
  const dialog = page.getByRole('dialog', { name: 'デモアカウントのご案内' })
  const message = await dialog.locator('.post-dialog-message').textContent()
  await dialog.getByRole('button', { name: '閉じる', exact: true }).click()
  return message
}

async function checkReviewSort(reviews: import('@playwright/test').Locator, newest: string) {
  const sort = reviews.getByRole('combobox', { name: 'レビューの並び順' })
  const first = reviews.locator('.review-item').first()
  await expect(sort).toHaveValue('likes')
  await expect(first).toContainText('公開レビュー')
  await sort.selectOption({ label: '新着順' })
  await expect(first).toContainText(newest)
  await sort.selectOption({ label: 'いいね順' })
  await expect(first).toContainText('公開レビュー')
}

async function choosePostAction(page: import('@playwright/test').Page, triggerName: string, action: string) {
  await page.getByRole('button', { name: triggerName, exact: true }).click()
  await page.getByRole('menu').getByRole('menuitem', { name: action, exact: true }).click()
  if (action === '削除') {
    await page.getByRole('alertdialog').getByRole('button', { name: '削除する', exact: true }).click()
  }
}

for (const [engine, width] of [[webkit, 393], [chromium, 1280]] as const) {
  test(`${engine.name()}: weekly room access supports several reports and intervals`, async () => {
    const browser = await engine.launch()
    try {
      const { page, writes, errors } = await setup(browser, { width, height: 852 }, [
        { id: 'outlet', location_detail: '窓側', ac_ports: null },
      ])
      await page.clock.setFixedTime(new Date('2026-12-23T10:30:00+09:00'))
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
      const available = page.locator('.building-marker-available')
      await page.getByRole('button', { name: 'テスト棟', exact: true }).last().click()
      await page.getByRole('button', { name: '＋ 追加', exact: true }).click()
      await page.getByLabel('追加するもの').selectOption('room-access')
      await expect(page.locator('input[name="academic_unit_id"]')).toHaveCount(0)
      const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true })
      await button('月曜日の利用可能').click()
      await button('月曜日の利用可能時間帯を追加').click()
      await expect(page.getByRole('slider')).toHaveCount(2)
      await button('月曜日の利用不可').click()
      await button('投稿する').click()
      const section = page.getByRole('region', { name: '曜日別の利用状況' })
      const week = section.getByRole('group', { name: '曜日別の利用時間' })
      await expect(week).toBeVisible()
      await expect(week.locator('.hours-timeline')).toHaveCount(1)
      await expect(week.locator('strong[aria-current="date"]')).toHaveText('水曜日')
      await expect(week.getByText(/現在 [0-9]/)).toHaveCount(0)
      const today = week.locator('strong[aria-current="date"]')
      await expect(today).toHaveCSS('color', 'rgb(17, 24, 39)')
      const toggle = section.getByRole('button', { name: '曜日別の利用状況', exact: true })
      const note = section.getByText('時間が重なる部分は最新の情報を表示しています。')
      await expect(note).toHaveCount(0)
      await expect(section.locator('summary')).toHaveCount(0)
      await expect(section.getByText('利用時間を投稿')).toBeVisible()
      await expect(toggle).toHaveAttribute('aria-expanded', 'false')
      await expect(week.locator('.hours-chevron')).toBeVisible()
      await week.evaluate(async node => {
        const panel = node.closest('.detail-panel')
        if (!panel) throw new Error('Missing panel')
        await Promise.all(panel.getAnimations({ subtree: true }).filter(a => a.effect?.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => {})))
      })
      const bar = required(await week.locator('.hours-track').boundingBox())
      const weekday = required(await today.boundingBox())
      const middle = (box: { y: number; height: number }) => box.y + box.height / 2
      assert.ok(Math.abs(middle(weekday) - middle(bar)) < 1)
      const arrow = week.locator('.hours-chevron')
      assert.ok(Math.abs(middle(required(await arrow.boundingBox())) - middle(bar)) < 1)
      await page.mouse.click(bar.x + bar.width / 2, bar.y + bar.height / 2)
      await expect(toggle).toHaveAttribute('aria-expanded', 'true')
      await expect(note).toBeVisible()
      assert.ok(Math.abs(middle(required(await arrow.boundingBox())) - middle(required(await week.locator('.hours-legend').boundingBox()))) < 1)
      await expect(week.locator('.hours-timeline')).toHaveCount(7)
      await expect(week.locator('.hours-timeline strong')).toHaveText([
        '月曜日', '火曜日', '水曜日', '木曜日', '金曜日', '土曜日', '日曜日',
      ])
      await expect(week.locator('.hours-now')).toHaveCount(1)
      const monday = week.locator('.hours-timeline').filter({ hasText: '月曜日' })
      await expect(monday.locator('.hours-boundary')).toHaveText(['0:00', '0:15', '9:00', '12:00', '13:00', '17:00', '24:00'])
      const labels = await monday.locator('.hours-boundary > span').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()))
      for (const [index, a] of labels.entries()) {
        for (const b of labels.slice(index + 1)) {
          assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top)
        }
      }
      await toggle.press('Enter')
      await expect(toggle).toHaveAttribute('aria-expanded', 'false')
      await expect(note).toHaveCount(0)
      await toggle.click()
      await section.getByText('投稿一覧（1件）').click()
      await expect(section.getByText('月曜 利用可能 9:00–17:00')).toBeVisible()
      await expect(section.getByText('月曜 利用不可 12:00–13:00')).toBeVisible()
      await expect(section.getByText('月曜 利用可能 0:00–0:15')).toBeVisible()
      await button('利用時間を投稿').click()
      await expect(page.getByLabel('追加するもの')).toHaveValue('room-access')
      await expect(page.getByLabel('教室 *', { exact: true })).toHaveValue('r1')
      await button('火曜日の利用可能').click()
      await button('投稿する').click()
      if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click()
      await expect(section.getByText('投稿一覧（2件）')).toBeVisible()
      const summary = section.locator('summary')
      if (!await summary.locator('..').evaluate(el => el instanceof HTMLDetailsElement && el.open)) await summary.click()
      await choosePostAction(page, '利用時間（2件目）の操作', '編集')
      await button('火曜日の選択中の利用可能時間帯を削除').click()
      await button('水曜日の利用可能').click()
      await button('保存する').click()
      if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click()
      await expect(section.getByText('投稿一覧（2件）')).toBeVisible()
      if (!await summary.locator('..').evaluate(el => el instanceof HTMLDetailsElement && el.open)) await summary.click()
      await expect(section.getByText('水曜 利用可能 9:00–17:00')).toBeVisible()
      await expect(available).toHaveCount(1)
      await expect(today).toHaveCSS('color', 'rgb(0, 101, 207)')
      await expect(week.locator('.hours-timeline').filter({ hasText: '水曜日' }).locator('.hours-boundary')).toHaveText(['0:00', '9:00', '17:00', '24:00'])
      const marker = await week.locator('.hours-now').evaluate(node => {
        if (!node.parentElement) throw new Error('Missing rail')
        const rail = node.parentElement.getBoundingClientRect()
        const line = node.getBoundingClientRect()
        return (line.x + line.width / 2 - rail.x) / rail.width
      })
      assert.ok(Math.abs(marker - 630 / 1440) < 0.005)
      await choosePostAction(page, '利用時間（2件目）の操作', '削除')
      await expect(section.getByText('投稿一覧（1件）')).toBeVisible()
      await expect(available).toHaveCount(0)
      await page.clock.setFixedTime(new Date('2026-12-28T12:30:00+09:00'))
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
      await expect(today).toHaveCSS('color', 'rgb(188, 54, 54)')
      await page.clock.setFixedTime(new Date('2026-12-31T00:00:00+09:00'))
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
      await expect(week.locator('strong[aria-current="date"]')).toHaveText('木曜日')
      await expect(today).toHaveCSS('color', 'rgb(17, 24, 39)')
      assert.deepEqual(writes, [])
      assert.deepEqual(errors, [])
    } finally {
      await browser.close()
    }
  })
}

test('a demo review stays in its tab across reload and is cleared on logout', async () => {
  const browser = await chromium.launch()
  try {
    const { page, context, writes } = await setup(browser, { width: 1280, height: 850 })
    await page.getByRole('button', { name: 'テスト棟', exact: true }).last().click()
    await page.getByRole('button', { name: /^公開教室/ }).click()
    await page.getByText('公開レビュー', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'レビューを投稿', exact: true }).click()
    await page.getByRole('button', { name: '5つ星' }).click()
    await page.getByLabel('コメント（任意）').fill('同じタブの試用レビュー')
    const refresh = Promise.withResolvers<void>()
    await page.route(url => url.pathname.endsWith('/rest/v1/room_reviews') && !!url.searchParams.get('select')?.includes('comment'), async route => {
      await refresh.promise
      await route.fallback()
    })
    const trial = page.getByText('同じタブの試用レビュー', { exact: true })
    try {
      await page.getByRole('button', { name: '投稿する', exact: true }).click()
      await expect(page.getByText('このタブに保存しました。', { exact: true })).toBeVisible()
      await expect(trial).toBeVisible()
    } finally {
      refresh.resolve()
    }
    const like = page.getByRole('button', { name: /いいね/ })
    await like.click()
    await expect(like).toHaveAttribute('aria-pressed', 'true')
    await page.reload()
    await expect(trial).toBeVisible()
    await expect(like).toContainText('いいね 3')

    const other = await context.newPage()
    await other.goto(page.url())
    await expect(other.locator('.room-reviews').getByRole('button', { name: 'ログインして投稿', exact: true })).toBeVisible()
    await expect(other.getByText('公開レビュー', { exact: true })).toBeVisible()
    await expect(other.getByText('同じタブの試用レビュー', { exact: true })).toHaveCount(0)
    await expect(other.locator('.review-like')).toContainText('いいね 2')
    await expect(other.getByRole('button', { name: /いいね/ })).toHaveCount(0)
    await signInDemo(other)
    await expect(other.getByText('同じタブの試用レビュー', { exact: true })).toHaveCount(0)
    await expect(trial).toBeVisible()

    await page.getByRole('button', { name: 'ログアウト', exact: true }).click()
    await expect(page.getByText('公開レビュー', { exact: true })).toBeVisible()
    await expect(trial).toHaveCount(0)
    assert.equal(await page.evaluate(() => sessionStorage.getItem('ryu-charge:demo-tab:v1')), null)
    await signInDemo(page)
    await expect(page.getByRole('button', { name: 'レビューを投稿', exact: true })).toBeEnabled()
    await expect(trial).toHaveCount(0)
    await expect(like).toContainText('いいね 2')
    assert.deepEqual(writes, [])
    await context.close()
  } finally { await browser.close() }
})

for (const [label, browserType, viewport] of [
  ['Chrome desktop', chromium, { width: 1280, height: 850 }],
  ['WebKit mobile', webkit, { width: 393, height: 852 }],
] as const) {
  test(`${label}: building details let demo users edit and delete their own room and outlet posts`, async () => {
    const browser = await browserType.launch()
    try {
      const { page, writes } = await setup(browser, viewport)
      await page.getByRole('button', { name: 'テスト棟', exact: true }).last().click()
      await page.getByRole('button', { name: '＋ 追加', exact: true }).click()
      await page.getByLabel('追加するもの').selectOption('room')
      await page.getByRole('textbox', { name: '教室名 *', exact: true }).fill('自分の教室')
      await page.getByRole('button', { name: '追加する', exact: true }).click()
      await page.getByRole('button', { name: /^自分の教室/ }).click()
      await page.getByText('編集・削除期限', { exact: false }).waitFor()
      await page.getByRole('button', { name: 'レビューを投稿' }).click()
      const roomActions = page.getByRole('button', { name: '教室の操作' })
      await expect(roomActions).toHaveCount(0)
      await page.getByRole('button', { name: '← 教室に戻る' }).click()
      const menu = page.getByRole('menu')
      await expect(menu).toHaveCount(0)
      await roomActions.press('ArrowDown')
      await expect(menu.getByRole('menuitem', { name: '編集' })).toBeFocused()
      await expect(menu.getByRole('menuitem', { name: '削除' })).toBeInViewport()
      await page.keyboard.press('Escape')
      await expect(menu).toHaveCount(0)
      await expect(roomActions).toBeFocused()
      await roomActions.click()
      await expect(menu).toBeVisible()
      await page.getByRole('heading', { name: /^自分の教室/ }).click()
      await expect(menu).toHaveCount(0)
      await choosePostAction(page, '教室の操作', '編集')
      assert.equal(await page.getByRole('textbox', { name: '教室名 *', exact: true }).inputValue(), '自分の教室')
      await page.getByRole('textbox', { name: '教室名 *', exact: true }).fill('編集した教室')
      await page.getByRole('button', { name: '保存する', exact: true }).click()
      await page.getByRole('heading', { name: /^編集した教室/ }).waitFor()

      await page.getByRole('button', { name: '＋ 追加', exact: true }).click()
      await page.getByLabel('追加するもの').selectOption('outlet')
      await page.getByLabel('教室 *', { exact: true }).selectOption({ label: '編集した教室' })
      await page.getByLabel('コンセントの位置').fill('自分のコンセント')
      await page.getByRole('button', { name: '追加する', exact: true }).click()
      await page.getByRole('heading', { name: /^編集した教室/ }).waitFor()
      await roomActions.click()
      await page.getByRole('menu').getByRole('menuitem', { name: '削除', exact: true }).click()
      const confirmation = page.getByRole('alertdialog', { name: 'この教室を削除しますか？' })
      await expect(confirmation.getByRole('button', { name: 'キャンセル' })).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(confirmation).toHaveCount(0)
      await page.getByRole('heading', { name: /^編集した教室/ }).waitFor()
      await choosePostAction(page, '教室の操作', '削除')
      await page.getByRole('alert').filter({ hasText: '登録されている教室は削除できません' }).waitFor()
      await choosePostAction(page, 'コンセント「自分のコンセント」の操作', '編集')
      assert.equal(await page.getByLabel('コンセントの位置').inputValue(), '自分のコンセント')
      await page.getByLabel('コンセントの位置').fill('編集したコンセント')
      await page.getByLabel('AC差込口数').fill('0')
      await page.getByRole('button', { name: '保存する', exact: true }).click()
      await page.getByText('編集したコンセント', { exact: true }).waitFor()
      await page.getByText('AC 0口', { exact: true }).waitFor()
      await choosePostAction(page, 'コンセント「編集したコンセント」の操作', '削除')
      await page.getByText('コンセントは未登録です。', { exact: true }).waitFor()
      await choosePostAction(page, '教室の操作', '削除')
      await page.getByRole('button', { name: /^公開教室/ }).click()
      await page.getByText('公開レビュー', { exact: true }).waitFor()
      await expect(roomActions).toHaveCount(0)

      await page.evaluate(() => {
        const key = 'ryu-charge:demo-tab:v1'
        const data = JSON.parse(sessionStorage.getItem(key) ?? '')
        data.rooms.push({ id: 'expired', building_id: 'b1', name: '期限切れ教室',
          user_id: data.userId, created_at: '2020-01-01T00:00:00Z' })
        sessionStorage.setItem(key, JSON.stringify(data))
        window.dispatchEvent(new Event('focus'))
      })
      await page.getByRole('button', { name: viewport.width >= 1100 ? '建物一覧に戻る' : '← 教室一覧に戻る' }).click()
      await page.getByRole('button', { name: /^期限切れ教室/ }).click()
      await page.getByText('教室の編集・削除期限は終了しました。').waitFor()
      await expect(roomActions).toHaveCount(0)
      assert.deepEqual(writes, [])
    } finally {
      await browser.close()
    }
  })
}

test('shared desktop app: local posting, fresh public data, photos, nickname and logout reset', async () => {
  const browser = await chromium.launch()
  try {
    const f = await setup(browser, { width: 1280, height: 850 })
    const { page } = f
    assert.equal(f.notices.length, 1)
    assert.match(required(f.notices[0]), /このタブだけ/)
    assert.equal(await page.getByText(/デモ用画面|保存されません/).count(), 0)
    await page.getByRole('button', { name: 'テスト棟', exact: true }).last().click()
    await page.getByRole('button', { name: '＋ 追加', exact: true }).click()
    await page.getByLabel('追加するもの').selectOption('room')
    await page.getByRole('textbox', { name: '教室名 *', exact: true }).fill('ローカル教室')
    await page.getByRole('button', { name: '追加する', exact: true }).click()
    await page.getByRole('button', { name: /ローカル教室/ }).waitFor()
    await page.getByRole('button', { name: '＋ 追加', exact: true }).click()
    await page.getByLabel('追加するもの').selectOption('outlet')
    await page.getByLabel('教室 *', { exact: true }).selectOption('r1')
    await page.getByLabel('コンセントの位置').fill('試用のコンセント')
    await page.getByLabel('AC差込口数').fill('2')
    await page.getByRole('button', { name: '追加する', exact: true }).click()
    await page.getByRole('button', { name: /公開教室/ }).click()
    await page.getByText('試用のコンセント', { exact: true }).waitFor()

    const roomDetails = page.locator('.room-detail-view')
    await roomDetails.getByRole('heading', { name: 'レビュー', exact: true }).waitFor()
    await roomDetails.getByText('公開レビュー', { exact: true }).waitFor()
    assert.equal(await roomDetails.locator('.room-detail + .room-reviews').count(), 1)
    const like = roomDetails.getByRole('button', { name: /いいね/ })
    await expect(like).toContainText('いいね 2')
    await like.click()
    await expect(like).toHaveAttribute('aria-pressed', 'true')
    await expect(like).toContainText('いいね 3')
    await like.click()
    await expect(like).toHaveAttribute('aria-pressed', 'false')
    await expect(like).toContainText('いいね 2')
    await expect(page.getByRole('button', { name: 'レビューの操作' })).toHaveCount(0)
    await page.getByRole('button', { name: 'レビューを投稿', exact: true }).click()
    await page.getByRole('heading', { name: '公開教室のレビューを投稿' }).waitFor()
    await expect(page.locator('.room-column:not([inert]) .room-detail-view')).toBeVisible()
    await expect(page.locator('.editor-column .review-form')).toBeVisible()
    assert.equal(await page.getByRole('button', { name: '＋ 追加', exact: true }).count(), 0)
    await page.getByRole('button', { name: '投稿を閉じる' }).click()
    await expect(page.locator('.editor-column')).toHaveCount(0)
    await roomDetails.getByRole('button', { name: 'レビューを投稿', exact: true }).click()
    await page.keyboard.press('Escape')
    await expect(page.locator('.editor-column')).toHaveCount(0)
    await roomDetails.getByRole('button', { name: 'レビューを投稿', exact: true }).click()
    await page.getByRole('button', { name: '5つ星' }).click()
    await page.getByLabel('コメント（任意）').fill('ブラウザだけのレビュー')
    const photo = await readFile(new URL('../fixtures/oriented.png', import.meta.url))
    await page.getByLabel('写真（任意）').setInputFiles({ name: 'test.png', mimeType: 'image/png', buffer: photo })
    await page.getByAltText('プレビュー').waitFor()
    await page.getByRole('button', { name: '投稿する', exact: true }).click()
    await roomDetails.getByText('ブラウザだけのレビュー', { exact: true }).waitFor()
    await expect(roomDetails.getByText('このタブに保存しました。', { exact: true })).toBeVisible()
    assert.equal(await roomDetails.getByText('試用のコンセント', { exact: true }).count(), 1)
    const mine = roomDetails.locator('.review-item').filter({ hasText: 'ブラウザだけのレビュー' })
    await checkReviewSort(roomDetails, 'ブラウザだけのレビュー')
    const originalDate = await mine.locator('time').getAttribute('datetime')
    await expect(mine.getByRole('button', { name: /いいね/ })).toHaveCount(0)
    await choosePostAction(page, 'レビューの操作', '編集')
    await page.getByRole('heading', { name: '公開教室のレビューを編集' }).waitFor()
    await expect(page.locator('.room-column:not([inert]) .room-detail-view')).toBeVisible()
    await expect(page.locator('.editor-column .review-form')).toBeVisible()
    assert.equal(await page.getByRole('button', { name: '5つ星' }).getAttribute('aria-pressed'), 'true')
    assert.equal(await page.getByLabel('コメント（任意）').inputValue(), 'ブラウザだけのレビュー')
    await page.getByAltText('投稿済みのレビュー写真').waitFor()
    await page.getByRole('button', { name: '2つ星' }).click()
    await page.getByLabel('コメント（任意）').fill('編集したレビュー')
    await page.getByRole('button', { name: '保存する', exact: true }).click()
    const edited = roomDetails.locator('.review-item').filter({ hasText: '編集したレビュー' })
    await edited.waitFor()
    assert.equal(await mine.count(), 0)
    assert.equal(await edited.locator('time').getAttribute('datetime'), originalDate)
    assert.equal(await edited.locator('[aria-label="2つ星"]').count(), 1)
    await edited.getByRole('button', { name: 'レビュー写真を全画面表示' }).waitFor()
    await roomDetails.getByText('2.5 / 5（2件）', { exact: true }).waitFor()
    await expect(edited.locator('.review-stars svg')).toHaveCount(5)
    await expect(edited.locator('.review-stars svg[fill="currentColor"]')).toHaveCount(2)
    await choosePostAction(page, 'レビューの操作', '削除')
    await edited.waitFor({ state: 'detached' })
    await roomDetails.getByText('公開レビュー', { exact: true }).waitFor()
    assert.equal(await roomDetails.getByRole('button', { name: 'レビューを投稿', exact: true }).isEnabled(), true)
    await page.getByLabel('公開教室に写真を追加', { exact: true }).setInputFiles({ name: 'test.png', mimeType: 'image/png', buffer: photo })
    await page.getByRole('button', { name: '公開教室のコンセント・教室の写真を全画面表示' }).waitFor()

    f.buildings[0].rooms.push({ id: 'latest', name: '新たな公開教室', floor: 2, outlets: [] })
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await page.getByRole('button', { name: '建物一覧に戻る' }).click()
    await page.getByRole('button', { name: /新たな公開教室/ }).waitFor()
    await page.getByRole('button', { name: /ローカル教室/ }).click()
    await roomDetails.getByText('まだレビューはありません。', { exact: true }).waitFor()
    await page.reload()
    await page.getByRole('button', { name: 'デモアカウントのアカウント設定' }).waitFor()
    await page.getByRole('button', { name: '建物一覧に戻る' }).click()
    await page.getByRole('button', { name: /ローカル教室/ }).waitFor()
    await page.getByRole('button', { name: /^公開教室/ }).click()
    await page.getByRole('button', { name: '公開教室のコンセント・教室の写真を全画面表示' }).waitFor()

    await page.getByRole('button', { name: 'デモアカウントのアカウント設定' }).click()
    await expect(page.getByRole('button', { name: 'パスキー管理', exact: true })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'アカウント削除', exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: '所属学部の変更' }).click()
    await page.getByLabel('所属学部', { exact: true }).selectOption('engineering')
    await page.getByRole('button', { name: '所属学部を保存' }).click()
    await page.getByText('所属学部を保存しました。').waitFor()
    await page.getByRole('button', { name: 'アカウント設定に戻る' }).click()
    await page.getByRole('button', { name: 'ユーザー名変更', exact: true }).click()
    await page.getByLabel('ニックネーム', { exact: true }).fill('試用ユーザー')
    await page.getByRole('button', { name: 'ユーザー名を保存', exact: true }).click()
    await page.getByText('ユーザー名を保存しました。', { exact: true }).waitFor()
    await page.getByRole('button', { name: '閉じる', exact: true }).click()
    await page.getByRole('button', { name: '試用ユーザーのアカウント設定' }).waitFor()
    await expect(page.getByText('追加：試用ユーザー（工学部）', { exact: true })).toBeVisible()

    await page.getByRole('button', { name: 'ログアウト', exact: true }).click()
    await page.getByRole('button', { name: '建物一覧に戻る' }).click()
    await page.getByRole('button', { name: /新たな公開教室/ }).waitFor()
    await expect(page.getByRole('button', { name: /ローカル教室/ })).toHaveCount(0)
    await page.getByRole('button', { name: /^公開教室/ }).click()
    await expect(page.getByText('試用のコンセント', { exact: true })).toHaveCount(0)
    await expect(page.locator('img[src^="data:"]')).toHaveCount(0)
    assert.equal(await page.evaluate(() => sessionStorage.getItem('ryu-charge:demo-tab:v1')), null)
    assert.deepEqual(f.writes, [])
    assert.deepEqual(f.errors, [])
    assert.ok(f.reads.length > 0)
    assert.ok(f.reads.every(read => read.anonymous))
    await f.context.close()
  } finally { await browser.close() }
})

test('mobile WebKit uses the same map and account screens and keeps trials in the browser', async () => {
  const browser = await webkit.launch()
  try {
    const f = await setup(browser, { width: 393, height: 852 })
    const { page } = f
    f.buildings[0].rooms[0].outlets = Array.from({ length: 12 }, (_, index) => ({
      id: `outlet-${index}`, location_detail: `コンセント ${index + 1}`, ac_ports: 2,
    }))
    await page.getByRole('button', { name: 'ログアウト', exact: true }).click()
    await page.getByRole('button', { name: 'テスト棟', exact: true }).last().click()
    await page.getByRole('button', { name: /^公開教室/ }).click()
    const reviews = page.locator('.room-detail-view .room-reviews')
    await reviews.getByText('公開レビュー', { exact: true }).waitFor()
    await reviews.getByRole('button', { name: 'ログインして投稿' }).click()
    const login = page.getByRole('dialog', { name: 'ログイン', exact: true })
    await login.getByLabel('大学のメールアドレス').fill('demo@example.com')
    await login.locator('form').getByRole('button', { name: 'ログイン', exact: true }).click()
    await dismissDemoNotice(page)
    await page.getByRole('heading', { name: '公開教室のレビューを投稿' }).waitFor()
    assert.equal(new URL(page.url()).searchParams.get('room'), 'r1')
    assert.equal(await reviews.count(), 0)
    const cancel = page.getByRole('button', { name: '← 教室に戻る' })
    await expect(cancel).toBeInViewport()
    await cancel.click()
    await reviews.getByText('公開レビュー', { exact: true }).waitFor()
    const like = reviews.getByRole('button', { name: /いいね/ })
    await like.click()
    await expect(like).toContainText('いいね 3')
    await like.click()
    await expect(like).toContainText('いいね 2')
    await reviews.getByRole('button', { name: 'レビューを投稿', exact: true }).click()
    await page.getByRole('button', { name: '4つ星' }).click()
    await page.getByRole('button', { name: '投稿する', exact: true }).click()
    await choosePostAction(page, 'レビューの操作', '編集')
    await page.getByRole('heading', { name: '公開教室のレビューを編集' }).waitFor()
    assert.equal(await reviews.count(), 0)
    await page.getByLabel('コメント（任意）').fill('スマホから編集')
    await page.getByRole('button', { name: '保存する', exact: true }).click()
    await reviews.getByText('スマホから編集', { exact: true }).waitFor()
    await checkReviewSort(reviews, 'スマホから編集')
    await page.getByRole('button', { name: '← 教室一覧に戻る' }).click()
    await page.getByRole('button', { name: '＋ 追加', exact: true }).click()
    await page.getByLabel('追加するもの').selectOption('room')
    await page.getByRole('textbox', { name: '教室名 *', exact: true }).fill('スマホの試用教室')
    await page.getByRole('button', { name: '追加する', exact: true }).click()
    await page.getByRole('button', { name: /スマホの試用教室/ }).waitFor()
    const sizes = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth }))
    assert.equal(sizes.scroll, sizes.width)
    assert.deepEqual(f.writes, [])
    assert.deepEqual(f.errors, [])
    await f.context.close()
  } finally { await browser.close() }
})

test('未登録の利用時間は直接追加でき、ログイン後も選択した教室で入力できる', async () => {
  const browser = await chromium.launch()
  try {
    const { page, context, writes } = await setup(browser, { width: 1280, height: 800 })
    await page.goto(baseURL + '/?building=b1&room=r1')
    const hours = page.getByRole('region', { name: '曜日別の利用状況', exact: true })
    await hours.getByRole('button', { name: '利用時間を投稿' }).waitFor()
    await expect(hours.locator('[aria-expanded]')).toHaveCount(0)
    const guest = await context.newPage()
    await guest.goto(page.url())
    await guest.locator('.room-access-section').getByRole('button', { name: 'ログインして投稿' }).click()
    const login = guest.getByRole('dialog', { name: 'ログイン', exact: true })
    await login.getByLabel('大学のメールアドレス').fill('demo@example.com')
    await login.locator('form').getByRole('button', { name: 'ログイン', exact: true }).click()
    await dismissDemoNotice(guest)
    await expect(guest.getByLabel('追加するもの')).toHaveValue('room-access')
    await expect(guest.getByLabel('教室 *', { exact: true })).toHaveValue('r1')
    assert.deepEqual(writes, [])
  } finally {
    await browser.close()
  }
})

test('投稿中も左列を操作でき、変更を破棄する場合だけ移動を確認する', async () => {
  const browser = await chromium.launch()
  try {
    const { page, buildings, errors, writes } = await setup(browser, { width: 1280, height: 620 })
    buildings[0].rooms.push(...Array.from({ length: 14 }, (_, i) => ({
      id: 'extra' + i, name: '演習室' + i, outlets: [],
    })))
    buildings.push({ ...buildings[0], id: 'b2', name: '別棟', longitude: 127.769, rooms: [] })
    await page.goto(baseURL + '/?building=b1')
    const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true })
    const dialog = page.getByRole('alertdialog', { name: '入力内容を破棄しますか？' })
    const list = page.locator('.building-column .detail-content')
    const room = list.getByRole('button', { name: /^公開教室/ })
    const add = button('＋ 追加')
    await add.click()
    await list.hover()
    await page.mouse.wheel(0, 510)
    await expect.poll(() => list.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
    await room.click()
    await expect(dialog).toHaveCount(0)
    await button('レビューを投稿').click()
    const details = page.locator('.room-column .detail-content')
    await details.hover()
    await page.mouse.wheel(0, 360)
    await expect.poll(() => details.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
    const comment = page.getByLabel('コメント（任意）')
    await comment.fill('下書き')
    await page.keyboard.press('Escape')
    await expect(button('編集を続ける')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(comment).toHaveValue('下書き')
    await comment.fill('')
    await button('投稿を閉じる').click()
    await expect(comment).toHaveCount(0)
    await button('レビューを投稿').click()
    await button('4つ星').click()
    await page.locator('.building-marker-selected').click()
    await button('編集を続ける').click()
    await expect(button('4つ星')).toHaveAttribute('aria-pressed', 'true')
    await button('← 教室に戻る').click()
    await button('破棄して移動').click()
    await button('利用時間を投稿').click()
    await button('月曜日の利用可能').click()
    await button('キャンセル').click()
    await button('編集を続ける').click()
    await expect(page.getByRole('slider')).toHaveCount(2)
    await button('投稿を閉じる').click()
    await button('破棄して移動').click()
    await button('教室詳細を閉じる').click()
    await add.click()
    await page.getByLabel('追加するもの').selectOption('outlet')
    const field = page.getByLabel('コンセントの位置')
    await field.fill('窓際')
    await page.getByLabel('追加するもの').selectOption('room')
    await button('編集を続ける').click()
    await expect(page.getByLabel('追加するもの')).toHaveValue('outlet')
    await room.click()
    await button('編集を続ける').click()
    await expect(field).toHaveValue('窓際')
    await room.click()
    await button('破棄して移動').click()
    await expect(page.locator('.editor-column')).toHaveCount(0)
    await expect(page.locator('.room-detail-view')).toBeVisible()
    assert.equal(new URL(page.url()).searchParams.get('room'), 'r1')
    await button('レビューを投稿').click()
    await button('4つ星').click()
    await page.locator('.building-marker[title="別棟"]').click()
    await button('破棄して移動').click()
    await expect(page.locator('.editor-column')).toHaveCount(0)
    assert.equal(new URL(page.url()).searchParams.get('building'), 'b2')
    assert.deepEqual(writes, [])
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
})

for (const [engine, width, height, resizedWidth] of [[chromium, 1280, 800, 1000], [webkit, 393, 852, 852]] as const) {
  test(`${engine.name()}: layout changes and browser history preserve unsaved entries until confirmed`, async () => {
    const browser = await engine.launch()
    try {
      const { page, writes, errors } = await setup(browser, { width, height })
      const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true })
      const rotate = () => page.setViewportSize({ width: resizedWidth, height: width === 393 ? 393 : height })
      const restore = () => page.setViewportSize({ width, height })
      const panel = page.locator('.detail-panel')
      const dialog = page.getByRole('alertdialog')
      await page.goto(baseURL + '/?building=b1')
      await button(/^公開教室/).click()
      await button('レビューを投稿').click()
      const text = page.getByLabel('コメント（任意）')
      await text.fill('未投稿の本文')
      const photo = await readFile(new URL('../fixtures/oriented.png', import.meta.url))
      await page.getByLabel('写真（任意）').setInputFiles({ name: 'draft.png', mimeType: 'image/png', buffer: photo })
      const preview = page.getByAltText('プレビュー')
      await expect(preview).toBeVisible()
      const previewUrl = required(await preview.getAttribute('src'))
      await rotate()
      await expect(panel).toHaveAttribute('data-split', 'false')
      await expect(text).toHaveValue('未投稿の本文')
      await expect(preview).toHaveAttribute('src', previewUrl)
      await restore()
      await expect(page.locator(width === 393 ? '.mobile-detail-panel' : '.editor-column')).toBeVisible()
      await expect(text).toHaveValue('未投稿の本文')
      await page.goBack()
      await dialog.getByText('編集を続ける').click()
      await expect(preview).toHaveAttribute('src', previewUrl)
      await expect(page).toHaveURL(/room=r1/)
      await expect(text).toHaveValue('未投稿の本文')
      await page.goBack()
      await dialog.getByText('破棄して移動').click()
      await expect(page).toHaveURL(/\?building=b1$/)
      await expect(text).toHaveCount(0)

      await button('＋ 追加').click()
      await page.getByLabel('追加するもの').selectOption('room')
      const input = page.getByRole('textbox', { name: '教室名 *', exact: true })
      await input.fill('追加中の教室')
      await page.goForward()
      await dialog.getByText('編集を続ける').click()
      await expect(input).toHaveValue('追加中の教室')
      await button('追加する').click()
      await button(/^追加中の教室/).click()
      await choosePostAction(page, '教室の操作', '編集')
      await input.fill('編集中の教室')
      await rotate()
      await expect(panel).toHaveAttribute('data-split', 'false')
      await expect(input).toHaveValue('編集中の教室')
      await button('キャンセル').click()
      await dialog.getByText('編集を続ける').click()
      await expect(input).toHaveValue('編集中の教室')
      await restore()
      await expect(page.locator(width === 393 ? '.mobile-detail-panel' : '.room-column')).toBeVisible()
      await button(width === 393 ? '詳細を閉じる' : '教室詳細を閉じる').click()
      await dialog.getByText('破棄して移動').click()
      await expect(input).toHaveCount(0)
      assert.deepEqual(writes, [])
      assert.deepEqual(errors, [])
    } finally {
      await browser.close()
    }
  })
}
