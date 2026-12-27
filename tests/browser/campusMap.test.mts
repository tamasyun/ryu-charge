import { required } from '../support/required.mts'
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdir } from 'node:fs/promises'
import { chromium, webkit } from '@playwright/test'
import { createServer } from 'vite'

let server: import('vite').ViteDevServer
let baseURL: string
const buildings = [
  { id: 'eng-1', name: '工学部1号館', latitude: 26.2508, longitude: 127.7662, rooms: [] },
  { id: 'eng-2', name: '工学部2号館', latitude: 26.2508, longitude: 127.7662, rooms: [] },
  { id: 'science', name: '理学部棟', latitude: 26.2515, longitude: 127.7678, rooms: [] },
]

before(async () => {
  if (process.env.MAP_SCREENSHOTS_DIR) await mkdir(process.env.MAP_SCREENSHOTS_DIR, { recursive: true })
  server = await createServer({
    cacheDir: 'node_modules/.vite-map-tests',
    optimizeDeps: { include: ['react', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-leaflet', 'leaflet', '@base-ui/react/drawer'] },
    server: { host: '127.0.0.1', port: 0, watch: null }, logLevel: 'error',
  })
  await server.listen()
  const address = server.httpServer?.address()
  assert.ok(address && typeof address !== 'string')
  baseURL = `http://127.0.0.1:${address.port}`
})
after(async () => { await server?.close() })

async function mockMapRequests(page: import('@playwright/test').Page, records: {id: string; name: string; latitude: number; longitude: number; rooms: object[]}[] = buildings) {
  await page.route('**/src/features/campus/buildings*', route => route.fulfill({
    contentType: 'text/javascript',
    body: `export async function fetchBuildings() { return ${JSON.stringify(records)} }
      export async function createRoom() {} export async function createOutlet() {} export async function changeBuildingRecord() {}`,
  }))
  // No test writes or reads production records.
  await page.route('**/rest/v1/**', route => route.abort())
  await page.route('https://tile.openstreetmap.org/**', route => route.abort())
}

// Leaflet は次の描画フレームからズームを始める。位置や色は移動後に確認する。
async function waitForMapMotion(page: import('@playwright/test').Page) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await page.locator('.leaflet-zoom-anim, .leaflet-pan-anim').waitFor({ state: 'detached' })
}

async function openApp(page: import('@playwright/test').Page) {
  await mockMapRequests(page)
  await page.goto(baseURL)
  await page.locator('.building-marker').first().waitFor()
}

for (const [label, browserType] of [['Chrome', chromium], ['WebKit', webkit]] as const) {
  test(`${label}: location consent, retries, revocation and unmount manage a single live watch`, async () => {
    const browser = await browserType.launch()
    try {
      const page = await browser.newPage({ viewport: { width: 393, height: 852 } })
      page.setDefaultTimeout(8000)
      await page.addInitScript(() => {
        const permission = Object.assign(new EventTarget(), { state: 'prompt' })
        window.geoWatches = new Map()
        window.geoStarts = 0
        window.geoClears = 0
        window.geoQueries = 0
        Object.defineProperty(navigator, 'permissions', { value: {
          async query() { window.geoQueries++; return permission },
        } })
        navigator.geolocation.watchPosition = (success, failure) => {
          const id = ++window.geoStarts
          if (!failure) throw new Error('Missing error callback')
          window.geoWatches.set(id, { success, failure })
          window.lastGeoSuccess = success
          return id
        }
        navigator.geolocation.clearWatch = id => {
          if (window.geoWatches.delete(id)) window.geoClears++
        }
        window.geoPermission = state => {
          permission.state = state
          permission.dispatchEvent(new Event('change'))
        }
        window.geoFix = () => {
          for (const watch of window.geoWatches.values()) {
            watch.success({ coords: { latitude: 26.2508, longitude: 127.7662, accuracy: 5, altitude: null, altitudeAccuracy: null, heading: null, speed: null, toJSON() { return this } }, timestamp: Date.now(), toJSON() { return this } })
          }
        }
      })
      await mockMapRequests(page)
      // Allow time for a cold Vite start while other browser suites run.
      await page.goto(`${baseURL}/tests/browser/browser-harness.html`, { waitUntil: 'domcontentloaded', timeout: 30_000 })
      await page.evaluate(async () => {
        const { React, createRoot } = await import('/tests/browser/browser-harness.mts')
        const { default: App } = await import('/src/App.tsx')
        await import('/src/index.css')
        window.testRoot = createRoot(document.getElementById('root') ?? (() => { throw new Error('Missing root') })())
        window.testRoot.render(React.createElement(React.StrictMode, null, React.createElement(App)))
      })
      await page.waitForFunction(() => window.geoQueries >= 2)
      assert.equal(await page.evaluate(() => window.geoStarts), 0)
      const locate = page.getByRole('button', { name: '現在地を拡大して表示' })
      await locate.click()
      assert.equal(await page.evaluate(() => window.geoWatches.size), 1)
      await page.evaluate(() => {
        for (const watch of window.geoWatches.values()) watch.failure({ code: 3, message: 'Timeout', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 })
      })
      await page.getByRole('status').filter({ hasText: '現在地を取得できませんでした' }).waitFor()
      await locate.click()
      assert.equal(await page.evaluate(() => window.geoWatches.size), 1)
      await page.evaluate(() => { window.geoPermission('granted'); window.geoFix() })
      await page.locator('.location-dot').waitFor()
      await page.locator('.leaflet-control-zoom-in.leaflet-disabled').waitFor()
      assert.equal(await page.evaluate(() => window.geoStarts), 2)
      await page.evaluate(() => {
        for (const watch of window.geoWatches.values()) watch.failure({ code: 3, message: 'Timeout', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 })
      })
      await page.getByRole('status').filter({ hasText: '現在地を取得できませんでした' }).waitFor()
      assert.equal(await page.locator('.location-dot').count(), 1)
      await page.evaluate(() => window.geoFix())
      await page.waitForFunction(() => (document.querySelector<HTMLElement>('.map-location-status') ?? (() => { throw new Error('Missing map element') })()).textContent === '')
      await page.evaluate(() => window.geoPermission('denied'))
      await page.locator('.location-dot').waitFor({ state: 'detached' })
      assert.equal(await page.evaluate(() => window.geoWatches.size), 0)
      await page.evaluate(() => window.lastGeoSuccess({ coords: { latitude: 26.2508, longitude: 127.7662, accuracy: 5, altitude: null, altitudeAccuracy: null, heading: null, speed: null, toJSON() { return this } }, timestamp: Date.now(), toJSON() { return this } }))
      assert.equal(await page.locator('.location-dot').count(), 0)
      await page.evaluate(() => { window.geoPermission('granted'); window.geoFix() })
      await page.locator('.location-dot').waitFor()
      assert.equal(await page.evaluate(() => window.geoWatches.size), 1)
      await page.evaluate(() => window.testRoot.unmount())
      assert.equal(await page.evaluate(() => window.geoWatches.size), 0)
      assert.equal(await page.evaluate(() => window.geoClears), 3)
      await page.evaluate(() => window.geoPermission('granted'))
      assert.equal(await page.evaluate(() => window.geoStarts), 3)
    } finally {
      await browser.close()
    }
  })
}

for (const [label, browserType, viewport] of [
  ['Chrome mobile', chromium, { width: 393, height: 852 }],
  ['Chrome narrow', chromium, { width: 320, height: 568 }],
  ['Chrome desktop', chromium, { width: 1280, height: 800 }],
  ['WebKit mobile', webkit, { width: 393, height: 852 }],
  ['WebKit landscape', webkit, { width: 667, height: 375 }],
] as const) {
  test(`${label}: live location, compact list and individual building selection`, async () => {
    const browser = await browserType.launch()
    try {
      const context = await browser.newContext({ viewport, ignoreHTTPSErrors: true, permissions: ['geolocation'], geolocation: {
        latitude: 26.2508, longitude: 127.7662, accuracy: 5,
      } })
      const page = await context.newPage()
      page.setDefaultTimeout(10_000)
      const errors: string[] = []
      page.on('pageerror', error => errors.push(error.message))
      await page.addInitScript(() => {
        const watch = navigator.geolocation.watchPosition.bind(navigator.geolocation)
        window.geoWatchStarts = 0
        navigator.geolocation.watchPosition = (success, failure, options) => {
          window.geoWatchStarts++
          if (!failure) throw new Error('Missing error callback')
          window.geoFailure = failure
          return watch(success, failure, options)
        }
      })
      await openApp(page)
      await page.locator('.location-dot').waitFor()
      await page.locator('.leaflet-control-zoom-out.leaflet-disabled').waitFor()
      if (viewport.width < 761) {
        await page.waitForFunction(expected => {
          const sheet = document.querySelector('.sheet-visible-area')
          return sheet && Math.abs(sheet.getBoundingClientRect().height - innerHeight * expected) < 2
        }, viewport.width > viewport.height ? 0.4 : 0.3)
        assert.equal(await page.locator('.map-list-button').count(), 0)
      }
      assert.equal(await page.locator('.leaflet-control-zoom-in.leaflet-disabled').count(), 0)
      const initialLocation = await page.locator('.location-marker').getAttribute('style')
      const initialBuilding = required(await page.locator('.building-marker').first().boundingBox())
      await page.getByRole('button', { name: '琉CHARGE 地図全体に戻る' }).click()
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      const resetBuilding = required(await page.locator('.building-marker').first().boundingBox())
      assert.deepEqual(resetBuilding, initialBuilding)
      await context.setGeolocation({ latitude: 26.2493, longitude: 127.7648, accuracy: 5 })
      await page.waitForFunction(previous => (document.querySelector<HTMLElement>('.location-marker') ?? (() => { throw new Error('Missing map element') })()).getAttribute('style') !== previous, initialLocation)
      assert.deepEqual(required(await page.locator('.building-marker').first().boundingBox()), initialBuilding)
      await context.setGeolocation({ latitude: 26.2508, longitude: 127.7662, accuracy: 5 })
      await page.waitForFunction(previous => (document.querySelector<HTMLElement>('.location-marker') ?? (() => { throw new Error('Missing map element') })()).getAttribute('style') === previous, initialLocation)
      const buildingMarker = (name: string) => page.locator(`.building-marker[title="${name}"]`)
      assert.equal(await page.locator('.building-marker').count(), buildings.length)
      assert.equal(await page.locator('.marker-group').count(), 0)
      assert.equal(await page.locator('.building-marker-connector').count(), 0)
      const firstMarker = required(await buildingMarker('工学部1号館').boundingBox())
      const secondMarker = required(await buildingMarker('工学部2号館').boundingBox())
      assert.ok(Math.abs(firstMarker.x - secondMarker.x) <= 20)
      await buildingMarker('工学部2号館').click()
      await page.getByRole('heading', { name: '工学部2号館', exact: true }).waitFor()
      assert.equal(await page.locator('.building-marker-selected').count(), 1)

      await page.getByRole('button', { name: '詳細を閉じる' }).click()
      if (viewport.width > 760) {
        await page.getByRole('button', { name: '一覧を閉じる', exact: true }).click()
      }
      await page.locator('.map-list-button').waitFor()
      assert.equal(new URL(page.url()).search, '')
      assert.equal(await page.locator('.building-marker-selected').count(), 0)
      await page.locator('.building-label').waitFor({ state: 'hidden' })
      if (viewport.width < 761) {
        const closeList = page.getByRole('button', { name: '一覧を閉じる', exact: true })
        const openingHeights = await page.evaluate(async () => {
          const heights: number[] = []
          const record = () => {
            const sheet = document.querySelector('.sheet-visible-area')
            if (sheet) heights.push(sheet.getBoundingClientRect().height)
          }
          const observer = new MutationObserver(record)
          observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] })
          ;(document.querySelector<HTMLElement>('.map-list-button') ?? (() => { throw new Error('Missing map element') })()).click()
          for (let frame = 0; frame < 8; frame++) {
            await new Promise(resolve => requestAnimationFrame(resolve))
            record()
          }
          observer.disconnect()
          return heights
        })
        assert.ok(openingHeights.length > 0)
        assert.ok(Math.max(...openingHeights) <= viewport.height * (viewport.width > viewport.height ? 0.4 : 0.3) + 2,
          `list flashed larger than compact size: ${openingHeights.join(', ')}`)
        await page.locator('.mobile-detail-panel').waitFor()
        await page.waitForFunction(() => {
          const sheet = (document.querySelector<HTMLElement>('.sheet-visible-area') ?? (() => { throw new Error('Missing map element') })()).getBoundingClientRect()
          const location = (document.querySelector<HTMLElement>('.map-location') ?? (() => { throw new Error('Missing map element') })()).getBoundingClientRect()
          const zoom = (document.querySelector<HTMLElement>('.leaflet-control-zoom') ?? (() => { throw new Error('Missing map element') })()).getBoundingClientRect()
          return location.bottom <= sheet.top && zoom.bottom <= sheet.top
        })
        const fraction = viewport.width > viewport.height ? 0.4 : 0.3
        await page.waitForFunction(expected => {
          const height = (document.querySelector<HTMLElement>('.sheet-visible-area') ?? (() => { throw new Error('Missing map element') })()).getBoundingClientRect().height
          return Math.abs(height - window.innerHeight * expected) < 2
        }, fraction)
        if (process.env.MAP_SCREENSHOTS_DIR) {
          await page.screenshot({ path: `${process.env.MAP_SCREENSHOTS_DIR}/${label.replaceAll(' ', '-')}-list.png` })
        }
        await page.getByRole('button', { name: '建物一覧を広げる' }).click()
        await page.waitForFunction(() => (document.querySelector<HTMLElement>('.map-layout') ?? (() => { throw new Error('Missing map element') })()).classList.contains('sheet-expanded'))
        await page.getByRole('button', { name: '建物一覧を縮める' }).click()
        await closeList.click()
        assert.equal(await page.locator('.mobile-detail-panel').count(), 0)
      } else {
        const reopen = page.getByRole('button', { name: '一覧を開く', exact: true })
        await reopen.click()
        await page.getByRole('heading', { name: '建物一覧', exact: true }).waitFor()
        await page.getByRole('button', { name: '一覧を閉じる' }).click()
      }

      const listButton = page.locator('.map-list-button')
      await listButton.waitFor()
      const box = required(await listButton.boundingBox())
      assert.equal(box.width, 56)
      assert.equal(box.height, 56)
      const logo = required(await page.locator('.brand-button').boundingBox())
      const account = required(await page.locator('.auth-header').boundingBox())
      assert.equal(logo.height, account.height)
      assert.equal(logo.y, account.y)
      assert.ok(logo.x + logo.width < account.x)
      for (const selector of ['.brand-button', '.auth-header']) {
        assert.equal(await page.locator(selector).evaluate(node => getComputedStyle(node).borderRadius), '999px')
      }
      if (viewport.width < 761) {
        assert.ok(box.x < 32 && viewport.height - box.y - box.height < 32)
      } else {
        assert.equal(box.x, logo.x)
        assert.equal(box.y - (logo.y + logo.height), 12)
      }
      assert.equal(await listButton.evaluate(node => getComputedStyle(node).borderRadius), '50%')
      assert.equal(await listButton.innerText(), '')
      assert.equal(await listButton.locator('svg').count(), 1)

      const locate = page.getByRole('button', { name: '現在地を拡大して表示' })
      await locate.click()
      await page.locator('.leaflet-control-zoom-in.leaflet-disabled').waitFor()
      assert.equal(await page.evaluate(() => window.geoWatchStarts), 1)
      const locationSize = await page.locator('.location-dot').evaluate(node => node.getBoundingClientRect().width)
      assert.equal(locationSize, 22)
      assert.equal(await page.locator('.building-marker').count(), buildings.length)
      assert.equal(await page.locator('.location-marker').count(), 1)

      // Even at identical coordinates, the dot stays in front and each building
      // remains individually clickable, including with a keyboard.
      for (const name of ['工学部1号館', '工学部2号館']) {
        await buildingMarker(name).click()
        await page.getByRole('heading', { name, exact: true }).waitFor()
        await page.waitForFunction(() => {
          const dot = (document.querySelector<HTMLElement>('.location-dot') ?? (() => { throw new Error('Missing map element') })()).getBoundingClientRect()
          return document.elementFromPoint(dot.x + dot.width / 2, dot.y + dot.height / 2)?.classList.contains('location-dot')
        })
        await page.getByRole('button', { name: '詳細を閉じる' }).click()
      }
      await buildingMarker('工学部1号館').focus()
      await page.keyboard.press('Enter')
      await page.getByRole('heading', { name: '工学部1号館', exact: true }).waitFor()
      await page.getByRole('button', { name: '詳細を閉じる' }).click()

      for (const size of [30, 32, 34]) {
        await page.locator('.leaflet-control-zoom-out').click()
        await page.waitForFunction(expected =>
          (document.querySelector<HTMLElement>('.building-marker[title="理学部棟"]') ?? (() => { throw new Error('Missing map element') })()).getBoundingClientRect().width === expected, size)
        assert.equal(await page.locator('.location-dot').evaluate(node => node.getBoundingClientRect().width), locationSize)
        assert.equal(await page.locator('.building-marker').count(), buildings.length)
      }
      assert.equal(await page.locator('.leaflet-control-zoom-out.leaflet-disabled').count(), 1)
      if (process.env.MAP_SCREENSHOTS_DIR) {
        await page.screenshot({ path: `${process.env.MAP_SCREENSHOTS_DIR}/${label.replaceAll(' ', '-')}-overview.png` })
      }
      await page.locator('.location-dot').click()
      await page.locator('.leaflet-control-zoom-in.leaflet-disabled').waitFor()
      if (process.env.MAP_SCREENSHOTS_DIR) {
        await page.screenshot({ path: `${process.env.MAP_SCREENSHOTS_DIR}/${label.replaceAll(' ', '-')}-overlap.png` })
      }

      // Away from buildings, show a distinct location dot and retain it on errors.
      const oldPosition = await page.locator('.location-marker').getAttribute('style')
      await context.setGeolocation({ latitude: 26.2493, longitude: 127.7648, accuracy: 5 })
      await page.waitForFunction(previous => (document.querySelector<HTMLElement>('.location-marker') ?? (() => { throw new Error('Missing map element') })()).getAttribute('style') !== previous, oldPosition)
      await locate.click()
      await page.locator('.location-marker').waitFor()
      await page.locator('.location-marker').click()
      if (process.env.MAP_SCREENSHOTS_DIR) {
        await page.screenshot({ path: `${process.env.MAP_SCREENSHOTS_DIR}/${label.replaceAll(' ', '-')}-location.png` })
      }
      assert.equal(await page.locator('.leaflet-control-zoom-in.leaflet-disabled').count(), 1)
      await context.setGeolocation({ latitude: 35.68, longitude: 139.76 })
      await page.getByRole('status').filter({ hasText: '現在地は表示範囲外です' }).waitFor()
      assert.equal(await page.locator('.location-marker').count(), 0)
      assert.equal(await locate.isEnabled(), true)
      await page.evaluate(() => window.geoFailure({ code: 1, message: 'Permission denied', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }))
      await page.getByRole('status').filter({ hasText: '位置情報の利用を許可してください' }).waitFor()
      assert.equal(await page.locator('.location-marker').count(), 0)
      await page.getByRole('button', { name: '琉CHARGE 地図全体に戻る' }).click()
      await page.locator('.leaflet-control-zoom-out.leaflet-disabled').waitFor()
      await page.waitForFunction(width =>
        (document.querySelector<HTMLElement>('.building-marker') ?? (() => { throw new Error('Missing map element') })()).getBoundingClientRect().width === width, initialBuilding.width)
      assert.deepEqual(required(await page.locator('.building-marker').first().boundingBox()), initialBuilding)
      assert.deepEqual(errors, [])
    } finally {
      await browser.close()
    }
  })
}

