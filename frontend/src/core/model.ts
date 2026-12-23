/** Carbon model on open data. Runs in the browser. tests/model.test.ts checks it against an independent Python calculation. */
import * as G from '../engine/geo'
import type { Aoi } from '../types'

export interface Grid { x0: number; y0: number; dx: number; dy: number; nx: number; ny: number }
export interface VehicleType { id: string; fuel?: 'petrol' | 'diesel'; abcd?: number[]; min?: number; max?: number; constant_kg_per_km?: number }
export interface Pack {
  manifest: any
  roads: { classes: string[]; roads: [string, number, number, string | null, [number, number][]][] }
  places: { id: string; en: string; ms: string; geometry: Aoi }[]
  traffic: { years: number[]; stations: Record<string, { name: string; adt: number[] }>; mix_types: string[]; mix_pct: Record<string, number[]>; modelled_classes: string[]; source: any }
  factors: { vehicle: { speed_kmh: { default: number; low_emission: number; high_emission: number }; co2_kg_per_litre: Record<string, number>; types: VehicleType[]; sources: string[]; limit: string }; carbon: { carbon_fraction: { value: number; source: string }; rates_tco2_ha_yr: Record<string, { v: number[]; source: string }>; unit_note: string; limit: string } }
  cover: Uint8Array
  biomass: Uint16Array
}
export type Basis = 'counted' | 'modelled' | 'user' | 'none'
export interface Road { name: string; cls: string; km: number; share: number; station: string | null; basis: Basis; adt: number | null; speed: number; live: boolean; co2_t_yr: number | null; paths: number[][][] }
export type Range = { value: number | null; low: number | null; high: number | null }
export interface Options { year: number; speed: number; adtByClass?: Partial<Record<string, number>>; liveSpeed?: Record<string, number> }
export interface Result {
  area_ha: number; inside_share: number; year: number
  cover_ha: Record<string, number>; landuse_ha: Record<string, number>; open_land_ha: number
  roads: Road[]; km: Record<string, number>; km_with_volume: number; km_total: number
  traffic: Range & { per_day_t: number | null; by_type: Record<string, number>; by_basis: Record<string, number>; vkm_day: number; mix_year: string }
  history: { year: number; co2_t: number | null; counted_t: number; modelled_t: number }[]
  stock: Range & { co2_t: number | null; agb_t: number }
  removal: Range & { by_class: Record<string, number> }
  net: Range & { offset_pct: number | null }
}

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)
export const quantile = (a: number[], q: number) => { const s = [...a].sort((x, y) => x - y), p = (s.length - 1) * q, i = Math.floor(p); return s[i] + (p - i) * ((s[i + 1] ?? s[i]) - s[i]) }

/** kg CO2 per vehicle-km at an average speed. Speeds outside a curve's valid range use the nearest valid speed. */
export function factor(t: VehicleType, v: number, co2: Record<string, number>) {
  if (t.constant_kg_per_km !== undefined) return t.constant_kg_per_km
  const s = Math.min(t.max!, Math.max(t.min!, v)), [a, b, c, d] = t.abcd!
  return (a / s + b + c * s + d * s * s) * co2[t.fuel!]
}
/** Shares by vehicle type. The survey exists for 2021-2024; other years use the 2022-2024 mean. */
export function mixFor(p: Pack, year: number): { share: number[]; label: string } {
  const own = p.traffic.mix_pct[year], rows = own ? [own] : [2022, 2023, 2024].map(y => p.traffic.mix_pct[y])
  const m = p.traffic.mix_types.map((_, i) => sum(rows.map(r => r[i])) / rows.length), t = sum(m)
  return { share: m.map(x => x / t), label: own ? String(year) : '2022–2024' }
}
export function meanFactor(p: Pack, year: number, v: number) {
  const { share } = mixFor(p, year)
  return p.traffic.mix_types.map((id, i) => share[i] * factor(p.factors.vehicle.types.find(t => t.id === id)!, v, p.factors.vehicle.co2_kg_per_litre))
}
export const modelledAdt = (p: Pack, year: number) => {
  const i = p.traffic.years.indexOf(year), a = Object.values(p.traffic.stations).map(s => s.adt[i])
  return { low: quantile(a, 0.25), value: quantile(a, 0.5), high: quantile(a, 0.75) }
}

type Row = [number, number][]
/** x-ranges of a lon/lat multipolygon at one latitude (even-odd rule). */
function spans(rings: number[][][], y: number): Row {
  const xs: number[] = []
  for (const r of rings) for (let i = 1; i < r.length; i++) {
    const [x1, y1] = r[i - 1], [x2, y2] = r[i]
    if ((y1 > y) !== (y2 > y)) xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1))
  }
  xs.sort((a, b) => a - b)
  return Array.from({ length: xs.length >> 1 }, (_, i) => [xs[2 * i], xs[2 * i + 1]])
}

