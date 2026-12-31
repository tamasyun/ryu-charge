import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, expect } from '@playwright/test'
import { build, preview } from 'vite'

let outDir: string
let server: import('vite').PreviewServer
let baseURL: string
let manifest: import('vite').Manifest

before(async () => {
  outDir = await mkdtemp(join(tmpdir(), 'ryu-charge-test-bundle-'))
  await build({ build: { outDir, manifest: true }, logLevel: 'silent' })
  manifest = JSON.parse(await readFile(join(outDir, '.vite/manifest.json'), 'utf8'))
  server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0 }, logLevel: 'silent' })
  const address = server.httpServer?.address()
  assert.ok(address && typeof address !== 'string')
  baseURL = `http://127.0.0.1:${address.port}`
})

after(async () => {
  await server?.close()
  if (outDir) await rm(outDir, { recursive: true, force: true })
})

test('the built page offers a stable home screen launch URL and usable phone icons', async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ isMobile: true, viewport: { width: 393, height: 852 } })
    await page.route('**/*', route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort())
    await page.goto(baseURL + '/?building=b1&room=r1')

    const session = await page.context().newCDPSession(page)
    const { manifest: app, data, errors } = await session.send('Page.getAppManifest')
    assert.deepEqual(errors, [])
    assert.equal(app.name, '琉CHARGE')
    assert.equal(app.startUrl, baseURL + '/')
    assert.equal(app.id, app.startUrl)
    assert.ok(data)
    expect(JSON.parse(data)).toMatchObject({
      display: 'standalone',
      icons: expect.arrayContaining([expect.objectContaining({ purpose: 'maskable', sizes: '512x512' })]),
    })

    const apple = page.locator('link[rel="apple-touch-icon"]')
    const href = await apple.getAttribute('href')
    assert.ok(href)
    const icons = app.icons ?? []
    assert.ok(icons.some(icon => icon.sizes === '192x192'))
    assert.ok(icons.some(icon => icon.sizes === '512x512'))
    for (const icon of [{ url: href, sizes: '180x180' }, ...icons]) {
      const size = await page.evaluate(async url => {
        const image = new Image()
        image.src = url
        await image.decode()
        return image.naturalWidth + 'x' + image.naturalHeight
      }, icon.url)
      assert.equal(size, icon.sizes, icon.url)
    }
  } finally {
    await browser.close()
  }
})

test('production delays optional features and recovers when a deployed chunk disappears', async () => {
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    page.setDefaultTimeout(8000)
    await page.addInitScript(() => {
      Object.defineProperty(window, 'PublicKeyCredential', { value: undefined, configurable: true })
    })
    const seen = new Set()
    let documentLoads = 0
    let failLoginChunk = true
    const loginChunk = '/' + manifest['src/features/account/LoginDialog.tsx'].file
    const demoChunk = '/' + manifest['src/data/demo/account.ts'].file

    await page.route('**/*', route => {
      const url = new URL(route.request().url())
      if (url.origin !== baseURL) {
        if (url.pathname.startsWith('/rest/v1/')) return route.fulfill({ json: [], headers: { 'access-control-allow-origin': baseURL } })
        return route.abort()
      }
      if (url.pathname === '/') documentLoads++
      seen.add(url.pathname)
      if (failLoginChunk && url.pathname === loginChunk) return route.fulfill({ status: 404 })
      return route.continue()
    })

    await page.goto(baseURL)
    const login = page.getByRole('button', { name: 'ログイン', exact: true })
    await expect(login).toBeVisible()
    for (const id of [
      'src/features/account/LoginDialog.tsx', 'src/features/account/AccountSettingsDialog.tsx',
      'src/features/account/ProfileDialog.tsx', 'src/features/account/DeleteAccountForm.tsx',
      'src/features/campus/BuildingRooms.tsx', 'src/features/campus/BuildingDataForm.tsx',
      'src/features/reviews/ReviewForm.tsx', 'src/features/photos/PhotoLightbox.tsx',
      'src/data/images/imageProcessor.ts', 'src/data/demo/account.ts',
    ]) {
      assert.equal(seen.has('/' + manifest[id].file), false, `Loaded on the initial page: ${id}`)
    }

    const reloaded = page.waitForEvent('framenavigated', frame => frame === page.mainFrame())
    await login.click()
    await reloaded
    await expect(login).toBeVisible()
    assert.equal(documentLoads, 2)

    // With the same build still served, a second failure keeps the map available.
    await login.click()
    const reload = page.getByRole('button', { name: 'ページを再読み込み' })
    await expect(reload).toBeVisible()
    await expect(page.locator('.leaflet-container')).toBeVisible()
    assert.equal(documentLoads, 2)

    failLoginChunk = false
    await reload.click()
    await login.click()
    const email = page.getByLabel('大学のメールアドレス')
    await expect(email).toBeVisible()
    assert.equal(seen.has(demoChunk), false)

    await email.fill('demo@example.com')
    await page.getByRole('dialog').locator('form').getByRole('button', { name: 'ログイン', exact: true }).click()
    const notice = page.getByRole('dialog', { name: 'デモアカウントのご案内' })
    await expect(notice).toContainText('デモアカウントでログインしました')
    await notice.getByRole('button', { name: '閉じる', exact: true }).click()
    await expect(page.getByRole('button', { name: 'デモアカウントのアカウント設定' })).toBeVisible()
    assert.equal(seen.has(demoChunk), true)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('button', { name: 'デモアカウントのアカウント設定' })).toBeVisible()
  } finally {
    await browser.close()
  }
})
