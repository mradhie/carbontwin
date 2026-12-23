import type { Result, Segment } from '../types'
export const BLUES = ['#b6d5f8', '#84b9f3', '#338ced', '#1b64be', '#0e3d7e']
export const ORANGES = ['#fbd3bd', '#f7a87f', '#f47230', '#bd4d14', '#7d300a']
export const MISSING = '#8a8a8a'
export const VEG: Record<string, string> = { tree_canopy: '#00b894', mangrove: '#257de0', grass: '#f47230' }
export type RoadBy = 'co2_t' | 'intensity_kg_km_h' | 'congestion_index' | 'mean_speed_kmh' | 'covered_fraction'
export const ROAD_BY: Record<RoadBy, { label: string; unit: string; breaks?: number[]; ramp: string[] }> = {
  intensity_kg_km_h: { label: 'CO₂ intensity', unit: 'kg per km per hour', ramp: BLUES },
  co2_t: { label: 'CO₂ total', unit: 't CO₂', ramp: BLUES },
  congestion_index: { label: 'Congestion index', unit: '%', breaks: [5, 10, 20, 40], ramp: ORANGES },
  mean_speed_kmh: { label: 'Speed', unit: 'km/h', breaks: [30, 45, 60, 75], ramp: BLUES },
  covered_fraction: { label: 'Data coverage', unit: '%', breaks: [0.5, 0.8, 0.95, 0.9999], ramp: BLUES },
}
/** Four breaks split five classes; equal steps of the actual range unless fixed breaks exist. */
export function breaksOf(v: (number | null)[], fixed?: number[]) {
  if (fixed) return fixed
  const k = v.filter((x): x is number => x !== null), lo = Math.min(...k), hi = Math.max(...k)
  return k.length ? [1, 2, 3, 4].map(i => lo + ((hi - lo) * i) / 5) : [1, 2, 3, 4]
}
export const colour = (v: number | null | undefined, br: number[], ramp: string[]) => v === null || v === undefined || Number.isNaN(v) ? MISSING : ramp[br.filter(b => v >= b).length]
export const roadScale = (r: Result, by: RoadBy) => {
  const get = (s: Segment) => by === 'covered_fraction' ? s.covered_fraction : s[by]
  return { get, br: breaksOf(r.segments.map(get), ROAD_BY[by].breaks), ramp: ROAD_BY[by].ramp }
}
export const gridScale = (r: Result, by: 'co2_t' | 'stock_tc') => ({ br: breaksOf(r.grid.map(g => g[by]), undefined), ramp: by === 'co2_t' ? BLUES : ORANGES })
