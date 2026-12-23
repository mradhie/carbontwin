import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

const total = (p: Page) => p.locator('.results [data-metric="Traffic CO₂"] strong').innerText()
const open = async (p: Page, q = '') => { await p.goto('./' + q); await expect(p.locator('.results [data-metric="Traffic CO₂"] strong')).not.toHaveText('N/A') }
const settled = (p: Page) => expect(p.locator('.results.stale')).toHaveCount(0)

test('loads under a sub-path without failed local requests and draws the ArcGIS map', async ({ page }) => {
  const bad: string[] = []
  page.on('response', r => { if (r.url().includes('127.0.0.1') && r.status() >= 400) bad.push(r.url()) })
  page.on('pageerror', e => bad.push(String(e)))
  page.on('request', r => { if (r.url().includes('tomtom')) bad.push(r.url()) })
  await open(page)
  await expect(page.locator('.map')).toHaveAttribute('data-map', 'ready', { timeout: 40000 })
  await expect(page.getByText('Synthetic demo data, not real')).toBeVisible()
  await page.waitForTimeout(2500)
  await page.screenshot({ path: 'test-results/main.png' })
  expect(bad).toEqual([])
})
test('drawing on the ArcGIS map recalculates', async ({ page }) => {
  await open(page)
  await expect(page.locator('.map')).toHaveAttribute('data-map', 'ready', { timeout: 40000 })
  const before = await total(page), b = (await page.locator('.map-view').boundingBox())!
  await page.getByRole('button', { name: 'Draw area' }).click()
  await page.waitForTimeout(800)
  const at = (x: number, y: number) => [b.x + b.width * x, b.y + b.height * y] as const
  for (const [x, y] of [[.4, .3], [.6, .3], [.6, .6]]) { await page.mouse.click(...at(x, y)); await page.waitForTimeout(400) }
  await page.mouse.dblclick(...at(.4, .6))
  await expect.poll(() => total(page), { timeout: 15000 }).not.toBe(before)
  await page.waitForTimeout(1500)
  await page.screenshot({ path: 'test-results/drawn.png' })
})
test('dates filter the records and missing history stays missing', async ({ page }) => {
  await open(page, '?map=plan')
  const week = parseFloat(await total(page))
  await page.getByLabel('Start', { exact: true }).fill('2026-12-20')
  await expect(page.getByText('Settings changed')).toBeVisible()
  await page.getByRole('button', { name: 'Analyse' }).click(); await settled(page)
  const d = parseFloat(await total(page)); expect(d).toBeGreaterThan(0); expect(d).toBeLessThan(week / 5)
  await page.getByLabel('Start', { exact: true }).fill('2026-08-01'); await page.getByLabel('End', { exact: true }).fill('2026-08-02')
  await page.getByRole('button', { name: 'Analyse' }).click(); await settled(page)
  expect(await total(page)).toBe('N/A')
  await page.getByLabel('Source').selectOption('estimated_profile'); await page.getByRole('button', { name: 'Analyse' }).click(); await settled(page)
  expect(parseFloat(await total(page))).toBeGreaterThan(0)
  await page.getByLabel('End', { exact: true }).fill('2026-07-01'); await page.getByRole('button', { name: 'Analyse' }).click()
  await expect(page.getByRole('alert')).toContainText('End date is before start date')
})
test('upload, coordinate box and rejection', async ({ page }) => {
  await open(page, '?map=plan')
  const up = (o: unknown) => page.locator('input[type=file]').setInputFiles({ name: 'a.geojson', mimeType: 'application/json', buffer: Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)) })
  await up('{'); await expect(page.getByRole('alert')).toContainText('not valid JSON')
  await up({ type: 'Polygon', coordinates: [[[103.6, 1.5], [103.7, 1.6], [103.7, 1.5], [103.6, 1.6], [103.6, 1.5]]] }); await expect(page.getByRole('alert')).toContainText('crosses itself')
  await up({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[103.635, 1.55], [103.645, 1.55], [103.645, 1.56], [103.635, 1.56], [103.635, 1.55]]] } })
  await expect(page.getByText('123.0 ha selected')).toBeVisible(); await settled(page)
  // Same AOI and week as the backend fixture (case 0).
  const fx = JSON.parse(readFileSync('tests/parity.json', 'utf8')).cases[0].result.emissions.value
  await expect.poll(async () => parseFloat(await total(page))).toBeCloseTo(fx, 1)
  await page.getByText('Enter coordinates').click(); await page.getByLabel('West').fill('103.700'); await page.getByLabel('East').fill('103.710'); await page.getByRole('button', { name: 'Use this box' }).click()
  await expect(page.getByRole('alert')).toContainText('outside the available data area')
})
test('scenario, forecast and every tab', async ({ page }) => {
  await open(page, '?map=plan')
  await page.getByRole('tab', { name: 'Scenario' }).click()
  const a = page.getByTestId('avoided'); await expect(a).toHaveText('0.00 t')
  await page.getByLabel('Traffic reduction by then').fill('20'); await expect(a).not.toHaveText('0.00 t')
  await page.screenshot({ path: 'test-results/scenario.png' })
  for (const t of ['Traffic', 'Vegetation', 'Balance', 'Methods & export']) { await page.getByRole('tab', { name: t }).click(); await page.screenshot({ path: `test-results/tab-${t.slice(0, 5)}.png` }) }
  await page.getByRole('tab', { name: 'Forecast' }).click()
  await expect(page.getByText('says nothing about accuracy')).toBeVisible()
  await page.getByRole('button', { name: /next 7 days/ }).click()
  await expect(page.locator('.results [data-metric="Forecast traffic CO₂"] strong')).toContainText('t CO₂')
  await page.screenshot({ path: 'test-results/forecast.png' })
})
test('exports match the screen', async ({ page }) => {
  await open(page, '?map=plan')
  const shown = parseFloat(await total(page)); await page.getByRole('tab', { name: 'Methods & export' }).click()
  const get = async (n: string) => { const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: n }).click()]); return readFileSync((await d.path())!, 'utf8') }
  const sum = (s: string) => s.trim().split('\n').slice(1).reduce((t, l) => t + Number(l.split(',')[1]), 0)
  expect(sum(await get('Hourly CSV'))).toBeCloseTo(shown, 0); expect(sum(await get('Daily CSV'))).toBeCloseTo(shown, 0)
  const g = JSON.parse(await get('Roads GeoJSON')), c = g.features[0].geometry.coordinates[0][0]; expect(c[0]).toBeGreaterThan(103); expect(c[1]).toBeLessThan(2)
  expect(JSON.parse(await get('Results and sources JSON')).datasets.length).toBe(7)
  await page.emulateMedia({ media: 'print' }); await expect(page.getByRole('heading', { name: 'CarbonTwin report' })).toBeVisible()
})
test('small screen, iframe and keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 }); await page.goto('./?embed=1&map=plan')
  await page.waitForTimeout(800); await page.screenshot({ path: 'test-results/mobile.png' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('button', { name: 'Results', exact: true }).focus(); await page.keyboard.press('Enter')
  await expect(page.locator('.results [data-metric="Traffic CO₂"]')).toBeVisible()
  await page.setViewportSize({ width: 1200, height: 700 })
  await page.setContent('<iframe src="http://127.0.0.1:4173/carbontwin/?embed=1&map=plan" style="width:1150px;height:640px"></iframe>')
  await expect(page.frameLocator('iframe').locator('.results [data-metric="Traffic CO₂"] strong')).toContainText('t CO₂')
})
