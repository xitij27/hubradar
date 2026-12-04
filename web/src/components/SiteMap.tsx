// The map as a plan sheet: a ruled layer toolbar above the drawing field; plan-coloured basemap; site symbols with
// their Nutzungsschablone; the selected site's 2 km catchment drawn in as the plan's Geltungsbereich; and below the
// field, as on a real plan, the Planzeichenerklärung beside the Schriftfeld.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import MapGL, { AttributionControl, Layer, Marker, NavigationControl, Source, type MapRef } from 'react-map-gl/maplibre'
import { setWorkerUrl, type ExpressionSpecification, type Map as MapLibre } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Feature, FeatureCollection, Polygon } from 'geojson'
import { ChevronDown } from 'lucide-react'
import { Segmented } from '@/components/ui/toggle-group'
import { RankMark } from '@/components/RankMark'
import { HATCH_ID, PLAN, ROADS_BELOW, hatchImage, offlineStyle, useBasemap } from '@/basemap'
import { fill, type Dict, type Lang } from '@/i18n'
import { date, duration, eur, num, pct, scaleDenominator } from '@/format'
import { lineFeature, type Layers, type Meta, type Site } from '@/data'
import { siteName } from '@/siteNames'
import type { Econ, Result } from '@/plan'
import { cn } from '@/lib/utils'

// The bundled build cannot find the worker next to its own chunk, so point it there (as in Do.move).
setWorkerUrl(workerUrl)

// Parcel demand: PlanZV Wohnbaufläche rose, five classes, validated as an ordinal ramp on paper.
const DEMAND_RAMP = ['#e09c9c', '#d07d82', '#bc5d68', '#9f3f4e', '#7c2637']
const C = { ink: '#1a1a1a', boundary: '#8c8c8c', ochre: '#b8890f', green: '#2f7d3a', cost: '#b3261e', paper: '#fdfdfb', truck: '#e2401a' }

export type MapLayers = { catchments: boolean; demand: boolean; context: boolean; trucks: boolean; tour: boolean; network: 0 | 1 | 2 | 3 }

type Props = {
  lang: Lang; t: Dict; meta: Meta | null; sites: Site[]; data: Layers
  results: Map<string, Result>; econ: Map<string, Econ>; weightingLabel: string
  /** null clears the selection: a click on the empty map or on the selected symbol again */
  selected: string | null; onSelect: (id: string | null) => void
  layers: MapLayers; onLayers: (l: MapLayers) => void
  focus: { id: string; n: number } | null
  /** the compare tray is showing its table; the sheet band folds to one line to leave the field its height */
  trayOpen: boolean
}

type Side = 'right' | 'left' | 'below' | 'above'
const TAG = { w: 232, h: 84, gap: 8 }
const SIDE_CLASS: Record<Side, string> = {
  right: 'top-1/2 left-[calc(100%+8px)] -translate-y-1/2',
  left: 'top-1/2 right-[calc(100%+8px)] -translate-y-1/2',
  below: 'top-[calc(100%+8px)] left-1/2 -translate-x-1/2',
  above: 'bottom-[calc(100%+8px)] left-1/2 -translate-x-1/2',
}

export function SiteMap({ lang, t, meta, sites, data, results, econ, weightingLabel, selected, onSelect, layers, onLayers, focus, trayOpen }: Props) {
  const basemap = useBasemap()
  const offline = basemap === 'offline'
  const mapStyle = useMemo(() => (basemap === 'offline' ? offlineStyle(data.context) : basemap), [basemap, data.context])
  const map = useRef<MapRef | null>(null)
  const [view, setView] = useState({ zoom: 14, lat: 51.68 })
  const [sides, setSides] = useState<Record<string, Side>>({})
  const wide = window.matchMedia('(min-width: 1024px)').matches
  const [legendChoice, setLegendChoice] = useState<boolean | null>(null) // null: open on desktop unless the compare tray needs the room
  const legendOpen = legendChoice ?? (wide && !trayOpen)
  const setLegendOpen = (v: boolean) => setLegendChoice(v)

  // The Gewerbe hatch is drawn in code; hand it to MapLibre the first time a layer asks for it.
  const attach = useCallback((r: MapRef | null) => {
    map.current = r
    const m = r?.getMap()
    m?.setMissingStyleImageResolver((id) => { if (id === HATCH_ID && !m.hasImage(id)) m.addImage(id, hatchImage()) })
  }, [])

  const bounds = useMemo(() => {
    const xs = sites.map((s) => s.geometry.coordinates[0]), ys = sites.map((s) => s.geometry.coordinates[1])
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as [number, number, number, number]
  }, [sites])

  const [dMin, dMax] = useMemo(() => {
    const v = sites.map((s) => s.properties.m.demand_2km).filter((x): x is number => typeof x === 'number')
    return v.length ? [Math.min(...v), Math.max(...v)] : [0, 1]
  }, [sites])
  const sizeOf = (s: Site) => {
    const d = s.properties.m.demand_2km
    return d == null ? 26 : Math.round(26 + ((d - dMin) / Math.max(1, dMax - dMin)) * 12)
  }

  // Demand classes from the data's own quintiles, so the five steps stay readable whatever the real export holds.
  const demandBreaks = useMemo(() => {
    const v = (data.demand?.features ?? []).map((f) => Number(f.properties?.pd_total)).filter(Number.isFinite).sort((a, b) => a - b)
    if (v.length < 5) return null
    const q = (p: number) => v[Math.floor(p * (v.length - 1))]
    return [q(0.2), q(0.4), q(0.6), q(0.8)].map((x) => Math.max(1, Math.round(x)))
  }, [data.demand])
  const demandColor: ExpressionSpecification | null = demandBreaks && [
    'step', ['get', 'pd_total'], DEMAND_RAMP[0], demandBreaks[0], DEMAND_RAMP[1], demandBreaks[1], DEMAND_RAMP[2], demandBreaks[2], DEMAND_RAMP[3], demandBreaks[3], DEMAND_RAMP[4],
  ]

  const rings = useMemo(() => {
    const f = (data.catchments?.features ?? []).filter((x) => x.properties?.site_id === selected) as Feature<Polygon>[]
    return { all: { type: 'FeatureCollection', features: f } as FeatureCollection, two: f.find((x) => x.properties?.r_km === 2) ?? null }
  }, [data.catchments, selected])
  const boundaryT = useDrawIn(rings.two)
  const boundary = useMemo(() => {
    const ring = rings.two?.geometry.coordinates[0] as [number, number][] | undefined
    if (!ring) return null
    return lineFeature(ring.slice(0, Math.max(2, Math.ceil(boundaryT * ring.length))))
  }, [rings.two, boundaryT])

  const network = layers.network ? data.network?.find((n) => n.k === layers.network) ?? null : null
  const inNetwork = new Set(network?.site_ids ?? [])
  const tourSite = data.tour ? sites.find((s) => s.properties.id === data.tour!.site_id) : undefined

  useEffect(() => {
    if (!focus) return
    const s = sites.find((x) => x.properties.id === focus.id)
    if (s) map.current?.flyTo({ center: s.geometry.coordinates as [number, number], zoom: Math.max(15, map.current.getZoom()), duration: 900 })
  }, [focus, sites])

  // Keep the selected site in view while stepping through the ranking with the keyboard, and after the field
  // narrows because the site entry column opened.
  const keepInView = () => {
    const m = map.current, s = sites.find((x) => x.properties.id === selected)
    if (m && s && !m.getBounds().contains(s.geometry.coordinates as [number, number])) m.easeTo({ center: s.geometry.coordinates as [number, number], duration: 600 })
  }
  useEffect(keepInView, [selected, sites])

  // After every move: the scale for the title block, and for each site the side where its tag covers no other
  // symbol and no map control (right, left, below, above, in that preference), else the side that covers least.
  const measure = (m: MapLibre) => {
    setView({ zoom: m.getZoom(), lat: m.getCenter().lat })
    const W = m.getContainer().clientWidth, Hh = m.getContainer().clientHeight
    const pts = sites.map((s) => ({ id: s.properties.id, p: m.project(s.geometry.coordinates as [number, number]), r: sizeOf(s) / 2 + 2 }))
    const controls = { x0: W - 60, y0: 0, x1: W, y1: 150 } // zoom buttons and north arrow
    const next: Record<string, Side> = {}
    for (const a of pts) {
      const { x, y } = a.p, d = a.r + TAG.gap
      const boxes: [Side, { x0: number; y0: number; x1: number; y1: number }][] = [
        ['right', { x0: x + d, y0: y - TAG.h / 2, x1: x + d + TAG.w, y1: y + TAG.h / 2 }],
        ['left', { x0: x - d - TAG.w, y0: y - TAG.h / 2, x1: x - d, y1: y + TAG.h / 2 }],
        ['below', { x0: x - TAG.w / 2, y0: y + d, x1: x + TAG.w / 2, y1: y + d + TAG.h }],
        ['above', { x0: x - TAG.w / 2, y0: y - d - TAG.h, x1: x + TAG.w / 2, y1: y - d }],
      ]
      let best: Side = 'right', bestScore = Infinity
      for (const [side, b] of boxes) {
        const off = Math.max(0, -b.x0) + Math.max(0, b.x1 - W) + Math.max(0, -b.y0) + Math.max(0, b.y1 - Hh)
        const hits = pts.filter((o) => o !== a && o.p.x + o.r > b.x0 && o.p.x - o.r < b.x1 && o.p.y + o.r > b.y0 && o.p.y - o.r < b.y1).length
          + (b.x1 > controls.x0 && b.y0 < controls.y1 ? 1 : 0)
        const score = hits * 1000 + off
        if (score < bestScore) { bestScore = score; best = side }
      }
      next[a.id] = best
    }
    setSides(next)
  }
  const ctx = (name: string): ExpressionSpecification => ['==', ['get', 'layer'], name]
  const set = (patch: Partial<MapLayers>) => onLayers({ ...layers, ...patch })

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Layer toolbar: standard controls in one ruled row above the field they scope */}
      <div role="group" aria-label={t.layersHead} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-ink px-3 py-1.5 text-sm">
        {([['catchments', t.layerCatchments], ['demand', t.layerDemand], ['context', t.layerContext], ['trucks', t.layerTrucks], ['tour', t.layerTour]] as const).map(([k, label]) => (
          <label key={k} className="flex cursor-pointer items-center gap-1.5 py-0.5">
            <input type="checkbox" className="size-4 accent-ink" checked={layers[k]} onChange={(ev) => set({ [k]: ev.target.checked })} />
            {label}
          </label>
        ))}
        <span className="flex items-center gap-2">
          <span className="font-semibold">{t.networkLabel}</span>
          <Segmented
            size="sm" fit className="w-auto min-w-[132px]" label={t.networkLabel} value={String(layers.network)}
            onChange={(v) => set({ network: Number(v) as MapLayers['network'] })}
            options={[{ value: '0', label: t.networkOff }, { value: '1', label: '1' }, { value: '2', label: '2' }, { value: '3', label: '3' }]}
          />
        </span>
      </div>

      <div className="relative min-h-[50vh] flex-1 lg:min-h-[300px]">
        {mapStyle && (
          <MapGL
            ref={attach}
            initialViewState={{ bounds, fitBoundsOptions: { padding: 48, maxZoom: 15 } }}
            mapStyle={mapStyle}
            style={{ position: 'absolute', inset: 0 }}
            attributionControl={false}
            dragRotate={false}
            pitchWithRotate={false}
            touchPitch={false}
            maxPitch={0}
            onClick={(e) => { if (!(e.originalEvent.target as Element).closest('.maplibregl-marker, .maplibregl-ctrl')) onSelect(null) }}
            onLoad={(e) => measure(e.target)}
            onMoveEnd={(e) => measure(e.target)}
            onResize={(e) => { measure(e.target); keepInView() }}
          >
            <NavigationControl position="top-right" showCompass={false} />
            <AttributionControl position="bottom-right" compact />

            {layers.demand && data.demand && demandColor && (
              <Source id="demand" type="geojson" data={data.demand}>
                <Layer id="demand-fill" type="fill" beforeId={offline ? 'base-streets' : ROADS_BELOW}
                  paint={{ 'fill-color': demandColor, 'fill-opacity': 0.55, 'fill-outline-color': 'rgba(253,253,251,0.7)' }} />
              </Source>
            )}

            {layers.context && data.context && (
              <Source id="context" type="geojson" data={data.context}>
                <Layer id="ctx-protected" type="fill" filter={ctx('protected')} paint={{ 'fill-color': C.green, 'fill-opacity': 0.1 }} />
                <Layer id="ctx-protected-line" type="line" filter={ctx('protected')} paint={{ 'line-color': C.green, 'line-width': 1.25, 'line-dasharray': [3, 2] }} />
                <Layer id="ctx-pedestrian" type="fill" filter={ctx('pedestrian_zone')} paint={{ 'fill-color': C.ochre, 'fill-opacity': 0.16 }} />
                <Layer id="ctx-pedestrian-line" type="line" filter={ctx('pedestrian_zone')} paint={{ 'line-color': C.ochre, 'line-width': 1.5 }} />
                <Layer id="ctx-quarter" type="line" filter={ctx('model_quarter')} paint={{ 'line-color': C.ink, 'line-width': 1.25, 'line-dasharray': [0.5, 2.5] }} layout={{ 'line-cap': 'round' }} />
                <Layer id="ctx-bike" type="line" filter={ctx('bike_main_route')} paint={{ 'line-color': C.green, 'line-width': 2 }} layout={{ 'line-cap': 'round', 'line-join': 'round' }} />
              </Source>
            )}

            {/* LKW-Routenplan: the city's signed truck routes, and the OSM limits a 7.5 t feeder must route around */}
            {layers.trucks && data.context && (
              <Source id="trucks" type="geojson" data={data.context}>
                {/* drawn as the city's plan draws them: solid orange-red, thicker as you zoom in */}
                <Layer id="truck-route" type="line" filter={ctx('truck_route')} layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                  paint={{ 'line-color': C.truck, 'line-opacity': 0.9, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2, 15, 4] }} />
                {/* restrictions only from street zoom, so the overview shows the network itself */}
                <Layer id="truck-restriction" type="circle" minzoom={13} filter={ctx('truck_restriction')}
                  paint={{ 'circle-radius': 4, 'circle-color': ['match', ['get', 'kind'], 'ban', C.cost, C.paper], 'circle-stroke-color': C.cost, 'circle-stroke-width': 1.75 }} />
              </Source>
            )}

            {layers.catchments && selected && (
              <Source id="catchments" type="geojson" data={rings.all}>
                <Layer id="catch-wash" type="fill" filter={['==', ['get', 'r_km'], 2]} paint={{ 'fill-color': C.ink, 'fill-opacity': 0.035 }} />
                <Layer id="catch-3" type="line" filter={['==', ['get', 'r_km'], 3]} paint={{ 'line-color': C.boundary, 'line-width': 1 }} />
                <Layer id="catch-1-casing" type="line" filter={['==', ['get', 'r_km'], 1]} paint={{ 'line-color': '#fdfdfb', 'line-width': 4, 'line-opacity': 0.85 }} />
                <Layer id="catch-1" type="line" filter={['==', ['get', 'r_km'], 1]} paint={{ 'line-color': C.ink, 'line-width': 1.25, 'line-dasharray': [2, 2] }} />
              </Source>
            )}
            {layers.catchments && boundary && (
              <Source id="boundary" type="geojson" data={boundary}>
                {/* Grenze des räumlichen Geltungsbereichs: the plan's broad dashed band, on a paper casing so it reads over demand */}
                <Layer id="boundary-casing" type="line" paint={{ 'line-color': '#fdfdfb', 'line-width': 9, 'line-opacity': 0.9 }} layout={{ 'line-join': 'round' }} />
                <Layer id="boundary-line" type="line" paint={{ 'line-color': C.boundary, 'line-width': 5, 'line-dasharray': [2.2, 1.1] }} />
              </Source>
            )}

            {layers.tour && data.tour && (
              <>
                <Source id="tour-van" type="geojson" data={lineFeature(data.tour.van.geometry)}>
                  <Layer id="tour-van" type="line" paint={{ 'line-color': C.boundary, 'line-width': 2, 'line-dasharray': [3, 2] }} />
                </Source>
                <Source id="tour-bike" type="geojson" data={lineFeature(data.tour.bike.geometry)}>
                  <Layer id="tour-bike" type="line" paint={{ 'line-color': C.ink, 'line-width': 2.5 }} layout={{ 'line-cap': 'round', 'line-join': 'round' }} />
                </Source>
                <Source id="tour-stops" type="geojson" data={{ type: 'Feature', geometry: { type: 'MultiPoint', coordinates: data.tour.stops }, properties: {} }}>
                  <Layer id="tour-stops" type="circle" paint={{ 'circle-radius': 3, 'circle-color': '#fdfdfb', 'circle-stroke-color': C.ink, 'circle-stroke-width': 1.25 }} />
                </Source>
              </>
            )}

            {layers.context && (data.context?.features ?? []).filter((f) => f.geometry.type === 'Point').map((f, i) => {
              const [lon, lat] = (f.geometry as { coordinates: number[] }).coordinates
              return (
                <Marker key={i} longitude={lon} latitude={lat} anchor="left">
                  <span className="pointer-events-none flex items-center gap-1 text-xs font-semibold text-ink [text-shadow:0_0_2px_#fdfdfb,0_0_2px_#fdfdfb,0_0_3px_#fdfdfb]">
                    <span className="size-2.5 border-[1.5px] border-ink bg-paper" aria-hidden />{String(f.properties?.name ?? '')}
                  </span>
                </Marker>
              )
            })}

            {sites.map((s) => {
              const r = results.get(s.properties.id), e = econ.get(s.properties.id)
              if (!r) return null
              const on = s.properties.id === selected, failed = r.ko === 'fail'
              const name = siteName(lang, s.properties)
              const label = failed ? fill(t.markerKo, { name }) : fill(t.markerLabel, { r: r.rank ?? '–', name, s: num(lang, r.score ?? 0) })
              return (
                <Marker key={s.properties.id} longitude={s.geometry.coordinates[0]} latitude={s.geometry.coordinates[1]} anchor="center" style={{ zIndex: on ? 3 : failed ? 1 : 2 }}>
                  <button type="button" aria-label={label} aria-pressed={on} onClick={() => onSelect(on ? null : s.properties.id)} className="group relative block rounded-full">
                    <RankMark rank={r.rank} selected={on} failed={failed} network={inNetwork.has(s.properties.id)} size={sizeOf(s)} />
                    <Schablone
                      className={cn(on ? 'hidden lg:flex' : 'hidden lg:group-hover:flex lg:group-focus-visible:flex', SIDE_CLASS[sides[s.properties.id] ?? 'right'])}
                      name={name} rank={r.rank} score={r.score} per={failed ? null : e?.per ?? null} lang={lang} t={t}
                    />
                  </button>
                </Marker>
              )
            })}
          </MapGL>
        )}
        <NorthArrow label={t.north} />
        {offline && (
          <p role="status" className="absolute bottom-3 left-3 z-10 border border-ink bg-paper px-2.5 py-1 text-sm">{t.offlineMap}</p>
        )}
      </div>

      {/* Below the drawing field, as on a plan sheet: the legend beside the title block */}
      <div className="flex max-h-[26vh] shrink-0 border-t border-ink text-[0.8125rem] max-lg:max-h-none max-sm:flex-col">
        <section aria-labelledby="legend-head" className="min-w-0 flex-1 overflow-y-auto px-3 py-1.5">
          <button type="button" id="legend-head" aria-expanded={legendOpen} aria-controls="legend-list" onClick={() => setLegendOpen(!legendOpen)}
            className="flex items-center gap-1 hover:underline">
            <ChevronDown aria-hidden className={cn('size-4 transition-transform duration-150', legendOpen && 'rotate-180')} />
            <span className="caps">{t.legendHead}</span>
          </button>
          {legendOpen && (
            <ul id="legend-list" className="mt-1.5 grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-x-4 gap-y-1">
              <Lg sym={<RankMark rank={1} size={18} />}>{t.lgSite}</Lg>
              <Lg sym={<RankMark rank={1} size={18} selected />}>{t.lgSelected}</Lg>
              <Lg sym={<RankMark rank={null} size={18} failed />}>{t.lgKo}</Lg>
              {layers.catchments && <Lg sym={<span className="block h-0 w-6 border-t-[5px] border-dashed border-boundary" />}>{t.lgBoundary}</Lg>}
              {layers.catchments && <Lg sym={<span className="block h-0 w-6 border-t-[1.5px] border-dashed border-ink" />}>{t.lgRings}</Lg>}
              {!offline && <>
                <Lg sym={<Swatch color={PLAN.residential} />}>{t.lgResidential}</Lg>
                <Lg sym={<span className="block h-3 w-6 border border-[#aaa69d] bg-[repeating-linear-gradient(45deg,#efeeea_0_3px,#aaa69d_3px_4px)]" />}>{t.lgCommercial}</Lg>
                <Lg sym={<Swatch color={PLAN.green} />}>{t.lgGreen}</Lg>
                <Lg sym={<Swatch color={PLAN.water} />}>{t.lgWater}</Lg>
              </>}
              {network && (
                <Lg sym={<RankMark rank={1} size={14} network />}>
                  {t.lgNetwork}: {fill(t.networkCaption, { k: network.k, hubs: network.k === 1 ? t.hubOne : t.hubMany, p: pct(lang, network.share) })}
                  <span className="text-ink-2"> ({num(lang, network.covered_pd)} {lang === 'de' ? 'Pakete/Tag' : 'parcels/day'})</span>
                </Lg>
              )}
              {layers.demand && demandBreaks && (
                <li className="col-span-full">
                  <span>{t.lgDemand}</span>
                  <span className="mt-0.5 grid max-w-[340px] grid-cols-5 gap-0.5">{DEMAND_RAMP.map((c) => <span key={c} className="h-2.5" style={{ background: c }} />)}</span>
                  <span className="num mt-0.5 grid max-w-[340px] grid-cols-5 text-[0.6875rem] text-ink-2">
                    <span>&lt; {demandBreaks[0]}</span>
                    {demandBreaks.map((b) => <span key={b}>≥ {b}</span>)}
                  </span>
                </li>
              )}
              {layers.context && <>
                <Lg sym={<span className="block h-3 w-6 border-[1.5px] border-ochre bg-ochre/15" />}>{t.lgPedestrian}</Lg>
                <Lg sym={<span className="block h-0 w-6 border-t-2 border-green" />}>{t.lgBike}</Lg>
                <Lg sym={<span className="block h-3 w-6 border-[1.5px] border-dotted border-ink" />}>{t.lgQuarter}</Lg>
                <Lg sym={<span className="block h-3 w-6 border border-dashed border-green bg-green/10" />}>{t.lgProtected}</Lg>
                <Lg sym={<span className="block size-2.5 border-[1.5px] border-ink" />}>{t.lgPoi}</Lg>
              </>}
              {layers.trucks && <>
                <Lg sym={<span className="block h-0 w-6 border-t-[3px]" style={{ borderColor: C.truck }} />}>{t.lgTruck}</Lg>
                <Lg sym={<span className="block size-2.5 rounded-full border-[1.75px] border-cost bg-cost" />}>{t.lgTruckBan}</Lg>
                <Lg sym={<span className="block size-2.5 rounded-full border-[1.75px] border-cost bg-paper" />}>{t.lgTruckLimit}</Lg>
              </>}
              {layers.tour && data.tour && <>
                <li className="col-span-full text-ink-2">{fill(t.tourCaption, { site: tourSite ? siteName(lang, tourSite.properties) : data.tour.site_id, n: data.tour.stops.length })}</li>
                <Lg sym={<LineKey solid />}>{t.tourBike}: <span className="num">{fill(t.tourStats, { km: num(lang, data.tour.bike.km, 1), time: duration(lang, data.tour.bike.min) })}</span></Lg>
                <Lg sym={<LineKey />}>{t.tourVan}: <span className="num">{fill(t.tourStats, { km: num(lang, data.tour.van.km, 1), time: duration(lang, data.tour.van.min) })}</span></Lg>
              </>}
            </ul>
          )}
        </section>
        {!legendOpen ? (
          // folded band: the Schriftfeld on one line
          <dl className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-l border-ink px-3 py-1.5 max-sm:border-t max-sm:border-l-0">
            <dt className="sr-only">{t.tbWeighting}</dt><dd>{weightingLabel}</dd>
            <dt className="sr-only">{t.tbData}</dt><dd>{meta ? date(lang, meta.generated_at) : '–'}{meta?.mock && <span className="ml-1 text-ink-2">({t.tbMock})</span>}</dd>
            <dt className="sr-only">{t.tbScale}</dt><dd className="flex items-end gap-2 whitespace-nowrap"><span className="num">1 : {scaleDenominator(lang, view.zoom, view.lat)}</span><ScaleBar zoom={view.zoom} lat={view.lat} lang={lang} /></dd>
          </dl>
        ) : (
        <dl className="grid w-[252px] shrink-0 grid-cols-[auto_1fr] content-start border-l border-ink max-sm:w-full max-sm:border-t max-sm:border-l-0">
          <dt className="col-span-2 border-b border-ink px-3 py-1.5 font-bold">{t.tbTitle}</dt>
          <dt className="border-r border-b border-ink px-3 py-1 text-ink-2">{t.tbWeighting}</dt><dd className="border-b border-ink px-3 py-1">{weightingLabel}</dd>
          <dt className="border-r border-b border-ink px-3 py-1 text-ink-2">{t.tbData}</dt>
          <dd className="border-b border-ink px-3 py-1">{meta ? date(lang, meta.generated_at) : '–'}{meta?.mock && <span className="ml-1 text-ink-2">({t.tbMock})</span>}</dd>
          <dt className="border-r border-ink px-3 py-1 text-ink-2">{t.tbScale}</dt>
          <dd className="px-3 py-1">
            <span className="num">1 : {scaleDenominator(lang, view.zoom, view.lat)}</span>
            <ScaleBar zoom={view.zoom} lat={view.lat} lang={lang} />
          </dd>
        </dl>
        )}
      </div>
    </div>
  )
}

/** The site's Nutzungsschablone: name over a ruled tag of rank, points and € per bike parcel. */
function Schablone({ name, rank, score, per, lang, t, className }: { name: string; rank: number | null; score: number | null; per: number | null; lang: Lang; t: Dict; className?: string }) {
  return (
    <span className={cn('pointer-events-none absolute w-max max-w-[230px] flex-col border border-ink bg-paper text-left text-[0.8125rem] leading-tight text-ink', className)}>
      <span className="border-b border-ink px-2 py-1 font-semibold">{name}</span>
      <span className="grid grid-cols-2">
        <span className="border-r border-ink px-2 py-1">{t.rank} <b className="num">{rank ?? '–'}</b></span>
        <span className="px-2 py-1"><b className="num">{score === null ? '–' : num(lang, score)}</b> {t.points}</span>
      </span>
      {per !== null && (
        <span className="border-t border-ink px-2 py-1">
          <b className={cn('num', per > 0 ? 'text-cost' : 'text-saving')}>{eur(lang, per, 2, true)}</b> <span className="text-ink-2">{t.perBikeParcel}</span>
        </span>
      )}
    </span>
  )
}

/** Maßstabsleiste: alternating ink and paper segments over a round distance. */
function ScaleBar({ zoom, lat, lang }: { zoom: number; lat: number; lang: Lang }) {
  const mpp = (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom)
  const metres = [25, 50, 100, 200, 250, 500, 1000, 2000, 5000].find((m) => m / mpp >= 64) ?? 5000
  const px = metres / mpp
  return (
    <span className="mt-1 flex items-end gap-1.5" aria-hidden>
      <span className="flex h-1.5 border border-ink" style={{ width: px }}>
        {[0, 1, 2, 3].map((i) => <span key={i} className={cn('h-full w-1/4', i % 2 ? 'bg-paper' : 'bg-ink')} />)}
      </span>
      <span className="num text-[0.6875rem] leading-none whitespace-nowrap">{metres >= 1000 ? `${num(lang, metres / 1000)} km` : `${metres} m`}</span>
    </span>
  )
}

function Lg({ sym, children }: { sym: React.ReactNode; children: React.ReactNode }) {
  return <li className="grid grid-cols-[28px_1fr] items-center gap-2 leading-snug"><span className="grid place-items-center">{sym}</span><span>{children}</span></li>
}

function Swatch({ color }: { color: string }) {
  return <span className="block h-3 w-6 border border-ink-3" style={{ background: color }} />
}

function LineKey({ solid = false }: { solid?: boolean }) {
  return <span aria-hidden className={cn('inline-block h-0 w-6 border-t-2', solid ? 'border-ink' : 'border-dashed border-boundary')} />
}

function NorthArrow({ label }: { label: string }) {
  return (
    <svg role="img" aria-label={label} viewBox="0 0 24 40" className="pointer-events-none absolute top-[86px] right-[14px] z-10 h-10 w-6">
      <path d="M12 2 L20 26 L12 21 L4 26 Z" fill="#1a1a1a" stroke="#1a1a1a" strokeWidth="1" strokeLinejoin="round" />
      <path d="M12 2 L12 21 L4 26 Z" fill="#fdfdfb" stroke="#1a1a1a" strokeWidth="1" strokeLinejoin="round" />
      <text x="12" y="38" textAnchor="middle" fontSize="10" fontWeight="700" fill="#1a1a1a">N</text>
    </svg>
  )
}

/** 0 → 1 over ~420 ms whenever the boundary changes; already 1 under reduced motion. */
function useDrawIn(key: unknown) {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const [s, setS] = useState<{ key: unknown; t: number }>({ key, t: 1 })
  useEffect(() => {
    if (!key || still) return
    const start = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      const x = Math.min(1, Math.max(0, (now - start) / 420))
      setS({ key, t: 1 - (1 - x) ** 3 })
      if (x < 1) frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [key, still])
  if (!key || still) return 1
  return s.key === key ? s.t : 0
}
