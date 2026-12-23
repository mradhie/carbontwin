import { useEffect, useMemo, useRef, useState } from 'react'
import type { Aoi, Mode, Req, Result } from '../types'
import { API_URL, openApi, openDemo, type Source } from '../services/source'
import { readAoi } from '../services/exporter'
import { aoiAreaHa, parseAoi } from '../engine/geo'
import { ROAD_BY, type RoadBy } from '../gis/style'
import { MapPanel, type Layers } from '../gis/MapPanel'
import { Balance, Footprint, Forecast, Methods, Report, Scenario, Stock, Traffic } from '../components/Panels'
import { EmissionChart, rowsOf } from '../charts/Charts'
import { fmt, localStamp, shortHour, title } from './format'

const DEMO_AOI: Aoi = { type: 'Polygon', coordinates: [[[103.6322, 1.5475], [103.6484, 1.5468], [103.6487, 1.5632], [103.641, 1.5641], [103.6318, 1.5615], [103.6322, 1.5475]]] }
const TABS = ['Footprint', 'Traffic', 'Vegetation', 'Balance', 'Forecast', 'Scenario', 'Methods & export'] as const
const MODES: [Mode, string][] = [['recorded_or_imported', 'Recorded or imported'], ['current', 'Latest stored hour'], ['estimated_profile', 'Estimated from daily average'], ['forecast', 'Forecast']]
const day = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10)
const embed = new URLSearchParams(location.search).get('embed') === '1'

