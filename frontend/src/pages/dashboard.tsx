import { useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Options, Result } from '../core/model'
import { Bars, History } from '../ui/Charts'
import { LangProvider, num, sig, useLabel, useT } from '../ui/i18n'
import { LivePanel } from '../ui/Live'
import { CarbonMap, COVER, LANDUSE, type Overlay } from '../ui/Map'
import { lastRun, link, Sources, Top, usePack, useResult } from '../ui/Shell'
import '../ui/theme.css'
type View = 'co2' | 'basis' | 'cover' | 'landuse' | 'biomass'
function App() {
  const { t, lang } = useT(), label = useLabel(), { pack, error } = usePack(), q = useMemo(() => new URLSearchParams(location.search), []), last = useMemo(lastRun, [])
  const [id, setId] = useState(q.get('src') === 'last' && last ? 'last' : q.get('aoi') ?? 'district'), [year, setYear] = useState(last && q.get('src') === 'last' ? last.options.year : 2025), [view, setView] = useState<View>('co2')
  const place = pack?.places.find(p => p.id === id) ?? (id === 'last' ? null : pack?.places[0]), aoi = id === 'last' ? last!.aoi : place?.geometry ?? null
  const options: Options = id === 'last' ? { ...last!.options, year } : { year, speed: 40 }
  const { r, error: bad } = useResult(pack, aoi, options), title = id === 'last' ? last!.place : place?.[lang] ?? '—'
  const top = useMemo(() => { const m = new Map<string, any>(); for (const x of r?.roads ?? []) if (x.co2_t_yr !== null) { const n = x.name || '—', o = m.get(n) ?? { n, basis: x.basis, km: 0, t: 0, adt: x.adt }; o.km += x.km; o.t += x.co2_t_yr; m.set(n, o) } return [...m.values()].filter(x => x.n !== '—').sort((a, b) => b.t - a.t).slice(0, 10) }, [r])
  const views: [View, string][] = [['co2', 'CO₂'], ['basis', t('Counts', 'Kiraan')], ['cover', t('Land cover', 'Litupan')], ['landuse', t('Land use', 'Guna tanah')], ['biomass', t('Biomass', 'Biojisim')]]
  const change = r ? pct(r) : null
  return <div className="dash"><header className="d-head"><Top page="dashboard" sub={t('Dashboard', 'Papan pemuka')} />
    <div className="d-title"><div><p className="kicker">{t('Vehicle CO₂ and vegetation carbon', 'CO₂ kenderaan dan karbon tumbuhan')}</p><h1>{title}</h1><p>{r ? `${num(r.area_ha)} ha · ${year} · ${t(`${options.speed} km/h assumed`, `andaian ${options.speed} km/j`)}` : t('Loading…', 'Memuatkan…')}</p></div><div className="sp" />
      <div className="d-actions"><label>{t('Place', 'Tempat')}<select value={id} onChange={e => setId(e.target.value)}>{last && <option value="last">{t('My last analysis', 'Analisis terakhir saya')}: {last.place}</option>}{pack?.places.map(p => <option key={p.id} value={p.id}>{p[lang]}</option>)}</select></label><label>{t('Year', 'Tahun')}<select value={year} onChange={e => setYear(Number(e.target.value))}>{[...(pack?.traffic.years ?? [2025])].reverse().map(y => <option key={y}>{y}</option>)}</select></label>
        <a className="btn glass" href={id === 'last' ? link('index.html', 'src=last') : link('index.html', `aoi=${id}`)}>{t('Open in Analysis', 'Buka di Analisis')}</a><button className="btn primary" onClick={() => print()}>{t('Print', 'Cetak')}</button></div></div></header>
    <main className="d-wrap">{(error || bad) && <p className="error card" role="alert">{t('The data could not be shown.', 'Data tidak dapat dipaparkan.')} {error || bad}</p>}
      {r && pack && aoi && <><section className="kpis">
        <article className="card kpi hero"><small>{t(`Vehicle CO₂, ${year}`, `CO₂ kenderaan, ${year}`)}</small><b data-testid="co2">{sig(r.traffic.value)}</b><span>t CO₂ · {t('range', 'julat')} {sig(r.traffic.low)}–{sig(r.traffic.high)}</span></article>
        <article className="card kpi"><small>{t('Change since 2016', 'Perubahan sejak 2016')}</small><b>{change === null ? 'N/A' : `${change > 0 ? '+' : ''}${num(change)}%`}</b><span>{t('same speed and technology', 'kelajuan dan teknologi sama')}</span></article>
        <article className="card kpi"><small>{t('Vegetation uptake', 'Serapan tumbuhan')}</small><b>{sig(r.removal.value)}</b><span>t CO₂/{t('yr', 'thn')} · {num(r.net.offset_pct, 1)}{r.net.offset_pct !== null && '%'} {t('of estimated vehicle CO₂', 'daripada anggaran CO₂ kenderaan')}</span></article>
        <article className="card kpi"><small>{t('Carbon stored', 'Karbon tersimpan')}</small><b data-testid="stock">{sig(r.stock.value)}</b><span>t C, 2023</span></article>
        <article className="card kpi"><small>{t('Roads with a volume', 'Jalan ada isipadu')}</small><b>{r.km_total ? num((100 * r.km_with_volume) / r.km_total) : '0'}%</b><span>{num(r.km_with_volume)} / {num(r.km_total)} km</span></article></section>
        <section className="grid">
          <article className="card s8"><div className="head"><h2>{t('Map', 'Peta')}</h2><div className="seg" role="group">{views.map(([k, n]) => <button key={k} aria-pressed={view === k} onClick={() => setView(k)}>{n}</button>)}</div></div><div className="d-map"><CarbonMap pack={pack} aoi={aoi} result={r} base={view === 'co2' || view === 'basis' ? 'light' : 'imagery'} overlay={view === 'co2' || view === 'basis' ? 'none' : view as Overlay} roads={view === 'co2' || view === 'basis' ? view : 'none'} /></div></article>
          <article className="card s4"><h2>{t('Right now', 'Semasa')}</h2><LivePanel pack={pack} aoi={aoi} options={options} base={r} /></article>
          <article className="card s7"><h2>{t('Vehicle CO₂ by year, t', 'CO₂ kenderaan mengikut tahun, t')}</h2><History r={r} /></article>
          <article className="card s5"><h2>{t('By vehicle type', 'Mengikut jenis kenderaan')}</h2>{r.traffic.value !== null ? <Bars data={r.traffic.by_type} unit="t" /> : <p className="note">N/A</p>}<p className="note">{t(`Vehicle mix from Jalan Skudai, ${r.traffic.mix_year}, applied to every road.`, `Komposisi kenderaan dari Jalan Skudai, ${r.traffic.mix_year}, digunakan pada semua jalan.`)}</p></article>
          <article className="card s6"><h2>{t('Land cover, 2021', 'Litupan tanah, 2021')}</h2><Bars data={r.cover_ha} unit="ha" colours={COVER} /></article>
          <article className="card s6"><h2>{t('Land use, OpenStreetMap', 'Guna tanah, OpenStreetMap')}</h2><Bars data={r.landuse_ha} unit="ha" colours={LANDUSE} /></article>
          <article className="card s12"><h2>{t('Roads that emit the most', 'Jalan dengan pelepasan tertinggi')}</h2><div className="scroll"><table><thead><tr><th>{t('Road', 'Jalan')}</th><th>{t('Volume source', 'Sumber isipadu')}</th><th className="n">{t('Vehicles/day', 'Kenderaan/hari')}</th><th className="n">{t('Carriageway km', 'Km jalan')}</th><th className="n">t CO₂/{t('yr', 'thn')}</th></tr></thead><tbody>{top.map(x => <tr key={x.n}><td>{x.n}</td><td>{label(x.basis)}</td><td className="n">{num(x.adt)}</td><td className="n">{num(x.km, 1)}</td><td className="n">{sig(x.t)}</td></tr>)}</tbody></table></div><p className="note">{t('Only roads with an official count carry a measured volume. The others share one modelled volume, so their order mostly reflects length.', 'Hanya jalan dengan kiraan rasmi mempunyai isipadu terukur. Yang lain berkongsi satu isipadu model, jadi susunannya banyak bergantung pada panjang jalan.')}</p></article>
          <article className="card s12"><h2>{t('Data sources', 'Sumber data')}</h2><Sources pack={pack} /></article></section></>}
    </main></div>
}
const pct = (r: Result) => { const a = r.history[0].co2_t, b = r.history.find(h => h.year === r.year)?.co2_t; return a && b ? (100 * (b - a)) / a : null }
createRoot(document.getElementById('root')!).render(<LangProvider><App /></LangProvider>)
