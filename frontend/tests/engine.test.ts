import { expect, it } from 'vitest'
import * as G from '../src/engine/geo'
import { analyse, factorAt, period, project, SCENARIO_DEFAULTS, yearFraction } from '../src/engine/demoEngine'
import { demo } from './load'

const NOW = Date.parse('2026-12-23T04:00:00Z')
const box = (a: number, b: number, c: number, d: number) => ({ type: 'Polygon' as const, coordinates: [[[a, b], [c, b], [c, d], [a, d], [a, b]] as [number, number][]] })
const sq = box(103.635, 1.55, 103.645, 1.56)

it('clips a 2 km line to 1 km, handles holes and drops touches', () => {
  expect(G.lineLength(G.clipLine([[0, 0], [2000, 0]], G.boxMP([500, -10, 1500, 10]))[0])).toBeCloseTo(1000, 9)
  const h: G.MP = [[G.boxMP([0, -100, 1000, 100])[0][0], G.boxMP([400, -50, 600, 50])[0][0]]]
  expect(G.clipLine([[0, 0], [1000, 0]], h).reduce((s, l) => s + G.lineLength(l), 0)).toBeCloseTo(800, 9)
  expect(G.clipLine([[-100, 0], [0, 0]], G.boxMP([0, -10, 10, 10]))).toEqual([])
  expect(G.boxOverlap(h, [300, 0, 500, 200])).toBeCloseTo(200 * 100 - 100 * 50, 9)
})
it('interpolates factors and refuses to extrapolate', () => {
  expect(factorAt(30, [10, 50], [0.4, 0.2])).toBeCloseTo(0.3); expect(factorAt(50, [10, 50], [0.4, 0.2])).toBe(0.2); expect(factorAt(5, [10, 50], [0.4, 0.2])).toBeNaN()
})
it('uses Kuala Lumpur days', () => {
  const [a, b] = period({ aoi: sq, traffic_mode: 'recorded_or_imported', start_date: '2026-12-14', end_date: '2026-12-20' }, NOW)
  expect(new Date(a).toISOString()).toBe('2026-12-13T16:00:00.000Z'); expect((b - a) / 36e5).toBe(168); expect(yearFraction(a, b)).toBeCloseTo(7 / 365, 12)
})
it('rejects bad AOIs', () => {
  for (const g of [{ type: 'Point' }, { type: 'Polygon', coordinates: [] }, box(1.55, 103.6, 1.56, 103.7), { type: 'Polygon', coordinates: [[[103.6, 1.5], [103.7, 1.6], [103.7, 1.5], [103.6, 1.6], [103.6, 1.5]]] }]) expect(() => G.parseAoi(g)).toThrow(G.AoiError)
  expect(() => analyse(demo, { aoi: box(103.7, 1.55, 103.71, 1.56), traffic_mode: 'current' }, NOW)).toThrow('outside')
})
it('does not invent data for dates without records', () => {
  const r = analyse(demo, { aoi: sq, traffic_mode: 'recorded_or_imported', start_date: '2026-08-01', end_date: '2026-08-01' }, NOW)
  expect(r.emissions.value).toBeNull(); expect(r.balance.value).toBeNull()
})
it('scenario respects area limits', () => {
  const r = analyse(demo, { aoi: sq, traffic_mode: 'recorded_or_imported', start_date: '2026-12-14', end_date: '2026-12-14' }, NOW)
  expect(() => project(r, { ...SCENARIO_DEFAULTS, added_ha: 999 }, demo.factors.carbon)).toThrow('plantable')
  expect(project(r, SCENARIO_DEFAULTS, demo.factors.carbon).at_horizon.avoided_co2_t).toBeCloseTo(0, 12)
})