export function App() {
  const [src, setSrc] = useState<Source | null>(null), [fatal, setFatal] = useState(''), [apiMsg, setApiMsg] = useState(''), [key, setKey] = useState('')
  const [aoi, setAoi] = useState<Aoi | null>(DEMO_AOI), [form, setForm] = useState({ start: '', end: '', h0: 0, h1: 24 }), [mode, setMode] = useState<Mode>('recorded_or_imported')
  const [stock, setStock] = useState<'agb_raster' | 'class_density'>('agb_raster'), [ef, setEf] = useState<'speed_dependent' | 'constant'>('speed_dependent'), [gridM, setGridM] = useState<250 | 500 | 1000>(250)
  const [res, setRes] = useState<{ r: Result; req: Req } | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const [tab, setTab] = useState<(typeof TABS)[number]>('Footprint'), [view, setView] = useState<'setup' | 'map' | 'results'>('map'), [drawing, setDrawing] = useState(false), [zoom, setZoom] = useState(0), [daily, setDaily] = useState(false), [hour, setHour] = useState<number | null>(null)
  const [layers, setLayers] = useState<Layers>({ landuse: true, vegetation: true, biomass: false, grid: 'none', roadBy: 'intensity_kg_km_h', osm: false })
  const run = useRef(0), file = useRef<HTMLInputElement>(null)

  const start = (s: Source) => {
    setSrc(s); setRes(null); setHour(null); setErr('')
    const e = s.dates[1] ?? new Date().toISOString().slice(0, 10), f = { start: day(e, -6), end: e, h0: 0, h1: 24 }
    setForm(f); setMode('recorded_or_imported')
    const a = s.dataStatus === 'synthetic_demo' ? DEMO_AOI : null
    setAoi(a); if (a) go(s, a, { f, m: 'recorded_or_imported' })
  }
  useEffect(() => { openDemo().then(start, e => setFatal(e.message)) }, [])
  const connect = async () => {
    setApiMsg('Connecting…')
    try { start(await openApi(key)); setApiMsg('') } catch (e) { setApiMsg(`${(e as Error).message}. The bundled demo stays active.`) }
  }
  async function go(s: Source, a: Aoi | null, o: { f?: typeof form; m?: Mode } = {}) {
    const f = o.f ?? form, m = o.m ?? mode, n = ++run.current
    if (!a) { setErr('Draw or upload an area first.'); return }
    const req: Req = { aoi: a, start_date: f.start, end_date: f.end, start_hour: f.h0, end_hour: f.h1, timezone: 'Asia/Kuala_Lumpur', traffic_mode: m, ef_method: ef, stock_method: stock, sequestration_method: 'class_annual_rate', grid_m: gridM }
    setBusy(true); setErr('')
    try { const r = await s.analyse(req); if (n === run.current) { setRes({ r, req }); setHour(null); setDaily(r.emissions.series.length > (innerWidth > 640 ? 24 * 14 : 24)) } }
    catch (e) { if (n === run.current) { setErr((e as Error).message); setRes(null) } }
    finally { if (n === run.current) setBusy(false) }
  }
  const useAoi = (a: Aoi) => { try { parseAoi(a) } catch (e) { setErr((e as Error).message); return } setAoi(a); setZoom(z => z + 1); if (src) go(src, a) }
  const upload = async (f?: File) => { if (!f) return; if (f.size > 1e6) { setErr('The file is larger than 1 MB'); return } try { useAoi(readAoi(await f.text())) } catch (e) { setErr((e as Error).message) } }
  const fc = src?.forecast, fcStart = fc?.issued_at_utc ? localStamp(fc.issued_at_utc).slice(0, 10) : null
  const pickMode = (m: Mode) => { setMode(m); if (m === 'forecast' && fcStart) setForm({ start: fcStart, end: day(fcStart, 6), h0: 0, h1: 24 }); else if (mode === 'forecast' && src?.dates[1]) setForm({ start: day(src.dates[1], -6), end: src.dates[1], h0: 0, h1: 24 }) }
  const runForecast = () => { if (!src || !fcStart) return; const f = { start: fcStart, end: day(fcStart, 6), h0: 0, h1: 24 }; setMode('forecast'); setForm(f); go(src, aoi, { f, m: 'forecast' }) }

  const r = res?.r ?? null, rows = useMemo(() => r ? rowsOf(r, daily) : [], [r, daily])
  const stale = !!res && JSON.stringify([aoi, mode, stock, ef, gridM, mode === 'current' ? 0 : form]) !== JSON.stringify([res.req.aoi, res.req.traffic_mode, res.req.stock_method, res.req.ef_method, res.req.grid_m, res.req.traffic_mode === 'current' ? 0 : { start: res.req.start_date, end: res.req.end_date, h0: res.req.start_hour, h1: res.req.end_hour }])
  const hourSpeeds = useMemo(() => {
    if (hour === null || !r || !src?.demo) return null
    const t = Date.parse(r.emissions.series[hour].start), D = src.demo, f = r.traffic_mode === 'forecast'
    const t0 = Date.parse(f ? D.forecast.issued_at_utc : D.traffic.start_utc), k = (t - t0) / 36e5, seg = f ? D.forecast.segments : D.traffic.segments
    return Object.fromEntries(D.roads.features.map(x => [x.properties.segment_id, seg[x.properties.segment_id]?.speed?.[k] ?? null])) as Record<string, number | null>
  }, [hour, r, src])
  if (fatal) return <p className="fatal">CarbonTwin could not start. {fatal}</p>
  if (!src) return <p className="fatal">Loading data…</p>
  const L = (k: 'landuse' | 'vegetation' | 'biomass' | 'osm', label: string) => <label className="check"><input type="checkbox" checked={layers[k]} onChange={e => setLayers({ ...layers, [k]: e.target.checked })} />{label}</label>
  const syn = src.dataStatus === 'synthetic_demo', scrub = !!src.demo && !!r && r.traffic_mode !== 'estimated_profile' && r.traffic_mode !== 'current'
  return <><div className={`app show-${view}${embed ? ' embed' : ''}`}>
    <header><h1>CarbonTwin</h1><span className="status">{syn ? '⚠ Synthetic demo data, not real measurements' : 'Imported data'}{src.kind === 'api' ? ' · API connected' : ''}</span>
      <nav className="switch" aria-label="View">{(['setup', 'map', 'results'] as const).map(v => <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{title(v)}</button>)}</nav></header>
    <aside className="setup" aria-label="Setup">
      <section><h2>Area</h2>
        <div className="btns"><button className={drawing ? 'on' : ''} onClick={() => { setDrawing(!drawing); setView('map') }}>{drawing ? 'Cancel drawing' : 'Draw area'}</button><button onClick={() => file.current?.click()}>Upload GeoJSON</button><button onClick={() => useAoi(DEMO_AOI)} disabled={!syn}>Demo area</button><button onClick={() => setZoom(z => z + 1)}>Zoom to area</button></div>
        <input ref={file} type="file" accept=".geojson,.json,application/geo+json" hidden onChange={e => { upload(e.target.files?.[0]); e.target.value = '' }} />
        <p className="note">{aoi ? `${fmt(aoiAreaHa(aoi), 1)} ha selected` : 'No area selected'}{r && r.aoi.inside_coverage_fraction < 0.9999 ? `, ${fmt(r.aoi.inside_coverage_fraction * 100, 0)}% has data` : ''}</p>
        <BoxForm onUse={useAoi} /></section>
      <section><h2>Traffic</h2>
        <label>Source<select value={mode} onChange={e => pickMode(e.target.value as Mode)}>{MODES.map(([m, n]) => <option key={m} value={m} disabled={m === 'forecast' && (!fcStart || fc.status === 'unavailable')}>{n}</option>)}</select></label>
        {mode !== 'current' && <><div className="row"><label>Start<input type="date" value={form.start} onChange={e => setForm({ ...form, start: e.target.value })} /></label><label>End<input type="date" value={form.end} onChange={e => setForm({ ...form, end: e.target.value })} /></label></div>
          <div className="row"><label>From hour<input type="number" min={0} max={23.5} step={0.5} value={form.h0} onChange={e => setForm({ ...form, h0: +e.target.value })} /></label><label>To hour<input type="number" min={0.5} max={24} step={0.5} value={form.h1} onChange={e => setForm({ ...form, h1: +e.target.value })} /></label></div></>}
        <p className="note">{mode === 'recorded_or_imported' ? (src.dates[0] ? `Records exist from ${src.dates[0]} to ${src.dates[1]}.` : 'No records have been imported.') : mode === 'current' ? 'Shows a rate for one hour, not a total.' : mode === 'forecast' ? `Covers 7 days from ${fcStart}.` : 'Modelled from average daily traffic. Not observed.'}</p>
        <label>Emission factors<select value={ef} onChange={e => setEf(e.target.value as any)}><option value="speed_dependent">Change with speed</option><option value="constant">Constant per km</option></select></label></section>
      <section><h2>Vegetation</h2><label>Stock method<select value={stock} onChange={e => setStock(e.target.value as any)}><option value="agb_raster">Biomass map</option><option value="class_density">Density per class</option></select></label></section>
      <button className="primary wide" disabled={busy || !aoi} onClick={() => go(src, aoi)}>{busy ? 'Calculating…' : 'Analyse'}</button>
      {err && <p className="error" role="alert">{err}</p>}{stale && !err && !busy && <p className="note strong">Settings changed. Press Analyse to update the results.</p>}
      <section><h2>Map layers</h2>{L('landuse', 'Land use')}{L('vegetation', 'Vegetation')}{src.demo && L('biomass', 'Biomass map')}{L('osm', 'OpenStreetMap background')}
        <label>Colour roads by<select value={layers.roadBy} onChange={e => { setLayers({ ...layers, roadBy: e.target.value as RoadBy }); setHour(null) }}>{Object.entries(ROAD_BY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
        <div className="row"><label>Grid<select value={layers.grid} onChange={e => setLayers({ ...layers, grid: e.target.value as any })}><option value="none">Off</option><option value="co2_t">Traffic CO₂</option><option value="stock_tc">Carbon stock</option></select></label>
          <label>Cell size<select value={gridM} onChange={e => setGridM(+e.target.value as any)}><option value={250}>250 m</option><option value={500}>500 m</option><option value={1000}>1 km</option></select></label></div></section>
      {API_URL && <section><h2>Data source</h2>{src.kind === 'api' ? <button onClick={() => openDemo().then(start)}>Use bundled demo</button> : <><label>Access key, if required<input type="password" autoComplete="off" value={key} onChange={e => setKey(e.target.value)} /></label><button onClick={connect}>Connect to API</button></>}{apiMsg && <p className="note" role="status">{apiMsg}</p>}</section>}
    </aside>
    <main><MapPanel src={src} aoi={aoi} result={r} layers={layers} hourSpeeds={hourSpeeds} drawing={drawing} zoomKey={zoom} onDrawn={a => { setDrawing(false); if (a) useAoi(a) }} />
      <div className="drawer"><div className="drawer-head"><h2>{r?.traffic_mode === 'current' ? 'Traffic CO₂, latest hour' : `Traffic CO₂ per ${daily ? 'day' : 'hour'} (t)`}</h2>
        {r && r.emissions.series.length > 24 && <span className="seg"><button aria-pressed={!daily} onClick={() => setDaily(false)}>Hour</button><button aria-pressed={daily} onClick={() => setDaily(true)}>Day</button></span>}
        {scrub && <label className="scrub">Speed on map<input type="range" min={0} max={r.emissions.series.length - 1} value={hour ?? 0} onChange={e => setHour(+e.target.value)} aria-label="Hour shown on map" /><output>{hour === null ? 'Whole period' : shortHour(r.emissions.series[hour].start)}</output>{hour !== null && <button onClick={() => setHour(null)}>Clear</button>}</label>}</div>
        <div className="drawer-chart">{r && r.emissions.value !== null ? <EmissionChart rows={rows} /> : <p className="empty">{busy ? 'Calculating…' : 'No traffic CO₂ to show for this selection.'}</p>}</div></div></main>
    <aside className={`results${stale || busy ? ' stale' : ''}`} aria-label="Results"><div className="tabs" role="tablist">{TABS.map(t => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t}</button>)}</div>
      <div className="panel" role="tabpanel">
        {r && !['Forecast', 'Methods & export'].includes(tab) && <p className="context">{localStamp(r.interval.start_utc)} to {localStamp(r.interval.end_utc)} · {fmt(r.aoi.area_ha, 1)} ha · {MODES.find(m => m[0] === r.traffic_mode)![1]}</p>}
        {tab === 'Forecast' ? <Forecast key={src.kind} src={src} r={r} onRun={runForecast} /> : tab === 'Methods & export' ? <Methods r={r} req={res?.req ?? null} src={src} /> : !r ? <p className="empty">{busy ? 'Calculating…' : 'Select an area and press Analyse.'}</p>
          : tab === 'Footprint' ? <Footprint r={r} /> : tab === 'Traffic' ? <Traffic r={r} src={src} /> : tab === 'Vegetation' ? <Stock r={r} /> : tab === 'Balance' ? <Balance r={r} /> : r.traffic_mode === 'current' ? <p className="empty">Scenarios need a period. Choose another traffic source.</p> : <Scenario src={src} r={r} />}
        {r && r.notes.length > 0 && tab !== 'Forecast' && <section><h3>Notes on this result</h3><ul>{r.notes.map(n => <li key={n}>{n}</li>)}</ul></section>}
      </div></aside>
  </div>{res && <Report r={res.r} req={res.req} src={src} />}</>
}
function BoxForm({ onUse }: { onUse(a: Aoi): void }) {
  const [b, setB] = useState(['103.635', '1.550', '103.645', '1.560'])
  return <details><summary>Enter coordinates</summary><div className="row four">{['West', 'South', 'East', 'North'].map((n, i) => <label key={n}>{n}<input inputMode="decimal" value={b[i]} onChange={e => setB(b.map((x, k) => k === i ? e.target.value : x))} /></label>)}</div>
    <button onClick={() => { const [w, s, e, n] = b.map(Number); onUse({ type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] }) }}>Use this box</button></details>
}
