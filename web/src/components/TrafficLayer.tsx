// Traffic 2018: the street figures and bottlenecks of Stadt Hamm, Verkehrsbericht 2018 (context layers `traffic`,
// `bottleneck`). Band width = vehicles/day in translucent ink, a darker core = through-traffic share where the report
// measured it, bottlenecks as ink diamonds. 24-hour volumes only: nothing here claims congestion.
import { useState } from 'react'
import { Layer, Marker, Source } from 'react-map-gl/maplibre'
import type { ExpressionSpecification } from 'maplibre-gl'
import type { Feature, FeatureCollection, LineString, Point } from 'geojson'
import { ChevronDown } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { BAND, CITY_CENTRE, KEYS, LABEL, bandPx, bandWidth, bySize, labelPoint, pages } from '@/lib/traffic.js'
import { fill, type Dict, type Lang } from '@/i18n'
import { num, pct } from '@/format'
import type { BottleneckProps, TrafficProps } from '@/data'
import { cn } from '@/lib/utils'

const INK = '#1a1a1a'
const percent = (lang: Lang, v: number) => `${pct(lang, v)}${lang === 'de' ? ' %' : '%'}`
const HALO = '[text-shadow:0_0_2px_#fdfdfb,0_0_2px_#fdfdfb,0_0_3px_#fdfdfb]'
export const TRAFFIC_HIT = 'traffic-hit'

export type Section = Feature<LineString, TrafficProps>
export type Bottleneck = Feature<Point, BottleneckProps>

/** The traffic sections and bottleneck points inside context.geojson (empty until pipeline/traffic.py has run). */
export function trafficFeatures(context: FeatureCollection | null) {
  const all = context?.features ?? []
  return {
    sections: all.filter((f) => f.properties?.layer === 'traffic' && f.geometry.type === 'LineString') as Section[],
    bottlenecks: all.filter((f) => f.properties?.layer === 'bottleneck' && f.geometry.type === 'Point') as Bottleneck[],
  }
}

/** Band, through-traffic core and a wide invisible hit line. One <Source> with its <Layer>s as direct children
 *  (react-map-gl passes `source` only to direct children). Always mounted; the toggle switches `visibility`, so the
 *  layers keep their place in the stack (below the truck routes). */
export function TrafficLayers({ data, visible, hoverId }: { data: FeatureCollection; visible: boolean; hoverId: string | null }) {
  const visibility = visible ? 'visible' : 'none'
  const isTraffic: ExpressionSpecification = ['==', ['get', 'layer'], 'traffic']
  return (
    <Source id="traffic" type="geojson" data={data}>
      <Layer id="traffic-band" type="line" filter={isTraffic} layout={{ visibility, 'line-cap': 'butt', 'line-join': 'round' }}
        paint={{ 'line-color': INK, 'line-opacity': ['case', ['==', ['get', 'id'], hoverId ?? ''], 0.28, 0.16], 'line-width': bandWidth() as unknown as ExpressionSpecification }} />
      <Layer id="traffic-core" type="line" filter={['all', isTraffic, ['>', ['coalesce', ['get', 'through'], 0], 0]]}
        layout={{ visibility, 'line-cap': 'butt', 'line-join': 'round' }}
        paint={{ 'line-color': INK, 'line-opacity': 0.5, 'line-width': bandWidth(true) as unknown as ExpressionSpecification }} />
      <Layer id={TRAFFIC_HIT} type="line" filter={isTraffic} layout={{ visibility }} paint={{ 'line-color': INK, 'line-opacity': 0.001, 'line-width': 24 }} />
    </Source>
  )
}

/** Figure labels on the busiest sections from street zoom, and the bottleneck diamonds (focusable, with a tooltip). */
export function TrafficMarkers({ sections, bottlenecks, zoom, lang, t }: { sections: Section[]; bottlenecks: Bottleneck[]; zoom: number; lang: Lang; t: Dict }) {
  return (
    <>
      {zoom >= LABEL.minZoom && sections.filter((f) => f.properties.kfz >= LABEL.minKfz).map((f) => {
        const p = labelPoint(f.geometry.coordinates as number[][])
        if (!p) return null
        return (
          <Marker key={`traffic-label-${f.properties.id}`} longitude={p[0]} latitude={p[1]} anchor="center" style={{ zIndex: 0, pointerEvents: 'none' }}>
            <span className={cn('num text-[0.6875rem] font-semibold text-ink', HALO)}>{num(lang, f.properties.kfz)}</span>
          </Marker>
        )
      })}
      {bottlenecks.map((f) => {
        const [lon, lat] = f.geometry.coordinates
        const p = f.properties
        return (
          <Marker key={`bottleneck-${p.id}`} longitude={lon} latitude={lat} anchor="left" offset={[-6, 0]} style={{ zIndex: 0 }}>
            <Tooltip>
              <TooltipTrigger asChild>
                <button type="button" aria-label={fill(t.bottleneckLabel, { name: p.name })} className={cn('flex items-center gap-1.5 text-xs font-semibold text-ink', HALO)}>
                  <Diamond />
                  <span>{p.name}</span>
                </button>
              </TooltipTrigger>
              <TooltipContent>
                <span className="flex flex-col gap-1">
                  <span className="font-semibold">{p.name} · {t[`issue_${p.issue}`]}</span>
                  {(lang === 'de' ? p.note_de : p.note_en) && <span>{lang === 'de' ? p.note_de : p.note_en}</span>}
                  {p.quote && <span className="text-ink-2">„{p.quote}“</span>}
                  {p.page != null && <span className="text-ink-2">{fill(t.ttSource, { pages: String(p.page) })}</span>}
                  {!p.verified && <span className="self-start border border-dashed border-ink px-1.5">{t.ttUnverified}</span>}
                </span>
              </TooltipContent>
            </Tooltip>
          </Marker>
        )
      })}
    </>
  )
}

