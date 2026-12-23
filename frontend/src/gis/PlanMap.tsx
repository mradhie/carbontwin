/** SVG fallback when WebGL or the ArcGIS SDK is unavailable. Same data, no basemap. */
import { useState } from 'react'
import { fwd, inv, type P } from '../engine/geo'
import { title } from '../app/format'
import { colour, gridScale, MISSING, roadScale, VEG } from './style'
import { extent, hourColour, roadInfo, type MapProps } from './MapPanel'

export function PlanMap({ src, aoi, result: r, layers, hourSpeeds, drawing, onDrawn, onInfo }: MapProps & { onInfo(i: any): void }) {
  const [pts, setPts] = useState<P[]>([])
  const [x0, y0, x1, y1] = extent(src.coverage), a = fwd([x0, y0]), b = fwd([x1, y1]), pad = 60
  const X = (c: number[]) => fwd(c)[0] - a[0] + pad, Y = (c: number[]) => b[1] - fwd(c)[1] + pad
  const path = (l: number[][]) => l.map((c, i) => `${i ? 'L' : 'M'}${X(c).toFixed(1)} ${Y(c).toFixed(1)}`).join('')
  const poly = (g: any) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).flat().map((q: number[][]) => path(q) + 'Z').join('')
  const line = (g: any) => (g.type === 'LineString' ? [g.coordinates] : g.coordinates).map(path).join('')
  const s = r && roadScale(r, layers.roadBy), gs = r && layers.grid !== 'none' && r.grid.length ? gridScale(r, layers.grid) : null
  const click = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!drawing) return
    const m = e.currentTarget.getScreenCTM()!.inverse(), q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m)
    setPts([...pts, inv([q.x - pad + a[0], b[1] - q.y + pad])])
  }
  const done = () => { if (pts.length >= 3) onDrawn({ type: 'Polygon', coordinates: [[...pts, pts[0]]] }); else onDrawn(null); setPts([]) }
  return <>
    <svg className="map-view" viewBox={`0 0 ${b[0] - a[0] + 2 * pad} ${b[1] - a[1] + 2 * pad}`} onClick={click} role="img" aria-label="Plan map of the study area">
      {layers.landuse && src.landuse.features.map((f, i) => { const e = extent(f.geometry); return <g key={i}><path d={poly(f.geometry)} fill="#fff" stroke="#9aa5a0" strokeWidth={2} /><text x={X([e[0], e[3]]) + 14} y={Y([e[0], e[3]]) + 46} fontSize={40} fill="#555">{title(f.properties.class_code)}</text></g> })}
      {layers.vegetation && src.vegetation.features.map((f, i) => <path key={i} d={poly(f.geometry)} fill={VEG[f.properties.class_code] ?? MISSING} fillOpacity={0.4} />)}
      {gs && r!.grid.map(g => <path key={g.id} d={poly(g.geometry)} fill={colour(g[layers.grid as 'co2_t'], gs.br, gs.ramp)} fillOpacity={0.7} stroke="#fff" strokeWidth={2} />)}
      {src.roads.features.map(f => <path key={f.properties.segment_id} d={line(f.geometry)} fill="none" stroke={hourSpeeds ? hourColour(hourSpeeds[f.properties.segment_id] ?? null) : '#b9c2be'} strokeWidth={hourSpeeds ? 12 : 6} />)}
      {!hourSpeeds && s && r!.segments.map(x => <path key={x.segment_id} d={line(x.geometry)} fill="none" stroke={colour(s.get(x), s.br, s.ramp)} strokeWidth={14} onClick={() => !drawing && onInfo(roadInfo(x, r!.emissions.unit))} />)}
      {aoi && <path d={poly(aoi)} fill="none" stroke="#0c3b30" strokeWidth={7} />}
      {pts.length > 0 && <path d={path(pts)} fill="none" stroke="#dc3c3d" strokeWidth={7} />}
      {pts.map((q, i) => <circle key={i} cx={X(q)} cy={Y(q)} r={14} fill="#dc3c3d" />)}
    </svg>
    {drawing && <button className="finish" onClick={done}>Finish area ({pts.length} corners)</button>}
  </>
}
