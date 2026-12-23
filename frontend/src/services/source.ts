/** Two interchangeable sources: the bundled demo (Web Worker) and the optional API. */
import type { DemoData, FC, Req, Result, ScenarioResult, ScenarioSettings } from '../types'
import { project } from '../engine/demoEngine'

export interface Source {
  kind: 'demo' | 'api'; dataStatus: string; coverage: any; dates: [string | null, string | null]; datasets: any[]
  roads: FC; landuse: FC; vegetation: FC; demo?: DemoData; forecast: any; collector: string
  analyse(r: Req): Promise<Result>; project(r: Result, s: ScenarioSettings): Promise<ScenarioResult>
}
export const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

export async function openDemo(): Promise<Source> {
  const get = async (n: string) => {
    const r = await fetch(`${import.meta.env.BASE_URL}demo/${n}`)
    if (!r.ok) throw new Error(`Demo file ${n} did not load (${r.status})`)
    return r.json()
  }
  const [manifest, factors, profiles, traffic, agb, forecast, roads, landuse, vegetation] = await Promise.all(
    ['manifest.json', 'factors.json', 'profiles.json', 'traffic.json', 'agb.json', 'forecast.json', 'roads.geojson', 'landuse.geojson', 'vegetation.geojson'].map(get))
  const demo: DemoData = { manifest, factors, profiles, traffic, agb, forecast, roads, landuse, vegetation }
  const w = new Worker(new URL('../workers/engine.worker.ts', import.meta.url), { type: 'module' })
  w.postMessage({ type: 'init', payload: demo })
  let n = 0
  const wait = new Map<number, [(r: Result) => void, (e: Error) => void]>()
  w.onmessage = e => { const p = wait.get(e.data.id); wait.delete(e.data.id); if (p) e.data.ok ? p[0](e.data.ok) : p[1](new Error(e.data.error)) }
  w.onerror = () => { for (const p of wait.values()) p[1](new Error('The calculation worker stopped. Reload the page.')); wait.clear() }
  return {
    kind: 'demo', dataStatus: 'synthetic_demo', coverage: manifest.coverage, dates: manifest.traffic_dates, datasets: manifest.datasets, roads, landuse, vegetation, demo, forecast,
    collector: 'Not used: this demo has no live connection',
    analyse: r => new Promise((ok, no) => { wait.set(++n, [ok, no]); w.postMessage({ id: n, type: 'analyse', payload: r }) }),
    project: async (r, s) => project(r, s, factors.carbon),
  }
}

export async function openApi(key: string): Promise<Source> {
  const call = async (path: string, body?: unknown) => {
    const r = await fetch(API_URL + path, { method: body ? 'POST' : 'GET', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(key ? { 'X-API-Key': key } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000) })
      .catch(() => { throw new Error('The API does not respond') })
    const j = await r.json().catch(() => null)
    if (!r.ok) throw new Error(typeof j?.detail === 'string' ? j.detail : j?.detail?.reason ?? j?.detail?.[0]?.msg ?? `The API returned ${r.status}`)
    return j
  }
  const [c, f, roads, landuse, vegetation] = await Promise.all([call('/v1/catalog'), call('/v1/forecast/status'), ...['roads', 'landuse', 'vegetation'].map(n => call(`/v1/source-layers/${n}`))])
  return {
    kind: 'api', dataStatus: c.data_status, coverage: c.coverage, dates: c.traffic_dates, datasets: c.datasets, roads, landuse, vegetation, forecast: f,
    collector: c.collector.reason ? `Off: ${c.collector.reason}` : 'Allowed to run',
    analyse: r => call(r.traffic_mode === 'forecast' ? '/v1/forecast' : '/v1/analysis', r),
    project: (r, s) => call('/v1/scenarios', { job_id: r.job_id, ...s }),
  }
}
