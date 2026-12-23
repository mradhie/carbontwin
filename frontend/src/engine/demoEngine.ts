/** Browser analysis of the bundled synthetic data. Mirrors backend/app/engine.py; tests/parity.test.ts compares both. */
import type { DemoData, Req, Result, ScenarioResult, ScenarioSettings, Segment, Status } from '../types'
import * as G from './geo'

const H = 3600e3, KL = 8 * H, C2CO2 = 44 / 12, MIN_COVERAGE = 0.8
const iso = (t: number) => new Date(t).toISOString().replace('.000Z', 'Z')
const status = (f: number): Status => f <= 0 ? 'unavailable' : f >= 1 - 1e-9 ? 'complete' : 'partial'
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)
const vals = (o: Record<string, number>) => sum(Object.values(o))
const sorted = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a < b ? -1 : 1))

export function period(r: Req, now: number): [number, number, boolean] {
  if (!r.start_date || !r.end_date) throw new Error('Choose a start and end date')
  const d = (s: string) => Date.parse(s + 'T00:00:00Z') - KL
  const s0 = d(r.start_date), e0 = d(r.end_date)
  if (!Number.isFinite(s0) || !Number.isFinite(e0)) throw new Error('Choose a valid start and end date')
  if (e0 < s0) throw new Error('End date is before start date')
  if ((e0 - s0) / (24 * H) + 1 > 92) throw new Error('Period is longer than 92 days')
  const a = s0 + (r.start_hour ?? 0) * H
  let b = e0 + (r.end_hour ?? 24) * H, cut = false
  if (b <= a) throw new Error('End time must be after start time')
  if (r.traffic_mode !== 'forecast') {
    if (a >= now) throw new Error('Period is in the future. Use forecast or scenario mode.')
    if (b > now) { b = now; cut = true }
  }
  return [a, b, cut]
}
export function yearFraction(a: number, b: number) {
  let t = 0, s = a
  while (s < b) {
    const y = new Date(s + KL).getUTCFullYear(), e = Math.min(b, Date.UTC(y + 1, 0, 1) - KL)
    t += (e - s) / (24 * H) / (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 366 : 365)
    s = e
  }
  return t
}
export function factorAt(v: number, sp: number[], f: number[]) {
  if (!(v >= sp[0] && v <= sp[sp.length - 1])) return NaN
  let k = 0
  while (k < sp.length - 2 && sp[k + 1] <= v) k++
  return f[k] + ((v - sp[k]) / (sp[k + 1] - sp[k])) * (f[k + 1] - f[k])
}

