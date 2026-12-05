// Loads the contract files from public/data (docs/02_data_contract.md, v1.8). meta.json is required; the map layers are
// optional, so a missing layer file only logs.
import { useEffect, useState } from 'react'
import type { Feature, FeatureCollection, LineString, Point } from 'geojson'

export type KoKey = 'space' | 'feeder' | 'building' | 'power' | 'reach' | 'allowed'
/** context.geojson `plot`: a car park ≥ 600 m², a parking garage or a brownfield lot ≥ 600 m² (pipeline/05_export.py) */
export type PlotLand = 'car_park' | 'parking_garage' | 'brownfield'
/** context.geojson `plot` feature properties */
export type PlotProps = { layer: 'plot'; id: string; land: PlotLand; name: string | null; area_m2: number; access: string | null }
/** A plot near a ranked hex (lib/suitability.js plotsNear); dist in metres from the hex centre */
export type PlotNear = { id: string; land: PlotLand; name: string | null; area_m2: number; access: string | null; dist: number }
/** A ranked hub location: since contract v1.8 one of the best hexes (plan.ts usePicks), in the shape the ranking, entry
 *  and compare tray read. Plot fields (area, owner, notes) are unknown for a hex and stay empty. */
export type SiteProps = {
  id: string
  name: string
  type: 'hex'
  status: 'known' | 'planned' | 'blocked' | 'idea' | 'osm'
  area_m2: number | null
  owner: string | null
  source: string
  note_en: string
  note_de: string
  coord_verified: boolean
  ko: Record<KoKey, boolean | null>
  m: Record<string, number | null>
  /** plots within PLOT_RADIUS_M, nearest first */
  plots: PlotNear[]
}
export type Site = Feature<Point, SiteProps>
/** context.geojson `traffic` section (Stadt Hamm, Verkehrsbericht 2018; docs/02_data_contract.md) */
export type TrafficProps = {
  layer: 'traffic'; id: string; name: string; tier?: 'centre' | 'corridor'
  kfz: number; lkw: number | null; through: number | null; kfz_2030: number | null; lkw_2030: number | null
  page: number | null; page_through: number | null; page_2030: number | null; verified: boolean
}
/** context.geojson `bottleneck` point named in the same report */
export type BottleneckProps = {
  layer: 'bottleneck'; id: string; name: string; issue: 'capacity' | 'crossing' | 'bridge'
  note_en: string | null; note_de: string | null; quote: string | null; page: number | null; verified: boolean
}
/** context.geojson `protected` area classified by pipeline/nature.py from OSM */
export type Protect = 'nsg' | 'natura2000' | 'lsg'
export type ProtectedProps = { layer: 'protected'; id: string; name: string | null; protect: Protect }
/** context.geojson `forest`: Stadt Hamm, "Wald der Stadt Hamm" (open data): city-owned and planned forest parcels */
export type ForestProps = {
  layer: 'forest'; id: string; name: string | null; wald_nr: string | null; schutz: string | null; leitziel: string | null; area_m2: number | null
}
/** context.geojson `truck_restriction`: an OSM road section a 7.5 t feeder may not use (pipeline/trucks.py blocked()) */
export type TruckRestrictionProps = { layer: 'truck_restriction'; name?: string | null; kind: 'ban' | 'height' | 'weight'; value?: number | null }
/** context.geojson `truck_sign`: a sign printed on the city's LKW-Routenplan 06/2013 (pipeline/trucks.py plan_signs()); value in m or t */
export type TruckSignProps = { layer: 'truck_sign'; kind: 'ban' | 'height' | 'weight'; value: number | null }
/** context.geojson `depot` / `multihub` / `logistics`: a logistics site from data/raw/points.csv (pipeline/points.py).
 */
export type LogisticsCategory = 'parcel_depot' | 'intermodal_terminal' | 'port' | 'distribution_centre' | 'warehouse' | 'logistics_park'
export type LogisticsProps = {
  layer: 'depot' | 'multihub' | 'logistics'; name: string; id?: string; category?: LogisticsCategory | null; status?: 'operating' | 'planned' | null
  operator?: string | null; osm?: string | null; source?: string | null; note_en?: string | null; note_de?: string | null; coord_verified?: boolean
}
/** reach_sample: 2 km bike-network demand at sample hexes (pipeline/03_access.py), for the reach-radius fit */
export type Meta = { generated_at: string; sources: string[]; reach_sample: { coordinates: [number, number]; demand_2km: number }[] }
export type Layers = {
  demand: FeatureCollection | null
  context: FeatureCollection | null
}

const get = async <T,>(file: string): Promise<T> => {
  const r = await fetch(`${import.meta.env.BASE_URL}data/${file}`)
  if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`)
  return r.json() as Promise<T>
}
const optional = <T,>(file: string) => get<T>(file).catch((e: unknown) => { console.warn(e); return null })

export function usePlanData() {
  const [meta, setMeta] = useState<Meta | null>(null)
  const [layers, setLayers] = useState<Layers>({ demand: null, context: null })
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    get<Meta>('meta.json')
      .then(setMeta)
      .catch((e: unknown) => { console.error(e); setError(e instanceof Error ? e.message : String(e)) })
    Promise.all([
      optional<FeatureCollection>('demand.geojson'),
      optional<FeatureCollection>('context.geojson'),
    ]).then(([demand, context]) => setLayers({ demand, context }))
  }, [])

  return { meta, layers, error }
}

export const lineFeature = (coords: [number, number][], properties: Record<string, unknown> = {}): Feature<LineString> =>
  ({ type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties })
