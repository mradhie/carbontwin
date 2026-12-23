import { readFileSync } from 'node:fs'
import type { DemoData } from '../src/types'
const rd = (n: string) => JSON.parse(readFileSync(new URL(`../public/demo/${n}`, import.meta.url), 'utf8'))
export const demo: DemoData = {
  manifest: rd('manifest.json'), factors: rd('factors.json'), profiles: rd('profiles.json'), traffic: rd('traffic.json'), agb: rd('agb.json'), forecast: rd('forecast.json'),
  roads: rd('roads.geojson'), landuse: rd('landuse.geojson'), vegetation: rd('vegetation.geojson'),
}