export function analyse(d: DemoData, req: Req, now = Date.now()): Result {
  const { m: aoi, notes } = G.parseAoi(req.aoi)
  const A = G.area(aoi), ha = A / 1e4, mode = req.traffic_mode
  const inside = G.area(G.intersect(aoi, G.toMetric(d.manifest.coverage))) / A
  if (inside <= 0) throw new G.AoiError('AOI is outside the available data area')
  if (inside < 1 - 1e-6) notes.push(`Only ${(inside * 100).toFixed(1)}% of the AOI is inside the available data area. Results cover that part only.`)
  const T = d.traffic, t0 = Date.parse(T.start_utc), isRate = mode === 'current'
  let a: number, b: number, truncated = false
  if (isRate) {
    a = t0 + (T.hours - 1) * H; b = a + H
    notes.push(`Rate for the latest stored hour (${iso(a)}), not a period total.`)
  } else [a, b, truncated] = period(req, now)
  if (truncated) notes.push('The period includes today, so it stops at the current time.')
  const bins: { t: number; h: number }[] = []
  for (let t = Math.floor(a / H) * H; t < b; t += H) bins.push({ t, h: (Math.min(t + H, b) - Math.max(t, a)) / H })
  const hours = sum(bins.map(x => x.h))

  // --- traffic ---
  const pr = d.profiles, cats: string[] = pr.categories, ef = d.factors.emission
  let ql = T.volume_rel_low, qh = T.volume_rel_high
  type Get = (i: number) => { v: number; q: number; prov: string }
  let source: (p: any) => Get
  const num = (x: any) => typeof x === 'number' ? x : NaN
  if (mode === 'estimated_profile') {
    ql = pr.volume_rel_low; qh = pr.volume_rel_high
    source = p => i => {
      const l = new Date(bins[i].t + KL), day = l.getUTCDay(), dt = day === 6 ? 'saturday' : day === 0 ? 'sunday' : 'weekday', h = l.getUTCHours(), ds = l.toISOString().slice(0, 10)
      const ok = pr.valid_from <= ds && ds <= pr.valid_to
      return { prov: 'modelled_profile', v: ok ? p.free_flow_kmh * pr.speed_fraction[p.road_class][dt][h] : NaN, q: ok ? pr.aadt_by_class[p.road_class] * pr.day_multiplier[dt] * pr.hour_share[dt][h] : NaN }
    }
  } else if (mode === 'forecast') {
    const f = d.forecast
    if (!f || f.status === 'unavailable') throw new Error('Forecast is unavailable: ' + (f?.reason ?? 'no model has been trained'))
    const s0 = Date.parse(f.issued_at_utc)
    if (!bins.some(x => x.t >= s0 && x.t < s0 + f.horizon_hours * H)) throw new Error('The period is outside the forecast horizon')
    ql = f.volume_rel_low; qh = f.volume_rel_high
    source = p => { const s = f.segments[p.segment_id] ?? {}; return i => { const k = (bins[i].t - s0) / H; return { prov: f.status, v: num(s.speed?.[k]), q: num(s.volume?.[k]) } } }
  } else source = p => { const s = T.segments[p.segment_id]; return i => { const k = (bins[i].t - t0) / H; return { prov: 'synthetic_demo', v: num(s?.speed?.[k]), q: num(s?.volume?.[k]) } } }

  const series = bins.map(() => 0), covS = bins.map(() => 0), byCat = cats.map(() => 0)
  const byClass: Record<string, number> = {}, lenClass: Record<string, number> = {}, gaps: Record<string, number> = {}
  let exp = 0, cov = 0, spc = 0, voc = 0
  const lines: { g: G.P[][]; k: number | null }[] = [], segments: Segment[] = []
  for (const f of [...d.roads.features].sort((x, y) => x.properties.segment_id < y.properties.segment_id ? -1 : 1)) {
    const p = f.properties, g = G.clipLine(f.geometry.coordinates.map(G.fwd), aoi), len = sum(g.map(G.lineLength))
    if (!g.length) continue
    const L = len / 1000, get = source(p), share: number[] = pr.vehicle_share[p.road_class]
    let kg = 0, ck = 0, ek = 0, vs = 0, vn = 0, veh = 0, qn = 0, prov = ''
    bins.forEach(({ h }, i) => {
      const { v, q, prov: pv } = get(i), kh = L * h
      prov = pv; ek += kh
      if (!isNaN(v)) { spc += kh; vs += v; vn++ }
      if (!isNaN(q)) { voc += kh; veh += q * h; qn++ }
      let why = ''
      const e = cats.map((c, k) => q === 0 ? 0 : L * h * q * share[k] * (req.ef_method === 'constant' ? ef.categories[c].constant_kg_per_vkm : factorAt(v, ef.speeds_kmh, ef.categories[c].factors_kg_per_vkm)))
      if (e.some(isNaN)) why = isNaN(q) ? 'missing_volume' : isNaN(v) ? 'missing_speed' : 'speed_outside_factor_range'
      if (why) { gaps[why] = (gaps[why] ?? 0) + kh; return }
      const s = sum(e)
      e.forEach((x, k) => { byCat[k] += x })
      kg += s; ck += kh; series[i] += s; covS[i] += kh
    })
    exp += ek; cov += ck
    byClass[p.road_class] = (byClass[p.road_class] ?? 0) + kg / 1000
    lenClass[p.road_class] = (lenClass[p.road_class] ?? 0) + L
    const mv = vn ? vs / vn : null
    segments.push({
      segment_id: p.segment_id, name: p.name, road_class: p.road_class, direction: p.direction, length_km: L, mean_speed_kmh: mv, free_flow_kmh: p.free_flow_kmh,
      congestion_index: mv === null ? null : Math.min(100, 100 * Math.max(0, 1 - mv / p.free_flow_kmh)), vehicles: qn ? veh : null, co2_t: ck ? kg / 1000 : null,
      intensity_kg_km_h: ck ? kg / ck : null, covered_fraction: ck / ek, provenance: prov, geometry: { type: 'MultiLineString', coordinates: g.map(l => l.map(G.inv)) },
    })
    lines.push({ g, k: ck ? kg / 1000 / len : null })
  }
  if (!segments.length) notes.push('No road in the dataset crosses this AOI.')
  const frac = exp ? cov / exp : 0, E = cov > 0 ? sum(series) / 1000 : null, rl = ql * ef.rel_low, rh = qh * ef.rel_high, km = exp / hours

  // --- vegetation and land use ---
  const cut = (fc: typeof d.landuse) => fc.features.map(f => ({ p: f.properties, m: G.intersect(G.toMetric(f.geometry), aoi) })).filter(x => x.m.length)
  const lu = cut(d.landuse), vg = cut(d.vegetation), classes = d.factors.carbon.classes, cf = d.factors.carbon.carbon_fraction
  const luHa: Record<string, number> = {}, vgHa: Record<string, number> = {}, vgLu: Record<string, number> = {}
  for (const x of lu) luHa[x.p.class_code] = (luHa[x.p.class_code] ?? 0) + G.area(x.m) / 1e4
  for (const c of new Set(vg.map(x => x.p.class_code as string))) vgHa[c] = G.area(G.union(vg.filter(x => x.p.class_code === c).map(x => x.m))) / 1e4
  const vAll = G.union(vg.map(x => x.m)), vegTot = vals(vgHa)
  for (const x of lu) vgLu[x.p.class_code] = (vgLu[x.p.class_code] ?? 0) + G.area(G.intersect(x.m, vAll)) / 1e4
  const el = G.union(lu.filter(x => x.p.planting_eligible).map(x => x.m))
  const plantable = Math.max(0, (G.area(el) - G.area(G.intersect(el, vAll))) / 1e4)

  // --- stock ---
  const vc = Object.keys(vgHa), dn = vc.filter(c => classes[c]?.density_tc_ha), rt = vc.filter(c => classes[c]?.rate_tco2_ha_yr)
  const den = (i: number) => sum(dn.map(c => vgHa[c] * classes[c].density_tc_ha[i]))
  const alt = { value: dn.length ? den(1) : null, low: den(0), high: den(2), classes_without_factor: vc.filter(c => !dn.includes(c)) }
  const sm = req.stock_method ?? 'agb_raster'
  const stock: Result['stock'] = { value: null, low: null, high: null, unit: 'tC', status: 'unavailable', co2_equivalent_t: null, method: sm, vintage: null, valid_ha: 0, nodata_ha: 0, coverage_fraction: 0, class_density_comparison: alt }
  const R = d.agb, [bx0, by0, bx1, by1] = G.bounds(aoi)
  const pixels: { b: G.Box; v: number }[] = []
  if (sm === 'agb_raster') {
    let v = 0, lo = 0, hi = 0
    for (let r = 0; r < R.ny; r++) for (let c = 0; c < R.nx; c++) {
      const x = R.origin_x + c * R.pixel_m, y = R.origin_y - r * R.pixel_m, bb: G.Box = [x, y - R.pixel_m, x + R.pixel_m, y]
      if (bb[2] <= bx0 || bb[0] >= bx1 || bb[3] <= by0 || bb[1] >= by1) continue
      const w = G.boxOverlap(aoi, bb) / 1e4
      if (w <= 0) continue
      const q = R.agb[r * R.nx + c], s = R.agb_se[r * R.nx + c]
      if (q === null) { stock.nodata_ha += w; continue }
      stock.valid_ha += w; v += q * w; lo += Math.max(0, q - s) * w; hi += (q + s) * w; pixels.push({ b: bb, v: q })
    }
    stock.vintage = R.year; stock.coverage_fraction = stock.valid_ha / ha
    if (stock.valid_ha > 0) Object.assign(stock, { value: v * cf.value, low: lo * cf.low, high: hi * cf.high, status: status(Math.min(1, stock.coverage_fraction)) })
    if (R.year > new Date(a + KL).getUTCFullYear()) notes.push(`The biomass layer (${R.year}) is later than the selected period.`)
  } else if (sm === 'class_density' && alt.value !== null) {
    const c = sum(dn.map(k => vgHa[k]))
    Object.assign(stock, { value: alt.value, low: alt.low, high: alt.high, vintage: d.manifest.vegetation_year, valid_ha: c, coverage_fraction: c / vegTot, status: status(c / vegTot) })
  }
  if (stock.value !== null) stock.co2_equivalent_t = stock.value * C2CO2

  // --- removal ---
  const yf = yearFraction(a, b), rated = sum(rt.map(c => vgHa[c])), useRate = (req.sequestration_method ?? 'class_annual_rate') !== 'none' && !isRate
  const removal: Result['removal'] = { value: null, low: null, high: null, unit: 'tCO2/period', status: 'unavailable', coverage_fraction: vegTot ? rated / vegTot : 0, classes_without_factor: vc.filter(c => !rt.includes(c)), by_class: {}, year_fraction: yf, basis: d.factors.carbon.removal_basis }
  if (useRate && rated > 0) {
    const f = (i: number) => sum(rt.map(c => vgHa[c] * classes[c].rate_tco2_ha_yr[i] * yf))
    Object.assign(removal, { value: f(1), low: f(0), high: f(2), status: status(rated / vegTot), by_class: Object.fromEntries(rt.map(c => [c, vgHa[c] * classes[c].rate_tco2_ha_yr[1] * yf])) })
  } else if (useRate && vegTot === 0 && inside > 1 - 1e-6) {
    Object.assign(removal, { value: 0, low: 0, high: 0, status: 'complete', coverage_fraction: 1 })
    notes.push('The vegetation layer maps no vegetation in this AOI, so modelled removal is zero.')
  }
  if (removal.status === 'partial') notes.push(`Modelled removal covers ${Math.round((rated / vegTot) * 100)}% of the vegetated area. Classes without a rate: ${removal.classes_without_factor.sort().join(', ')}.`)

  // --- balance: fluxes only ---
  const S = removal.value
  const why = isRate ? 'A rate and a period removal cannot be compared' : E === null ? 'Traffic emissions are unavailable' : frac < MIN_COVERAGE ? 'Traffic coverage is below 80%' : S === null ? 'Vegetation removal is unavailable' : null
  const balance: Result['balance'] = why !== null
    ? { value: null, low: null, high: null, matching_ratio_pct: null, status: 'unavailable', reason: why, unit: 'tCO2/period' }
    : { value: E! - S!, low: E! * rl - removal.high!, high: E! * rh - removal.low!, matching_ratio_pct: E! > 0 ? (100 * S!) / E! : null, status: status(frac) === 'complete' && removal.status === 'complete' ? 'complete' : 'partial', reason: null, unit: 'tCO2/period' }

  // --- grid ---
  const grid: Result['grid'] = [], z = req.grid_m
  if (z) for (let r = Math.floor(by0 / z); r < Math.ceil(by1 / z); r++) for (let c = Math.floor(bx0 / z); c < Math.ceil(bx1 / z); c++) {
    const bb: G.Box = [c * z, r * z, (c + 1) * z, (r + 1) * z], w = G.boxOverlap(aoi, bb)
    if (w <= 1e-6) continue
    const cell = G.intersect(aoi, G.boxMP(bb))
    let e = 0, st = 0, any = false
    for (const l of lines) if (l.k !== null) for (const part of l.g) e += sum(G.clipLine(part, G.boxMP(bb)).map(G.lineLength)) * l.k
    for (const q of pixels) {
      const o: G.Box = [Math.max(bb[0], q.b[0]), Math.max(bb[1], q.b[1]), Math.min(bb[2], q.b[2]), Math.min(bb[3], q.b[3])]
      if (o[2] <= o[0] || o[3] <= o[1]) continue
      const k = G.boxOverlap(aoi, o) / 1e4
      if (k > 0) { any = true; st += k * q.v * cf.value }
    }
    grid.push({ id: `${c}_${r}`, area_ha: w / 1e4, co2_t: E === null ? null : e, stock_tc: any ? st : null, geometry: G.toLonLat(cell) })
  }
  return {
    engine: 'browser', method_version: '1.0', data_status: 'synthetic_demo', traffic_mode: mode, interval: { start_utc: iso(a), end_utc: iso(b), hours, truncated, timezone: 'Asia/Kuala_Lumpur' },
    aoi: { area_ha: ha, inside_coverage_fraction: inside }, network: { directed_length_km: sum(segments.map(s => s.length_km)), by_class_km: sorted(lenClass) },
    coverage: { expected_km_h: exp, covered_km_h: cov, fraction: frac, speed_fraction: exp ? spc / exp : 0, volume_fraction: exp ? voc / exp : 0, gaps_km_h: sorted(gaps) },
    emissions: { value: E, low: E === null ? null : E * rl, high: E === null ? null : E * rh, unit: isRate ? 'tCO2/h' : 'tCO2/period', status: status(frac), range_kind: 'exploratory low/high factors, not a confidence interval', per_ha: E === null ? null : E / ha, by_category: E === null ? {} : Object.fromEntries(cats.map((c, k) => [c, byCat[k] / 1000])), by_class: E === null ? {} : sorted(byClass), series: bins.map((x, i) => ({ start: iso(x.t), co2_t: covS[i] > 0 ? series[i] / 1000 : null, covered_fraction: exp ? covS[i] / (km * x.h) : 0 })) },
    segments, vegetation: { area_ha: vegTot, share_of_aoi: vegTot / ha, by_class_ha: sorted(vgHa), landuse_ha: sorted(luHa), vegetation_by_landuse_ha: sorted(vgLu), landuse_unmapped_ha: Math.max(0, ha - vals(luHa)), plantable_ha: plantable, woody_ha: sum(vc.filter(c => classes[c]?.woody).map(c => vgHa[c])), vintage: d.manifest.vegetation_year },
    stock, removal, balance, grid, notes,
  }
}

