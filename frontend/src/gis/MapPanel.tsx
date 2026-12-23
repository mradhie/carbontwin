import { useEffect, useRef, useState } from 'react'
import type EsriMapView from '@arcgis/core/views/MapView'
import type { Aoi, Result } from '../types'
import type { Source } from '../services/source'
import { breaksOf, colour, gridScale, MISSING, ORANGES, ROAD_BY, roadScale, VEG, type RoadBy } from './style'
import { inv } from '../engine/geo'
import { fmt, title } from '../app/format'
import { PlanMap } from './PlanMap'

export interface Layers { landuse: boolean; vegetation: boolean; biomass: boolean; grid: 'none' | 'co2_t' | 'stock_tc'; roadBy: RoadBy; osm: boolean }
export interface MapProps { src: Source; aoi: Aoi | null; result: Result | null; layers: Layers; hourSpeeds: Record<string, number | null> | null; drawing: boolean; onDrawn(a: Aoi | null): void; zoomKey: number }
type Info = { title: string; rows: [string, string][] } | null

export const hourColour = (v: number | null) => colour(v, ROAD_BY.mean_speed_kmh.breaks!, ROAD_BY.mean_speed_kmh.ramp)
async function load() {
  const m = await Promise.all([import('@arcgis/core/Map'), import('@arcgis/core/views/MapView'), import('@arcgis/core/layers/GraphicsLayer'), import('@arcgis/core/Graphic'), import('@arcgis/core/widgets/Sketch/SketchViewModel'),
    import('@arcgis/core/geometry/support/webMercatorUtils'), import('@arcgis/core/layers/OpenStreetMapLayer'), import('@arcgis/core/geometry/Extent')])
  await import('@arcgis/core/assets/esri/themes/light/main.css')
  return { EsriMap: m[0].default, MapView: m[1].default, GL: m[2].default, Graphic: m[3].default, Sketch: m[4].default, wm: m[5], OSM: m[6].default, Extent: m[7].default }
}
type Kit = Awaited<ReturnType<typeof load>> & { view: EsriMapView; gl: Record<string, any>; sketch: any; osm: any }
const wgs = { wkid: 4326 }
const rings = (g: any): number[][][] => g.type === 'Polygon' ? g.coordinates : g.coordinates.flat()

