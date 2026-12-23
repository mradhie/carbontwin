/** Plane geometry in EPSG:32648 metres. Same measurement basis as the Python backend. */
import proj4 from 'proj4'
import pc from 'polygon-clipping'
import type { Aoi } from '../types'

export type P = [number, number]
export type MP = P[][][]
const utm = proj4('EPSG:4326', '+proj=utm +zone=48 +datum=WGS84 +units=m +no_defs')
export const fwd = (p: number[]): P => utm.forward([p[0], p[1]]) as P
export const inv = (p: P): P => utm.inverse([p[0], p[1]]) as P

export const ringArea = (r: P[]) => {
  if (r.length < 3) return 0
  const [ox, oy] = r[0]
  let s = 0
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length]
    s += (a[0] - ox) * (b[1] - oy) - (b[0] - ox) * (a[1] - oy)
  }
  return s / 2
}
export const area = (m: MP) => m.reduce((s, p) => s + p.reduce((t, r, i) => t + (i ? -1 : 1) * Math.abs(ringArea(r)), 0), 0)
export const toMetric = (g: { type: string; coordinates: any }): MP =>
  (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).map((p: number[][][]) => p.map(r => r.map(fwd)))
export const toLonLat = (m: MP) => ({ type: 'MultiPolygon', coordinates: m.map(p => p.map(r => r.map(inv))) })

// Clipping runs in coordinates relative to the study area, which keeps full float precision.
const OX = 350000, OY = 170000
const sh = (m: MP, k: number): MP => m.map(p => p.map(r => r.map(c => [c[0] + k * OX, c[1] + k * OY] as P)))
export const intersect = (a: MP, b: MP): MP => a.length && b.length ? sh(pc.intersection(sh(a, -1) as any, sh(b, -1) as any) as MP, 1) : []
export const union = (ms: MP[]): MP => {
  const k = ms.filter(m => m.length)
  return k.length ? sh(pc.union(sh(k[0], -1) as any, ...k.slice(1).map(m => sh(m, -1) as any)) as MP, 1) : []
}