test('building and room URLs survive reload and follow browser history', async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    const room = { id: 'room α', name: 'リンク用教室', outlets: [] }
    await mockMapRequests(page, [{ ...buildings[0], rooms: [room] }, ...buildings.slice(1)])
    await page.goto(baseURL + '/?source=test#map')
    await page.locator('.building-list').getByRole('button', { name: '工学部1号館' }).click()
    assert.equal(new URL(page.url()).searchParams.get('building'), 'eng-1')
    const roomButton = page.getByRole('button', { name: /リンク用教室/ })
    await roomButton.click()
    const opened = new URL(page.url())
    assert.equal(opened.searchParams.get('room'), room.id)
    assert.equal(opened.searchParams.get('source'), 'test')
    assert.equal(opened.hash, '#map')
    await page.reload()
    await page.getByRole('heading', { name: /リンク用教室/ }).waitFor()
    await page.goBack()
    await roomButton.waitFor()
    await page.goForward()
    await page.getByRole('heading', { name: /リンク用教室/ }).waitFor()

    await page.goto(baseURL + '/?building=eng-1&room=missing')
    await page.getByRole('alert').filter({ hasText: '指定された教室が見つかりません。' }).waitFor()
    await roomButton.waitFor()
  } finally {
    await browser.close()
  }
})

