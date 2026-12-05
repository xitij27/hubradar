// Logistics sites (context layers `depot`, `multihub`, `logistics`; data/raw/points.csv via pipeline/points.py): the
// carrier depots as filled ink squares, because a feeder to a micro-hub starts there, and every other logistics site
// (terminal, port, warehouse, distribution centre, logistics park) as a square in a square. Ink only: context for
// placing a hub, not a score. Positions come from OpenStreetMap and are unverified until a human has checked them.
import { Marker } from 'react-map-gl/maplibre'
import type { Feature, FeatureCollection, Point } from 'geojson'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { fill, type Dict, type Lang } from '@/i18n'
import type { LogisticsProps } from '@/data'
import { cn } from '@/lib/utils'

const HALO = '[text-shadow:0_0_2px_#fdfdfb,0_0_2px_#fdfdfb,0_0_3px_#fdfdfb]'
const LAYERS = ['depot', 'multihub', 'logistics']
// Below this zoom only depots and the MultiHub carry their name: the others sit within a few hundred metres of each
// other in the Inlogparc, the port and Uentrop, and their names would overprint. Hover or focus still names every one.
const LABEL_ZOOM = 13

export type LogisticsSite = Feature<Point, LogisticsProps>

/** The logistics points inside context.geojson (the mock depot and MultiHub included when points.csv has none). */
export function logisticsFeatures(context: FeatureCollection | null) {
  return (context?.features ?? []).filter((f) => f.geometry.type === 'Point' && LAYERS.includes(String(f.properties?.layer))) as LogisticsSite[]
}

const isDepot = (p: LogisticsProps) => p.layer === 'depot' || p.category === 'parcel_depot'
const category = (p: LogisticsProps) => p.category ?? (isDepot(p) ? 'parcel_depot' : 'intermodal_terminal')
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return u } }

/** The layer's key, the same on the map and in the legend. */
export function LogisticsSymbol({ depot }: { depot: boolean }) {
  return depot
    ? <span aria-hidden className="block size-3 shrink-0 border-[1.5px] border-ink bg-ink" />
    : <span aria-hidden className="grid size-3 shrink-0 place-items-center border-[1.5px] border-ink bg-paper"><span className="block size-1 bg-ink" /></span>
}

/** One focusable symbol per site with a tooltip: what it is, who runs it, the note, sources and where the position comes from. */
export function LogisticsMarkers({ sites, zoom, lang, t }: { sites: LogisticsSite[]; zoom: number; lang: Lang; t: Dict }) {
  return (
    <>
      {sites.map((f) => {
        const [lon, lat] = f.geometry.coordinates
        const p = f.properties
        const depot = isDepot(p)
        const cat = t[`cat_${category(p)}`]
        const planned = p.status === 'planned'
        const note = lang === 'de' ? p.note_de : p.note_en
        const sources = [...new Set((p.source ?? '').split(';').map((s) => s.trim()).filter(Boolean).map(host))]
        return (
          <Marker key={`logistics-${p.id ?? p.name}`} longitude={lon} latitude={lat} anchor="left" offset={[-6, 0]} style={{ zIndex: 0 }}>
            <Tooltip>
              <TooltipTrigger asChild>
                <button type="button" aria-label={`${p.name}, ${cat}${planned ? `, ${t.logPlanned}` : ''}`}
                  className={cn('flex items-center gap-1.5 text-xs font-semibold text-ink', HALO)}>
                  <LogisticsSymbol depot={depot} />
                  {(depot || p.layer === 'multihub' || zoom >= LABEL_ZOOM) && <span>{p.name}{planned && ` (${t.logPlanned})`}</span>}
                </button>
              </TooltipTrigger>
              <TooltipContent>
                <span className="flex flex-col gap-1">
                  <span className="font-semibold">{p.name}</span>
                  <span>{cat} · {planned ? t.logPlanned : t.logOperating}</span>
                  {p.operator && <span>{fill(t.logOperator, { o: p.operator })}</span>}
                  {note && <span>{note}</span>}
                  {sources.length > 0 && <span className="text-ink-2">{fill(t.logSources, { s: sources.join(' · ') })}</span>}
                  {p.osm && <span className="text-ink-2">{fill(t.logPosition, { osm: p.osm })}</span>}
                  {!p.coord_verified && <span className="self-start border border-dashed border-ink px-1.5">{t.ttUnverified}</span>}
                </span>
              </TooltipContent>
            </Tooltip>
          </Marker>
        )
      })}
    </>
  )
}

/** Legend row: the two keys and, while any position is unchecked, the dashed note. */
export function LogisticsLegend({ sites, t }: { sites: LogisticsSite[]; t: Dict }) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <span className="flex items-center gap-1.5"><LogisticsSymbol depot />{t.lgLogDepot}</span>
      <span className="flex items-center gap-1.5"><LogisticsSymbol depot={false} />{t.lgLogOther}</span>
      {sites.some((f) => !f.properties.coord_verified) && <span className="border border-dashed border-ink px-1.5">{t.lgLogUnverified}</span>}
    </li>
  )
}

/** [west, south, east, north] around the logistics sites and the given points, to show both at once. */
export function logisticsBounds(sites: LogisticsSite[], also: [number, number][]) {
  const pts = [...sites.map((f) => f.geometry.coordinates as [number, number]), ...also]
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1])
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as [number, number, number, number]
}
