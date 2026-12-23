import { useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { analyse, project, type Options, type Result, type Scenario } from '../core/model'
import type { Aoi } from '../types'
import { Bars, History, Projection } from '../ui/Charts'
import { LangProvider, num, sig, useLabel, useT } from '../ui/i18n'
import { LivePanel } from '../ui/Live'
import { CarbonMap, COVER, LANDUSE, type Base, type Overlay, type RoadStyle } from '../ui/Map'
import { lastRun, link, saveRun, Sources, Top, usePack, useResult } from '../ui/Shell'
import '../ui/theme.css'

const TABS = ['traffic', 'now', 'land', 'balance', 'scenario', 'method'] as const
export function exportCsv(r: Result) {
  const cell = (v: unknown) => { const s = String(v ?? ''), safe = typeof v === 'string' && /^[=+\-@]/.test(s) ? "'" + s : s; return /[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe }
  return '\ufeff' + [['road', 'class', 'length_km', 'volume_source', 'station', 'adt_two_way', 'carriageway_share', 'speed_kmh', 'speed_is_live', 'co2_t_per_year'], ...r.roads.map(x => [x.name, x.cls, x.km.toFixed(4), x.basis, x.station, x.adt, x.share, x.speed, x.live, x.co2_t_yr?.toFixed(3)])].map(l => l.map(cell).join(',')).join('\r\n')
}
const save = (name: string, body: string, type: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([body], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000) }

function App() {
  const { t, lang } = useT(), label = useLabel(), { pack, error } = usePack(), q = useMemo(() => new URLSearchParams(location.search), [])
  const init = useMemo(() => q.get('src') === 'last' ? lastRun() : null, [])
  const [aoi, setAoi] = useState<Aoi | null>(init?.aoi ?? null), [place, setPlace] = useState(init?.place ?? ''), [drawing, setDrawing] = useState(false), [fileErr, setFileErr] = useState('')
  const [opt, setOpt] = useState<Options>(init?.options ?? { year: 2025, speed: 40 }), [tab, setTab] = useState<typeof TABS[number]>('traffic')
  const [base, setBase] = useState<Base>('streets'), [overlay, setOverlay] = useState<Overlay>('none'), [roads, setRoads] = useState<RoadStyle>('co2'), [live, setLive] = useState<Result | null>(null)
  const [sc, setSc] = useState<Scenario>({ years: 10, growth: 2, ev: 20, cut: 0, plant: 0 })
  const first = q.get('aoi')
  if (pack && !aoi && !place && first && pack.places.some(p => p.id === first)) { setAoi(pack.places.find(p => p.id === first)!.geometry); setPlace(first) }
  const { r, error: bad, busy } = useResult(pack, aoi, opt)
  const choose = (id: string) => { setFileErr(''); setLive(null); setPlace(id); setAoi(pack!.places.find(p => p.id === id)?.geometry ?? null) }
  const upload = async (f?: File) => {
    if (!f) return
    try {
      if (f.size > 1e6) throw 0
      const g = JSON.parse(await f.text()), x = g.type === 'FeatureCollection' ? g.features[0]?.geometry : g.type === 'Feature' ? g.geometry : g
      if (x?.type !== 'Polygon' && x?.type !== 'MultiPolygon') throw 0
      analyse(pack!, x, opt); setFileErr(''); setLive(null); setPlace('file'); setAoi({ type: x.type, coordinates: x.coordinates })
    } catch (e: any) { setFileErr(e?.message ? msg(e.message) : t('Use a GeoJSON polygon in longitude and latitude, under 1 MB.', 'Guna poligon GeoJSON dalam longitud dan latitud, bawah 1 MB.')) }
  }
  const msg = (m: string) => m === 'outside' ? t('This area is outside Johor Bahru district, where there is no data.', 'Kawasan ini di luar daerah Johor Bahru, tiada data di sana.') : m
  const title = pack?.places.find(p => p.id === place)?.[lang] ?? (place === 'file' ? t('Uploaded area', 'Kawasan dimuat naik') : t('Drawn area', 'Kawasan dilukis'))
  const setAdt = (c: string, v: string) => setOpt(o => { const a = { ...o.adtByClass }, n = Number(v); if (v === '' || !(n > 0)) delete a[c]; else a[c] = Math.min(n, 400000); return { ...o, adtByClass: a } })
  const proj = useMemo(() => { if (!r || !pack) return null; try { return project(pack, r, { ...sc, plant: Math.min(sc.plant, r.open_land_ha) }) } catch { return null } }, [r, sc, pack])
  const slide = (name: string, k: keyof Scenario, min: number, max: number, step: number, unit: string) => <label className="slide"><span>{name}<b>{num(Math.min(sc[k], max), step < 1 ? 1 : 0)} {unit}</b></span><input type="range" min={min} max={max} step={step} value={Math.min(sc[k], max)} onChange={e => setSc({ ...sc, [k]: Number(e.target.value) })} /></label>
  return <div className="analysis">
    <header><Top page="analysis" sub={t('Analysis', 'Analisis')} /></header>
    <aside>
      {error && <p className="error" role="alert">{t('The data could not be loaded.', 'Data gagal dimuatkan.')} {error}</p>}
      {!pack && !error && <p className="note">{t('Loading data…', 'Memuatkan data…')}</p>}
      {pack && <>
        <section><h2><i>1</i>{t('Choose an area', 'Pilih kawasan')}</h2>
          <label>{t('Place', 'Tempat')}<select value={pack.places.some(p => p.id === place) ? place : ''} onChange={e => choose(e.target.value)}><option value="" disabled>{aoi ? title : t('Select…', 'Pilih…')}</option>{pack.places.map(p => <option key={p.id} value={p.id}>{p[lang]}</option>)}</select></label>
          <div className="row"><button className={`btn ${drawing ? 'primary' : ''}`} onClick={() => setDrawing(!drawing)}>{drawing ? t('Cancel drawing', 'Batal lukisan') : t('Draw on map', 'Lukis pada peta')}</button><label className="btn file">{t('Upload GeoJSON', 'Muat naik GeoJSON')}<input type="file" accept=".geojson,.json" onChange={e => { upload(e.target.files?.[0]); e.target.value = '' }} /></label></div>
          {(fileErr || bad) && <p className="error" role="alert">{fileErr || msg(bad)}</p>}</section>
        <section><h2><i>2</i>{t('Traffic settings', 'Tetapan trafik')}</h2>
          <label>{t('Year of traffic counts', 'Tahun kiraan trafik')}<select value={opt.year} onChange={e => setOpt({ ...opt, year: Number(e.target.value) })}>{[...pack.traffic.years].reverse().map(y => <option key={y}>{y}</option>)}</select></label>
          <label className="slide"><span>{t('Assumed average speed', 'Andaian kelajuan purata')}<b>{opt.speed} km/h</b></span><input type="range" min={15} max={90} value={opt.speed} onChange={e => setOpt({ ...opt, speed: Number(e.target.value) })} /></label>
          <details><summary>{t('Add volumes for roads without counts', 'Tambah isipadu untuk jalan tanpa kiraan')}</summary><p className="note">{t('Vehicles per day, both directions. These roads stay out of the total until you enter a value.', 'Kenderaan sehari, kedua-dua arah. Jalan ini tidak masuk jumlah sehingga anda isi nilai.')}</p>{['motorway', 'secondary', 'tertiary'].map(c => <label key={c}>{label(c)}<input type="number" min={0} max={400000} step={1000} value={opt.adtByClass?.[c] ?? ''} onChange={e => setAdt(c, e.target.value)} /></label>)}</details></section>
        {!aoi && <section className="hint"><p>{t('Pick a place, draw an area or upload one to see its vehicle CO₂ and vegetation carbon.', 'Pilih tempat, lukis kawasan atau muat naik untuk lihat CO₂ kenderaan dan karbon tumbuhan.')}</p></section>}
        {busy && !r && <p className="note">{t('Calculating…', 'Mengira…')}</p>}
        {r && aoi && <section className="results" aria-busy={busy}><h2><i>3</i>{title}</h2>
          <p className="note">{num(r.area_ha, r.area_ha < 100 ? 1 : 0)} ha{r.inside_share < 0.999 && ` · ${t(`only the ${num(r.inside_share * 100)}% inside the district is counted`, `hanya ${num(r.inside_share * 100)}% di dalam daerah dikira`)}`}</p>
          <div className="tabs" role="tablist">{TABS.map(k => <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); if (k === 'land') setOverlay('cover'); if (k === 'traffic') setRoads('co2') }}>{{ traffic: t('Vehicles', 'Kenderaan'), now: t('Now', 'Semasa'), land: t('Land', 'Tanah'), balance: t('Balance', 'Imbangan'), scenario: t('Scenario', 'Senario'), method: t('Method', 'Kaedah') }[k]}</button>)}</div>
          {tab === 'traffic' && <><div className="tiles"><div className="tile big"><small>{t(`Vehicle CO₂ in ${r.year}`, `CO₂ kenderaan ${r.year}`)}</small><b data-testid="co2">{sig(r.traffic.value)}</b><span>t CO₂</span><em>{r.traffic.value !== null && `${t('Range', 'Julat')} ${sig(r.traffic.low)}–${sig(r.traffic.high)}`}</em></div></div>
            {r.km_total > 0 && <p className={r.km_with_volume / r.km_total < 0.8 ? 'warn' : 'note'}>{t(`Covers ${num(r.km_with_volume)} of ${num(r.km_total)} km of mapped road. The other ${num(r.km_total - r.km_with_volume)} km has no published count, so the true total is higher.`, `Meliputi ${num(r.km_with_volume)} daripada ${num(r.km_total)} km jalan dipetakan. Baki ${num(r.km_total - r.km_with_volume)} km tiada kiraan diterbitkan, jadi jumlah sebenar lebih tinggi.`)}</p>}
            <h3>{t('By year, t CO₂', 'Mengikut tahun, t CO₂')}</h3><History r={r} height={190} /><p className="note">{t('Based on daily counts published for each year. Speed and vehicle technology are held constant.', 'Berdasarkan kiraan harian yang diterbitkan bagi setiap tahun. Kelajuan dan teknologi kenderaan ditetapkan malar.')}</p>
            {r.traffic.value !== null && <><h3>{t('By vehicle', 'Mengikut kenderaan')}</h3><Bars data={r.traffic.by_type} unit="t" /><p className="note">{t(`Vehicle mix: Jalan Skudai station JR204, ${r.traffic.mix_year}.`, `Komposisi kenderaan: stesen JR204 Jalan Skudai, ${r.traffic.mix_year}.`)}</p></>}</>}
          {tab === 'now' && <LivePanel pack={pack} aoi={aoi} options={opt} base={r} onLive={x => { setLive(x); if (x) setRoads('live') }} />}
          {tab === 'land' && <><h3>{t('Land cover 2021', 'Litupan tanah 2021')}</h3><Bars data={r.cover_ha} unit="ha" colours={COVER} /><h3>{t('Land use (OpenStreetMap)', 'Guna tanah (OpenStreetMap)')}</h3><Bars data={r.landuse_ha} unit="ha" colours={LANDUSE} /><h3>{t('Carbon stored', 'Karbon tersimpan')}</h3><div className="tiles"><div className="tile"><small>{t('Above-ground stock, 2023', 'Stok atas tanah, 2023')}</small><b data-testid="stock">{sig(r.stock.value)}</b><span>t C</span><em>{t('Range', 'Julat')} {sig(r.stock.low)}–{sig(r.stock.high)}</em></div><div className="tile"><small>{t('Uptake per year', 'Serapan setahun')}</small><b>{sig(r.removal.value)}</b><span>t CO₂</span><em>{t('Range', 'Julat')} {sig(r.removal.low)}–{sig(r.removal.high)}</em></div></div></>}
          {tab === 'balance' && (r.net.value === null ? <p className="note">{t('No vehicle CO₂ value here, so there is no balance.', 'Tiada nilai CO₂ kenderaan di sini, jadi tiada imbangan.')}</p> : <><div className="tiles"><div className="tile"><small>{t('Vehicles emit', 'Kenderaan lepaskan')}</small><b>{sig(r.traffic.value)}</b><span>t CO₂/{t('yr', 'thn')}</span></div><div className="tile"><small>{t('Vegetation takes up', 'Tumbuhan serap')}</small><b>{sig(r.removal.value)}</b><span>t CO₂/{t('yr', 'thn')}</span></div><div className="tile big"><small>{t('Difference', 'Perbezaan')}</small><b data-testid="net">{sig(r.net.value)}</b><span>t CO₂/{t('yr', 'thn')}</span><em>{t('Range', 'Julat')} {sig(r.net.low)} {t('to', 'hingga')} {sig(r.net.high)}</em></div></div><p className="note">{t(`Uptake equals ${num(r.net.offset_pct, 1)}% of the counted and modelled vehicle CO₂. Roads without counts, buildings, industry and soils are not included, so this is not a claim of carbon neutrality.`, `Serapan bersamaan ${num(r.net.offset_pct, 1)}% daripada CO₂ kenderaan yang dikira dan dimodelkan. Jalan tanpa kiraan, bangunan, industri dan tanih tidak termasuk, jadi ini bukan dakwaan neutral karbon.`)}</p></>)}
          {tab === 'scenario' && (r.traffic.value === null ? <p className="note">{t('A scenario needs a vehicle CO₂ value.', 'Senario memerlukan nilai CO₂ kenderaan.')}</p> : <>{slide(t('Traffic growth', 'Pertumbuhan trafik'), 'growth', -5, 8, 0.5, '%/' + t('yr', 'thn'))}{slide(t('Electric cars and motorcycles', 'Kereta dan motosikal elektrik'), 'ev', 0, 100, 5, '%')}{slide(t('Fewer trips', 'Kurang perjalanan'), 'cut', 0, 50, 5, '%')}{slide(t('New trees on open land', 'Pokok baharu di tanah terbuka'), 'plant', 0, Math.floor(r.open_land_ha), Math.max(1, Math.round(r.open_land_ha / 100)), 'ha')}{proj && <><Projection rows={proj} /><p>{t(`In ${proj.at(-1)!.year}: ${sig(proj.at(-1)!.scenario_t)} t CO₂ a year with these actions, ${sig(proj.at(-1)!.base_t)} t without.`, `Pada ${proj.at(-1)!.year}: ${sig(proj.at(-1)!.scenario_t)} t CO₂ setahun dengan tindakan ini, ${sig(proj.at(-1)!.base_t)} t tanpanya.`)}</p></>}<p className="note">{t('These are your what-if settings, not a forecast. Changes phase in over 10 years. Power generation for electric vehicles is not included. Open land is an upper limit: ownership and suitability are not checked.', 'Ini tetapan andaian anda, bukan ramalan. Perubahan berlaku berperingkat selama 10 tahun. Penjanaan elektrik untuk kenderaan elektrik tidak termasuk. Tanah terbuka ialah had atas: pemilikan dan kesesuaian tidak disemak.')}</p></>)}
          {tab === 'method' && <Method />}
          <div className="row"><a className="btn primary" href={link('dashboard.html', 'src=last')} onClick={() => saveRun({ place: title, aoi, options: opt })}>{t('Open in dashboard', 'Buka di papan pemuka')}</a><button className="btn" onClick={() => save('carbontwin-roads.csv', exportCsv(r), 'text/csv')}>CSV</button><button className="btn" onClick={() => { const { roads: _, ...rest } = r; save('carbontwin-result.json', JSON.stringify({ place: title, aoi, options: opt, result: rest, sources: pack.manifest.sources, method: pack.factors }, null, 1), 'application/json') }}>JSON</button></div>
        </section>}
      </>}
    </aside>
    <main>{pack && <><CarbonMap pack={pack} aoi={aoi} result={live && tab === 'now' ? live : r} base={base} overlay={overlay} roads={roads} drawing={drawing} onDrawn={a => { setDrawing(false); if (a) { setLive(null); setPlace('drawn'); setAoi(a) } }} />
      <div className="maptools"><label>{t('Basemap', 'Peta asas')}<select value={base} onChange={e => setBase(e.target.value as Base)}><option value="streets">{t('Streets', 'Jalan')}</option><option value="imagery">{t('Satellite', 'Satelit')}</option><option value="light">{t('Light', 'Cerah')}</option><option value="dark">{t('Dark', 'Gelap')}</option></select></label>
        <label>{t('Layer', 'Lapisan')}<select value={overlay} onChange={e => setOverlay(e.target.value as Overlay)}><option value="none">{t('None', 'Tiada')}</option><option value="cover">{t('Land cover', 'Litupan tanah')}</option><option value="landuse">{t('Land use', 'Guna tanah')}</option><option value="biomass">{t('Biomass', 'Biojisim')}</option></select></label>
        <label>{t('Roads', 'Jalan')}<select value={roads} onChange={e => setRoads(e.target.value as RoadStyle)}><option value="co2">CO₂</option><option value="basis">{t('Count source', 'Sumber kiraan')}</option><option value="live" disabled={!live}>{t('Live speed', 'Kelajuan semasa')}</option><option value="none">{t('Hide', 'Sembunyi')}</option></select></label></div></>}</main>
  </div>
  function Method() {
    const f = pack!.factors, ma = Object.values(pack!.traffic.stations).length
    return <div className="method"><h3>{t('Vehicle CO₂', 'CO₂ kenderaan')}</h3><p>{t('Road length × vehicles per day × 365 × CO₂ per km for each vehicle type at the chosen speed.', 'Panjang jalan × kenderaan sehari × 365 × CO₂ per km bagi setiap jenis kenderaan pada kelajuan dipilih.')}</p><ul>
      <li>{t('Lebuhraya Skudai uses station JR204 and Lebuhraya Pasir Gudang uses JR218, along their full length.', 'Lebuhraya Skudai guna stesen JR204 dan Lebuhraya Pasir Gudang guna JR218, sepanjang jalan itu.')}</li>
      <li>{t(`Other trunk and primary roads use the median of the ${ma} Johor stations for that year. The range uses the middle half of those stations. This is a model, not a count.`, `Jalan trunk dan primer lain guna median ${ma} stesen Johor bagi tahun itu. Julat guna separuh tengah stesen tersebut. Ini model, bukan kiraan.`)}</li>
      <li>{t('Expressways, secondary and tertiary roads have no published count here and are left out.', 'Lebuh raya tol, jalan sekunder dan tertier tiada kiraan diterbitkan di sini dan tidak dimasukkan.')}</li><li>{t(`Speed is an assumption. The range spans ${f.vehicle.speed_kmh.high_emission} to ${f.vehicle.speed_kmh.low_emission} km/h. The factors are for the UK fleet, because no Malaysian speed-based factors were found.`, `Kelajuan ialah andaian. Julat meliputi ${f.vehicle.speed_kmh.high_emission} hingga ${f.vehicle.speed_kmh.low_emission} km/j. Faktor adalah untuk kenderaan UK kerana tiada faktor Malaysia berasaskan kelajuan ditemui.`)}</li></ul>
      <h3>{t('Vegetation', 'Tumbuhan')}</h3><ul><li>{t('Stock: satellite biomass × 0.47. It is a store, so it is never subtracted from yearly emissions.', 'Stok: biojisim satelit × 0.47. Ia simpanan, jadi tidak pernah ditolak daripada pelepasan tahunan.')}</li><li>{t("Uptake: mapped area × growth rates in Malaysia's national report. These are forest averages, so street trees may take up less. The report's unit is ambiguous; the lower reading is used.", 'Serapan: keluasan dipetakan × kadar pertumbuhan dalam laporan negara Malaysia. Ini purata hutan, jadi pokok bandar mungkin menyerap kurang. Unit laporan itu kabur; bacaan lebih rendah digunakan.')}</li></ul>
      <h3>{t('Data sources', 'Sumber data')}</h3><Sources pack={pack!} /></div>
  }
}
createRoot(document.getElementById('root')!).render(<LangProvider><App /></LangProvider>)
