// The map as a plan sheet: a ruled layer toolbar above the drawing field; plan-coloured basemap; site symbols with
// their Nutzungsschablone; the selected site's 2 km catchment drawn in as the plan's Geltungsbereich; and below the
// field, as on a real plan, the Planzeichenerklärung beside the Schriftfeld.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import MapGL, { AttributionControl, Layer, Marker, NavigationControl, Source, type MapRef } from 'react-map-gl/maplibre'
import { setWorkerUrl, type ExpressionSpecification, type Map as MapLibre } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Feature, FeatureCollection, Point, Polygon } from 'geojson'
import { ChevronDown } from 'lucide-react'
import { Segmented } from '@/components/ui/toggle-group'
import { RankMark } from '@/components/RankMark'
import { Explain } from '@/components/Explain'
import { TRAFFIC_HIT, TrafficLayers, TrafficLegend, TrafficMarkers, TrafficTip, trafficFeatures } from '@/components/TrafficLayer'
import { NATURE_HIT, NatureLayers, NatureTip, type NatureHit } from '@/components/NatureLayer'
import { LogisticsLegend, LogisticsMarkers, logisticsBounds, logisticsFeatures } from '@/components/LogisticsLayer'
import { CRITERIA } from '@/lib/scoring.js'
import { scoreSurface } from '@/lib/suitability.js'
import { STRICT, natureFeatures, rankHits } from '@/lib/nature.js'
import { shareBreaks } from '@/lib/shares.js'
import { formatHexCriterion } from '@/criteria'
import { HATCH_ID, ROADS_BELOW, hatchImage, offlineStyle, useBasemap } from '@/basemap'
import { fill, type Dict, type Lang } from '@/i18n'
import { date, duration, num, numUpTo, pct, scaleDenominator } from '@/format'
import { lineFeature, type Layers, type Meta, type Site, type TruckRestrictionProps } from '@/data'
import { siteName } from '@/siteNames'
import type { Econ, HexResult, Result, Suitability } from '@/plan'
import { cn } from '@/lib/utils'

// The bundled build cannot find the worker next to its own chunk, so point it there (as in Do.move).
setWorkerUrl(workerUrl)

// Parcel demand: PlanZV Wohnbaufläche rose, five classes, validated as an ordinal ramp on paper.
const DEMAND_RAMP = ['#e09c9c', '#d07d82', '#bc5d68', '#9f3f4e', '#7c2637']
// Hub potential: red (weakest hex) → orange → yellow (middle of the score range) → green → deep blue-green (strongest),
// interpolated continuously over the score, at one opacity. A saturated yellow sits in the middle because a grey midpoint
// read as "empty" (team feedback, 4 Dec 2026). The green end leans blue and red and green differ in lightness, so all five
// stops stay ≥ 9.7 ΔE (OKLab ×100) apart under simulated deuteranopia and protanopia and ≥ 16.8 for normal vision
// (dataviz palette validator, 4 Dec 2026). Lightness rises from red to yellow and falls from yellow to green, so each half
// reads in order. Red means "weaker place for a hub", green "stronger"; neither means "already served".
const SUIT_RAMP = ['#a51f1e', '#d95f19', '#f7cd3a', '#5fce8c', '#157365']
const SUIT_STOPS = [0, 0.25, 0.5, 0.75, 1]
const SUIT_COLOR: ExpressionSpecification = ['interpolate', ['linear'], ['coalesce', ['get', 'v'], 0.5], ...SUIT_STOPS.flatMap((x, i) => [x, SUIT_RAMP[i]])] as ExpressionSpecification
const SUIT_OPACITY = 0.62
const rgbOf = (h: string) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16))
/** Legend bar: the map's colours at the map's opacity, over paper. */
const SUIT_GRADIENT = `linear-gradient(to right, ${SUIT_RAMP.map((c) => `rgba(${rgbOf(c).join(', ')}, ${SUIT_OPACITY})`).join(', ')})`

/** The same colour as SUIT_COLOR (linear RGB interpolation, as MapLibre's 'interpolate') for the heat map raster. */
const suitRgb = (v: number): [number, number, number] => {
  const x = Math.min(1, Math.max(0, v)) * (SUIT_RAMP.length - 1), i = Math.min(SUIT_RAMP.length - 2, Math.floor(x)), f = x - i
  const a = rgbOf(SUIT_RAMP[i]), b = rgbOf(SUIT_RAMP[i + 1])
  return [0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * f)) as [number, number, number]
}

/** Heat map view: the smoothed score surface (lib/suitability.js scoreSurface) painted into a PNG for an image source. */
type Corners = [[number, number], [number, number], [number, number], [number, number]]
function surfaceImage(sf: ReturnType<typeof scoreSurface>) {
  if (!sf.corners || !sf.width) return null
  const canvas = document.createElement('canvas')
  canvas.width = sf.width; canvas.height = sf.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const img = ctx.createImageData(sf.width, sf.height)
  for (let k = 0; k < sf.v.length; k++) {
    if (!(sf.a[k] > 0)) continue
    const [r, g, b] = suitRgb(sf.v[k])
    img.data.set([r, g, b, Math.round(255 * SUIT_OPACITY * sf.a[k])], 4 * k)
  }
  ctx.putImageData(img, 0, 0)
  return { url: canvas.toDataURL('image/png'), coordinates: sf.corners as Corners }
}

