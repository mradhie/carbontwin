import { useEffect, useRef, useState } from 'react'
import type { Pack, Result, Road } from '../core/model'
import type { Aoi } from '../types'
import { num, sig, useLabel, useT } from './i18n'

export type Base = 'streets' | 'imagery' | 'dark' | 'light'
export type Overlay = 'none' | 'cover' | 'landuse' | 'biomass'
export type RoadStyle = 'co2' | 'basis' | 'live' | 'none'
export const COVER: Record<string, string> = { tree: '#2f7d4f', shrub: '#b8a13a', grass: '#a8cf6b', crop: '#e3a8d6', built: '#c9564b', bare: '#c9bfae', water: '#4f8fcf', wetland: '#5fc4bd', mangrove: '#00b894', oil_palm: '#8a5fbf' }
export const LANDUSE: Record<string, string> = { residential: '#f2c14e', commercial: '#e15759', industrial: '#8e6bbf', institutional: '#4e79a7', recreation: '#8cd17d', agriculture: '#b6992d', forest: '#2f7d4f', construction: '#b0a49c', transport: '#5c6b73', other: '#d4a6c8', water: '#4f8fcf' }
export const ORANGE = ['#fbd9bf', '#f7b48a', '#f28b52', '#d9601c', '#96390a'], GREEN = ['#d5ecd9', '#a3d3ad', '#67b07a', '#2f8450', '#10532d'], BLUE = ['#96390a', '#d9601c', '#f7b48a', '#8fbfe8', '#257de0']
export const CO2_BREAKS = [1000, 2500, 5000, 10000], AGB_BREAKS = [25, 75, 150, 225], SPEED_BREAKS = [20, 35, 50, 70]
export const BASIS: Record<string, string> = { counted: '#257de0', modelled: '#f47230', user: '#00b894', none: '#8b979d' }
const bin = (v: number, b: number[]) => b.filter(x => v >= x).length
export const intensity = (r: Road) => r.co2_t_yr === null ? null : r.co2_t_yr / r.km
const AGS = 'https://server.arcgisonline.com/ArcGIS/rest/services/'
const BASES: Record<Base, string[]> = { streets: ['World_Street_Map'], imagery: ['World_Imagery', 'Reference/World_Boundaries_and_Places'], dark: ['Canvas/World_Dark_Gray_Base', 'Canvas/World_Dark_Gray_Reference'], light: ['Canvas/World_Light_Gray_Base', 'Canvas/World_Light_Gray_Reference'] }

async function kit() {
  const m = await Promise.all([import('@arcgis/core/Map'), import('@arcgis/core/views/MapView'), import('@arcgis/core/layers/GraphicsLayer'), import('@arcgis/core/Graphic'), import('@arcgis/core/widgets/Sketch/SketchViewModel'), import('@arcgis/core/geometry/support/webMercatorUtils'),
    import('@arcgis/core/layers/TileLayer'), import('@arcgis/core/Basemap'), import('@arcgis/core/geometry/Extent'), import('@arcgis/core/layers/MediaLayer'), import('@arcgis/core/layers/support/ImageElement'), import('@arcgis/core/layers/support/ExtentAndRotationGeoreference'), import('@arcgis/core/assets/esri/themes/light/main.css')])
  return { EsriMap: m[0].default, MapView: m[1].default, GL: m[2].default, Graphic: m[3].default, Sketch: m[4].default, wm: m[5], Tile: m[6].default, Basemap: m[7].default, Extent: m[8].default, Media: m[9].default, Img: m[10].default, Geo: m[11].default }
}
const wgs = { wkid: 4326 }, hex = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
export const bbox = (g: Aoi) => { const c = (g.coordinates as any).flat(g.type === 'Polygon' ? 1 : 2) as number[][], x = c.map(p => p[0]), y = c.map(p => p[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)] }
const rings = (g: Aoi) => (g.type === 'Polygon' ? g.coordinates : g.coordinates.flat()) as number[][][]

