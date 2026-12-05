import { useId, useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { fill, type Dict, type Lang } from '@/i18n'
import { eur, num } from '@/format'

const W = 360, H = 150, ML = 40, MR = 10, MT = 14, MB = 24

/** € per bike parcel against parcels per bike: one line, red while it costs extra, blue once it saves. */
export function BreakEvenChart({ lang, t, curve, pb }: { lang: Lang; t: Dict; curve: { xs: number[]; ys: number[]; be: number | null }; pb: number }) {
  const clip = useId().replace(/:/g, '')
  const [hover, setHover] = useState<number | null>(null)
  const { xs, ys, be } = curve

  const g = useMemo(() => {
    const lo = Math.min(0, ...ys), hi = Math.max(0, ...ys)
    const span = hi - lo || 1
    const step = span > 2 ? 1 : span > 1 ? 0.5 : 0.25
    const y0 = Math.floor((lo - span * 0.06) / step) * step, y1 = Math.ceil((hi + span * 0.06) / step) * step
    const sx = (x: number) => ML + ((x - xs[0]) / (xs[xs.length - 1] - xs[0])) * (W - ML - MR)
    const sy = (y: number) => MT + ((y1 - y) / (y1 - y0)) * (H - MT - MB)
    const ticks: number[] = []
    for (let v = y0; v <= y1 + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100)
    const path = xs.map((x, i) => `${i ? 'L' : 'M'}${sx(x).toFixed(1)},${sy(ys[i]).toFixed(1)}`).join('')
    return { sx, sy, ticks, path, zero: sy(0) }
  }, [xs, ys])

  const at = (x: number) => { // € per parcel at x, interpolated along the curve
    const i = xs.findIndex((v) => v >= x)
    if (i <= 0) return ys[Math.max(0, i)]
    const f = (x - xs[i - 1]) / (xs[i] - xs[i - 1])
    return ys[i - 1] + f * (ys[i] - ys[i - 1])
  }
  const nowIn = pb >= xs[0] && pb <= xs[xs.length - 1]
  const tone = (y: number) => (y > 0 ? 'var(--cost)' : 'var(--saving)')

  const pick = (e: PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.ownerSVGElement!.getBoundingClientRect()
    const x = ((e.clientX - box.left) / box.width) * W
    let best = 0
    xs.forEach((v, i) => { if (Math.abs(g.sx(v) - x) < Math.abs(g.sx(xs[best]) - x)) best = i })
    setHover(best)
  }
  const keys = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const start = hover ?? Math.max(0, xs.findIndex((v) => v >= pb))
    setHover(Math.min(xs.length - 1, Math.max(0, start + (e.key === 'ArrowRight' ? 1 : -1))))
  }
  const summary = be === null ? t.curveNoBe : fill(t.curveBe, { pb: be })

  return (
    <figure className="mt-4">
      <figcaption className="mb-1.5 text-meta font-medium">{t.curveTitle}</figcaption>
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`} className="block w-full touch-none" role="img" tabIndex={0}
          aria-label={`${t.curveTitle}. ${summary}.`}
          onKeyDown={keys} onBlur={() => setHover(null)}
        >
          <defs>
            <clipPath id={`${clip}-up`}><rect x={0} y={0} width={W} height={g.zero} /></clipPath>
            <clipPath id={`${clip}-down`}><rect x={0} y={g.zero} width={W} height={H - g.zero} /></clipPath>
          </defs>
          {g.ticks.map((v) => (
            <g key={v}>
              <line x1={ML} x2={W - MR} y1={g.sy(v)} y2={g.sy(v)} stroke={v === 0 ? 'var(--ink)' : 'var(--hair)'} strokeWidth={1} />
              <text x={ML - 6} y={g.sy(v)} dy="0.32em" textAnchor="end" className="num fill-ink-2 text-[11px]">{num(lang, v, 2)}</text>
            </g>
          ))}
          {[60, 100, 140, 180, 220].map((x) => (
            <text key={x} x={g.sx(x)} y={H - 6} textAnchor="middle" className="num fill-ink-2 text-[11px]">{x}</text>
          ))}
          {nowIn && (
            <g>
              <line x1={g.sx(pb)} x2={g.sx(pb)} y1={MT} y2={H - MB} stroke="var(--ink-2)" strokeWidth={1} />
              <text x={g.sx(pb) + 4} y={MT + 2} dy="0.6em" className="fill-ink-2 text-[11px]">{t.curveNow} {pb}</text>
            </g>
          )}
          <path d={g.path} fill="none" stroke="var(--cost)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" clipPath={`url(#${clip}-up)`} />
          <path d={g.path} fill="none" stroke="var(--saving)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" clipPath={`url(#${clip}-down)`} />
          {be !== null && <circle cx={g.sx(be)} cy={g.zero} r={4.5} fill="var(--paper)" stroke="var(--ink)" strokeWidth={2} />}
          {nowIn && <circle cx={g.sx(pb)} cy={g.sy(at(pb))} r={4.5} fill={tone(at(pb))} stroke="var(--paper)" strokeWidth={2} />}
          {hover !== null && (
            <g pointerEvents="none">
              <line x1={g.sx(xs[hover])} x2={g.sx(xs[hover])} y1={MT} y2={H - MB} stroke="var(--ink)" strokeWidth={1} />
              <circle cx={g.sx(xs[hover])} cy={g.sy(ys[hover])} r={4.5} fill={tone(ys[hover])} stroke="var(--paper)" strokeWidth={2} />
            </g>
          )}
          <rect x={ML} y={MT} width={W - ML - MR} height={H - MT - MB} fill="transparent" onPointerMove={pick} onPointerLeave={() => setHover(null)} />
        </svg>
        {hover !== null && (
          <div
            className="pointer-events-none absolute top-0 rounded-sm border border-ink/80 bg-paper px-2 py-1 text-caption whitespace-nowrap"
            style={{ left: `${(g.sx(xs[hover]) / W) * 100}%`, transform: `translateX(${xs[hover] > 150 ? '-105%' : '5%'})` }}
          >
            <span className="num font-bold">{eur(lang, ys[hover], 2, true)}</span> <span className="text-ink-2">· {xs[hover]} {t.pbLabel}</span>
          </div>
        )}
      </div>
      <p className="mt-1.5 text-meta">{summary}</p>
      <details className="mt-1 text-meta">
        <summary className="w-fit cursor-pointer rounded-xs text-ink-2 underline decoration-ink-3 underline-offset-2 hover:text-ink">{t.curveTable}</summary>
        <table className="mt-1 w-full text-left">
          <thead><tr className="border-b border-line text-caption text-ink-2"><th className="py-1 font-normal">{t.pbLabel}</th><th className="py-1 text-right font-normal">{t.tipEur}</th></tr></thead>
          <tbody>
            {xs.map((x, i) => (x % 20 === 0 ? (
              <tr key={x} className="border-b border-hair"><td className="num py-0.5">{x}</td><td className="num py-0.5 text-right">{eur(lang, ys[i], 2, true)}</td></tr>
            ) : null))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}
