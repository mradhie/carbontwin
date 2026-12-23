import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { analyse, factor, meanFactor, mixFor, modelledAdt, project } from '../src/core/model'
import { pack, raw } from './pack'
import ref from './reference.json'
const p = pack(), o = { year: 2025, speed: 40 }, place = (id: string) => p.places.find(x => x.id === id)!.geometry
const near = (a: number, b: number, rel: number, abs = 0) => expect(Math.abs(a - b), `${a} vs ${b}`).toBeLessThanOrEqual(Math.max(Math.abs(b) * rel, abs))
const res = Object.fromEntries(p.places.map(x => [x.id, analyse(p, x.geometry, o)]))

it('files match the checksums in the manifest', () => { for (const [n, h] of Object.entries(p.manifest.sha256)) expect(createHash('sha256').update(readFileSync(raw(n))).digest('hex')).toBe(h) })
it('is labelled as open data', () => { expect(p.manifest.data_status).toBe('open_data'); expect(p.cover.length).toBe(p.manifest.cover_grid.nx * p.manifest.cover_grid.ny); expect(p.biomass.length).toBe(2 * p.manifest.biomass_grid.nx * p.manifest.biomass_grid.ny) })
describe.each(Object.entries(ref))('%s agrees with the Python calculation from the original sources', (id, q: any) => {
  const r = res[id]
  it('area', () => near(r.area_ha, q.area_ha, 1e-4))
  it('land cover and land use', () => { for (const [k, v] of Object.entries(q.cover_ha)) near(r.cover_ha[k] ?? 0, v as number, 0.03, q.area_ha * 0.002); for (const [k, v] of Object.entries(q.landuse_ha)) near(r.landuse_ha[k] ?? 0, v as number, 0.03, q.area_ha * 0.002) })
  it('biomass', () => near(r.stock.agb_t, q.agb_t, 0.005))
  it('road length by class', () => { for (const [k, v] of Object.entries(q.road_km)) near(r.km[k] ?? 0, v as number, 0.01, 0.1) })
  it('counted corridor length', () => { for (const [k, v] of Object.entries(q.station_adt_km)) near(r.roads.filter(x => x.station === k).reduce((s, x) => s + x.km * x.share, 0), v as number, 0.01, 0.05) })
})
it('reproduces the UK car factor by hand', () => {
  const car = p.factors.vehicle.types[0], co2 = p.factors.vehicle.co2_kg_per_litre
  near(factor(car, 40, co2), (0.4519468 / 40 + 0.096046026 - 0.0010940781 * 40 + 7.2459915e-6 * 1600) * 2.33955, 1e-9)
  expect(factor(car, 5, co2)).toBe(factor(car, 10, co2))
  near(factor(car, 40, co2), 0.16084, 0.1) // the UK average petrol car, 2026
})
it('computes a counted road by hand', () => {
  const r = res.skudai, k = meanFactor(p, 2025, 40).reduce((a, b) => a + b), x = r.roads.find(q => q.station === 'JR204')!
  near(x.co2_t_yr!, (x.km * x.share * 111999 * k * 365) / 1000, 1e-9); expect(x.basis).toBe('counted')
})
it('uses published mix years and quartiles', () => {
  expect(mixFor(p, 2023).label).toBe('2023'); expect(mixFor(p, 2025).label).toBe('2022–2024'); near(mixFor(p, 2025).share.reduce((a, b) => a + b), 1, 1e-12)
  const m = modelledAdt(p, 2025); expect(m.value).toBe((22180 + 22348) / 2); expect(m.low).toBeLessThan(m.value); expect(m.high).toBeGreaterThan(m.value)
})
it('keeps roads without a count out of the total and accepts a user volume', () => {
  const r = res.district; expect(r.roads.filter(x => x.cls === 'motorway' && !x.station).every(x => x.adt === null && x.co2_t_yr === null)).toBe(true); expect(r.km_with_volume).toBeLessThan(r.km_total)
  const u = analyse(p, place('district'), { ...o, adtByClass: { motorway: 50000 } }); expect(u.traffic.value!).toBeGreaterThan(r.traffic.value!); expect(u.traffic.by_basis.user).toBeGreaterThan(0)
})
it('ranges bracket the value; history and totals agree; stock never enters the balance', () => {
  for (const r of Object.values(res)) {
    if (r.traffic.value !== null) {
      expect(r.traffic.low!).toBeLessThanOrEqual(r.traffic.value); expect(r.traffic.high!).toBeGreaterThanOrEqual(r.traffic.value)
      near(r.history.at(-1)!.co2_t!, r.traffic.value, 1e-9); near(Object.values(r.traffic.by_type).reduce((a, b) => a + b), r.traffic.value, 1e-9); near(r.net.value!, r.traffic.value - r.removal.value!, 1e-9)
    }
    expect(r.stock.low!).toBeLessThanOrEqual(r.stock.value!); expect(r.removal.low!).toBeLessThanOrEqual(r.removal.high!)
  }
})
it('returns N/A, not zero, where there is no road', () => {
  const sq = (x: number, y: number, d: number) => ({ type: 'Polygon', coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] })
  const tree = p.roads.roads, only = analyse({ ...p, roads: { ...p.roads, roads: [] } }, sq(103.65, 1.5, 0.01), o)
  expect(tree.length).toBeGreaterThan(100); expect(only.traffic.value).toBeNull(); expect(only.net.value).toBeNull(); expect(only.history.every(h => h.co2_t === null)).toBe(true)
  expect(() => analyse(p, sq(103.8, 1.35, 0.01), o)).toThrow('outside') // Singapore
})
it('live speed changes only the sampled road', () => {
  const a = res.skudai, b = analyse(p, place('skudai'), { ...o, liveSpeed: { 'Lebuhraya Skudai': 12 } })
  expect(b.traffic.value!).toBeGreaterThan(a.traffic.value!); expect(b.roads.filter(x => x.live).every(x => x.name === 'Lebuhraya Skudai')).toBe(true)
})
it('scenario starts at the baseline and rejects more planting than open land', () => {
  const r = res.medini, s = project(p, r, { years: 10, growth: 0, ev: 100, cut: 0, plant: 0 })
  near(s[0].scenario_t!, r.traffic.value!, 1e-9); expect(s[10].scenario_t!).toBeLessThan(r.traffic.value!); expect(() => project(p, r, { years: 10, growth: 0, ev: 0, cut: 0, plant: r.open_land_ha + 1 })).toThrow()
})
