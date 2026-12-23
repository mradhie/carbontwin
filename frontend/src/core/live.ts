/** Live road speed from TomTom, using the visitor's own key. Nothing is stored beyond this browser tab. */
import type { Result } from './model'
export interface LiveSample { name: string; lon: number; lat: number; speed: number; free: number; confidence: number }
export const LIVE_ROADS = 12
/** One point on each of the longest roads that have a traffic volume. */
export function samplePoints(r: Result, n = LIVE_ROADS) {
  const best = new Map<string, { km: number; p: number[] }>()
  for (const x of r.roads) {
    if (x.adt === null || !x.name) continue
    const path = x.paths.reduce((a, b) => b.length > a.length ? b : a), p = path[path.length >> 1], o = best.get(x.name)
    if (!o) best.set(x.name, { km: x.km, p })
    else { if (x.km > o.km) o.p = p; o.km += x.km }
  }
  return [...best].sort((a, b) => b[1].km - a[1].km).slice(0, n).map(([name, v]) => ({ name, lon: v.p[0], lat: v.p[1] }))
}
export async function fetchLive(r: Result, key: string, f: typeof fetch = fetch): Promise<LiveSample[]> {
  const out = await Promise.all(samplePoints(r).map(async p => {
    const q = await f(`https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json?point=${p.lat},${p.lon}&unit=KMPH&key=${encodeURIComponent(key)}`)
    if (q.status === 401 || q.status === 403) throw new Error('key')
    if (q.status === 429) throw new Error('limit')
    if (!q.ok) return null
    const d = (await q.json()).flowSegmentData
    return typeof d?.currentSpeed === 'number' ? { ...p, speed: d.currentSpeed, free: d.freeFlowSpeed, confidence: d.confidence } : null
  }))
  return out.filter(x => x !== null)
}
