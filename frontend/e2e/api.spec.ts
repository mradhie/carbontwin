import { expect, test } from '@playwright/test'
// Run with API_UI_URL pointing at a build made with VITE_API_URL. See README.
test.skip(!process.env.API_UI_URL, 'API_UI_URL is not set')
test('same numbers from the API as from the browser demo, and a clear fallback', async ({ page }) => {
  await page.goto(process.env.API_UI_URL! + '?map=plan')
  const kpi = page.locator('.results [data-metric="Traffic CO₂"] strong')
  await expect(kpi).toContainText('t CO₂'); const local = await kpi.innerText()
  await page.route('**/v1/catalog', r => r.abort(), { times: 1 })
  await page.getByRole('button', { name: 'Connect to API' }).click()
  await expect(page.getByText('The bundled demo stays active')).toBeVisible(); await expect(kpi).toHaveText(local)
  await page.getByRole('button', { name: 'Connect to API' }).click()
  await expect(page.getByText('API connected')).toBeVisible(); await expect(kpi).toHaveText(local)
  await page.getByRole('tab', { name: 'Scenario' }).click(); await page.getByLabel('Traffic reduction by then').fill('20')
  await expect(page.getByTestId('avoided')).not.toHaveText('0.00 t')
})
