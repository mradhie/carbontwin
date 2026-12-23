import { useEffect, useState, type ReactNode } from 'react'
import type { Metric, Req, Result, ScenarioResult, ScenarioSettings } from '../types'
import type { Source } from '../services/source'
import { Bars, ForecastChart, ScenarioChart } from '../charts/Charts'
import { SCENARIO_DEFAULTS } from '../engine/demoEngine'
import { saveCsv, saveGeojson, saveJson } from '../services/exporter'
import { fmt, localStamp, title } from '../app/format'

const U: Record<string, string> = { 'tCO2/period': 't CO₂', 'tCO2/h': 't CO₂ per hour', tC: 't C' }
const pct = (x: number, d = 0) => `${fmt(x * 100, d)}%`
const desc = (o: Record<string, number>) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, value]) => ({ label: title(k), value }))
export function Big({ label, m, note }: { label: string; m: Metric; note?: ReactNode }) {
  return <div className="big" data-metric={label}><span>{label}</span><strong>{fmt(m.value, m.value !== null && Math.abs(m.value) < 10 ? 2 : 1)}{m.value !== null && <small> {U[m.unit] ?? m.unit}</small>}</strong>
    {m.value !== null && m.low !== null && <em>Low to high: {fmt(m.low, 1)} to {fmt(m.high, 1)}</em>}{m.value !== null && m.status === 'partial' && <em className="warn">⚠ Partial data</em>}{note && <em>{note}</em>}</div>
}
const Dl = ({ rows }: { rows: [string, ReactNode][] }) => <dl className="dl">{rows.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>
const S = ({ h, children }: { h: string; children: ReactNode }) => <section><h3>{h}</h3>{children}</section>
const GAP: Record<string, string> = { missing_volume: 'No vehicle counts', missing_speed: 'No speed', speed_outside_factor_range: 'Speed outside factor range', missing_emission_factor: 'No emission factor' }

export function Traffic({ r, src }: { r: Result; src: Source }) {
  const c = r.coverage
  return <>
    <S h="Traffic data in this area"><Dl rows={[['Directed road length', `${fmt(r.network.directed_length_km, 2)} km`], ['Hours with speed', pct(c.speed_fraction)], ['Hours with vehicle counts', pct(c.volume_fraction)], ['Hours usable for CO₂', pct(c.fraction)],
      ...Object.entries(c.gaps_km_h).map(([k, v]): [string, ReactNode] => [`Gap: ${GAP[k] ?? k}`, `${fmt(v, 1)} km·h`]), ['Live collector', src.collector]]} /></S>
    <S h="Roads"><div className="scroll"><table><thead><tr><th>Segment</th><th>km</th><th>km/h</th><th>Congestion</th><th>Vehicles</th><th>Coverage</th></tr></thead><tbody>
      {r.segments.map(s => <tr key={s.segment_id}><td title={s.name ?? ''}>{s.segment_id}</td><td>{fmt(s.length_km, 2)}</td><td>{fmt(s.mean_speed_kmh, 0)}</td><td>{s.congestion_index === null ? 'N/A' : `${fmt(s.congestion_index, 0)}%`}</td><td>{fmt(s.vehicles, 0)}</td><td>{pct(s.covered_fraction)}</td></tr>)}</tbody></table></div>
      <p className="note">Congestion index is the drop from free-flow speed. It is not a vehicle count.</p></S></>
}
export function Footprint({ r }: { r: Result }) {
  return <>
    <Big label="Traffic CO₂" m={r.emissions} note={`${pct(r.coverage.fraction)} of road-hours have data`} />
    {r.emissions.value === null ? <p className="empty">No total: {r.segments.length ? 'this period has no usable speed and count records.' : 'no road in the dataset crosses this area.'}</p> : <>
      <S h="By vehicle type (t CO₂)"><Bars rows={desc(r.emissions.by_category)} unit="t CO₂" /></S>
      <S h="By road class (t CO₂)"><Bars rows={desc(r.emissions.by_class)} unit="t CO₂" /></S>
      <S h="Top road segments (t CO₂)"><Bars rows={[...r.segments].filter(s => s.co2_t !== null).sort((a, b) => b.co2_t! - a.co2_t!).slice(0, 6).map(s => ({ label: `${s.segment_id} ${s.name ?? ''}`, value: s.co2_t }))} unit="t CO₂" /></S>
      <p className="note">Tailpipe CO₂ only. The low and high values come from assumed factor ranges and are not a confidence interval.</p></>}</>
}
export function Stock({ r }: { r: Result }) {
  const v = r.vegetation, s = r.stock
  return <>
    <Big label="Carbon stored in vegetation" m={s} note={s.vintage ? `Biomass year ${s.vintage}, ${pct(Math.min(1, s.coverage_fraction))} of area has data` : undefined} />
    <Big label="Modelled removal in this period" m={r.removal} note={r.removal.value !== null ? 'Annual rate shared out over the period' : 'Not available for this selection'} />
    <S h="Vegetation (ha)"><Bars rows={desc(v.by_class_ha)} unit="ha" digits={2} />{!Object.keys(v.by_class_ha).length && <p className="empty">No vegetation is mapped here.</p>}</S>
    <S h="Land use (ha)"><Bars rows={desc(v.landuse_ha)} unit="ha" digits={2} /></S>
    <S h="Details"><Dl rows={[['Vegetated share of area', pct(v.share_of_aoi, 1)], ['Stock as CO₂ equivalent', `${fmt(s.co2_equivalent_t)} t CO₂`], ['Biomass cells without data', `${fmt(s.nodata_ha, 2)} ha`], ['Stock by class density method', s.class_density_comparison.value === null ? 'N/A' : `${fmt(s.class_density_comparison.value)} t C`], ['Classes without a removal rate', r.removal.classes_without_factor.map(title).join(', ') || 'None']]} />
      <p className="note">Stock is what stands there now. It is not an emission saving and is never subtracted from traffic CO₂. The two stock methods are shown side by side and never added.</p></S></>
}
export function Balance({ r }: { r: Result }) {
  const b = r.balance
  return <>
    <Big label="Traffic CO₂ minus modelled removal" m={b} note={b.reason ?? undefined} />
    {b.value !== null && <><S h="Same area, same period (t CO₂)"><Bars rows={[{ label: 'Traffic CO₂', value: r.emissions.value }, { label: 'Modelled removal', value: r.removal.value }]} unit="t CO₂" digits={2} /></S>
      <S h="Reading"><p>{b.value > 0 ? 'Traffic emits more than the vegetation is modelled to remove.' : 'The vegetation is modelled to remove more than this traffic emits.'}{b.matching_ratio_pct !== null && ` Modelled removal equals ${fmt(b.matching_ratio_pct, 2)}% of traffic CO₂.`}</p></S></>}
    <p className="note">This compares road traffic and vegetation only. Buildings, industry, waste and soil are not included, so it cannot show that an area is carbon neutral.</p></>
}
export function Forecast({ src, r, onRun }: { src: Source; r: Result | null; onRun(): void }) {
  const f = src.forecast, [target, setT] = useState<'speed' | 'volume'>('volume'), ids = Object.keys(f?.segments ?? {})
  const [seg, setSeg] = useState(ids[0] ?? ''), t = f?.targets?.[target]
  if (!f || f.status === 'unavailable') return <p className="empty">No forecast: {f?.reason || 'no model has been trained'}. Use the scenario tab for assumptions about the future.</p>
  const N: Record<string, string> = { persistence: 'Last value', last_week: 'Same hour last week', seasonal_median: 'Median of 4 weeks', xgboost: 'XGBoost' }
  return <>
    {f.status === 'synthetic_pipeline_test' && <p className="callout">This forecast was trained on synthetic data. It shows that the pipeline works and says nothing about accuracy on real roads.</p>}
    <div className="row"><label>Target<select value={target} onChange={e => setT(e.target.value as any)}><option value="volume">Vehicles per hour</option><option value="speed">Speed</option></select></label>
      {ids.length > 0 && <label>Segment<select value={seg} onChange={e => setSeg(e.target.value)}>{ids.map(i => <option key={i}>{i}</option>)}</select></label>}</div>
    {src.demo && <ForecastChart src={src} seg={seg} target={target} />}
    {t?.test && <S h={`Error on 14 unseen days (${t.unit})`}><table><thead><tr><th>Method</th><th>MAE</th><th>RMSE</th><th>Bias</th></tr></thead><tbody>{Object.entries<any>(t.test).map(([k, m]) => <tr key={k} className={k === t.chosen ? 'on' : ''}><td>{N[k]}{k === t.chosen ? ' (used)' : ''}</td><td>{fmt(m.mae)}</td><td>{fmt(m.rmse)}</td><td>{fmt(m.bias)}</td></tr>)}</tbody></table>
      <p className="note">{t.chosen === 'xgboost' ? 'XGBoost beat the baseline on both checks, so it is used.' : 'XGBoost did not beat the simple baseline, so the baseline is used.'} The 90% interval contained {pct(t.interval.test_coverage)} of the unseen values.</p></S>}
    <button className="primary wide" onClick={onRun}>Calculate CO₂ for the next 7 days</button>
    {r?.traffic_mode === 'forecast' && <Big label="Forecast traffic CO₂" m={r.emissions} note={`${localStamp(r.interval.start_utc)} to ${localStamp(r.interval.end_utc)}`} />}</>
}
const SL: [keyof ScenarioSettings, string, number, number, string][] = [['horizon_years', 'Years ahead', 1, 20, ''], ['growth_pct', 'Traffic growth per year', -5, 8, '%'], ['reduction_pct', 'Traffic reduction by then', 0, 60, '%'], ['ev_share_pct', 'Electric cars and motorcycles', 0, 100, '%']]
export function Scenario({ src, r }: { src: Source; r: Result }) {
  const [s, setS] = useState(SCENARIO_DEFAULTS), [out, setOut] = useState<ScenarioResult | null>(null), [err, setErr] = useState('')
  const pl = Math.floor(r.vegetation.plantable_ha * 10) / 10, wo = Math.floor(r.vegetation.woody_ha * 10) / 10
  const q = { ...s, added_ha: Math.min(s.added_ha, pl), lost_ha: Math.min(s.lost_ha, wo) }
  useEffect(() => {
    let live = true
    const t = setTimeout(() => src.project(r, q).then(o => { if (live) { setOut(o); setErr('') } }, e => { if (live) { setOut(null); setErr(e.message) } }), src.kind === 'api' ? 300 : 0)
    return () => { live = false; clearTimeout(t) }
  }, [r, src, JSON.stringify(q)])
  const slide = (k: keyof ScenarioSettings, label: string, a: number, b: number, u: string, step = 1) => <label key={k} className="slider"><span>{label}<b>{fmt(q[k] as number, step < 1 ? 1 : 0)}{u}</b></span><input type="range" min={a} max={b} step={step} value={q[k]} disabled={b <= a} onChange={e => setS({ ...s, [k]: +e.target.value })} /></label>
  const h = out?.at_horizon
  return <>
    <p className="callout">These are what-if assumptions that you choose. They are not a prediction.</p>
    {SL.map(([k, l, a, b, u]) => slide(k, l, a, b, u, k === 'growth_pct' ? 0.5 : 1))}
    {slide('added_ha', 'New trees', 0, pl, ' ha', 0.1)}{slide('lost_ha', 'Trees or mangrove lost', 0, wo, ' ha', 0.1)}
    <details><summary>Tree growth assumptions</summary>{slide('survival_pct', 'Planted trees that survive', 0, 100, '%')}{slide('maturity_years', 'Years to maturity', 5, 40, '')}
      <label className="slider"><span>Removal rate for new trees</span><select value={s.rate_level} onChange={e => setS({ ...s, rate_level: e.target.value as any })}><option value="low">Low</option><option value="central">Central</option><option value="high">High</option></select></label></details>
    {err && <p className="error">{err}</p>}
    {out && h && <><S h={`Difference in year +${s.horizon_years}, same length of period`}><Dl rows={[['Traffic CO₂ avoided', <b key="a" data-testid="avoided">{fmt(h.avoided_co2_t, 2)} t</b>], ['Extra modelled removal', `${fmt(h.additional_removal_t, 3)} t`], ['Balance improvement', `${fmt(h.balance_improvement_t, 2)} t`], ['Balance improvement', h.balance_improvement_pct === null ? 'N/A' : `${fmt(h.balance_improvement_pct)}%`]].map(([a, b], i) => [i === 3 ? 'As a share of baseline' : a, b]) as [string, ReactNode][]} /></S>
      <S h="Traffic CO₂ per period (t)"><ScenarioChart years={out.years} base="baseline_co2_t" scen="scenario_co2_t" unit="t CO₂" /></S>
      <S h="Modelled removal per period (t)"><ScenarioChart years={out.years} base="baseline_removal_t" scen="scenario_removal_t" unit="t CO₂" /></S>
      <S h="Carbon stock (t C)"><ScenarioChart years={out.years} base="baseline_stock_tc" scen="scenario_stock_tc" unit="t C" /></S>
      <details><summary>Table by year</summary><div className="scroll"><table><thead><tr><th>Year</th><th>Base CO₂</th><th>Scen. CO₂</th><th>Scen. removal</th><th>Scen. stock</th></tr></thead><tbody>{out.years.map(y => <tr key={y.year}><td>+{y.year}</td><td>{fmt(y.baseline_co2_t)}</td><td>{fmt(y.scenario_co2_t)}</td><td>{fmt(y.scenario_removal_t, 3)}</td><td>{fmt(y.scenario_stock_tc)}</td></tr>)}</tbody></table></div></details>
      <details><summary>Assumptions</summary><ul>{out.assumptions.map(a => <li key={a}>{a}</li>)}</ul></details></>}</>
}
export function Methods({ r, req, src }: { r: Result | null; req: Req | null; src: Source }) {
  return <>
    {r && req && <S h="Download"><div className="btns"><button onClick={() => saveCsv(r, false)}>Hourly CSV</button><button onClick={() => saveCsv(r, true)}>Daily CSV</button><button onClick={() => saveGeojson(r)}>Roads GeoJSON</button><button onClick={() => saveJson(r, req, src)}>Results and sources JSON</button><button onClick={() => window.print()}>Print report</button></div>
      <p className="note">If downloads are blocked inside an embedded page, <a href={location.href.replace(/[?&]embed=1/, '')} target="_blank" rel="noreferrer">open CarbonTwin in a new tab</a>.</p></S>}
    <S h="Formulas"><ul className="formulas"><li>Traffic CO₂ = road length in area × vehicles per hour × hours × kg CO₂ per vehicle-km at that speed</li><li>Carbon stock = dry biomass per ha × overlapping area × carbon fraction</li><li>Removal = vegetation area × annual net rate × days ÷ days in year</li><li>Balance = traffic CO₂ − removal, for the same area and period</li></ul></S>
    <S h="Datasets"><div className="scroll"><table><thead><tr><th>Dataset</th><th>Vintage</th><th>Type</th></tr></thead><tbody>{src.datasets.map((d: any) => <tr key={d.file + d.sha256}><td>{d.title}</td><td>{d.vintage ?? 'Not stated'}</td><td>{title(d.provenance)}</td></tr>)}</tbody></table></div></S>
    <S h="Limits"><ul><li>Road-transport tailpipe CO₂ and living aboveground vegetation only.</li><li>Missing hours stay missing. They are not filled in or scaled up.</li><li>Real use needs local counts, sourced emission factors and an independent check.</li></ul></S></>
}
export function Report({ r, req, src }: { r: Result; req: Req; src: Source }) {
  const m = (x: Metric) => x.value === null ? 'N/A' : `${fmt(x.value, 2)} ${U[x.unit]} (${fmt(x.low, 2)} to ${fmt(x.high, 2)}), ${x.status}`
  return <div className="report"><h1>CarbonTwin report</h1>{r.data_status === 'synthetic_demo' && <p><b>Synthetic demo data. These numbers do not describe Johor.</b></p>}
    <Dl rows={[['Period (Kuala Lumpur time)', `${localStamp(r.interval.start_utc)} to ${localStamp(r.interval.end_utc)}`], ['Traffic mode', title(r.traffic_mode)], ['Area', `${fmt(r.aoi.area_ha, 2)} ha`], ['Traffic CO₂', m(r.emissions)], ['Road-hours with data', pct(r.coverage.fraction, 1)], ['Carbon stock', m(r.stock)], ['Biomass year', String(r.stock.vintage ?? 'N/A')], ['Modelled removal', m(r.removal)], ['Balance', r.balance.reason ?? m(r.balance)], ['Stock method', title(r.stock.method)]]} />
    <h2>Traffic CO₂ by segment</h2><table><thead><tr><th>Segment</th><th>Class</th><th>km</th><th>t CO₂</th><th>Coverage</th><th>Source</th></tr></thead><tbody>{r.segments.map(s => <tr key={s.segment_id}><td>{s.segment_id}</td><td>{title(s.road_class)}</td><td>{fmt(s.length_km, 3)}</td><td>{fmt(s.co2_t, 3)}</td><td>{pct(s.covered_fraction)}</td><td>{title(s.provenance)}</td></tr>)}</tbody></table>
    {r.notes.length > 0 && <><h2>Notes</h2><ul>{r.notes.map(n => <li key={n}>{n}</li>)}</ul></>}<Methods r={null} req={req} src={src} /></div>
}