export function analyse(p: Pack, aoiIn: unknown, o: Options): Result {
  const { m: raw } = G.parseAoi(aoiIn, 1500)
  const district = p.places[0].geometry
  const isDistrict = JSON.stringify(aoiIn) === JSON.stringify(district)
  const aoi = isDistrict ? raw : G.intersect(raw, G.toMetric(district as any)), ha = G.area(aoi) / 1e4
  if (ha <= 0) throw new G.AoiError('outside')
  const rings = (G.toLonLat(aoi).coordinates as number[][][][]).flat()
  const ys = rings.flat().map(c => c[1]), y0 = Math.min(...ys), y1 = Math.max(...ys)

  // --- land cover and land use: 20 m sample points inside the area, scaled to the exact area
  const g: Grid = p.manifest.cover_grid, C = new Float64Array(16), U = new Float64Array(16)
  let open = 0, n = 0
  for (let r = Math.max(0, Math.floor((g.y0 - y1) / g.dy)); r < Math.min(g.ny, Math.ceil((g.y0 - y0) / g.dy)); r++)
    for (const [a, b] of spans(rings, g.y0 - (r + 0.5) * g.dy)) {
      const c1 = Math.min(g.nx, Math.ceil((b - g.x0) / g.dx - 0.5))
      for (let c = Math.max(0, Math.ceil((a - g.x0) / g.dx - 0.5)); c < c1; c++) {
        const z = p.cover[r * g.nx + c], k = z >> 4, u = z & 15
        C[k]++; U[u]++; n++
        if ((k === 3 || k === 6) && (u === 0 || u === 5 || u === 8)) open++
      }
    }
  const cell = n ? ha / n : 0, named = (names: string[], a: Float64Array, from: number) => Object.fromEntries(names.map((x, i) => [x, a[i] * cell] as const).filter(([, v], i) => i >= from && v > 0))
  const cover = named(p.manifest.cover_classes, C, 1), landuse = named(p.manifest.landuse_classes, U, 0)

  // --- biomass stock: 8 x 8 sub-samples per 100 m pixel
  const b: Grid = p.manifest.biomass_grid, N = b.nx * b.ny, S = 8
  let agb = 0, sd = 0, bn = 0
  for (let r = Math.max(0, Math.floor(((b.y0 - y1) / b.dy) * S)); r < Math.min(b.ny * S, Math.ceil(((b.y0 - y0) / b.dy) * S)); r++) {
    const row = Math.floor(r / S) * b.nx
    for (const [x1, x2] of spans(rings, b.y0 - ((r + 0.5) * b.dy) / S)) {
      const c1 = Math.min(b.nx * S, Math.ceil(((x2 - b.x0) / b.dx) * S - 0.5))
      for (let c = Math.max(0, Math.ceil(((x1 - b.x0) / b.dx) * S - 0.5)); c < c1; c++) { const i = row + Math.floor(c / S); agb += p.biomass[i]; sd += p.biomass[N + i]; bn++ }
    }
  }
  const bc = bn ? ha / bn : 0, cf = p.factors.carbon.carbon_fraction.value
  agb *= bc; sd *= bc

  // --- removal by mapped vegetation
  const by: Record<string, number> = {}, rate = [0, 0, 0]
  for (const [k, f] of Object.entries(p.factors.carbon.rates_tco2_ha_yr)) if (cover[k]) { by[k] = cover[k] * f.v[1]; f.v.forEach((x, i) => { rate[i] += cover[k] * x }) }

  // --- roads and vehicle CO2
  const box = G.bounds(aoi), ma = modelledAdt(p, o.year), yi = p.traffic.years.indexOf(o.year)
  const sp = p.factors.vehicle.speed_kmh, F = (y: number, v: number) => sum(meanFactor(p, y, v))
  const base = F(o.year, o.speed), cache = new Map<number, number>()
  const roads: Road[] = [], km: Record<string, number> = {}, kmB: Record<string, number> = { counted: 0, modelled: 0, user: 0, none: 0 }
  const kmStation: Record<string, number> = {}, byBasis: Record<string, number> = {}
  let kgDay = 0, lo = 0, hi = 0, vkm = 0, modelledShare = 0
  const byType = p.traffic.mix_types.map(() => 0)
  for (const [name, ci, w, station, pts] of p.roads.roads) {
    const cls = p.roads.classes[ci], line = pts.map(G.fwd)
    if (!line.some(c => c[0] >= box[0] && c[0] <= box[2] && c[1] >= box[1] && c[1] <= box[3]) && !crosses(line, box)) continue
    const parts = isDistrict ? [line] : G.clipLine(line, aoi)
    if (!parts.length) continue
    const L = sum(parts.map(G.lineLength)) / 1000, user = o.adtByClass?.[cls]
    const basis: Basis = station ? 'counted' : user ? 'user' : p.traffic.modelled_classes.includes(cls) ? 'modelled' : 'none'
    const adt = station ? p.traffic.stations[station].adt[yi] : basis === 'user' ? user! : basis === 'modelled' ? ma.value : null
    const live = o.liveSpeed?.[name], v = live ?? o.speed
    km[cls] = (km[cls] ?? 0) + L; kmB[basis] += L
    let kg: number | null = null
    if (adt !== null) {
      if (!cache.has(v)) cache.set(v, v === o.speed ? base : F(o.year, v))
      const x = L * w * adt; kg = x * cache.get(v)!
      vkm += x; kgDay += kg; byBasis[basis] = (byBasis[basis] ?? 0) + (kg * 365) / 1000
      meanFactor(p, o.year, v).forEach((f, i) => { byType[i] += (x * f * 365) / 1000 })
      const k0 = live ? cache.get(v)! : F(o.year, Math.max(sp.low_emission, o.speed)), k1 = live ? cache.get(v)! : F(o.year, Math.min(sp.high_emission, o.speed))
      lo += L * w * (basis === 'modelled' ? ma.low : adt) * k0; hi += L * w * (basis === 'modelled' ? ma.high : adt) * k1
      if (station) kmStation[station] = (kmStation[station] ?? 0) + L * w
      if (basis === 'modelled') modelledShare += L * w
    }
    roads.push({ name, cls, km: L, share: w, station, basis, adt, speed: v, live: live !== undefined, co2_t_yr: kg === null ? null : (kg * 365) / 1000, paths: isDistrict ? [pts] : parts.map(q => q.map(G.inv)) })
  }
  const total = sum(Object.values(km)), withV = total - kmB.none, E = withV > 0 ? (kgDay * 365) / 1000 : null, t = (x: number) => (x * 365) / 1000
  const history = p.traffic.years.map((y, i) => {
    const k = F(y, o.speed), c = t(sum(Object.entries(kmStation).map(([s, L]) => L * p.traffic.stations[s].adt[i])) * k), m = t(modelledShare * modelledAdt(p, y).value * k)
    return { year: y, co2_t: kmB.counted + kmB.modelled > 0 ? c + m : null, counted_t: c, modelled_t: m }
  })
  const sorted = (x: Record<string, number>) => Object.fromEntries(Object.entries(x).sort((a, b) => b[1] - a[1]))
  const R = rate[1]
  return {
    area_ha: ha, inside_share: ha / (G.area(raw) / 1e4), year: o.year, cover_ha: sorted(cover), landuse_ha: sorted(landuse), open_land_ha: open * cell,
    roads, km, km_with_volume: withV, km_total: total,
    traffic: { value: E, low: E === null ? null : t(lo), high: E === null ? null : t(hi), per_day_t: E === null ? null : kgDay / 1000, by_type: Object.fromEntries(p.traffic.mix_types.map((x, i) => [x, byType[i]])), by_basis: byBasis, vkm_day: vkm, mix_year: mixFor(p, o.year).label },
    history,
    stock: { value: agb * cf, low: Math.max(0, agb - sd) * cf, high: (agb + sd) * cf, co2_t: (agb * cf * 44) / 12, agb_t: agb },
    removal: { value: R, low: rate[0], high: rate[2], by_class: sorted(by) },
    net: E === null ? { value: null, low: null, high: null, offset_pct: null } : { value: E - R, low: t(lo) - rate[2], high: t(hi) - rate[0], offset_pct: E > 0 ? (100 * R) / E : null },
  }
}
const crosses = (l: G.P[], b: G.Box) => {
  const x = l.map(c => c[0]), y = l.map(c => c[1])
  return Math.min(...x) <= b[2] && Math.max(...x) >= b[0] && Math.min(...y) <= b[3] && Math.max(...y) >= b[1]
}

export interface Scenario { years: number; growth: number; ev: number; cut: number; plant: number }
/** What-if projection. Every setting is the user's assumption, not a forecast. */
export function project(p: Pack, r: Result, s: Scenario) {
  const E = r.traffic.value, bt = r.traffic.by_type, rate = p.factors.carbon.rates_tco2_ha_yr.tree.v[1]
  if (s.plant > r.open_land_ha + 1e-9) throw new Error('plant')
  return Array.from({ length: s.years + 1 }, (_, i) => {
    const g = (1 + s.growth / 100) ** i, ph = i / s.years, ev = 1 - (s.ev / 100) * ph, cut = 1 - (s.cut / 100) * ph
    const e = E === null ? null : sum(Object.entries(bt).map(([k, v]) => v * (k === 'car' || k === 'motorcycle' ? ev : 1))) * g * cut
    const add = s.plant * rate * Math.min(1, i / 10)
    return { year: r.year + i, base_t: E === null ? null : E * g, scenario_t: e, removal_t: r.removal.value! + add, net_t: e === null ? null : e - r.removal.value! - add }
  })
}
