import { useEffect, useMemo, useRef, useState } from 'react'
import { analyse, type Options, type Pack, type Result } from '../core/model'
import { fetchLive, type LiveSample } from '../core/live'
import type { Aoi } from '../types'
import { LiveLine } from './Charts'
import { num, sig, useT } from './i18n'

/** Seconds since midnight in Malaysia (UTC+8). */
export const klSeconds = (now = Date.now()) => ((now + 8 * 3600e3) % 86400e3) / 1000
export function useClock(ms = 1000) { const [n, set] = useState(Date.now()); useEffect(() => { const i = setInterval(() => set(Date.now()), ms); return () => clearInterval(i) }, [ms]); return n }
const REFRESH = 5 * 60e3
let tabKey = ''
export function LivePanel({ pack, aoi, options, base, onLive }: { pack: Pack; aoi: Aoi; options: Options; base: Result; onLive?(r: Result | null): void }) {
  const { t } = useT(), now = useClock(), [draft, setDraft] = useState(''), [key, setKey] = useState(tabKey), [err, setErr] = useState(''), [s, setS] = useState<LiveSample[] | null>(null), [log, setLog] = useState<{ time: string; t_h: number }[]>([])
  const latest = pack.traffic.years.at(-1)!, o = useMemo(() => ({ ...options, year: latest, liveSpeed: undefined }), [JSON.stringify(options)])
  const today = useMemo(() => base.year === latest ? base : analyse(pack, aoi, o), [base, aoi, o]), emit = useRef(onLive)
  emit.current = onLive
  useEffect(() => {
    setS(null); setLog([]); emit.current?.(null)
    if (!key) return
    let dead = false
    const run = async () => {
      try {
        const x = await fetchLive(today, key)
        if (dead) return
        if (!x.length) { setErr('empty'); return }
        const r = analyse(pack, aoi, { ...o, liveSpeed: Object.fromEntries(x.map(q => [q.name, q.speed])) })
        setErr(''); setS(x); emit.current?.(r)
        setLog(l => [...l.slice(-47), { time: new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Kuala_Lumpur', hour: '2-digit', minute: '2-digit' }), t_h: r.traffic.per_day_t! / 24 }])
      } catch (e: any) { if (!dead) { setErr(e.message === 'key' || e.message === 'limit' ? e.message : 'net'); if (e.message === 'key') { tabKey = ''; setKey('') } } }
    }
    run(); const i = setInterval(run, REFRESH)
    return () => { dead = true; clearInterval(i) }
  }, [key, today])
  const day = today.traffic.per_day_t, rate = log.at(-1)?.t_h ?? (day === null ? null : day / 24)
  if (day === null) return <p className="note">{t('No road with a traffic volume in this area, so there is no current value.', 'Tiada jalan dengan isipadu trafik di kawasan ini, jadi tiada nilai semasa.')}</p>
  return <div className="live">
    <div className="tiles"><div className="tile"><small>{t('Now', 'Sekarang')}</small><b data-testid="rate">{sig(rate)}</b><span>t CO₂/{t('hour', 'jam')}</span></div><div className="tile"><small>{t('Since midnight', 'Sejak tengah malam')}</small><b data-testid="ticker">{num((day * klSeconds(now)) / 86400, 2)}</b><span>t CO₂</span></div></div>
    <p className="note"><b>{s ? t('Live speed, average volume.', 'Kelajuan sebenar, isipadu purata.') : t('Estimate, not a measurement.', 'Anggaran, bukan ukuran.')}</b> {t(`The volume is the ${latest} daily average spread evenly over 24 hours, so rush hours are understated. No live vehicle count is published for these roads.`, `Isipadu ialah purata harian ${latest} yang dibahagi sama rata kepada 24 jam, jadi waktu puncak terkurang anggar. Tiada kiraan kenderaan langsung diterbitkan untuk jalan ini.`)}</p>
    {!key ? <form onSubmit={e => { e.preventDefault(); if (draft.trim()) { tabKey = draft.trim(); setErr(''); setKey(tabKey); setDraft('') } }}>
      <label>{t('TomTom API key for live speeds', 'Kunci API TomTom untuk kelajuan semasa')}<input type="password" autoComplete="off" value={draft} onChange={e => setDraft(e.target.value)} /></label><button className="btn primary" disabled={!draft.trim()}>{t('Connect', 'Sambung')}</button>
      <p className="note">{t('A free key comes from developer.tomtom.com. It stays in this tab, goes only to TomTom, and is never saved.', 'Kunci percuma dari developer.tomtom.com. Ia kekal dalam tab ini, dihantar kepada TomTom sahaja, dan tidak disimpan.')}</p></form>
      : <><p className="note">{t(`${s?.length ?? 0} roads sampled. Refreshes every 5 minutes.`, `${s?.length ?? 0} jalan disampel. Dikemas kini setiap 5 minit.`)} <button className="btn" onClick={() => { tabKey = ''; setKey('') }}>{t('Disconnect', 'Putuskan')}</button></p>
        {log.length > 1 && <LiveLine rows={log} />}
        {s && <div className="scroll"><table><thead><tr><th>{t('Road', 'Jalan')}</th><th>{t('Now, km/h', 'Kini, km/j')}</th><th>{t('Free flow', 'Aliran bebas')}</th></tr></thead><tbody>{s.map(x => <tr key={x.name}><td>{x.name}</td><td>{num(x.speed)}</td><td>{num(x.free)}</td></tr>)}</tbody></table></div>}<p className="note">Traffic © TomTom</p></>}
    {err && <p className="error" role="alert">{({ key: t('TomTom rejected this key.', 'TomTom menolak kunci ini.'), limit: t('The TomTom request limit is used up. It will retry.', 'Had permintaan TomTom telah habis. Ia akan cuba lagi.'), empty: t('TomTom has no speed for these roads.', 'TomTom tiada kelajuan untuk jalan ini.'), net: t('TomTom could not be reached. It will retry.', 'TomTom tidak dapat dihubungi. Ia akan cuba lagi.') } as Record<string, string>)[err]}</p>}
  </div>
}
