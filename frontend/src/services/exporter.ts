import type { Aoi, Req, Result } from '../types'
import type { Source } from './source'
import { rowsOf } from '../charts/Charts'
const save = (name: string, body: string, type: string) => {
  const a = document.createElement('a'), u = URL.createObjectURL(new Blob([body], { type }))
  a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000)
}
const base = (r: Result) => `carbontwin_${r.data_status}_${r.interval.start_utc.slice(0, 10)}`
export const csvOf = (r: Result, daily: boolean) => [`${daily ? 'local_date' : 'hour_start_utc'},co2_t,covered_fraction,data_status`, ...rowsOf(r, daily).map(x => [x.key, x.co2 ?? '', x.cov, r.data_status].join(','))].join('\n')
export const saveCsv = (r: Result, daily: boolean) => save(`${base(r)}_${daily ? 'daily' : 'hourly'}.csv`, csvOf(r, daily), 'text/csv')
export const geojsonOf = (r: Result) => ({ type: 'FeatureCollection', features: r.segments.map(({ geometry, ...p }) => ({ type: 'Feature', geometry, properties: { ...p, co2_unit: r.emissions.unit, data_status: r.data_status } })) })
export const saveGeojson = (r: Result) => save(`${base(r)}_roads.geojson`, JSON.stringify(geojsonOf(r)), 'application/geo+json')
export const saveJson = (r: Result, req: Req, src: Source) => save(`${base(r)}_manifest.json`, JSON.stringify({ request: req, datasets: src.datasets, result: { ...r, segments: r.segments.map(({ geometry, ...p }) => p), grid: r.grid.map(({ geometry, ...p }) => p) } }, null, 1), 'application/json')
/** Accepts a Polygon, MultiPolygon, Feature or single-feature collection. */
export function readAoi(text: string): Aoi {
  let g: any
  try { g = JSON.parse(text) } catch { throw new Error('This file is not valid JSON') }
  if (g?.type === 'FeatureCollection') { if (g.features?.length !== 1) throw new Error('The file must contain exactly one feature'); g = g.features[0] }
  if (g?.type === 'Feature') g = g.geometry
  if (g?.type !== 'Polygon' && g?.type !== 'MultiPolygon') throw new Error('The file must contain one Polygon or MultiPolygon')
  return { type: g.type, coordinates: g.coordinates }
}
