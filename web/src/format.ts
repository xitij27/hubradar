import type { Lang } from '@/i18n'

const cache = new Map<string, Intl.NumberFormat>()
const nf = (lang: Lang, opts: Intl.NumberFormatOptions) => {
  const key = lang + JSON.stringify(opts)
  let f = cache.get(key)
  if (!f) cache.set(key, (f = new Intl.NumberFormat(lang === 'de' ? 'de-DE' : 'en-GB', opts)))
  return f
}

/** Plain number with fixed decimals: 4.821 / 4,821 */
/** Number with as many decimals as it has, up to max: 3.2 / 3,45 / 12 */
export const numUpTo = (lang: Lang, v: number, max = 2) => nf(lang, { maximumFractionDigits: max }).format(v)

export const num = (lang: Lang, v: number, digits = 0) =>
  nf(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v)

/** Euro amount; signed shows + for extra cost and − for a saving. */
export const eur = (lang: Lang, v: number, digits = 0, signed = false) =>
  nf(lang, {
    style: 'currency', currency: 'EUR', minimumFractionDigits: digits, maximumFractionDigits: digits,
    signDisplay: signed ? 'exceptZero' : 'auto',
  }).format(v)

/** Share 0..1 as a whole-number percentage without the sign: "57" */
export const pct = (lang: Lang, v: number) => num(lang, Math.round(v * 100))

/** Minutes as hours: "5:59 h" */
export const duration = (_lang: Lang, min: number) => {
  const h = Math.floor(min / 60), m = Math.round(min % 60)
  return `${h}:${String(m).padStart(2, '0')} h`
}

export const date = (lang: Lang, iso: string) =>
  new Date(iso).toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })

/** Round a map scale denominator to two significant digits: 12 345 -> 12 000 */
export const scaleDenominator = (lang: Lang, zoom: number, lat: number) => {
  const metresPerPixel = (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom)
  const d = metresPerPixel / 0.00028 // OGC standard pixel of 0.28 mm
  const p = 10 ** Math.max(0, Math.floor(Math.log10(d)) - 1)
  return num(lang, Math.round(d / p) * p)
}
