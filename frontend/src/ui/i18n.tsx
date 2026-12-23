import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
export type Lang = 'en' | 'ms'
const Ctx = createContext<{ lang: Lang; set(l: Lang): void }>({ lang: 'en', set() {} })
const q = new URLSearchParams(location.search)
const store = { get: (k: string) => { try { return localStorage.getItem(k) } catch { return null } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* storage blocked in some iframes */ } } }
export { store }
const first = (): Lang => { const v = q.get('lang') ?? store.get('carbontwin:lang'); return v === 'ms' || v === 'en' ? v : navigator.language.startsWith('ms') ? 'ms' : 'en' }
export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(first)
  useEffect(() => { document.documentElement.lang = lang }, [lang])
  return <Ctx value={{ lang, set: l => { store.set('carbontwin:lang', l); setLang(l) } }}>{children}</Ctx>
}
/** t(english, malay) */
export function useT() { const { lang, set } = useContext(Ctx); return { lang, setLang: set, t: (en: string, ms: string) => lang === 'ms' ? ms : en } }
export const num = (x: number | null | undefined, d = 0) => x === null || x === undefined || !Number.isFinite(x) ? 'N/A' : x.toLocaleString('en-MY', { maximumFractionDigits: d, minimumFractionDigits: d })
/** Three significant figures, so a modelled number does not look more exact than it is. */
export const sig = (x: number | null | undefined) => x === null || x === undefined || !Number.isFinite(x) ? 'N/A' : Number(x.toPrecision(3)).toLocaleString('en-MY', { maximumFractionDigits: 3 })
export const LABEL: Record<string, [string, string]> = {
  tree: ['Tree cover', 'Litupan pokok'], shrub: ['Shrub', 'Belukar'], grass: ['Grass', 'Rumput'], crop: ['Cropland', 'Tanaman'], built: ['Built-up', 'Binaan'], bare: ['Bare land', 'Tanah lapang'], water: ['Water', 'Air'], wetland: ['Wetland', 'Tanah lembap'], mangrove: ['Mangrove', 'Bakau'], oil_palm: ['Oil palm', 'Kelapa sawit'],
  unmapped: ['Not mapped in OSM', 'Belum dipetakan (OSM)'], residential: ['Residential', 'Perumahan'], commercial: ['Commercial', 'Komersial'], industrial: ['Industrial', 'Industri'], institutional: ['Institutional', 'Institusi'], recreation: ['Recreation and grass', 'Rekreasi dan rumput'], agriculture: ['Agriculture', 'Pertanian'], forest: ['Forest', 'Hutan'], construction: ['Construction', 'Pembinaan'], transport: ['Rail and airport', 'Rel dan lapangan terbang'], other: ['Other', 'Lain-lain'],
  car: ['Car', 'Kereta'], light_lorry: ['Light lorry', 'Lori kecil'], medium_lorry: ['Medium lorry', 'Lori sederhana'], heavy_lorry: ['Heavy lorry', 'Lori besar'], bus: ['Bus', 'Bas'], motorcycle: ['Motorcycle', 'Motosikal'],
  motorway: ['Expressway', 'Lebuh raya tol'], trunk: ['Trunk road', 'Jalan utama (trunk)'], primary: ['Primary road', 'Jalan primer'], secondary: ['Secondary road', 'Jalan sekunder'], tertiary: ['Tertiary road', 'Jalan tertier'],
  counted: ['Official count', 'Kiraan rasmi'], modelled: ['Modelled volume', 'Isipadu dimodelkan'], user: ['Your volume', 'Isipadu anda'], none: ['No count', 'Tiada kiraan'],
}
export const useLabel = () => { const { t } = useT(); return (k: string) => LABEL[k] ? t(...LABEL[k]) : k }