for (const [label, browserType, viewport] of [
  ['Chrome desktop', chromium, { width: 1280, height: 800 }],
  ['WebKit mobile', webkit, { width: 375, height: 812 }],
] as const) {
  test(`${label}: campus search opens buildings and rooms and restores the results`, async () => {
    const browser = await browserType.launch()
    try {
      const page = await browser.newPage({ viewport })
      page.setDefaultTimeout(10000)
      await mockMapRequests(page, [
        { ...buildings[0], rooms: [
          { id: 'r1', name: 'Ａ１０１教室', floor: 1, outlets: [{ id: 'o1', ac_ports: null }] },
          { id: 'r2', name: 'A102', floor: 1, outlets: [] },
        ] },
        { ...buildings[1], rooms: [{ id: 'r3', name: 'A101', floor: 2, outlets: [] }] },
        buildings[2],
      ])
      await page.goto(baseURL)
      const field = page.getByRole('searchbox', { name: '建物名・教室名で検索' })
      const buildingList = page.getByRole('list', { name: '建物の検索結果' })
      const roomList = page.getByRole('list', { name: '教室の検索結果' })
      const back = page.getByRole('button', { name: /検索結果に戻る/ })
      await field.fill('該当なし')
      await page.getByText('該当する建物・教室はありません').waitFor()
      assert.equal(await page.getByRole('button', { name: '絞り込み' }).count(), 0)
      await field.fill('理学')
      await buildingList.getByRole('button', { name: '理学部棟' }).click()
      await page.getByText('教室はまだ登録されていません。').waitFor()
      await back.click()
      assert.equal(await field.inputValue(), '理学')
      await field.fill('a 10')
      assert.equal(await buildingList.count(), 0)
      assert.equal(await roomList.getByRole('button').count(), 3)

      await field.fill('１')
      await page.getByText('建物 1件・教室 3件').waitFor()
      const building = buildingList.getByRole('button', { name: '工学部1号館' })
      const room = roomList.getByRole('button', { name: /Ａ１０１教室.*工学部1号館/ })
      if (viewport.width < 761) {
        await page.waitForFunction(() => (document.querySelector<HTMLElement>('.sheet-visible-area') ?? (() => { throw new Error('Missing map element') })()).getBoundingClientRect().height > innerHeight * 0.84)
      }
      if (process.env.MAP_SCREENSHOTS_DIR) {
        await page.screenshot({ path: `${process.env.MAP_SCREENSHOTS_DIR}/${label.replaceAll(' ', '-')}-search.png` })
      }
      await building.click()
      assert.equal(new URL(page.url()).search, '?building=eng-1')
      await page.getByRole('list', { name: '教室一覧' }).getByRole('button', { name: /A102/ }).click()
      await page.getByRole('button', { name: viewport.width >= 1100 ? '検索結果に戻る' : '← 教室一覧に戻る' }).click()
      await back.click()
      await room.click()
      await page.getByRole('heading', { name: /Ａ１０１教室/ }).waitFor()
      assert.equal(new URL(page.url()).search, '?building=eng-1&room=r1')
      await back.click()
      await building.waitFor()
      assert.equal(await field.inputValue(), '１')
      await room.click()
      await page.goBack()
      await room.waitFor()
      if (viewport.width < 761) {
        await page.locator('.sheet-expanded').waitFor()
        await page.getByRole('button', { name: '一覧を閉じる' }).click()
        await page.getByRole('button', { name: '検索結果を開く' }).click()
        await page.locator('.sheet-expanded').waitFor()
        await room.waitFor()
      }
      await page.getByRole('button', { name: 'クリア' }).click()
      assert.equal(await field.inputValue(), '')
      assert.equal(await page.getByRole('list', { name: '建物一覧' }).getByRole('button').count(), 3)
    } finally {
      await browser.close()
    }
  })
}

