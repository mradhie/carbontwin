export const fmt = (x: number | null | undefined, d = 1) => {
  if (x === null || x === undefined || !Number.isFinite(x)) return 'N/A'
  const a = Math.abs(x)
  if (a > 0 && a < 0.5 * 10 ** -d) return x.toLocaleString('en-GB', { maximumSignificantDigits: 2 })
  return x.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d })
}
export const title = (s: string) => { const t = s.replace(/_/g, ' '); return t[0].toUpperCase() + t.slice(1) }
const KL = 8 * 36e5
const local = (t: string | number) => new Date((typeof t === 'number' ? t : Date.parse(t)) + KL)
export const localDay = (t: string | number) => local(t).toISOString().slice(0, 10)
export const localStamp = (t: string | number) => local(t).toISOString().slice(0, 16).replace('T', ' ')
export const shortDay = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
export const shortHour = (t: string | number) => { const l = local(t); return `${shortDay(l.toISOString().slice(0, 10))} ${l.toISOString().slice(11, 16)}` }