export const SCENARIO_DEFAULTS: ScenarioSettings = { horizon_years: 10, growth_pct: 2, reduction_pct: 0, ev_share_pct: 0, added_ha: 0, lost_ha: 0, survival_pct: 80, maturity_years: 20, rate_level: 'central' }
/** Mirrors backend/app/scenarios/projection.py */
export function project(r: Result, s: ScenarioSettings, carbon: any): ScenarioResult {
  const v = r.vegetation, cl = carbon.classes, lvl = { low: 0, central: 1, high: 2 }[s.rate_level]
  if (s.added_ha > v.plantable_ha + 1e-9) throw new Error(`Added area is larger than the plantable area (${v.plantable_ha.toFixed(2)} ha)`)
  if (s.lost_ha > v.woody_ha + 1e-9) throw new Error(`Lost area is larger than the woody area (${v.woody_ha.toFixed(2)} ha)`)
  if (r.emissions.unit !== 'tCO2/period') throw new Error('Scenarios need a period analysis, not a current rate')
  const w = Object.entries(v.by_class_ha).filter(([c]) => cl[c]?.woody), wa = sum(w.map(x => x[1]))
  const mean = (k: string) => wa ? sum(w.map(([c, a]) => a * cl[c][k][1])) / wa : 0
  const cat = r.emissions.by_category, S0 = r.removal.value, C0 = r.stock.value, has = r.emissions.value !== null, sub = (a: number | null, b: number | null) => a === null || b === null ? null : a - b
  const years = Array.from({ length: s.horizon_years + 1 }, (_, y) => {
    const g = (1 + s.growth_pct / 100) ** y, ph = y / s.horizon_years, red = (s.reduction_pct / 100) * ph, ev = (s.ev_share_pct / 100) * ph
    const lost = y >= 1 ? s.lost_ha : 0, grown = ((s.added_ha * s.survival_pct) / 100) * Math.min(1, y / s.maturity_years)
    const ds = (grown * cl.tree_canopy.rate_tco2_ha_yr[lvl] - lost * mean('rate_tco2_ha_yr')) * r.removal.year_fraction
    const dc = grown * cl.tree_canopy.density_tc_ha[lvl] - lost * mean('density_tc_ha')
    const eb = has ? vals(cat) * g : null, es = has ? sum(Object.entries(cat).map(([c, x]) => x * (c === 'car' || c === 'motorcycle' ? 1 - ev : 1))) * g * (1 - red) : null, ss = S0 === null ? null : S0 + ds
    return { year: y, baseline_co2_t: eb, scenario_co2_t: es, baseline_removal_t: S0, scenario_removal_t: ss, baseline_stock_tc: C0, scenario_stock_tc: C0 === null ? null : Math.max(0, C0 + dc), baseline_balance_t: sub(eb, S0), scenario_balance_t: sub(es, ss) }
  })
  const z = years.at(-1)!, imp = sub(z.baseline_balance_t, z.scenario_balance_t)
  return {
    settings: s, years, at_horizon: { avoided_co2_t: sub(z.baseline_co2_t, z.scenario_co2_t), additional_removal_t: sub(z.scenario_removal_t, z.baseline_removal_t), balance_improvement_t: imp, balance_improvement_pct: imp !== null && z.baseline_balance_t! > 0 ? (100 * imp) / z.baseline_balance_t! : null },
    assumptions: ['Baseline is demand growth only, for the same season and length of period.', 'Speeds stay at the baseline values; no speed-flow model is applied.', 'Electric cars and motorcycles count as zero tailpipe CO2. Electricity generation is not included.', 'New planting ramps linearly to maturity after survival losses.', 'Standing stock is reported separately and never subtracted from emissions.'],
  }
}