for (const [label, browserType, viewport] of [
  ['desktop', chromium, { width: 1280, height: 800 }],
  ['mobile', webkit, { width: 375, height: 812 }],
] as const) {
  test(`${label}: building counts and map highlights follow outlet room hours in Japan`, async () => {
    const browser = await browserType.launch()
    try {
      const page = await browser.newPage({ viewport, hasTouch: label === 'mobile', timezoneId: 'America/New_York' })
      page.setDefaultTimeout(12000)
      await page.clock.setFixedTime(new Date('2026-12-21T09:00:00+09:00'))
      await mockMapRequests(page, [
        { ...buildings[0], rooms: [
          { id: 'a', name: '101教室', floor: 1, outlets: [{ id: '1' }, { id: '2' }] },
          { id: 'b', name: '102教室', floor: 1, outlets: [{ id: '3' }] },
        ] },
        { ...buildings[1], rooms: [
          { id: 'c', name: '201', outlets: [] },
          { id: 'd', name: '202', outlets: [{ id: '4' }] },
        ] },
        buildings[2],
        { id: 'north', name: '北棟', latitude: 26.2514, longitude: 127.7662, rooms: [] },
      ])
      await page.route('**/rest/v1/room_review_overview*', route => route.fulfill({
        json: [{ room_id: 'a', review_count: 2, rating_total: 9 }],
      }))
      const calls: URLSearchParams[] = []
      await page.route('**/rest/v1/room_access_posts*', route => {
        calls.push(new URL(route.request().url()).searchParams)
        return route.fulfill({ json: ['a', 'c'].map(id => ({
          id, room_id: id, periods: [{ day: 1, start: 540, end: 600, available: true, updatedAt: 1 }],
        })) })
      })
      await page.goto(baseURL)
      const availablePin = page.locator('.building-marker-available')
      await availablePin.first().waitFor()
      assert.equal(await availablePin.count(), 1)
      assert.equal(await availablePin.getAttribute('title'), buildings[0].name)
      assert.ok(await availablePin.evaluate(node =>
        Number(getComputedStyle(node, '::after').zIndex) > Number(getComputedStyle((node.querySelector('svg') ?? (() => { throw new Error('Missing map element') })())).zIndex)
      ), '稲妻は建物アイコンより手前に表示する')
      assert.equal(await availablePin.evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(255, 210, 31)')
      const list = page.getByRole('list', { name: '建物一覧' })
      const first = list.getByRole('button', { name: buildings[0].name })
      await first.waitFor()
      assert.match(await first.innerText(), /コンセントあり 2教室\s*現在利用可能 1教室/)
      const second = list.getByRole('button', { name: buildings[1].name })
      const third = list.getByRole('button', { name: buildings[2].name })
      assert.equal(await second.locator('.building-counts').innerText(), 'コンセントあり 1教室')
      assert.equal(await third.locator('.building-counts').innerText(), 'コンセント情報なし')
      const search = page.getByRole('searchbox', { name: '建物名・教室名で検索' })
      const searchRooms = page.getByRole('list', { name: '教室の検索結果' })
      const openSearchRoom = searchRooms.getByRole('button', { name: /101教室/ })
      const filter = page.getByRole('checkbox', { name: '現在利用可能な教室のみ' })
      await filter.check()
      await openSearchRoom.waitFor()
      assert.equal(await searchRooms.getByRole('button').count(), 1)
      assert.equal(await page.locator('.building-marker').count(), 1)
      await search.fill('工学部２')
      await page.getByText('該当する教室はありません').waitFor()
      assert.equal(await page.locator('.building-marker').count(), 0)
      await search.fill('工学部１')
      await openSearchRoom.click()
      await page.getByRole('button', { name: /検索結果に戻る/ }).click()
      assert.equal(await filter.isChecked(), true)
      assert.equal(await search.inputValue(), '工学部１')
      await search.fill('教室')
      await openSearchRoom.getByText('現在利用可能', { exact: true }).waitFor()
      assert.equal(await searchRooms.locator('.room-row-open').count(), 1)
      if (process.env.MAP_SCREENSHOTS_DIR) {
        await page.screenshot({ path: `${process.env.MAP_SCREENSHOTS_DIR}/${label}-availability-search.png` })
      }
      await page.getByRole('button', { name: 'クリア' }).click()
      if (process.env.MAP_SCREENSHOTS_DIR) {
        await page.screenshot({ path: `${process.env.MAP_SCREENSHOTS_DIR}/${label}-availability.png` })
      }
      assert.equal(await filter.isChecked(), false)
      assert.equal(await page.locator('.building-marker').count(), 4)
      await first.click()
      await page.locator('.building-marker-selected.building-marker-available').waitFor()
      await waitForMapMotion(page)
      assert.equal(await availablePin.evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(0, 101, 207)')
      assert.equal(await availablePin.locator('svg').evaluate(node => getComputedStyle(node).stroke), 'rgb(255, 255, 255)')
      assert.equal(await availablePin.evaluate(node => getComputedStyle(node, '::after').backgroundColor), 'rgb(255, 255, 255)')
      const counts = page.locator('.detail-header .building-counts')
      const markerLabel = page.getByRole('tooltip', { name: '工学部1号館', exact: true })
      await markerLabel.waitFor()
      assert.equal(await markerLabel.innerText(), '工学部1号館')
      assert.equal(await page.locator('.detail-header p').count(), 0)
      const icon = required(await availablePin.locator('svg').boundingBox())
      const pinBox = required(await availablePin.boundingBox())
      assert.equal(icon.x + icon.width / 2, pinBox.x + pinBox.width / 2)
      assert.equal(icon.y + icon.height / 2, pinBox.y + pinBox.height / 2)
      await counts.getByText('現在利用可能 1教室').waitFor()
      assert.equal(await counts.locator('.building-counts-open').evaluate(node => getComputedStyle(node).color), 'rgb(0, 101, 207)')
      const rooms = page.getByRole('list', { name: '教室一覧' })
      const openRoom = rooms.getByRole('button', { name: /101教室/ })
      await openRoom.getByText('評価 4.5（2件）').waitFor()
      await openRoom.getByText('コンセント 2件').waitFor()
      await openRoom.getByText('現在利用可能', { exact: true }).waitFor()
      assert.equal(await rooms.locator('.room-row-open').count(), 1)
      await filter.check()
      assert.equal(await rooms.getByRole('button').count(), 1)
      await filter.uncheck()
      assert.equal(await rooms.getByRole('button').count(), 2)
      assert.ok(await rooms.evaluate(node => node.scrollWidth <= node.clientWidth))
      if (process.env.MAP_SCREENSHOTS_DIR) {
        await page.screenshot({ path: `${process.env.MAP_SCREENSHOTS_DIR}/${label}-availability-selected.png` })
      }
      await filter.check()
      await page.clock.setFixedTime(new Date('2026-12-21T10:00:00+09:00'))
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
      await availablePin.waitFor({ state: 'detached' })
      await page.getByText('該当する教室はありません').waitFor()
      assert.equal(await page.locator('.building-marker').count(), 0)
      await filter.uncheck()
      await counts.waitFor()
      assert.equal(await counts.innerText(), 'コンセントあり 2教室')
      assert.equal(await availablePin.count(), 0)
      assert.equal(await rooms.locator('.room-row-open').count(), 0)
      await markerLabel.waitFor()
      const layer = (selector: string) => page.locator(selector).evaluate(node => Number(getComputedStyle(node).zIndex))
      assert.ok(await layer('.leaflet-tooltip-pane') > await layer('.leaflet-marker-pane'))
      const labelBox = required(await markerLabel.boundingBox())
      const markerBox = required(await page.locator('.building-marker-selected').boundingBox())
      assert.ok(Math.abs(labelBox.x + labelBox.width / 2 - markerBox.x - markerBox.width / 2) < 2)
      assert.ok(Math.abs(labelBox.y + labelBox.height - markerBox.y) < 14)
      assert.equal(await markerLabel.evaluate(el => getComputedStyle(el).pointerEvents), 'none')
      assert.equal(calls.filter(call => !call.has('room_id')).length, 1)
      assert.equal(calls[0].has('room_id'), false)
      assert.ok(!required(calls[0].get('select')).includes('user_id'))
      const nearby = page.locator('.building-marker[title="北棟"]')
      if (label === 'mobile') await nearby.tap()
      else await nearby.click()
      await page.locator('.building-label strong').filter({ hasText: '北棟' }).waitFor()
    } finally {
      await browser.close()
    }
  })
}

for (const [label, browserType, width] of [['desktop', chromium, 1280], ['mobile', webkit, 390]] as const) {
  test(`${label}: deselecting a building restores the previous panel and keeps the map view`, async () => {
    const browser = await browserType.launch()
    try {
      const mobile = width < 761
      const page = await browser.newPage({ viewport: { width, height: 820 }, hasTouch: mobile })
      page.setDefaultTimeout(6000)
      const center = buildings[0]
      await mockMapRequests(page, [
        center,
        { ...center, id: 'n', name: '北棟', latitude: center.latitude + 0.0006 },
        { ...center, id: 's', name: '南棟', latitude: center.latitude - 0.0006 },
      ])
      await page.goto(baseURL)
      const pin = page.locator('.building-marker[title="工学部1号館"]')
      const north = page.locator('.building-marker[title="北棟"]')
      const selected = page.locator('.building-marker-selected')
      const list = page.getByRole('list', { name: '建物一覧' })
      const closed = page.locator('.map-list-button')
      const activate = (target: import('@playwright/test').Locator) => mobile ? target.tap() : target.click()
      await list.getByRole('button', { name: center.name }).click()
      await page.getByRole('heading', { name: center.name }).waitFor()
      await page.getByRole('tooltip', { name: center.name }).waitFor()
      await activate(pin)
      await list.waitFor()
      assert.equal(await selected.count(), 0)
      await page.getByRole('button', { name: '一覧を閉じる' }).click()
      await closed.waitFor()
      await activate(pin)
      await activate(north)
      await page.getByRole('heading', { name: '北棟' }).waitFor()
      await page.getByRole('tooltip', { name: '北棟' }).waitFor()
      assert.equal(await selected.getAttribute('title'), '北棟')
      if (!mobile) {
        await page.locator('.leaflet-control-zoom-in').click()
        await page.waitForFunction(() => document.querySelector<HTMLElement>('.building-marker-selected')?.offsetWidth === 36)
        await page.mouse.move(825, 300)
        await page.mouse.down()
        await page.mouse.move(875, 325, { steps: 8 })
        await page.waitForTimeout(100)
        await page.mouse.up()
        assert.equal(await selected.getAttribute('title'), '北棟')
      }
      await waitForMapMotion(page)
      const before = required(await pin.boundingBox())
      if (mobile) await page.touchscreen.tap(60, 170)
      else await page.mouse.click(825, 170)
      await closed.waitFor()
      assert.equal(await selected.count(), 0)
      assert.equal(new URL(page.url()).search, '')
      assert.deepEqual(required(await pin.boundingBox()), before)
      await closed.click()
      const search = page.getByRole('searchbox')
      await search.fill('工学')
      await page.getByRole('list', { name: '建物の検索結果' }).getByRole('button').click()
      await selected.waitFor()
      if (mobile) await activate(pin)
      else await page.keyboard.press('Escape')
      await search.waitFor()
      assert.equal(await search.inputValue(), '工学')
      if (mobile) await page.locator('.sheet-expanded').waitFor()
    } finally {
      await browser.close()
    }
  })
}

test('PCでは教室一覧が左に移り、別の教室を選択しても一覧位置を保ち、狭い画面で1列に戻る', async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
    page.setDefaultTimeout(7000)
    const rooms = Array.from({ length: 20 }, (_, i) => ({ id: 'r' + i, name: '演習室' + i, outlets: [] }))
    await mockMapRequests(page, Array.from({ length: 20 }, (_, i) => ({
      ...buildings[0], id: 'b' + i, name: '研究棟' + i, rooms: i === 15 ? rooms : [],
      latitude: buildings[0].latitude + i * 0.0001,
    })))
    await page.goto(baseURL)
    const directory = page.locator('.directory-column')
    const left = directory.locator('.detail-content')
    const right = page.locator('.building-column .detail-content')
    const building = directory.getByRole('button', { name: '研究棟15', exact: true })
    const panel = page.locator('.desktop-detail-panel')
    const initial = required(await directory.boundingBox())
    const heading = directory.locator('h2')
    const headingY = (required(await heading.boundingBox())).y
    const contentY = (required(await left.boundingBox())).y
    await building.click()
    assert.equal(await panel.evaluate(node => getComputedStyle(node).animationName), 'columns-open')
    assert.equal((required(await directory.boundingBox())).x, initial.x)
    assert.equal((required(await heading.boundingBox())).y, headingY)
    assert.equal((required(await left.boundingBox())).y, contentY)
    const room = right.getByRole('button', { name: /^演習室18/ })
    await room.waitFor()
    assert.equal(await building.getAttribute('aria-current'), 'true')
    const scroll = await left.evaluate(node => node.scrollTop)
    assert.ok(scroll > 0)
    const a = required(await left.boundingBox())
    const b = required(await right.boundingBox())
    assert.ok(a.x + a.width <= b.x)
    assert.equal(a.y, b.y)
    await waitForMapMotion(page)
    assert.ok((required(await page.locator('.building-marker-selected').boundingBox())).x > b.x + b.width)
    await room.click()
    const detail = page.locator('.room-column .detail-content')
    await detail.getByRole('heading', { name: /演習室18/ }).waitFor()
    await directory.waitFor({ state: 'hidden' })
    assert.equal(await room.getAttribute('aria-current'), 'true')
    assert.equal((required(await right.boundingBox())).x, a.x)
    assert.equal((required(await detail.boundingBox())).x, b.x)
    const roomScroll = await right.evaluate(node => node.scrollTop)
    assert.ok(roomScroll > 0)
    await right.getByRole('button', { name: /^演習室17/ }).click()
    await detail.getByRole('heading', { name: /演習室17/ }).waitFor()
    await page.getByRole('button', { name: '建物一覧に戻る' }).click()
    await building.waitFor()
    assert.equal(await left.evaluate(node => node.scrollTop), scroll)
    assert.equal(await right.evaluate(node => node.scrollTop), roomScroll)
    await room.click()
    await detail.getByRole('heading', { name: /演習室18/ }).waitFor()
    // 再選択時には選択行が見えるよう自動スクロールされるため、閉じる直前と比較する。
    await directory.waitFor({ state: 'hidden' })
    const beforeClose = await right.evaluate(node => node.scrollTop)
    await page.getByRole('button', { name: '教室詳細を閉じる' }).click()
    await detail.waitFor({ state: 'detached' })
    assert.equal(await building.getAttribute('aria-current'), 'true')
    assert.equal(await right.evaluate(node => node.scrollTop), beforeClose)
    // 終了イベントから列の削除までの間も、右半分が再表示されないこと。
    await panel.evaluate(node => {
      node.addEventListener('animationend', event => {
        if (event instanceof AnimationEvent && event.animationName === 'columns-close') node.dataset.finalClip = getComputedStyle(node).clipPath
      }, { capture: true })
    })
    await page.getByRole('button', { name: '詳細を閉じる', exact: true }).click()
    await right.waitFor({ state: 'detached' })
    assert.match(required(await panel.getAttribute('data-final-clip')), /50%/)
    await building.click()
    await room.click()
    await detail.waitFor()
    await page.setViewportSize({ width: 1024, height: 720 })
    await directory.waitFor({ state: 'detached' })
    await right.getByRole('heading', { name: /演習室18/ }).waitFor()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1100, height: 720 })
    await detail.getByRole('heading', { name: /演習室18/ }).waitFor()
    assert.equal(await panel.evaluate(node => getComputedStyle(node).animationName), 'none')
    assert.equal(await page.locator('.room-column').evaluate(node => getComputedStyle(node).transitionDuration), '0s')
    assert.equal(await detail.locator('.room-detail-view').evaluate(node => getComputedStyle(node).animationName), 'none')
    await page.keyboard.press('Escape')
    await building.waitFor()
    assert.equal(await room.getAttribute('aria-current'), null)
    await directory.getByRole('button', { name: '研究棟16', exact: true }).click()
    await right.getByText('教室はまだ登録されていません。').waitFor()
    assert.equal(await building.getAttribute('aria-current'), null)
    await page.keyboard.press('Escape')
    await right.waitFor({ state: 'detached' })
    await building.waitFor()
    await page.keyboard.press('Escape')
    await page.locator('.map-list-button').waitFor()
  } finally {
    await browser.close()
  }
})

