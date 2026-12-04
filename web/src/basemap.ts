// The basemap redrawn as a plan sheet: OpenFreeMap's positron repainted in paper, ink and PlanZV colours.
// If the online style has not arrived within 4 s (projector laptop offline), a local style takes over:
// paper, water and simplified streets from context.geojson. Docs: docs/06_webapp.md (offline fallback).
import { useEffect, useState } from 'react'
import type { StyleSpecification } from 'maplibre-gl'
import type { FeatureCollection } from 'geojson'

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron'
const TIMEOUT_MS = 4000

const PAPER = '#fdfdfb', INK = '#1a1a1a'
// PlanZV colours at plan-sheet strength: Wohnbaufläche rose, Grünfläche green, Wasser blue.
export const PLAN = { residential: '#f4dedc', green: '#d9eacb', wood: '#cfe3be', water: '#cfe4f3', hatchGround: '#efeeea', hatchLine: '#aaa69d' }
const PAINT: Record<string, Record<string, unknown>> = {
  background: { 'background-color': PAPER },
  park: { 'fill-color': PLAN.green },
  landcover_wood: { 'fill-color': PLAN.wood },
  landuse_residential: { 'fill-color': PLAN.residential, 'fill-opacity': 0.9 },
  water: { 'fill-color': PLAN.water },
  waterway: { 'line-color': '#a8cbe2' },
  building: { 'fill-color': '#efeee9', 'fill-outline-color': '#cdc9c1' },
  highway_path: { 'line-color': '#e3e1db' },
  highway_minor: { 'line-color': '#d9d6cf' },
  highway_major_casing: { 'line-color': '#a29e95' },
  highway_major_subtle: { 'line-color': '#d9d6cf' },
  highway_motorway_casing: { 'line-color': '#8f8b82' },
  highway_motorway_bridge_casing: { 'line-color': '#8f8b82' },
  railway: { 'line-color': '#a9a59c' },
  railway_transit: { 'line-color': '#b9b5ac' },
  railway_service: { 'line-color': '#c4c0b8' },
  'highway-name-major': { 'text-color': '#55524c', 'text-halo-color': PAPER },
  'highway-name-minor': { 'text-color': '#6b6862', 'text-halo-color': PAPER },
  'highway-name-path': { 'text-color': '#8a877f', 'text-halo-color': PAPER },
  label_city: { 'text-color': INK, 'text-halo-color': PAPER },
  label_town: { 'text-color': INK, 'text-halo-color': PAPER },
  label_village: { 'text-color': INK, 'text-halo-color': PAPER },
  label_other: { 'text-color': '#3d3d3d', 'text-halo-color': PAPER },
  water_name_line_label: { 'text-color': '#3f6e93', 'text-halo-color': PAPER },
  water_name_point_label: { 'text-color': '#3f6e93', 'text-halo-color': PAPER },
}
// US highway shields have no data here and only log warnings.
const DROP = new Set(['highway-shield-non-us', 'highway-shield-us-interstate', 'road_shield_us'])

/** Gewerbe and rail land, hatched as on a land-use plan; sits right above the residential fill. */
export const HATCH_ID = 'plan-hatch'
const GEWERBE: StyleSpecification['layers'] = [
  {
    id: 'plan-gewerbe', type: 'fill', source: 'openmaptiles', 'source-layer': 'landuse',
    filter: ['match', ['get', 'class'], ['commercial', 'industrial', 'retail', 'railway'], true, false],
    paint: { 'fill-pattern': HATCH_ID },
  },
  {
    id: 'plan-gewerbe-line', type: 'line', source: 'openmaptiles', 'source-layer': 'landuse', minzoom: 13,
    filter: ['match', ['get', 'class'], ['commercial', 'industrial', 'retail', 'railway'], true, false],
    paint: { 'line-color': PLAN.hatchLine, 'line-width': 0.75 },
  },
]

export const patchPositron = (style: StyleSpecification): StyleSpecification => ({
  ...style,
  layers: style.layers
    .filter((l) => !DROP.has(l.id))
    .map((l) => (PAINT[l.id] && 'paint' in l ? ({ ...l, paint: { ...(l.paint ?? {}), ...PAINT[l.id] } } as typeof l) : l))
    .flatMap((l) => (l.id === 'landuse_residential' ? [l, ...GEWERBE] : [l])),
})

/** 8×8 diagonal hatch for MapLibre's fill-pattern, drawn in code so it ships without a sprite. */
export function hatchImage() {
  const size = 8, data = new Uint8Array(size * size * 4)
  const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  const [g, l] = [hex(PLAN.hatchGround), hex(PLAN.hatchLine)]
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const c = (x + y) % size === 0 ? l : g
    data.set([...c, 255], (y * size + x) * 4)
  }
  return { width: size, height: size, data }
}

/** First road layer: our fills go beneath it so streets stay readable over the demand hexes. */
export const ROADS_BELOW = 'tunnel_motorway_casing'

export function offlineStyle(context: FeatureCollection | null): StyleSpecification {
  const is = (name: string) => ['==', ['get', 'layer'], name] as ['==', ['get', string], string]
  return {
    version: 8,
    sources: { base: { type: 'geojson', data: context ?? { type: 'FeatureCollection', features: [] } } },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': PAPER } },
      { id: 'base-water-fill', type: 'fill', source: 'base', filter: ['all', is('water'), ['==', ['geometry-type'], 'Polygon']], paint: { 'fill-color': PLAN.water } },
      { id: 'base-water', type: 'line', source: 'base', filter: ['all', is('water'), ['==', ['geometry-type'], 'LineString']], paint: { 'line-color': '#a8cbe2', 'line-width': 5 } },
      { id: 'base-streets', type: 'line', source: 'base', filter: is('streets'), layout: { 'line-cap': 'round' }, paint: { 'line-color': '#a29e95', 'line-width': 1.5 } },
    ],
  }
}

/** The online plan style, or 'offline' after a timeout or a failed fetch. */
export function useBasemap() {
  const [style, setStyle] = useState<StyleSpecification | 'offline' | null>(null)
  useEffect(() => {
    let live = true // a cleanup abort (unmount, StrictMode) is not an offline signal
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS)
    fetch(STYLE_URL, { signal: ctl.signal })
      .then((r) => { if (!r.ok) throw new Error(`basemap style: HTTP ${r.status}`); return r.json() as Promise<StyleSpecification> })
      .then((s) => { if (live) setStyle(patchPositron(s)) })
      .catch((e: unknown) => { if (!live) return; console.warn('basemap unavailable, using the offline plan style', e); setStyle('offline') })
      .finally(() => clearTimeout(timer))
    return () => { live = false; clearTimeout(timer); ctl.abort() }
  }, [])
  return style
}