export class AoiError extends Error {}
const cross = (a: P, b: P, c: P) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const selfCrosses = (r: P[]) => {
  const n = r.length - 1
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue
    const [a, b, c, d] = [r[i], r[i + 1], r[j], r[j + 1]]
    if (cross(a, b, c) * cross(a, b, d) <= 0 && cross(c, d, a) * cross(c, d, b) <= 0) return true
  }
  return false
}
/** Validates; never repairs an invalid shape silently. */
export function parseAoi(g: any, maxKm2 = 100): { m: MP; notes: string[] } {
  if (!g || (g.type !== 'Polygon' && g.type !== 'MultiPolygon')) throw new AoiError('AOI must be a GeoJSON Polygon or MultiPolygon')
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates
  if (!Array.isArray(polys) || !polys.length) throw new AoiError('AOI is empty')
  let n = 0
  for (const p of polys) {
    if (!Array.isArray(p) || !p.length) throw new AoiError('AOI is empty')
    for (const r of p) {
      if (!Array.isArray(r) || r.length < 4 || r[0]?.[0] !== r.at(-1)?.[0] || r[0]?.[1] !== r.at(-1)?.[1]) throw new AoiError('Each AOI ring must be closed and have at least 4 positions')
      n += r.length
      if (n > 2000) throw new AoiError('AOI has more than 2000 vertices')
      for (const c of r) {
        if (!Number.isFinite(c?.[0]) || !Number.isFinite(c?.[1])) throw new AoiError('AOI has non-finite coordinates')
        if (c[0] < 102 || c[0] > 105 || c[1] < 0 || c[1] > 4) throw new AoiError('AOI is outside the supported Johor region; use longitude, latitude order')
      }
      if (selfCrosses(r)) throw new AoiError('AOI is not valid: its boundary crosses itself')
    }
  }
  const parts: MP[] = polys.map((p: any) => toMetric({ type: 'Polygon', coordinates: p }))
  const m = parts.length > 1 ? union(parts) : parts[0]
  const notes: string[] = []
  const a = area(m)
  if (parts.length > 1 && parts.reduce((s, p) => s + area(p), 0) - a > 0.01) notes.push('Overlapping AOI parts were merged, so shared area is counted once.')
  if (a < 100) throw new AoiError('AOI is smaller than 100 square metres')
  if (a > maxKm2 * 1e6) throw new AoiError(`AOI is larger than ${maxKm2} square kilometres`)
  return { m, notes }
}
export const isInside = (p: P, m: MP) => {
  let c = false
  for (const poly of m) for (const r of poly) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j]
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c
  }
  return c
}
export const lineLength = (l: P[]) => l.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - l[i][0], p[1] - l[i][1]), 0)
/** Split each edge at every AOI boundary crossing and keep the pieces whose midpoint is inside. */
export function clipLine(l: P[], m: MP): P[][] {
  const out: P[][] = []
  for (let i = 1; i < l.length; i++) {
    const a = l[i - 1], b = l[i], dx = b[0] - a[0], dy = b[1] - a[1], ts = [0, 1]
    for (const poly of m) for (const r of poly) for (let k = 1; k < r.length; k++) {
      const c = r[k - 1], ex = r[k][0] - c[0], ey = r[k][1] - c[1], den = dx * ey - dy * ex
      if (Math.abs(den) < 1e-12) continue
      const t = ((c[0] - a[0]) * ey - (c[1] - a[1]) * ex) / den, u = ((c[0] - a[0]) * dy - (c[1] - a[1]) * dx) / den
      if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t)
    }
    ts.sort((x, y) => x - y)
    for (let k = 1; k < ts.length; k++) {
      const t0 = ts[k - 1], t1 = ts[k], mid = (t0 + t1) / 2
      if ((t1 - t0) * Math.hypot(dx, dy) < 1e-6 || !isInside([a[0] + mid * dx, a[1] + mid * dy], m)) continue
      const p: P = [a[0] + t0 * dx, a[1] + t0 * dy], q: P = [a[0] + t1 * dx, a[1] + t1 * dy], last = out.at(-1)?.at(-1)
      if (last && Math.hypot(last[0] - p[0], last[1] - p[1]) < 1e-6) out.at(-1)!.push(q)
      else out.push([p, q])
    }
  }
  return out
}
export type Box = [number, number, number, number]
const clipRing = (r: P[], [x0, y0, x1, y1]: Box): P[] => {
  const cut = (pts: P[], ins: (p: P) => boolean, at: (a: P, b: P) => P) => {
    const o: P[] = []
    pts.forEach((b, i) => {
      const a = pts[(i + pts.length - 1) % pts.length], ia = ins(a), ib = ins(b)
      if (ia !== ib) o.push(at(a, b))
      if (ib) o.push(b)
    })
    return o
  }
  const X = (x: number) => (a: P, b: P): P => [x, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])]
  const Y = (y: number) => (a: P, b: P): P => [a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]), y]
  let q = r.slice(0, -1)
  q = cut(q, p => p[0] >= x0, X(x0)); q = cut(q, p => p[0] <= x1, X(x1)); q = cut(q, p => p[1] >= y0, Y(y0))
  return cut(q, p => p[1] <= y1, Y(y1))
}
/** Exact overlap of a multipolygon with a rectangle (Sutherland-Hodgman per ring, holes subtracted). */
export const boxOverlap = (m: MP, b: Box) => m.reduce((s, p) => s + p.reduce((t, r, i) => t + (i ? -1 : 1) * Math.abs(ringArea(clipRing(r, b))), 0), 0)
export const boxMP = ([a, b, c, d]: Box): MP => [[[[a, b], [c, b], [c, d], [a, d], [a, b]]]]
export const bounds = (m: MP): Box => {
  const q = m.flat(2)
  const x = q.map(p => p[0]), y = q.map(p => p[1])
  return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]
}
export const aoiAreaHa = (g: Aoi) => area(toMetric(g)) / 1e4