test('PCの地図はパネル幅と倍率に応じて西端のピンまで移動できる', async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    page.setDefaultTimeout(5000)
    await mockMapRequests(page, [buildings[0], { ...buildings[2], name: '西端', longitude: 127.75601 }])
    await page.goto(baseURL)
    const panel = page.locator('.desktop-detail-panel')
    const west = page.locator('.building-marker[title="西端"]')
    await panel.getByRole('button', { name: buildings[0].name }).click()
    await page.locator('.building-marker-selected').waitFor()

    async function dragToWest() {
      await waitForMapMotion(page)
      const box = required(await panel.boundingBox())
      const right = box.x + box.width
      const width = required(page.viewportSize()).width
      for (let i = 0; i < 6 && (required(await west.boundingBox())).x < right; i++) {
        await page.mouse.move(right + 20, 260)
        await page.mouse.down()
        await page.mouse.move(width - 20, 260, { steps: 8 })
        await page.mouse.up()
      }
      await page.waitForFunction(edge =>
        (document.querySelector<HTMLElement>('.building-marker[title="西端"]') ?? (() => { throw new Error('Missing map element') })()).getBoundingClientRect().left > edge, right)
    }

    await dragToWest()
    await west.click()
    await page.getByRole('heading', { name: '西端' }).waitFor()
    await page.locator('.leaflet-control-zoom-out').click()
    await page.locator('.leaflet-control-zoom-out.leaflet-disabled').waitFor()
    await dragToWest()
    await page.setViewportSize({ width: 1000, height: 800 })
    await page.locator('.directory-column').waitFor({ state: 'detached' })
    await dragToWest()
    await page.keyboard.press('Escape')
    await panel.getByRole('searchbox').waitFor()
    await dragToWest()
  } finally {
    await browser.close()
  }
})

