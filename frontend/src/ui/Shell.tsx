import { useEffect, useState, type ReactNode } from 'react'
import { analyse, type Options, type Pack, type Result } from '../core/model'
import { loadPack } from '../core/pack'
import type { Aoi } from '../types'
import { store, useT } from './i18n'

const q = new URLSearchParams(location.search)
export const EMBED = q.get('embed') === '1'
if (EMBED) document.documentElement.classList.add('embed')
export interface Run { place: string; aoi: Aoi; options: Options }
const KEY = 'carbontwin:last'
export const saveRun = (r: Run) => store.set(KEY, JSON.stringify(r))
export const lastRun = (): Run | null => { try { const r = JSON.parse(store.get(KEY) ?? 'null'); return r?.aoi && r?.options?.year ? r : null } catch { return null } }
export const link = (page: string, extra = '') => { const p = new URLSearchParams(extra); if (EMBED) p.set('embed', '1'); const s = p.toString(); return `./${page}${s ? '?' + s : ''}` }

export function usePack() {
  const [pack, set] = useState<Pack | null>(null), [error, setError] = useState('')
  useEffect(() => { loadPack().then(set, e => setError(String(e.message ?? e))) }, [])
  return { pack, error }
}
/** Run after paint so the page stays responsive while the district (the slowest case) is calculated. */
export function useResult(pack: Pack | null, aoi: Aoi | null, o: Options) {
  const [s, set] = useState<{ r: Result | null; error: string; busy: boolean }>({ r: null, error: '', busy: false }), key = JSON.stringify(o)
  useEffect(() => {
    if (!pack || !aoi) { set({ r: null, error: '', busy: false }); return }
    set(x => ({ ...x, busy: true }))
    const id = setTimeout(() => { try { set({ r: analyse(pack, aoi, JSON.parse(key)), error: '', busy: false }) } catch (e: any) { set({ r: null, error: e.message, busy: false }) } }, 30)
    return () => clearTimeout(id)
  }, [pack, aoi, key])
  return s
}
export function Top({ page, sub, dark = true, children }: { page: 'analysis' | 'story' | 'dashboard'; sub: string; dark?: boolean; children?: ReactNode }) {
  const { t, lang, setLang } = useT()
  const L: [string, string, string][] = [['analysis', 'index.html', t('Analysis', 'Analisis')], ['story', 'story.html', t('Story', 'Cerita')], ['dashboard', 'dashboard.html', t('Dashboard', 'Papan pemuka')]]
  return <div className={`top ${dark ? 'dark' : ''}`}>
    <a className="brand" href={link('story.html')}><span className="logo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18c0-8 5-13 16-14-1 10-6 15-14 14M4 21c1-5 4-9 9-11" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg></span><span><b>CarbonTwin</b><small>{sub}</small></span></a>
    <div className="sp" />{children}
    <nav aria-label={t('Pages', 'Halaman')}>{L.map(([k, h, n]) => <a key={k} href={link(h)} className={k === page ? 'on' : ''} aria-current={k === page ? 'page' : undefined}>{n}</a>)}</nav>
    <div className="lang" role="group" aria-label={t('Language', 'Bahasa')}>{(['en', 'ms'] as const).map(l => <button key={l} className={l === lang ? 'on' : ''} aria-pressed={l === lang} onClick={() => setLang(l)}>{l === 'en' ? 'EN' : 'BM'}</button>)}</div>
  </div>
}
export function Sources({ pack }: { pack: Pack }) {
  const { t } = useT()
  return <div className="scroll"><table><thead><tr><th>{t('Data', 'Data')}</th><th>{t('Date', 'Tarikh')}</th><th>{t('Licence', 'Lesen')}</th><th>{t('Credit', 'Kredit')}</th></tr></thead>
    <tbody>{pack.manifest.sources.map((s: any) => <tr key={s.id}><td><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a></td><td>{s.vintage}</td><td>{s.licence}</td><td>{s.credit}</td></tr>)}
      <tr><td>{t('Basemaps', 'Peta asas')}</td><td>{t('Live service', 'Servis langsung')}</td><td>Esri</td><td>{t('Esri and its data providers, shown on the map', 'Esri dan pembekal datanya, dipaparkan pada peta')}</td></tr></tbody></table></div>
}
