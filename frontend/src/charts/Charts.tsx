import { useMemo } from 'react'
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Result, ScenarioYear } from '../types'
import type { Source } from '../services/source'
import { fmt, localDay, shortDay, shortHour } from '../app/format'

const ink = { fontSize: 11, fill: '#666666' }, grid = <CartesianGrid vertical={false} stroke="#e7e7e7" />
const tip = { contentStyle: { border: '1px solid #d5dad7', borderRadius: 4, fontSize: 12, color: '#191919', padding: '6px 9px' }, itemStyle: { color: '#191919', padding: 0 }, isAnimationActive: false }

export type Row = { key: string; label: string; co2: number | null; cov: number }
/** Daily rows weight coverage by hours; days with no data stay null. */
export function rowsOf(r: Result, daily: boolean): Row[] {
  if (!daily) return r.emissions.series.map(s => ({ key: s.start, label: shortHour(s.start), co2: s.co2_t, cov: s.covered_fraction }))
  const m = new Map<string, { v: number | null; c: number; n: number }>()
  for (const s of r.emissions.series) {
    const d = localDay(s.start), o = m.get(d) ?? { v: null, c: 0, n: 0 }
    if (s.co2_t !== null) o.v = (o.v ?? 0) + s.co2_t
    o.c += s.covered_fraction; o.n++; m.set(d, o)
  }
  return [...m].map(([k, o]) => ({ key: k, label: shortDay(k), co2: o.v, cov: o.c / o.n }))
}
export function EmissionChart({ rows }: { rows: Row[] }) {
  return <ResponsiveContainer width="100%" height="100%"><BarChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 4 }} barCategoryGap={rows.length > 60 ? 1 : 2}>
    {grid}<XAxis dataKey="label" tick={ink} tickLine={false} axisLine={{ stroke: '#c9cfcc' }} minTickGap={36} /><YAxis tick={ink} tickLine={false} axisLine={false} width={46} tickFormatter={(v: number) => fmt(v, v < 10 && v !== 0 ? 1 : 0)} />
    <Tooltip {...tip} cursor={{ fill: '#00000010' }} formatter={(v: any, _n: any, x: any) => [`${fmt(v, 3)} t (data coverage ${fmt(x.payload.cov * 100, 0)}%)`, 'CO₂']} />
    <Bar dataKey="co2" fill="#257de0" maxBarSize={24} radius={rows.length > 60 ? 0 : [4, 4, 0, 0]} isAnimationActive={false} /></BarChart></ResponsiveContainer>
}
export function Bars({ rows, unit, digits = 1 }: { rows: { label: string; value: number | null }[]; unit: string; digits?: number }) {
  const max = Math.max(...rows.map(r => r.value ?? 0), 1e-12)
  return <ul className="bars">{rows.map(r => <li key={r.label} title={`${r.label}: ${fmt(r.value, 3)} ${unit}`}><span>{r.label}</span><i><b style={{ width: `${((r.value ?? 0) / max) * 100}%` }} /></i><em>{fmt(r.value, digits)}</em></li>)}</ul>
}
export function ScenarioChart({ years, base, scen, unit }: { years: ScenarioYear[]; base: keyof ScenarioYear; scen: keyof ScenarioYear; unit: string }) {
  return <><Key items={[['Baseline', '#257de0'], ['Scenario', '#f47230']]} /><div className="chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={years} margin={{ top: 6, right: 10, bottom: 0, left: 0 }}>
    {grid}<XAxis dataKey="year" tick={ink} tickLine={false} axisLine={{ stroke: '#c9cfcc' }} tickFormatter={y => `+${y}`} minTickGap={16} /><YAxis tick={ink} tickLine={false} axisLine={false} width={46} domain={['auto', 'auto']} tickFormatter={(v: number) => fmt(v, Math.abs(v) < 10 ? 2 : 0)} />
    <Tooltip {...tip} labelFormatter={y => `Year +${y}`} formatter={(v: any, n: any) => [`${fmt(v, 2)} ${unit}`, n]} />
    <Line name="Baseline" dataKey={base} stroke="#257de0" strokeWidth={2} dot={false} isAnimationActive={false} /><Line name="Scenario" dataKey={scen} stroke="#f47230" strokeWidth={2} dot={false} isAnimationActive={false} /></LineChart></ResponsiveContainer></div></>
}
export const Key = ({ items }: { items: [string, string][] }) => <p className="key">{items.map(([n, c]) => <span key={n}><i style={{ background: c }} />{n}</span>)}</p>
export function ForecastChart({ src, seg, target }: { src: Source; seg: string; target: 'speed' | 'volume' }) {
  const f = src.forecast, s = f?.segments?.[seg], act = src.demo?.traffic.segments[seg]?.[target]
  const rows = useMemo(() => {
    if (!s?.[target]) return []
    const H = 36e5, t0 = Date.parse(f.backtest_start_utc), i0 = Date.parse(f.issued_at_utc), d0 = Date.parse(src.demo!.traffic.start_utc)
    const past = s[`${target}_backtest`].map((p: number | null, i: number) => ({ t: t0 + i * H, actual: act?.[(t0 - d0) / H + i] ?? null, pred: p, band: null }))
    const next = s[target].map((p: number | null, i: number) => ({ t: i0 + i * H, actual: null, pred: p, band: p === null ? null : [Math.max(0, p - s[`${target}_half_width`][i]), p + s[`${target}_half_width`][i]] }))
    return [...past, ...next].map(r => ({ ...r, label: shortHour(r.t) }))
  }, [seg, target, f])
  if (!rows.length) return <p className="empty">This segment has no {target === 'speed' ? 'speed' : 'count'} history, so there is no forecast for it.</p>
  const u = target === 'speed' ? 'km/h' : 'veh/h'
  return <><Key items={[['Actual (synthetic)', '#257de0'], ['Predicted', '#f47230']]} /><div className="chart tall"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={rows} margin={{ top: 6, right: 10, bottom: 0, left: 0 }}>
    {grid}<XAxis dataKey="label" tick={ink} tickLine={false} axisLine={{ stroke: '#c9cfcc' }} minTickGap={50} /><YAxis tick={ink} tickLine={false} axisLine={false} width={46} />
    <Tooltip {...tip} formatter={(v: any, n: any) => [Array.isArray(v) ? `${fmt(v[0], 0)}–${fmt(v[1], 0)} ${u}` : `${fmt(v, 0)} ${u}`, n]} />
    <Area name="90% interval" dataKey="band" stroke="none" fill="#f47230" fillOpacity={0.18} isAnimationActive={false} /><Line name="Actual" dataKey="actual" stroke="#257de0" strokeWidth={2} dot={false} isAnimationActive={false} /><Line name="Predicted" dataKey="pred" stroke="#f47230" strokeWidth={2} dot={false} isAnimationActive={false} /></ComposedChart></ResponsiveContainer></div>
    <p className="note">Left half: 14–20 Dec, predicted without seeing those days. Right half: the next 7 days with a 90% interval.</p></>
}