/** Hover / tap box for one section, value first. Positioned in the map field's own pixels. */
export function TrafficTip({ p, x, y, width, lang, t }: { p: TrafficProps; x: number; y: number; width: number; lang: Lang; t: Dict }) {
  const left = x + 16 + 300 > width ? x - 16 - 300 : x + 16
  return (
    <div role="status" className="pointer-events-none absolute z-[4] w-max max-w-[300px] border border-ink bg-paper px-2.5 py-2 text-[0.8125rem] leading-snug text-ink"
      style={{ left: Math.max(4, left), top: Math.max(4, y - 12) }}>
      <b className="num block text-[0.9375rem]">{fill(t.ttKfz, { kfz: num(lang, p.kfz) })}</b>
      <span className="block font-semibold">{p.name}</span>
      {p.lkw != null && <span className="block">{fill(t.ttTrucks, { p: pct(lang, p.lkw) })}</span>}
      <span className="block">{p.through != null ? fill(t.ttThrough, { p: pct(lang, p.through) }) : t.ttThroughNone}</span>
      {p.kfz_2030 != null && <span className="block">{fill(t.tt2030, { kfz: num(lang, p.kfz_2030) })}</span>}
      <span className="block text-ink-2">{fill(t.ttSource, { pages: pages(p).join(' · ') })}</span>
      {!p.verified && <span className="mt-1 inline-block border border-dashed border-ink px-1.5">{t.ttUnverified}</span>}
    </div>
  )
}

/** Legend rows: width keys at the current zoom (same function as the map), core, diamond, caption, table. */
export function TrafficLegend({ sections, bottlenecks, zoom, lang, t }: { sections: Section[]; bottlenecks: Bottleneck[]; zoom: number; lang: Lang; t: Dict }) {
  const [open, setOpen] = useState(false)
  const unverified = sections.some((f) => !f.properties.verified) || bottlenecks.some((f) => !f.properties.verified)
  const z = Math.min(BAND.z1, Math.max(BAND.z0, zoom))
  return (
    <>
      <li className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="flex items-center gap-2">
          {t.lgTraffic}
          {KEYS.map((k) => (
            <span key={k} className="flex items-center gap-1">
              <span aria-hidden className="block w-6" style={{ height: Math.max(1, bandPx(k, z)), background: 'rgba(26,26,26,0.16)' }} />
              <span className="num text-[0.6875rem] text-ink-2">{num(lang, k)}</span>
            </span>
          ))}
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="grid w-6 place-items-center" style={{ height: bandPx(20000, z), background: 'rgba(26,26,26,0.16)' }}>
            <span className="block w-6" style={{ height: 0.6 * bandPx(20000, z), background: 'rgba(26,26,26,0.5)' }} />
          </span>
          {t.lgTrafficCore}
        </span>
        {bottlenecks.length > 0 && <span className="flex items-center gap-1.5"><Diamond />{t.lgBottleneck}</span>}
        {unverified && <span className="rounded-xs border border-dashed border-ink-2 px-1.5">{t.lgTrafficUnverified}</span>}
      </li>
      <li className="text-ink-2">{fill(t.lgTrafficCaption, { kfz: num(lang, CITY_CENTRE.kfz), p: pct(lang, CITY_CENTRE.through), page: CITY_CENTRE.page })}</li>
      {sections.length > 0 && (
        <li>
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="-ml-1 flex items-center gap-1 rounded-sm px-1 py-0.5 transition-colors duration-150 hover:bg-hover">
            <ChevronDown aria-hidden className={cn('size-4 text-ink-2 transition-transform duration-150', !open && '-rotate-90')} />
            {t.trafficTable}
          </button>
          {open && (
            <table className="mt-1 w-full max-w-[620px] border-collapse">
              <thead>
                <tr className="border-b border-line text-left text-caption text-ink-2">
                  <th className="py-1 pr-2 font-normal">{t.thSection}</th>
                  <th className="py-1 pr-2 text-right font-normal">{t.thKfz}</th>
                  <th className="py-1 pr-2 text-right font-normal">{t.thTrucks}</th>
                  <th className="py-1 pr-2 text-right font-normal">{t.thThrough}</th>
                  <th className="py-1 pr-2 text-right font-normal">{t.th2030}</th>
                  <th className="py-1 text-right font-normal">{t.thPage}</th>
                </tr>
              </thead>
              <tbody>
                {bySize(sections).map((f) => {
                  const p = (f as Section).properties
                  return (
                    <tr key={p.id} className="border-b border-hair">
                      <td className="py-0.5 pr-2">{p.name}</td>
                      <td className="num py-0.5 pr-2 text-right">{num(lang, p.kfz)}</td>
                      <td className="num py-0.5 pr-2 text-right">{p.lkw != null ? percent(lang, p.lkw) : '–'}</td>
                      <td className="num py-0.5 pr-2 text-right">{p.through != null ? percent(lang, p.through) : '–'}</td>
                      <td className="num py-0.5 pr-2 text-right">{p.kfz_2030 != null ? num(lang, p.kfz_2030) : '–'}</td>
                      <td className="num py-0.5 text-right">{pages(p).join(' · ')}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </li>
      )}
    </>
  )
}

/** Bottleneck symbol: a small inked square turned 45° (circles are reserved for sites, stops and curve markers). */
function Diamond() {
  return <span aria-hidden className="block size-2.5 shrink-0 rotate-45 border-[1.5px] border-ink bg-ink" />
}
