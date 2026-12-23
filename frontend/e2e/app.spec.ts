import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
const ready = (p: Page) => expect(p.locator('.cmap').first()).toHaveAttribute('data-map', 'ready', { timeout: 40000 })
const val = (p: Page, id: string) => p.getByTestId(id).first().innerText()
const watch = (page: Page) => {
  const bad: string[] = []
  page.on('response', r => { if (r.url().includes('127.0.0.1') && r.status() >= 400) bad.push(r.url()) })
  page.on('pageerror', e => bad.push(String(e)))
  page.on('request', r => { if (r.url().includes('tomtom')) bad.push(r.url()) })
  return bad
}
const TILE = /server\.arcgisonline\.com.*\/tile\//
for (const [name, url] of [['story', 'story.html?lang=en'], ['analysis', '?aoi=skudai&lang=en'], ['dashboard', 'dashboard.html?lang=en']] as const) test(`${name} loads below a sub-path with a real basemap`, async ({ page }) => {
  const bad = watch(page), tile = page.waitForResponse(r => TILE.test(r.url()) && r.ok(), { timeout: 45000 })
  await page.goto('./' + url); await ready(page); await tile
  await expect(page.getByTestId('co2').first()).not.toHaveText('N/A')
  await expect(page.getByText(/synthetic/i)).toHaveCount(0)
  await page.waitForTimeout(3500); await page.screenshot({ path: `test-results/${name}.png` })
  if (name === 'dashboard') await page.screenshot({ path: 'test-results/dashboard-full.png', fullPage: true })
  expect(bad).toEqual([])
})
test('story chapters scroll, change the map and hand over to Analysis', async ({ page }) => {
  await page.goto('./story.html?lang=en'); await ready(page)
  for (const id of ['counts', 'history', 'today', 'land', 'carbon', 'balance', 'try']) { await page.locator(`#${id}`).scrollIntoViewIfNeeded(); await page.evaluate(i => document.getElementById(i)!.scrollIntoView({ behavior: 'instant' }), id); await expect(page.locator(`#${id}`)).toHaveClass(/on/); await page.waitForTimeout(1800); await page.screenshot({ path: `test-results/story-${id}.png` }) }
  const a = await val(page, 'try'); await page.getByLabel(/Average speed/).fill('20'); await expect.poll(() => val(page, 'try')).not.toBe(a)
  const b = await val(page, 'try'); await page.getByRole('link', { name: 'Continue in Analysis' }).click()
  await expect(page.getByTestId('co2')).toHaveText(b)
})
test('draws an area, changes settings and opens it in the dashboard', async ({ page }) => {
  await page.goto('./?lang=en'); await ready(page)
  const b = (await page.locator('.cmap-view').boundingBox())!, at = (x: number, y: number) => [b.x + b.width * x, b.y + b.height * y] as const
  await page.getByRole('button', { name: 'Draw on map' }).click(); await page.waitForTimeout(900)
  for (const [x, y] of [[.42, .4], [.58, .4], [.58, .6]]) { await page.mouse.click(...at(x, y)); await page.waitForTimeout(400) }
  await page.mouse.dblclick(...at(.42, .6))
  await expect(page.getByTestId('co2')).not.toHaveText('N/A')
  const a = await val(page, 'co2'); await page.getByLabel('Year of traffic counts').selectOption('2021'); await expect.poll(() => val(page, 'co2')).not.toBe(a)
  const c = await val(page, 'co2'); await page.getByRole('link', { name: 'Open in dashboard' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Drawn area'); await expect(page.getByTestId('co2')).toHaveText(c)
})
test('tabs, CSV and upload checks', async ({ page }) => {
  await page.goto('./?aoi=medini&lang=en'); await expect(page.getByTestId('co2')).toBeVisible()
  for (const n of ['Land', 'Balance', 'Scenario', 'Method']) { await page.getByRole('tab', { name: n }).click(); await page.waitForTimeout(500); await page.screenshot({ path: `test-results/tab-${n}.png` }) }
  await expect(page.getByText('Santoro').first()).toBeVisible()
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV' }).click()])
  expect(readFileSync((await d.path())!, 'utf8')).toContain('volume_source')
  const up = (g: unknown) => page.locator('input[type=file]').setInputFiles({ name: 'a.geojson', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(g)) })
  const sq = (x: number, y: number) => ({ type: 'Polygon', coordinates: [[[x, y], [x + .01, y], [x + .01, y + .01], [x, y + .01], [x, y]]] })
  await up(sq(103.8, 1.35)); await expect(page.getByRole('alert')).toContainText('outside Johor Bahru'); await up({ type: 'Point' }); await expect(page.getByRole('alert')).toContainText('GeoJSON polygon')
  await up(sq(103.65, 1.53)); await expect(page.getByRole('alert')).toHaveCount(0); await expect(page.locator('.results h2')).toContainText('Uploaded area')
})
test('now: the estimate runs, live speeds replace the assumption, the key is not saved', async ({ page }) => {
  let calls = 0, reject = true
  await page.route('https://api.tomtom.com/**', r => { calls++; return reject ? r.fulfill({ status: 403, body: '{}' }) : r.fulfill({ json: { flowSegmentData: { currentSpeed: 14, freeFlowSpeed: 70, confidence: 1 } } }) })
  await page.goto('./?aoi=skudai&lang=en'); await page.getByRole('tab', { name: 'Now' }).click()
  await expect(page.getByText('Estimate, not a measurement.')).toBeVisible(); expect(calls).toBe(0)
  const rate = await val(page, 'rate'), go = async () => { await page.getByLabel(/TomTom API key/).fill('test-key-123'); await page.getByRole('button', { name: 'Connect' }).click() }
  await go(); await expect(page.getByRole('alert')).toContainText('rejected')
  reject = false; await go(); await expect(page.getByText('Live speed, average volume.')).toBeVisible(); await expect.poll(() => val(page, 'rate')).not.toBe(rate)
  expect(calls).toBeLessThanOrEqual(24); expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain('test-key')
  await page.waitForTimeout(800); await page.screenshot({ path: 'test-results/live.png' })
})
test('Malay, embed and phone width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  for (const u of ['story.html', 'index.html', 'dashboard.html']) {
    await page.goto(`./${u}?lang=ms&embed=1&aoi=medini`); await expect(page.getByRole('link', { name: 'Papan pemuka' }).first()).toBeVisible(); await expect(page.getByTestId('co2').first()).toBeVisible(); await expect(page.locator('.brand')).toBeHidden()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), u).toBeLessThanOrEqual(0)
    await page.waitForTimeout(2500); await page.screenshot({ path: `test-results/phone-${u}.png` })
  }
})