const C = { ink: '#1a1a1a', boundary: '#8c8c8c', ochre: '#b8890f', green: '#2f7d3a', cost: '#b3261e', paper: '#fdfdfb', truck: '#e2401a' }
const TRUCK_HIT = 'truck-restriction'

export type HexLayer = 'off' | 'hex' | 'heat' | 'demand' | 'people'
export type MapLayers = { catchments: boolean; hexes: HexLayer; context: boolean; nature: boolean; trucks: boolean; logistics: boolean; traffic: boolean; tour: boolean; network: 0 | 1 | 2 | 3 }
type ToggleKey = 'catchments' | 'context' | 'nature' | 'trucks' | 'logistics' | 'traffic' | 'tour'
const POI_LAYERS = ['junction'] // depots and the MultiHub belong to the logistics layer
const vis = (on: boolean): 'visible' | 'none' => (on ? 'visible' : 'none')

type Props = {
  lang: Lang; t: Dict; meta: Meta | null; sites: Site[]; data: Layers
  /** location heat map, scored under the current weighting */
  suit: Suitability | null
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

export function SiteMap({ lang, t, meta, sites, data, suit, results, weightingLabel, selected, onSelect, layers, onLayers, focus, trayOpen }: Props) {
  const basemap = useBasemap()
  const offline = basemap === 'offline'
  const mapStyle = useMemo(() => (basemap === 'offline' ? offlineStyle(data.context) : basemap), [basemap, data.context])
  const map = useRef<MapRef | null>(null)
  const [view, setView] = useState({ zoom: 14, lat: 51.68 })
  const [sides, setSides] = useState<Record<string, Side>>({})
  // The legend starts folded to one line (the active hex key and the title block); it folds again while the compare
  // tray needs the height.
  const [legendChoice, setLegendChoice] = useState(false)
  const legendOpen = legendChoice && !trayOpen
  const [hexHover, setHexHover] = useState<string | null>(null)
  const showSuit = (layers.hexes === 'hex' || layers.hexes === 'heat') && !!suit
  const hoverId = showSuit ? hexHover : null
  const heatImage = useMemo(() => {
    if (layers.hexes !== 'heat' || !suit || !suit.check) return null
    const pts = suit.pts.features.map((f) => ({ ll: (f.geometry as Point).coordinates as [number, number], v: f.properties!.v as number }))
    const holes = suit.fc.features.filter((f) => (f.properties!.cls as number) < 0).map((f) => (f.geometry as Polygon).coordinates[0])
    return surfaceImage(scoreSurface(pts, suit.check.across_m, holes))
  }, [layers.hexes, suit])
  const hoverAt = hoverId ? suit?.centres.get(hoverId) : undefined
  const setLegendOpen = (v: boolean) => setLegendChoice(v)
  // Traffic 2018 (Verkehrsbericht): present only once pipeline/traffic.py has run; hover or tap a band for its figures.
  const traffic = useMemo(() => trafficFeatures(data.context), [data.context])
  const hasTraffic = traffic.sections.length > 0 || traffic.bottlenecks.length > 0
  const showTraffic = layers.traffic && hasTraffic
  const [trafficTip, setTrafficTip] = useState<{ id: string; x: number; y: number } | null>(null)
  const tipSection = showTraffic && trafficTip ? traffic.sections.find((f) => f.properties.id === trafficTip.id) : undefined
  // Nature & forest (OSM protected areas, the city's own forest): present only once pipeline/nature.py has run; the
  // mock rectangle stays with the city context. Hover or tap an area for what it means for a hub.
  const nature = useMemo(() => natureFeatures(data.context), [data.context])
  const hasNature = nature.reserves.length > 0 || nature.forests.length > 0
  const showNature = layers.nature && hasNature
  const natureKinds = useMemo(() => ({
    strict: nature.reserves.some((f: { properties: { protect?: string } }) => STRICT.includes(f.properties.protect ?? '')),
    lsg: nature.reserves.some((f: { properties: { protect?: string } }) => f.properties.protect === 'lsg'),
  }), [nature])
  const [natureTip, setNatureTip] = useState<{ hits: NatureHit[]; x: number; y: number } | null>(null)
  const natureHits = (features: { layer: { id: string }; properties: unknown }[] | undefined) =>
    rankHits((features ?? []).filter((f) => f.layer.id === NATURE_HIT).map((f) => f.properties)) as NatureHit[]
  // OSM truck restrictions (LKW-Routenplan toggle, from zoom 13): hover or tap a dot for what it is and the limits of the data.
  const [truckTip, setTruckTip] = useState<{ p: TruckRestrictionProps; x: number; y: number; w: number } | null>(null)
  // Logistics sites (data/raw/points.csv): turning the layer on fits the map to them and the candidate sites, because
  // the depots lie several km outside the centre the map opens on.
  const logistics = useMemo(() => logisticsFeatures(data.context), [data.context])
  const hasLogistics = logistics.length > 0
  const showLogistics = layers.logistics && hasLogistics
  const showAllLogistics = () => {
    const [w, s, e, n] = logisticsBounds(logistics, sites.map((x) => x.geometry.coordinates as [number, number]))
    // names open to the right of their symbol, so leave them room on that side
    map.current?.fitBounds([[w, s], [e, n]], { padding: { top: 48, bottom: 48, left: 48, right: 170 }, duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 600 })
  }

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

  // Demand and Residents shading: five classes that each hold a fifth of the total (lib/shares.js says why).
  const magnitude = layers.hexes === 'demand' || layers.hexes === 'people' ? layers.hexes : null
  const magProp = magnitude === 'people' ? 'people' : 'pd_total'
  const demandBreaks = useMemo(
    () => (magnitude ? shareBreaks((data.demand?.features ?? []).map((f) => Number(f.properties?.[magProp]))) : null),
    [data.demand, magnitude, magProp],
  )
  const demandColor: ExpressionSpecification | null = demandBreaks && [
    'step', ['get', magProp], DEMAND_RAMP[0], demandBreaks[0], DEMAND_RAMP[1], demandBreaks[1], DEMAND_RAMP[2], demandBreaks[2], DEMAND_RAMP[3], demandBreaks[3], DEMAND_RAMP[4],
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

  // Keep the selected site in view while stepping through the ranking with the keyboard, and when the field narrows
  // because the site entry column opens beside it.
  const keepInView = useCallback(() => {
    const m = map.current, s = sites.find((x) => x.properties.id === selected)
    if (!m || !s) return
    if (!m.getBounds().contains(s.geometry.coordinates as [number, number])) m.easeTo({ center: s.geometry.coordinates as [number, number], duration: 600 })
  }, [selected, sites])
  useEffect(keepInView, [keepInView])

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
  const mockProtected: ExpressionSpecification = ['all', ctx('protected'), ['!', ['has', 'protect']]]
  const set = (patch: Partial<MapLayers>) => onLayers({ ...layers, ...patch })

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Layer toolbar: standard controls in one ruled row above the field they scope */}
      <div role="group" aria-label={t.layersHead} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-ink px-3 py-1.5 text-sm">
        <span className="flex items-center gap-2">
          <span className="font-semibold">{t.hexLabel}</span>
          <Segmented
            size="sm" fit className="w-auto min-w-[300px]" label={t.hexLabel} value={layers.hexes}
            onChange={(v) => set({ hexes: v as HexLayer })}
            options={[
              { value: 'off', label: t.hexOff }, { value: 'hex', label: t.hexSuit, title: t.hexSuitTitle },
              { value: 'heat', label: t.hexHeat, title: t.hexHeatTitle }, { value: 'demand', label: t.hexDemand },
              { value: 'people', label: t.hexPeople, title: t.hexPeopleTitle },
            ]}
          />
        </span>
        {([['catchments', t.layerCatchments], ['context', t.layerContext], ...(hasNature ? [['nature', t.layerNature]] : []), ['trucks', t.layerTrucks], ...(hasLogistics ? [['logistics', t.layerLogistics]] : []), ...(hasTraffic ? [['traffic', t.layerTraffic]] : []), ['tour', t.layerTour]] as [ToggleKey, string][]).map(([k, label]) => (
          <label key={k} className="flex cursor-pointer items-center gap-1.5 py-0.5">
            <input type="checkbox" className="size-4 accent-ink" checked={layers[k]}
              onChange={(ev) => { set({ [k]: ev.target.checked }); if (k === 'logistics' && ev.target.checked) showAllLogistics() }} />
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

      <div className="relative min-h-[50vh] flex-1 lg:min-h-[300px]" onMouseLeave={() => { setHexHover(null); setTrafficTip(null); setNatureTip(null); setTruckTip(null) }}>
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
            onLoad={(e) => measure(e.target)}
            onMoveEnd={(e) => measure(e.target)}
            onResize={(e) => { measure(e.target); keepInView() }}
            interactiveLayerIds={[...(showSuit ? ['suit-fill'] : []), ...(showNature ? [NATURE_HIT] : []), ...(showTraffic ? [TRAFFIC_HIT] : []), ...(layers.trucks ? [TRUCK_HIT] : [])]}
            onMouseMove={(e) => {
              // a truck restriction dot wins over a traffic band, a band over a nature area, and all of them over the hex
              // beneath, so only one tag shows at a time
              const rf = e.features?.find((f) => f.layer.id === TRUCK_HIT)
              const tf = rf ? undefined : e.features?.find((f) => f.layer.id === TRAFFIC_HIT)
              const nh = rf || tf ? [] : natureHits(e.features)
              const id = rf || tf || nh.length ? null : ((e.features?.find((f) => f.layer.id === 'suit-fill')?.properties?.h3 as string | undefined) ?? null)
              setHexHover((h) => (h === id ? h : id))
              setTruckTip(rf ? { p: rf.properties as TruckRestrictionProps, x: e.point.x, y: e.point.y, w: e.target.getContainer().clientWidth } : null)
              setTrafficTip(tf ? { id: String(tf.properties?.id), x: e.point.x, y: e.point.y } : null)
              setNatureTip(nh.length ? { hits: nh, x: e.point.x, y: e.point.y } : null)
            }}
            onMouseLeave={() => { setHexHover(null); setTrafficTip(null); setNatureTip(null); setTruckTip(null) }}
            onClick={(e) => {
              // a tap on a truck restriction dot, a traffic band, a nature area or a hex shows its tag (touch has no hover);
              // a click where no hex is drawn closes the site entry; clicks on site symbols, bottleneck diamonds and map
              // controls are theirs
              if ((e.originalEvent.target as Element | null)?.closest('button, .maplibregl-marker, .maplibregl-ctrl')) return
              const rf = e.features?.find((f) => f.layer.id === TRUCK_HIT)
              setTruckTip(rf ? { p: rf.properties as TruckRestrictionProps, x: e.point.x, y: e.point.y, w: e.target.getContainer().clientWidth } : null)
              if (rf) { setTrafficTip(null); setNatureTip(null); return }
              const tf = e.features?.find((f) => f.layer.id === TRAFFIC_HIT)
              if (tf) { setTrafficTip({ id: String(tf.properties?.id), x: e.point.x, y: e.point.y }); setNatureTip(null); return }
              setTrafficTip(null)
              const nh = natureHits(e.features)
              setNatureTip(nh.length ? { hits: nh, x: e.point.x, y: e.point.y } : null)
              const h3 = (e.features?.find((f) => f.layer.id === 'suit-fill')?.properties?.h3 as string | undefined) ?? null
              setHexHover(nh.length ? null : h3)
              if (!h3) onSelect(null)
            }}
          >
            <NavigationControl position="top-right" showCompass={false} />
            <AttributionControl position="bottom-right" compact />

            {magnitude && data.demand && demandColor && (
              <Source id="demand" type="geojson" data={data.demand}>
                <Layer id="demand-fill" type="fill" beforeId={offline ? 'base-streets' : ROADS_BELOW}
                  paint={{ 'fill-color': demandColor, 'fill-opacity': 0.55, 'fill-outline-color': 'rgba(253,253,251,0.7)' }} />
              </Source>
            )}

            {showSuit && (
              <Source id="suit" type="geojson" data={suit.fc}>
                {/* Hexagons: continuous red → yellow → green by score; knocked-out hexes (protected area, water) recede in faint ink.
                    Heat map: the hexes stay, invisible, so hover and tap still find the hex under the pointer; knocked-out
                    hexes stay faint ink there too, cut out of the surface. */}
                <Layer id="suit-fill" type="fill" beforeId={offline ? 'base-streets' : ROADS_BELOW}
                  paint={{
                    'fill-color': ['case', ['<', ['get', 'cls'], 0], C.boundary, SUIT_COLOR],
                    'fill-opacity': ['case', ['<', ['get', 'cls'], 0], 0.22, layers.hexes === 'heat' ? 0 : SUIT_OPACITY],
                    'fill-outline-color': layers.hexes === 'heat' ? 'rgba(0,0,0,0)' : 'rgba(253,253,251,0.7)',
                  }} />
                <Layer id="suit-hover" type="line" filter={['==', ['get', 'h3'], hoverId ?? '']} paint={{ 'line-color': C.ink, 'line-width': 2 }} />
              </Source>
            )}
            {heatImage && (
              <Source id="suit-heat" type="image" url={heatImage.url} coordinates={heatImage.coordinates}>
                <Layer id="suit-heat" type="raster" beforeId={offline ? 'base-streets' : ROADS_BELOW}
                  paint={{ 'raster-opacity': 1, 'raster-resampling': 'linear', 'raster-fade-duration': 0 }} />
              </Source>
            )}

            {/* Nature, context, traffic and truck layers stay mounted and switch `visibility`: a layer mounted later lands
                on top, so toggling would otherwise reorder them. Fixed order: nature < context < traffic < truck routes. */}
            {data.context && hasNature && <NatureLayers data={data.context} visible={showNature} />}

            {data.context && (
              <Source id="context" type="geojson" data={data.context}>
                {/* only the mock rectangle: classified protected areas (pipeline/nature.py) are drawn by the nature layer */}
                <Layer id="ctx-protected" type="fill" filter={mockProtected} layout={{ visibility: vis(layers.context) }} paint={{ 'fill-color': C.green, 'fill-opacity': 0.1 }} />
                <Layer id="ctx-protected-line" type="line" filter={mockProtected} layout={{ visibility: vis(layers.context) }} paint={{ 'line-color': C.green, 'line-width': 1.25, 'line-dasharray': [3, 2] }} />
                <Layer id="ctx-pedestrian" type="fill" filter={ctx('pedestrian_zone')} layout={{ visibility: vis(layers.context) }} paint={{ 'fill-color': C.ochre, 'fill-opacity': 0.16 }} />
                <Layer id="ctx-pedestrian-line" type="line" filter={ctx('pedestrian_zone')} layout={{ visibility: vis(layers.context) }} paint={{ 'line-color': C.ochre, 'line-width': 1.5 }} />
                <Layer id="ctx-quarter" type="line" filter={ctx('model_quarter')} paint={{ 'line-color': C.ink, 'line-width': 1.25, 'line-dasharray': [0.5, 2.5] }} layout={{ visibility: vis(layers.context), 'line-cap': 'round' }} />
                <Layer id="ctx-bike" type="line" filter={ctx('bike_main_route')} paint={{ 'line-color': C.green, 'line-width': 2 }} layout={{ visibility: vis(layers.context), 'line-cap': 'round', 'line-join': 'round' }} />
              </Source>
            )}

            {data.context && hasTraffic && <TrafficLayers data={data.context} visible={showTraffic} hoverId={tipSection ? trafficTip!.id : null} />}

            {/* LKW-Routenplan: the city's signed truck routes, and the OSM limits a 7.5 t feeder must route around */}
            {data.context && (
              <Source id="trucks" type="geojson" data={data.context}>
                {/* drawn as the city's plan draws them: solid orange-red, thicker as you zoom in */}
                <Layer id="truck-route" type="line" filter={ctx('truck_route')} layout={{ visibility: vis(layers.trucks), 'line-cap': 'round', 'line-join': 'round' }}
                  paint={{ 'line-color': C.truck, 'line-opacity': 0.9, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2, 15, 4] }} />
                {/* restrictions only from street zoom, so the overview shows the network itself */}
                <Layer id={TRUCK_HIT} type="circle" minzoom={13} filter={ctx('truck_restriction')} layout={{ visibility: vis(layers.trucks) }}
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

            {/* labelled point symbols for the context layer's places only (not the truck restrictions or bottlenecks) */}
            {layers.context && (data.context?.features ?? []).filter((f) => f.geometry.type === 'Point' && POI_LAYERS.includes(String(f.properties?.layer))).map((f, i) => {
              const [lon, lat] = (f.geometry as { coordinates: number[] }).coordinates
              return (
                <Marker key={i} longitude={lon} latitude={lat} anchor="left">
                  <span className="pointer-events-none flex items-center gap-1 text-xs font-semibold text-ink [text-shadow:0_0_2px_#fdfdfb,0_0_2px_#fdfdfb,0_0_3px_#fdfdfb]">
                    <span className="size-2.5 border-[1.5px] border-ink bg-paper" aria-hidden />{String(f.properties?.name ?? '')}
                  </span>
                </Marker>
              )
            })}

            {showLogistics && <LogisticsMarkers sites={logistics} zoom={view.zoom} lang={lang} t={t} />}
            {showTraffic && <TrafficMarkers sections={traffic.sections} bottlenecks={traffic.bottlenecks} zoom={view.zoom} lang={lang} t={t} />}

            {hoverId && hoverAt && suit?.results.get(hoverId) && (
              <Marker longitude={hoverAt[0]} latitude={hoverAt[1]} anchor="left" offset={[20, 0]} style={{ zIndex: 4, pointerEvents: 'none' }}>
                <HexTag r={suit.results.get(hoverId)!} lang={lang} t={t} served={!!suit.served} />
              </Marker>
            )}

            {sites.map((s) => {
              const r = results.get(s.properties.id)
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
                      name={name} rank={r.rank} score={r.score} lang={lang} t={t}
                    />
                  </button>
                </Marker>
              )
            })}
          </MapGL>
        )}
        <NorthArrow label={t.north} />
        {tipSection && trafficTip && (
          <TrafficTip p={tipSection.properties} x={trafficTip.x} y={trafficTip.y} width={map.current?.getContainer().clientWidth ?? 800} lang={lang} t={t} />
        )}
        {showNature && natureTip && (
          <NatureTip hits={natureTip.hits} x={natureTip.x} y={natureTip.y} width={map.current?.getContainer().clientWidth ?? 800} lang={lang} t={t} />
        )}
        {layers.trucks && truckTip && (
          <TruckTip p={truckTip.p} x={truckTip.x} y={truckTip.y} width={truckTip.w} lang={lang} t={t} />
        )}
        {offline && (
          <p role="status" className="absolute bottom-3 left-3 z-10 border border-ink bg-paper px-2.5 py-1 text-sm">{t.offlineMap}</p>
        )}
      </div>

      {/* Below the drawing field, as on a plan sheet: the legend beside the title block */}
      <div className="flex max-h-[26vh] shrink-0 border-t border-ink text-[0.8125rem] max-lg:max-h-none max-sm:flex-col">
        <section aria-labelledby="legend-head" className="min-w-0 flex-1 overflow-y-auto px-3 py-1.5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <button type="button" id="legend-head" aria-expanded={legendOpen} aria-controls="legend-list" onClick={() => setLegendOpen(!legendOpen)}
              className="flex items-center gap-1 hover:underline">
              <ChevronDown aria-hidden className={cn('size-4 transition-transform duration-150', legendOpen && 'rotate-180')} />
              <span className="caps">{t.legendHead}</span>
            </button>
            {/* folded: only the key needed to read the hex colours */}
            {!legendOpen && showSuit && (
              <span className="flex items-center gap-1.5">
                {suit.served ? fill(t.lgSuitServedShort, { k: suit.served.k }) : t.lgSuit}
                <Ramp colors={SUIT_RAMP} continuous={SUIT_GRADIENT} low={t.lgSuitLow} high={t.lgSuitHigh} />
              </span>
            )}
            {!legendOpen && magnitude && demandBreaks && (
              <span className="flex items-center gap-1.5">{magnitude === 'people' ? t.hexPeople : t.hexDemand} <Ramp colors={DEMAND_RAMP} low={`< ${num(lang, demandBreaks[0])}`} high={`≥ ${num(lang, demandBreaks[3])}`} /></span>
            )}
          </div>
          {legendOpen && (
            <ul id="legend-list" className="mt-1 flex flex-col gap-1.5">
              <li className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <Key sym={<RankMark rank={1} size={18} />}>{t.lgSite}</Key>
                <Key sym={<RankMark rank={1} size={18} selected />}>{t.lgSelected}</Key>
                <Key sym={<RankMark rank={null} size={18} failed />}>{t.lgKo}</Key>
                {layers.catchments && selected && <>
                  <Key sym={<span className="block h-0 w-6 border-t-[5px] border-dashed border-boundary" />}>{t.lgBoundary}</Key>
                  <Key sym={<span className="block h-0 w-6 border-t-[1.5px] border-dashed border-ink" />}>{t.lgRings}</Key>
                </>}
                {network && (
                  <Key sym={<RankMark rank={1} size={14} network />}>
                    {fill(t.networkCaption, { k: network.k, hubs: network.k === 1 ? t.hubOne : t.hubMany, p: pct(lang, network.share) })}
                  </Key>
                )}
              </li>
              {showSuit && suit.breaks && <SuitLegend suit={suit} sites={sites} lang={lang} t={t} />}
              {magnitude && demandBreaks && (
                <li className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>{magnitude === 'people' ? t.lgPeople : t.lgDemand}</span>
                  <Ramp colors={DEMAND_RAMP} labels={[`< ${num(lang, demandBreaks[0])}`, ...demandBreaks.map((b) => `≥ ${num(lang, b)}`)]} />
                  <span className="text-ink-2">{magnitude === 'people' ? t.lgShareResidents : t.lgShareParcels}</span>
                </li>
              )}
              {layers.context && (
                <li className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <Key sym={<span className="block h-3 w-6 border-[1.5px] border-ochre bg-ochre/15" />}>{t.lgPedestrian}</Key>
                  <Key sym={<span className="block h-0 w-6 border-t-2 border-green" />}>{t.lgBike}</Key>
                  <Key sym={<span className="block h-3 w-6 border-[1.5px] border-dotted border-ink" />}>{t.lgQuarter}</Key>
                  {!hasNature && <Key sym={<span className="block h-3 w-6 border border-dashed border-green bg-green/10" />}>{t.lgProtected}</Key>}
                  <Key sym={<span className="block size-2.5 border-[1.5px] border-ink" />}>{t.lgPoi}</Key>
                </li>
              )}
              {showNature && (
                <>
                  <li className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    {natureKinds.strict && <Key sym={<span className="block h-3 w-6 border-[1.5px] border-dashed border-green bg-green/10" />}>{t.lgReserve}</Key>}
                    {natureKinds.lsg && <Key sym={<span className="block h-3 w-6 border-[1.5px] border-dotted border-green" />}>{t.lgLandscape}</Key>}
                    {nature.forests.length > 0 && <Key sym={<span className="block h-3 w-6 border border-green bg-green/30" />}>{t.lgCityForest}</Key>}
                  </li>
                  <li className="text-ink-2">{t.lgNatureCaption}</li>
                </>
              )}
              {layers.trucks && (
                <li className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <Key sym={<span className="block h-0 w-6 border-t-[3px]" style={{ borderColor: C.truck }} />}>{t.lgTruck}</Key>
                  <Key sym={<span className="block size-2.5 rounded-full border-[1.75px] border-cost bg-cost" />}>{t.lgTruckBan}</Key>
                  <Key sym={<span className="block size-2.5 rounded-full border-[1.75px] border-cost bg-paper" />}>{t.lgTruckLimit}</Key>
                </li>
              )}
              {showLogistics && <LogisticsLegend sites={logistics} t={t} />}
              {showTraffic && <TrafficLegend sections={traffic.sections} bottlenecks={traffic.bottlenecks} zoom={view.zoom} lang={lang} t={t} />}
              {layers.tour && data.tour && (
                <li className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="text-ink-2">{fill(t.tourCaption, { site: tourSite ? siteName(lang, tourSite.properties) : data.tour.site_id, n: data.tour.stops.length })}</span>
                  <Key sym={<LineKey solid />}>{t.tourBike} <span className="num">{fill(t.tourStats, { km: num(lang, data.tour.bike.km, 1), time: duration(lang, data.tour.bike.min) })}</span></Key>
                  <Key sym={<LineKey />}>{t.tourVan} <span className="num">{fill(t.tourStats, { km: num(lang, data.tour.van.km, 1), time: duration(lang, data.tour.van.min) })}</span></Key>
                </li>
              )}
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

/** The site's Nutzungsschablone: name over a ruled tag of rank and points. */
function Schablone({ name, rank, score, lang, t, className }: { name: string; rank: number | null; score: number | null; lang: Lang; t: Dict; className?: string }) {
  return (
    <span className={cn('pointer-events-none absolute w-max max-w-[230px] flex-col border border-ink bg-paper text-left text-[0.8125rem] leading-tight text-ink', className)}>
      <span className="border-b border-ink px-2 py-1 font-semibold">{name}</span>
      <span className="grid grid-cols-2">
        <span className="border-r border-ink px-2 py-1">{t.rank} <b className="num">{rank ?? '–'}</b></span>
        <span className="px-2 py-1"><b className="num">{score === null ? '–' : num(lang, score)}</b> {t.points}</span>
      </span>
    </span>
  )
}

const criterionLabel = (lang: Lang, key: string) => CRITERIA.find((c) => c.key === key)?.label[lang] ?? key

/** A hex's tag, ruled like the Nutzungsschablone: points and percentile, then its two best and two worst criteria. */
function HexTag({ r, lang, t, served }: { r: HexResult; lang: Lang; t: Dict; served: boolean }) {
  const row = (key: string, sign: '+' | '−') => {
    const c = r.contributions.find((x) => x.key === key)
    const v = c ? formatHexCriterion(lang, t, key, c.value) : null
    return (
      <span key={key} className="flex gap-1.5 px-2 py-0.5">
        <b className={cn('w-2 shrink-0', sign === '+' ? 'text-ink' : 'text-cost')} aria-hidden>{sign}</b>
        <span>{served && key === 'demand_2km' ? t.hexUnserved : criterionLabel(lang, key)}{v && <span className="text-ink-2">: {v}</span>}</span>
      </span>
    )
  }
  return (
    <span className="flex w-max max-w-[260px] flex-col border border-ink bg-paper text-left text-[0.8125rem] leading-tight text-ink">
      <span className="border-b border-ink px-2 py-1 font-semibold">{t.hexTag}</span>
      {r.score === null ? (
        <span className="px-2 py-1 text-cost">{t.lgSuitExcluded}</span>
      ) : (
        <>
          <span className="grid grid-cols-[auto_1fr]">
            <span className="border-r border-ink px-2 py-1"><b className="num">{num(lang, r.score)}</b> {t.points}</span>
            <span className="px-2 py-1 text-ink-2">{r.pct !== null && fill(t.hexBetterThan, { p: pct(lang, r.pct) })}</span>
          </span>
          {(r.strengths.length > 0 || r.weaknesses.length > 0) && (
            <span className="flex flex-col border-t border-ink py-0.5">
              {r.strengths.slice(0, 2).map((k) => row(k, '+'))}
              {r.weaknesses.slice(0, 2).map((k) => row(k, '−'))}
            </span>
          )}
        </>
      )}
    </span>
  )
}

/** Legend for hub potential: the ramp with its end scores, served hubs, what separates high from low, and the hex size. */
function SuitLegend({ suit, sites, lang, t }: { suit: Suitability; sites: Site[]; lang: Lang; t: Dict }) {
  const rc = suit.check, rad = suit.radius, [lo, hi] = suit.range
  const names = suit.served?.site_ids.map((id) => { const s = sites.find((x) => x.properties.id === id); return s ? siteName(lang, s.properties) : id }).join(', ')
  const anyFail = [...suit.results.values()].some((r) => r.cls < 0)
  const radius = rad.calibrated && rad.err !== null
    ? fill(t.lgSuitRadius, { r: num(lang, rad.r / 1000, 2), n: rad.n, err: num(lang, rad.err * 100, 1) })
    : fill(t.lgSuitRadiusDefault, { r: num(lang, rad.r / 1000, 1) })
  const across = rc ? num(lang, Math.round(rc.across_m / 10) * 10) : null
  return (
    <>
      <li className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Explain working={<>{t.lgSuitNote} {radius}</>}>{t.lgSuit}</Explain>
        <Ramp colors={SUIT_RAMP} continuous={SUIT_GRADIENT} low={t.lgSuitLow} high={t.lgSuitHigh}
          labels={lo !== null && hi !== null ? [`${num(lang, lo)} ${t.ptsUnit}`, '', '', '', `${num(lang, hi)} ${t.ptsUnit}`] : undefined} />
        {anyFail && <Key sym={<span className="block h-3 w-4 border border-ink-3 bg-ink-3/25" />}>{t.lgSuitExcluded}</Key>}
        {rc && (
          <Explain working={
            <span className="flex flex-col gap-1">
              <span className="font-semibold">{fill(t.lgHexSize, { res: rc.res, across: across!, area: num(lang, rc.area_m2 / 1e6, 2) })}</span>
              <span>{fill(rc.finer_too_fine ? t.explainHexFiner : t.explainHexFinerOk, { cells: num(lang, rc.census_cells, 1), finer: num(lang, rc.finer_census_cells, 1) })}</span>
              {rc.neighbour_step !== null && <span>{fill(t.explainHexSame, { step: num(lang, rc.neighbour_step, 1), width: num(lang, rc.class_width ?? 0, 1) })}</span>}
              {rc.coarser_mixed !== null && (
                <span>{fill(rc.coarser_blurs ? t.explainHexCoarserBlurs : t.explainHexCoarserOk, {
                  coarse: num(lang, rc.coarser_area_m2 / 1e6, 2), mixed: pct(lang, rc.coarser_mixed), spread: num(lang, rc.coarser_spread ?? 0, 1),
                })}</span>
              )}
            </span>
          }>
            {fill(t.lgHexShort, { across: across! })}
          </Explain>
        )}
      </li>
      {suit.served && <li className="text-ink-2">{fill(t.lgSuitServed, { k: suit.served.k, names: names! })}</li>}
      {suit.drivers.length > 0 && (
        <li className="text-ink-2">
          {t.lgSuitWhy}:{' '}
          {suit.drivers.map((d, i) => (
            <span key={d.key}>{i > 0 && ' · '}<span className="text-ink">{suit.served && d.key === 'demand_2km' ? t.hexUnserved : criterionLabel(lang, d.key)}</span> <span className="num">{d.diff > 0 ? '+' : '−'}{num(lang, Math.abs(d.diff))}</span></span>
          ))}{' '}{t.ptsUnit}
        </li>
      )}
    </>
  )
}

/** A colour ramp as five touching cells, or one continuous bar (a CSS background), with optional end words and labels. */
function Ramp({ colors, low, high, labels, continuous }: { colors: string[]; low?: string; high?: string; labels?: string[]; continuous?: string }) {
  return (
    <span className="flex items-start gap-1.5">
      {low && <span className="leading-[0.875rem] text-ink-2">{low}</span>}
      <span className="inline-grid grid-cols-5 gap-x-px">
        {continuous
          ? <span className="col-span-5 mt-0.5 h-2.5 w-[184px]" style={{ background: continuous }} />
          : colors.map((c) => <span key={c} className="mt-0.5 h-2.5 w-9" style={{ background: c }} />)}
        {labels?.map((l, i) => <span key={i} className={cn('num text-[0.6875rem] leading-tight text-ink-2', i === labels.length - 1 && 'text-right')}>{l}</span>)}
      </span>
      {high && <span className="leading-[0.875rem] text-ink-2">{high}</span>}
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

/** One legend key inline: its symbol drawn in the layer's own style, then a short label. */
function Key({ sym, children }: { sym: React.ReactNode; children: React.ReactNode }) {
  return <span className="flex items-center gap-1.5 leading-snug"><span className="grid min-w-6 place-items-center">{sym}</span><span>{children}</span></span>
}

function LineKey({ solid = false }: { solid?: boolean }) {
  return <span aria-hidden className={cn('inline-block h-0 w-6 border-t-2', solid ? 'border-ink' : 'border-dashed border-boundary')} />
}

/** Hover / tap box for an OSM truck restriction: what it is, what the feeder route makes of it, and the limits of the data
 *  (pipeline/trucks.py blocked(): hgv=no is a ban, maxheight < 3.5 m and maxweight < 7.5 t are limits; the dot is the
 *  middle of the road section). Positioned in the map field's own pixels, like NatureTip. */
function TruckTip({ p, x, y, width, lang, t }: { p: TruckRestrictionProps; x: number; y: number; width: number; lang: Lang; t: Dict }) {
  const left = x + 16 + 300 > width ? x - 16 - 300 : x + 16
  const v = p.value != null ? numUpTo(lang, p.value) : '–'
  const [head, means, tag] = {
    ban: [t.ttTruckBan, t.ttTruckBanMeans, 'hgv=no'],
    height: [fill(t.ttTruckHeight, { v }), t.ttTruckHeightMeans, 'maxheight'],
    weight: [fill(t.ttTruckWeight, { v }), t.ttTruckWeightMeans, 'maxweight'],
  }[p.kind]
  return (
    <div role="status" className="pointer-events-none absolute z-[4] flex w-max max-w-[300px] flex-col gap-1.5 border border-ink bg-paper px-2.5 py-2 text-[0.8125rem] leading-snug text-ink"
      style={{ left: Math.max(4, left), top: Math.max(4, y - 12) }}>
      <div className="flex flex-col">
        <b className="font-semibold">{head}</b>
        {p.name && <span>{p.name}</span>}
        <span className="text-cost">{means}</span>
        <span className="text-ink-2">{fill(t.ttTruckSrc, { tag })}</span>
      </div>
      <div className="flex flex-col border-t border-ink pt-1.5 text-ink-2">
        <b className="font-semibold text-ink">{t.ttTruckLimits}</b>
        <ul className="list-disc pl-4">
          <li>{t.ttTruckLimOsm}</li>
          <li>{t.ttTruckLimDot}</li>
          <li>{t.ttTruckLimMissing}</li>
        </ul>
      </div>
    </div>
  )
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
