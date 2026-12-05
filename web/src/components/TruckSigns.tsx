// The signs printed on the city's LKW-Routenplan (06/2013), context layer `truck_sign` (pipeline/trucks.py plan_signs()):
// LKW bans, height and weight limits, drawn as the plan draws them (white disc, red ring, the printed limit or a truck).
// Only from street zoom: at city scale the 25 signs would cover the routes. Info only, no score uses them.
import { Marker } from 'react-map-gl/maplibre'
import type { Feature, FeatureCollection, Point } from 'geojson'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { fill, type Dict, type Lang } from '@/i18n'
import { num } from '@/format'
import type { TruckSignProps } from '@/data'

export const SIGN_ZOOM = 13      // with the OSM restriction dots; compact until FULL_ZOOM
const FULL_ZOOM = 15

type Sign = Feature<Point, TruckSignProps>

/** The plan's signs inside context.geojson. */
export function truckSigns(context: FeatureCollection | null) {
  return (context?.features ?? []).filter((f) => f.properties?.layer === 'truck_sign') as Sign[]
}

const label = (p: TruckSignProps, lang: Lang) =>
  p.kind === 'height' && p.value != null ? `${num(lang, p.value, 2)} m` : p.kind === 'weight' && p.value != null ? `${num(lang, p.value)} t` : null

/** One sign: also the legend's key (small). */
export function TruckSignSymbol({ p, lang, small = false, compact = false }: { p: TruckSignProps; lang: Lang; small?: boolean; compact?: boolean }) {
  const text = label(p, lang)
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-full border-cost bg-paper text-ink ${small ? 'size-5 border-2' : compact ? 'size-7 border-[2.5px]' : 'size-9 border-[3px]'}`}>
      {text && !small
        ? <span className={`num font-bold leading-none tracking-tight ${compact ? 'text-[0.5rem]' : 'text-[0.625rem]'}`}>{text}</span>
        : <svg viewBox="0 0 24 24" className={small ? 'size-3' : 'size-5'}><path fill="currentColor" d="M2 6h12v9H2zM15 9h4l3 4v2h-7zM6 18.5a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm12 0a2 2 0 1 1 0-4 2 2 0 0 1 0 4z" /></svg>}
    </span>
  )
}

export function TruckSigns({ signs, zoom, lang, t }: { signs: Sign[]; zoom: number; lang: Lang; t: Dict }) {
  return (
    <>
      {signs.map((f, i) => {
        const [lon, lat] = f.geometry.coordinates
        const p = f.properties
        const v = p.value != null ? num(lang, p.value, p.kind === 'height' ? 2 : 0) : ''
        const head = p.kind === 'ban' ? t.ttSignBan : fill(p.kind === 'height' ? t.ttSignHeight : t.ttSignWeight, { v })
        return (
          <Marker key={`truck-sign-${i}`} longitude={lon} latitude={lat} anchor="center" style={{ zIndex: 1 }}>
            <Tooltip>
              <TooltipTrigger asChild>
                <button type="button" aria-label={head}><TruckSignSymbol p={p} lang={lang} compact={zoom < FULL_ZOOM} /></button>
              </TooltipTrigger>
              <TooltipContent>
                <span className="flex max-w-[280px] flex-col gap-1">
                  <span className="font-semibold">{head}</span>
                  <span>{t.ttSignSrc}</span>
                  <span className="text-ink-2">{t.ttSignPos}</span>
                </span>
              </TooltipContent>
            </Tooltip>
          </Marker>
        )
      })}
    </>
  )
}