export function MapPanel(p: MapProps) {
  const box = useRef<HTMLDivElement>(null), kit = useRef<Kit | null>(null), drawn = useRef(p.onDrawn)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>(new URLSearchParams(location.search).get('map') === 'plan' ? 'failed' : 'loading')
  const [info, setInfo] = useState<Info>(null)
  drawn.current = p.onDrawn

  useEffect(() => {
    if (state === 'failed') return
    let dead = false, view: EsriMapView | undefined
    const timer = setTimeout(() => { if (!dead && !kit.current) setState('failed') }, 25000)
    load().then(async L => {
      if (dead || !box.current) return
      const gl = Object.fromEntries(['landuse', 'vegetation', 'biomass', 'grid', 'roads', 'labels', 'aoi', 'sketch'].map(k => [k, new L.GL({ title: k })]))
      const osm = new L.OSM({ visible: false })
      const map = new L.EsriMap({ layers: [osm, ...Object.values(gl)] as any })
      const [x0, y0, x1, y1] = extent(p.src.coverage)
      view = new L.MapView({ container: box.current, map, extent: new L.Extent({ xmin: x0, ymin: y0, xmax: x1, ymax: y1, spatialReference: wgs }).expand(1.08), constraints: { minZoom: 9, maxZoom: 20 }, background: { color: '#eef1ef' } as any, popupEnabled: false })
      await view.when()
      if (dead) return
      const sketch = new L.Sketch({ view, layer: gl.sketch, polygonSymbol: { type: 'simple-fill', color: [20, 108, 84, 0.12], outline: { color: '#0c3b30', width: 2 } } as any })
      sketch.on('create', (e: any) => {
        if (e.state === 'cancel') { drawn.current(null); return }
        if (e.state !== 'complete') return
        const g = (L.wm.webMercatorToGeographic(e.graphic.geometry) as any).rings.map((r: number[][]) => r.map(c => [c[0], c[1]]))
        gl.sketch.removeAll()
        drawn.current({ type: 'Polygon', coordinates: g })
      })
      view.on('click', async e => {
        if (sketch.state === 'active') return
        const h = await view!.hitTest(e, { include: ['roads', 'grid', 'vegetation', 'biomass', 'landuse'].map(k => gl[k]) })
        const g = (h.results[0] as any)?.graphic
        setInfo(g?.attributes?.info ?? null)
      })
      kit.current = { ...L, view, gl, sketch, osm }
      setState('ready')
    }).catch(() => { if (!dead) setState('failed') })
    return () => { dead = true; clearTimeout(timer); kit.current = null; view?.destroy() }
  }, [p.src, state === 'failed'])

  const put = (k: Kit, name: string, items: { geometry: any; symbol: any; info?: Info }[]) => {
    k.gl[name].removeAll()
    k.gl[name].addMany(items.map(i => new k.Graphic({ geometry: { spatialReference: wgs, ...i.geometry }, symbol: i.symbol, attributes: { info: i.info } } as any)))
  }
  const fill = (c: any, line: any = [255, 255, 255, 0.9], w = 0.6, style = 'solid') => ({ type: 'simple-fill', color: c, style, outline: { color: line, width: w } })

  useEffect(() => {
    const k = kit.current
    if (!k || state !== 'ready') return
    k.osm.visible = p.layers.osm
    put(k, 'landuse', !p.layers.landuse ? [] : p.src.landuse.features.flatMap(f => {
      const geometry = { type: 'polygon', rings: rings(f.geometry) }, n = title(f.properties.class_code)
      return [{ geometry, symbol: fill(p.layers.osm ? [0, 0, 0, 0.02] : [255, 255, 255, 0.55], [120, 130, 125, 0.8], 0.75), info: { title: n, rows: [['Layer', 'Land use'], ['Planting allowed in scenarios', f.properties.planting_eligible ? 'Yes' : 'No']] as [string, string][] } }]
    }))
    put(k, 'labels', !p.layers.landuse ? [] : p.src.landuse.features.map(f => { const e = extent(f.geometry); return { geometry: { type: 'point', x: e[0], y: e[3] }, symbol: { type: 'text', text: title(f.properties.class_code), color: '#444', haloColor: '#fff', haloSize: 1.2, horizontalAlignment: 'left', verticalAlignment: 'top', xoffset: 5, yoffset: -4, font: { size: 9 } } } }))
    put(k, 'vegetation', !p.layers.vegetation ? [] : p.src.vegetation.features.map(f => ({ geometry: { type: 'polygon', rings: rings(f.geometry) }, symbol: fill([...rgb(VEG[f.properties.class_code] ?? MISSING), 0.45], VEG[f.properties.class_code] ?? MISSING, 1), info: { title: title(f.properties.class_code), rows: [['Layer', 'Vegetation class']] } })))
    const a = p.src.demo?.agb
    if (a && p.layers.biomass) {
      const br = breaksOf(a.agb)
      put(k, 'biomass', a.agb.map((v: number | null, i: number) => {
        const x = a.origin_x + (i % a.nx) * a.pixel_m, y = a.origin_y - Math.floor(i / a.nx) * a.pixel_m, s = a.pixel_m
        return { geometry: { type: 'polygon', rings: [[[x, y], [x + s, y], [x + s, y - s], [x, y - s], [x, y]].map(c => inv(c as any))] }, symbol: v === null ? fill([138, 138, 138, 0.6], '#666', 0.5, 'backward-diagonal') : fill([...rgb(colour(v, br, ORANGES)), v === 0 ? 0 : 0.7], [255, 255, 255, 0.4], 0.4), info: { title: 'Biomass pixel', rows: [['Dry biomass', v === null ? 'No data' : `${fmt(v)} Mg/ha`], ['Year', String(a.year)]] } }
      }))
    } else put(k, 'biomass', [])
  }, [state, p.src, p.layers.landuse, p.layers.vegetation, p.layers.biomass, p.layers.osm])

  useEffect(() => {
    const k = kit.current
    if (!k || state !== 'ready') return
    const r = p.result, g = p.layers.grid
    if (r && g !== 'none' && r.grid.length) {
      const s = gridScale(r, g)
      put(k, 'grid', r.grid.map(c => ({ geometry: { type: 'polygon', rings: rings(c.geometry) }, symbol: fill([...rgb(colour(c[g], s.br, s.ramp)), 0.7]), info: { title: 'Grid cell', rows: [['Area in AOI', `${fmt(c.area_ha)} ha`], ['CO₂', c.co2_t === null ? 'N/A' : `${fmt(c.co2_t, 3)} t`], ['Carbon stock', c.stock_tc === null ? 'N/A' : `${fmt(c.stock_tc)} t C`]] } })))
    } else put(k, 'grid', [])
    const line = (c: string, w = 4) => ({ type: 'simple-line', color: c, width: w, cap: 'round' })
    const base = p.src.roads.features.map(f => ({ geometry: { type: 'polyline', paths: f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates }, symbol: line(p.hourSpeeds ? hourColour(p.hourSpeeds[f.properties.segment_id] ?? null) : '#b9c2be', p.hourSpeeds ? 3.5 : 1.5), info: { title: f.properties.name ?? f.properties.segment_id, rows: [['Segment', f.properties.segment_id], ['Class', title(f.properties.road_class)], ...(p.hourSpeeds ? [['Speed this hour', p.hourSpeeds[f.properties.segment_id] == null ? 'No data' : `${fmt(p.hourSpeeds[f.properties.segment_id])} km/h`]] : [])] as [string, string][] } }))
    const s = r && roadScale(r, p.layers.roadBy)
    put(k, 'roads', p.hourSpeeds || !r || !s ? base : [...base, ...r.segments.map(x => ({ geometry: { type: 'polyline', paths: x.geometry.type === 'LineString' ? [x.geometry.coordinates] : x.geometry.coordinates }, symbol: line(colour(s.get(x), s.br, s.ramp)), info: roadInfo(x, r.emissions.unit) }))])
  }, [state, p.result, p.layers.grid, p.layers.roadBy, p.hourSpeeds, p.src])

  useEffect(() => {
    const k = kit.current
    if (!k || state !== 'ready') return
    put(k, 'aoi', p.aoi ? [{ geometry: { type: 'polygon', rings: rings(p.aoi) }, symbol: fill([20, 108, 84, 0.04], '#0c3b30', 2) }] : [])
  }, [state, p.aoi])
  useEffect(() => {
    const k = kit.current
    if (!k || state !== 'ready' || !p.zoomKey) return
    const [x0, y0, x1, y1] = extent(p.aoi ?? p.src.coverage)
    k.view.goTo(new k.Extent({ xmin: x0, ymin: y0, xmax: x1, ymax: y1, spatialReference: wgs }).expand(1.3)).catch(() => {})
  }, [state, p.zoomKey])
  useEffect(() => {
    const k = kit.current
    if (!k || state !== 'ready') return
    if (p.drawing) k.sketch.create('polygon', { mode: 'click' })
    else if (k.sketch.state === 'active') k.sketch.cancel()
  }, [state, p.drawing])

  return <div className="map" data-map={state}>
    {state === 'failed' ? <PlanMap {...p} onInfo={setInfo} /> : <div ref={box} className="map-view" aria-label="Map of the study area" />}
    {state === 'loading' && <p className="map-note">Loading map…</p>}
    {state === 'failed' && <p className="map-note">Simple plan map. The ArcGIS map did not load.</p>}
    {p.drawing && <p className="map-note strong">Click to add corners. Double-click to finish.</p>}
    <Legend {...p} />
    {info && <div className="info" role="status"><button onClick={() => setInfo(null)} aria-label="Close">×</button><b>{info.title}</b><dl>{info.rows.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl></div>}
  </div>
}
export const roadInfo = (x: Result['segments'][0], unit: string): Info => ({ title: x.name ?? x.segment_id, rows: [['Segment and direction', `${x.segment_id} (${x.direction})`], ['Class', title(x.road_class)], ['Length in AOI', `${fmt(x.length_km, 3)} km`], ['Mean speed', x.mean_speed_kmh === null ? 'No data' : `${fmt(x.mean_speed_kmh)} km/h`], ['Vehicles', x.vehicles === null ? 'No counts' : fmt(x.vehicles, 0)], ['CO₂', x.co2_t === null ? 'N/A' : `${fmt(x.co2_t, 3)} ${unit === 'tCO2/h' ? 't/h' : 't'}`], ['Data coverage', `${fmt(x.covered_fraction * 100, 0)}%`], ['Traffic source', title(x.provenance)]] })
export const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
export function extent(g: any): [number, number, number, number] {
  const c = (g.coordinates.flat(g.type === 'Polygon' ? 1 : 2)) as number[][]
  const x = c.map(q => q[0]), y = c.map(q => q[1])
  return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]
}
function Legend({ result: r, layers, hourSpeeds, src }: MapProps) {
  const row = (label: string, unit: string, br: number[], ramp: string[], pct = false) => {
    const f = (x: number) => pct ? fmt(x * 100, 0) : fmt(x, Math.abs(x) < 10 ? 1 : 0)
    return <div className="lg"><b>{label}</b> <span>{unit}</span><ul>{ramp.map((c, i) => <li key={c}><i style={{ background: c }} />{i === 0 ? `< ${f(br[0])}` : i === 4 ? `≥ ${f(br[3])}` : `${f(br[i - 1])}–${f(br[i])}`}</li>)}<li><i style={{ background: MISSING }} />No data</li></ul></div>
  }
  const veg = [...new Set(src.vegetation.features.map(f => f.properties.class_code as string))]
  return <details className="legend" open={innerWidth > 640}><summary>Legend</summary><div>
    {hourSpeeds ? row('Speed this hour', 'km/h', ROAD_BY.mean_speed_kmh.breaks!, ROAD_BY.mean_speed_kmh.ramp) : r && r.segments.length > 0 && (() => { const s = roadScale(r, layers.roadBy), m = ROAD_BY[layers.roadBy]; return row(m.label, m.unit, s.br, s.ramp, layers.roadBy === 'covered_fraction') })()}
    {r && layers.grid !== 'none' && r.grid.length > 0 && (() => { const s = gridScale(r, layers.grid); return row(layers.grid === 'co2_t' ? 'Grid: CO₂' : 'Grid: carbon stock', layers.grid === 'co2_t' ? 't CO₂ per cell' : 't C per cell', s.br, s.ramp) })()}
    {src.demo && layers.biomass && row('Biomass', 'Mg/ha', breaksOf(src.demo.agb.agb), ORANGES)}
    {layers.vegetation && <div className="lg"><b>Vegetation</b><ul>{veg.map(v => <li key={v}><i style={{ background: VEG[v] ?? MISSING }} />{title(v)}</li>)}</ul></div>}
  </div></details>
}
