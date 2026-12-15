import { after, before, test } from 'node:test'
import { chromium, expect, webkit } from '@playwright/test'
import { createServer } from 'vite'

let server, url
before(async () => {
  server = await createServer({
    server: { host: '127.0.0.1', port: 0, watch: null },
    cacheDir: 'node_modules/.vite-weekly-hours', logLevel: 'error',
  })
  await server.listen()
  url = `http://127.0.0.1:${server.httpServer.address().port}/preview/room-hours/`
})
after(async () => { await server?.close() })

for (const [engine, width] of [[chromium, 1280], [webkit, 375]]) {
  test(`${engine.name()}: adjust and preview a weekly schedule at ${width}px`, async () => {
    const browser = await engine.launch()
    try {
      const page = await browser.newPage({ viewport: { width, height: 812 }, hasTouch: width < 700 })
      page.setDefaultTimeout(8000)
      await page.route('https://**/*', route => route.abort())
      await page.goto(url + '#add')
      const rows = page.locator('.hours-row')
      const first = rows.first()
      const value = first.locator('.hours-value')
      const button = name => page.getByRole('button', { name, exact: true })
      await expect(rows).toHaveCount(7)
      await expect(page.getByText('対象学部 工学部')).toBeVisible()
      await expect(page.getByRole('combobox')).toHaveCount(0)
      await expect(value).toHaveText('9:00–17:00')

      async function drag(target, hours) {
        const track = await first.locator('.hours-track').boundingBox()
        const box = await target.boundingBox()
        const x = box.x + box.width / 2, y = box.y + box.height / 2
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(x + track.width * hours / 24, y, { steps: 6 })
        await page.mouse.up()
      }

      await drag(first.locator('.hours-thumb').first(), -2)
      await expect(value).toHaveText('7:00–17:00')
      await drag(first.locator('.hours-thumb').last(), 1)
      await expect(value).toHaveText('7:00–18:00')
      await drag(first.locator('.hours-move'), 2)
      await expect(value).toHaveText('9:00–20:00')
      await value.click()
      await page.getByLabel('月曜日の開始時刻を指定').selectOption({ label: '8:15' })
      await button('月〜金にコピー').click()
      await expect(rows.nth(4)).toContainText('8:15–20:00')
      const saturday = button('土曜日の利用')
      if (width < 700) await saturday.tap()
      else await saturday.click()
      await rows.nth(5).locator('.hours-value').click()
      await button('終日').click()
      await button('追加する').click()
      await expect(page.getByRole('slider')).toHaveCount(0)
      await expect(rows.nth(5)).toContainText('終日')
      await expect(rows.nth(6)).toContainText('利用不可')
      await expect(rows.first()).toContainText('8:15–20:00')
      await button('編集する').click()
      await button('月曜日の利用').click()
      await button('キャンセル').click()
      await expect(rows.first()).toContainText('8:15–20:00')
      await button('編集する').click()
      await button('月曜日の利用').click()
      await button('保存する').click()
      await expect(rows.first()).toContainText('利用不可')
      await page.reload()
      await expect(rows.first()).toContainText('9:00–17:00')
    } finally { await browser.close() }
  })
}