test('地図の移動中に建物を選び直すと最後の選択に移動し、動きを減らす設定では即時に切り替える', async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    page.setDefaultTimeout(5000)
    await openApp(page)
    const list = page.getByRole('list', { name: '建物一覧' })
    const select = (name: string) => list.getByRole('button', { name }).click()
    const pane = page.locator('.leaflet-map-pane')
    const moving = page.locator('.leaflet-zoom-anim, .leaflet-pan-anim')
    await select('工学部1号館')
    await page.locator('.leaflet-zoom-anim').waitFor({ state: 'attached' })
    await select('理学部棟')
    await page.locator('.leaflet-pan-anim').waitFor({ state: 'attached' })
    await moving.waitFor({ state: 'detached' })
    const panel = required(await page.locator('.desktop-detail-panel').boundingBox())
    const selected = page.locator('.building-marker-selected')
    assert.equal(await selected.getAttribute('title'), '理学部棟')
    const pin = required(await selected.boundingBox())
    assert.ok(Math.abs(pin.x + pin.width / 2 - (1280 + panel.x + panel.width) / 2) < 2)

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await pane.evaluate(node => {
      window.animated = false
      new MutationObserver(() => {
        if (node.matches('.leaflet-zoom-anim, .leaflet-pan-anim')) window.animated = true
      }).observe(node, { attributes: true, attributeFilter: ['class'] })
    })
    await select('工学部1号館')
    await page.locator('.brand-button').click()
    await page.locator('.leaflet-control-zoom-out.leaflet-disabled').waitFor()
    assert.equal(await page.evaluate(() => window.animated), false)
  } finally {
    await browser.close()
  }
})