function picture(p: Pack, kind: Overlay) {
  const g = kind === 'biomass' ? p.manifest.biomass_grid : p.manifest.cover_grid, c = document.createElement('canvas')
  c.width = g.nx; c.height = g.ny
  const x = c.getContext('2d')!, im = x.createImageData(g.nx, g.ny), d = new Uint32Array(im.data.buffer), rgba = (h: string | undefined, a = 255) => { if (!h) return 0; const [r, gg, b] = hex(h); return ((a << 24) | (b << 16) | (gg << 8) | r) >>> 0 }
  if (kind === 'biomass') { const lut = GREEN.map(h => rgba(h)); const q = p.manifest.cover_grid // hide pixels outside the district
    for (let r = 0; r < g.ny; r++) for (let k = 0; k < g.nx; k++) {
      const i = r * g.nx + k, cx = Math.floor((g.x0 + (k + 0.5) * g.dx - q.x0) / q.dx), cy = Math.floor((q.y0 - (g.y0 - (r + 0.5) * g.dy)) / q.dy)
      d[i] = p.biomass[i] && p.cover[cy * q.nx + cx] ? lut[bin(p.biomass[i], AGB_BREAKS)] : 0
    } }
  else { const cov = kind === 'cover', names: string[] = cov ? p.manifest.cover_classes : p.manifest.landuse_classes, lut = names.map(n => rgba((cov ? COVER : LANDUSE)[n])); for (let i = 0; i < d.length; i++) d[i] = lut[cov ? p.cover[i] >> 4 : p.cover[i] & 15] }
  x.putImageData(im, 0, 0)
  return { c, e: { xmin: g.x0, ymax: g.y0, xmax: g.x0 + g.nx * g.dx, ymin: g.y0 - g.ny * g.dy, spatialReference: wgs } }
}
export interface MapProps { pack: Pack; aoi: Aoi | null; result: Result | null; base: Base; overlay: Overlay; roads: RoadStyle; drawing?: boolean; onDrawn?(a: Aoi | null): void; locked?: boolean; padLeft?: boolean; opacity?: number; legend?: boolean }
type Kit = Awaited<ReturnType<typeof kit>> & { view: any; map: any; gl: Record<string, any>; sketch: any; media: any; bases: Partial<Record<Base, any>> }

