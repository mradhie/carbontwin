import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Result } from '../core/model'
import { sig, useLabel, useT } from './i18n'
const S = { counted: '#257de0', modelled: '#f47230', third: '#00b894' }
const axis = { tick: { fontSize: 11, fill: 'var(--ink2)' }, tickLine: false as const, axisLine: { stroke: 'var(--line)' } }
const kt = (v: number) => v >= 1000 ? `${Number((v / 1000).toPrecision(3))}k` : String(v)
const tip = { contentStyle: { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 10, color: 'var(--ink)', fontSize: 12 }, formatter: (v: any) => `${sig(Number(v))} t` }
export function History({ r, height = 230 }: { r: Result; height?: number }) {
  const { t } = useT(), any = r.history.some(h => h.co2_t !== null)
  if (!any) return <p className="note">{t('No road with a traffic volume in this area.', 'Tiada jalan dengan isipadu trafik di kawasan ini.')}</p>
  const both = r.history.some(h => h.counted_t > 0) && r.history.some(h => h.modelled_t > 0)
  return <figure className="chart"><div style={{ height }}><ResponsiveContainer initialDimension={{ width: 500, height }}><BarChart data={r.history} margin={{ left: 0, right: 6, top: 6 }}><CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="year" {...axis} /><YAxis {...axis} width={44} tickFormatter={kt} /><Tooltip {...tip} cursor={{ fill: 'rgba(120,150,160,.15)' }} />{both && <Legend wrapperStyle={{ fontSize: 12 }} formatter={v => <span style={{ color: 'var(--ink2)' }}>{v}</span>} />}
    {r.history.some(h => h.counted_t > 0) && <Bar isAnimationActive={false} dataKey="counted_t" name={t('Counted roads', 'Jalan yang dikira')} stackId="a" fill={S.counted} stroke="var(--card)" strokeWidth={1} />}
    {r.history.some(h => h.modelled_t > 0) && <Bar isAnimationActive={false} dataKey="modelled_t" name={t('Modelled roads', 'Jalan dimodelkan')} stackId="a" fill={S.modelled} stroke="var(--card)" strokeWidth={1} radius={[4, 4, 0, 0]} />}</BarChart></ResponsiveContainer></div>
    <details><summary>{t('Table', 'Jadual')}</summary><table><thead><tr><th>{t('Year', 'Tahun')}</th><th>{t('Counted, t', 'Dikira, t')}</th><th>{t('Modelled, t', 'Dimodelkan, t')}</th><th>{t('Total, t', 'Jumlah, t')}</th></tr></thead><tbody>{r.history.map(h => <tr key={h.year}><td>{h.year}</td><td>{sig(h.counted_t)}</td><td>{sig(h.modelled_t)}</td><td>{sig(h.co2_t)}</td></tr>)}</tbody></table></details></figure>
}
export function Bars({ data, unit, colours }: { data: Record<string, number>; unit: string; colours?: Record<string, string> }) {
  const label = useLabel(), e = Object.entries(data).sort((a, b) => b[1] - a[1]), max = Math.max(...e.map(x => x[1]), 1e-9), all = e.reduce((s, x) => s + x[1], 0)
  return <div className="bars">{e.map(([k, v]) => <div key={k} title={`${label(k)}: ${sig(v)} ${unit}`}><span>{label(k)}</span><i><b style={{ width: `${(100 * v) / max}%`, background: colours ? colours[k] ?? '#8b979d' : S.counted }} /></i><em>{sig(v)} {unit}<small>{((100 * v) / all).toFixed(v / all < 0.1 ? 1 : 0)}%</small></em></div>)}</div>
}
export function Projection({ rows }: { rows: { year: number; base_t: number | null; scenario_t: number | null; removal_t: number }[] }) {
  const { t } = useT(), L: [string, string, string][] = [['base_t', t('Vehicle CO₂, no action', 'CO₂ kenderaan, tanpa tindakan'), S.counted], ['scenario_t', t('Vehicle CO₂, your scenario', 'CO₂ kenderaan, senario anda'), S.modelled], ['removal_t', t('Vegetation uptake', 'Serapan tumbuhan'), S.third]]
  return <figure className="chart"><div style={{ height: 230 }}><ResponsiveContainer initialDimension={{ width: 400, height: 230 }}><LineChart data={rows} margin={{ right: 8, top: 6 }}><CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="year" {...axis} /><YAxis {...axis} width={44} tickFormatter={kt} /><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 12 }} formatter={v => <span style={{ color: 'var(--ink2)' }}>{v}</span>} />{L.map(([k, n, c]) => <Line key={k} isAnimationActive={false} dataKey={k} name={n} stroke={c} strokeWidth={2} dot={false} />)}</LineChart></ResponsiveContainer></div></figure>
}
export function LiveLine({ rows }: { rows: { time: string; t_h: number }[] }) {
  return <div style={{ height: 150 }}><ResponsiveContainer initialDimension={{ width: 400, height: 150 }}><LineChart data={rows}><CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="time" {...axis} /><YAxis {...axis} width={44} domain={['auto', 'auto']} /><Tooltip {...tip} formatter={(v: any) => `${sig(Number(v))} t/h`} /><Line isAnimationActive={false} dataKey="t_h" name="CO₂" stroke={S.counted} strokeWidth={2} dot={{ r: 4 }} /></LineChart></ResponsiveContainer></div>
}