test('PCの建物一覧は閉じる途中でも開き直せて、地図の位置を維持する', async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    page.setDefaultTimeout(5000)
    await openApp(page)
    const panel = page.locator('.desktop-detail-panel')
    const pin = page.locator('.building-marker').first()
    const position = required(await pin.boundingBox())
    const close = page.getByRole('button', { name: '一覧を閉じる', exact: true })
    const open = page.getByRole('button', { name: '一覧を開く', exact: true })
    const duration = () => panel.evaluate(node => getComputedStyle(node).transitionDuration.split(',')[0])
    await close.click()
    assert.equal(await duration(), '0.15s')
    assert.equal(await open.evaluate(node => getComputedStyle(node).animationDuration), '0.12s')
    await panel.waitFor({ state: 'hidden' })
    assert.equal(await panel.evaluate(node => getComputedStyle(node).translate), '-12px')
    assert.deepEqual(required(await pin.boundingBox()), position)
    await open.click()
    assert.equal(await duration(), '0.18s')
    await close.click()
    await open.click()
    await page.waitForFunction(() => getComputedStyle((document.querySelector<HTMLElement>('.desktop-detail-panel') ?? (() => { throw new Error('Missing map element') })())).opacity === '1')
    assert.deepEqual(required(await pin.boundingBox()), position)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await close.click()
    assert.equal(await duration(), '0s')
    assert.equal(await open.evaluate(node => getComputedStyle(node).animationName), 'none')
    await open.click()
    assert.equal(await duration(), '0s')
  } finally {
    await browser.close()
  }
})