export function CarbonMap(p: MapProps) {
  const box = useRef<HTMLDivElement>(null), k = useRef<Kit | null>(null), cb = useRef(p.onDrawn), { t } = useT(), label = useLabel()
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading'), [info, setInfo] = useState<{ title: string; rows: [string, string][] } | null>(null)
  const describe = useRef<(r: any) => void>(() => {})
  cb.current = p.onDrawn
  describe.current = (r: any) => setInfo(r && { title: r.name || t('Unnamed road', 'Jalan tanpa nama'), rows: [[t('Class', 'Kelas'), label(r.cls)], [t('Volume source', 'Sumber isipadu'), label(r.basis) + (r.station ? ` ${r.station}` : '')], [t('Vehicles per day', 'Kenderaan sehari'), r.adt === null ? t('No count', 'Tiada kiraan') : num(r.adt)], [r.live ? t('Live speed', 'Kelajuan semasa') : t('Assumed speed', 'Kelajuan andaian'), `${num(r.speed)} km/h`], [t('CO₂ per km of road', 'CO₂ per km jalan'), r.k === null ? 'N/A' : `${sig(r.k)} t/${t('yr', 'thn')}`]] })
  useEffect(() => {
    let dead = false, view: any
    kit().then(async m => {
      if (dead || !box.current) return
      const gl = Object.fromEntries(['roads', 'aoi', 'sketch'].map(n => [n, new m.GL({ title: n })])), media = new m.Media({ source: [] as any, title: 'overlay' })
      const map = new m.EsriMap({ layers: [media, ...Object.values(gl)] as any }), [x0, y0, x1, y1] = p.pack.manifest.bounds
      view = new m.MapView({ container: box.current, map, spatialReference: { wkid: 102100 } as any, extent: new m.Extent({ xmin: x0, ymin: y0, xmax: x1, ymax: y1, spatialReference: wgs }), constraints: { minZoom: 8, maxZoom: 19 } as any, popupEnabled: false, navigation: p.locked ? { mouseWheelZoomEnabled: false, browserTouchPanEnabled: false } as any : undefined })
      await view.when()
      if (dead) return
      const sketch = new m.Sketch({ view, layer: gl.sketch as any, polygonSymbol: { type: 'simple-fill', color: [167, 243, 208, 0.2], outline: { color: '#0b2530', width: 2 } } as any })
      sketch.on('create', (e: any) => {
        if (e.state === 'cancel') cb.current?.(null)
        if (e.state !== 'complete') return
        const g = (m.wm.webMercatorToGeographic(e.graphic.geometry) as any).rings.map((r: number[][]) => r.map(c => [c[0], c[1]]))
        gl.sketch.removeAll(); cb.current?.({ type: 'Polygon', coordinates: g })
      })
      view.on('click', async (e: any) => { if (sketch.state === 'active' || p.locked) return; const h = await view.hitTest(e, { include: [gl.roads] }); describe.current(h.results[0]?.graphic?.attributes?.r ?? null) })
      k.current = { ...m, view, map, gl, sketch, media, bases: {} }; setState('ready')
    }).catch(e => { console.error(e); if (!dead) setState('failed') })
    return () => { dead = true; k.current = null; view?.destroy() }
  }, [p.pack])
  const on = state === 'ready'
  useEffect(() => { const m = k.current; if (m && on) m.map.basemap = m.bases[p.base] ??= new m.Basemap({ baseLayers: [new m.Tile({ url: `${AGS}${BASES[p.base][0]}/MapServer` })], referenceLayers: BASES[p.base].slice(1).map(u => new m.Tile({ url: `${AGS}${u}/MapServer` })) }) }, [on, p.base])
  useEffect(() => {
    const m = k.current; if (!m || !on) return
    m.media.source.elements.removeAll()
    if (p.overlay !== 'none') { const { c, e } = picture(p.pack, p.overlay); m.media.source.elements.add(new m.Img({ image: c as any, georeference: new m.Geo({ extent: new m.Extent(e) }) })) }
    m.media.opacity = p.opacity ?? 0.75
  }, [on, p.overlay, p.pack, p.opacity])
  useEffect(() => {
    const m = k.current; if (!m || !on) return
    m.gl.roads.removeAll()
    if (!p.result || p.roads === 'none') return
    const groups = new Map<string, { c: string; w: number; r: any; paths: number[][][]; km: number; co2: number | null }>()
    for (const r of p.result.roads) {
      const i = intensity(r), no = r.adt === null
      const c = p.roads === 'basis' ? BASIS[r.basis] : p.roads === 'live' ? (r.live ? BLUE[bin(r.speed, SPEED_BREAKS)] : BASIS.none) : no ? BASIS.none : ORANGE[bin(i!, CO2_BREAKS)]
      const key = `${r.name}|${r.cls}|${c}|${r.share}`, o = groups.get(key)
      if (o) { o.paths.push(...r.paths); o.km += r.km; if (o.co2 !== null) o.co2 += r.co2_t_yr! } else groups.set(key, { c, w: no ? 0.8 : r.cls === 'motorway' || r.cls === 'trunk' ? 3.2 : 2.2, r, paths: [...r.paths], km: r.km, co2: r.co2_t_yr })
    }
    m.gl.roads.addMany([...groups.values()].sort((a, b) => a.w - b.w).map(g => new m.Graphic({ geometry: { type: 'polyline', paths: g.paths, spatialReference: wgs } as any, symbol: { type: 'simple-line', color: g.c, width: g.w, cap: 'round' } as any, attributes: { r: { ...g.r, k: g.co2 === null ? null : g.co2 / g.km } } })))
  }, [on, p.result, p.roads])
  useEffect(() => {
    const m = k.current; if (!m || !on) return
    m.gl.aoi.removeAll()
    const b = p.aoi ? bbox(p.aoi) : p.pack.manifest.bounds
    if (p.aoi) m.gl.aoi.add(new m.Graphic({ geometry: { type: 'polygon', rings: rings(p.aoi), spatialReference: wgs } as any, symbol: { type: 'simple-fill', color: [0, 0, 0, 0], outline: { color: p.base === 'dark' || p.base === 'imagery' ? '#a7f3d0' : '#0b2530', width: 2.2 } } as any }))
    m.view.padding = p.padLeft && innerWidth > 900 ? { left: Math.min(620, innerWidth * 0.42) } : { left: 0 }
    m.view.goTo(new m.Extent({ xmin: b[0], ymin: b[1], xmax: b[2], ymax: b[3], spatialReference: wgs }).expand(1.12), { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 900 }).catch(() => {})
  }, [on, p.aoi, p.base === 'dark' || p.base === 'imagery', p.padLeft])
  useEffect(() => { const m = k.current; if (!m || !on) return; if (p.drawing) m.sketch.create('polygon', { mode: 'click' }); else if (m.sketch.state === 'active') m.sketch.cancel() }, [on, p.drawing])
  return <div className="cmap" data-map={state}>
    <div ref={box} className="cmap-view" aria-label={t('Map', 'Peta')} />
    {state === 'loading' && <p className="chip">{t('Loading map…', 'Memuatkan peta…')}</p>}
    {state === 'failed' && <p className="chip">{t('The map did not load. The results still work.', 'Peta gagal dimuatkan. Hasil analisis masih berfungsi.')}</p>}
    {p.drawing && <p className="chip strong">{t('Click to add corners. Double-click to finish.', 'Klik untuk tambah penjuru. Klik dua kali untuk tamat.')}</p>}
    <p className="credit">{t('Roads and land use', 'Jalan dan guna tanah')} © OpenStreetMap contributors{p.overlay === 'cover' ? ' · © ESA WorldCover 2021' : p.overlay === 'biomass' ? ' · ESA CCI Biomass 2023' : ''}</p>
    {p.legend !== false && <MapLegend overlay={p.overlay} roads={p.result ? p.roads : 'none'} />}
    {info && <div className="info" role="status"><button onClick={() => setInfo(null)} aria-label={t('Close', 'Tutup')}>×</button><b>{info.title}</b><dl>{info.rows.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl></div>}
  </div>
}
export function MapLegend({ overlay, roads }: { overlay: Overlay; roads: RoadStyle }) {
  const { t } = useT(), label = useLabel()
  const item = (c: string, n: string) => <span key={n + c}><i style={{ background: c }} />{n}</span>
  const ramp = (c: string[], b: number[]) => c.map((x, i) => item(x, i === 0 ? `< ${num(b[0])}` : i === 4 ? `≥ ${num(b[3])}` : `${num(b[i - 1])}–${num(b[i])}`))
  if (overlay === 'none' && roads === 'none') return null
  return <details className="legend" open={innerWidth > 700}><summary>{t('Legend', 'Petunjuk')}</summary>
    {roads === 'co2' && <div><b>{t('Vehicle CO₂, t per km of carriageway per year', 'CO₂ kenderaan, t per km jalan setahun')}</b>{ramp(ORANGE, CO2_BREAKS)}{item(BASIS.none, label('none'))}</div>}
    {roads === 'basis' && <div><b>{t('Where the volume comes from', 'Sumber isipadu trafik')}</b>{Object.entries(BASIS).map(([k, c]) => item(c, label(k)))}</div>}
    {roads === 'live' && <div><b>{t('Live speed, km/h', 'Kelajuan semasa, km/j')}</b>{ramp(BLUE, SPEED_BREAKS)}{item(BASIS.none, t('Not sampled', 'Tidak disampel'))}</div>}
    {overlay === 'cover' && <div><b>{t('Land cover 2021', 'Litupan tanah 2021')}</b>{Object.entries(COVER).map(([k, c]) => item(c, label(k)))}</div>}
    {overlay === 'landuse' && <div><b>{t('Land use (OSM)', 'Guna tanah (OSM)')}</b>{Object.entries(LANDUSE).map(([k, c]) => item(c, label(k)))}</div>}
    {overlay === 'biomass' && <div><b>{t('Biomass 2023, t/ha', 'Biojisim 2023, t/ha')}</b>{ramp(GREEN, AGB_BREAKS)}</div>}
  </details>
}
