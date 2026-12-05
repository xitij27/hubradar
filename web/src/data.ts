// Loads the contract files from public/data (docs/02_data_contract.md). Sites and meta are required;
// the map layers are optional, so a missing layer file only logs.
import { useEffect, useState } from 'react'
import type { Feature, FeatureCollection, LineString, Point } from 'geojson'

export type KoKey = 'space' | 'feeder' | 'building' | 'power' | 'reach' | 'allowed'
export type SiteProps = {
  id: string
  name: string
  type: 'lot' | 'building' | 'garage' | 'station' | 'ring' | 'other'
  status: 'known' | 'planned' | 'blocked' | 'idea' | 'osm'
  area_m2: number | null
  owner: string | null
  source: string
  note_en: string
  note_de: string
  coord_verified: boolean
  mock: boolean
  ko: Record<KoKey, boolean | null>
  m: Record<string, number | null>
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
/** context.geojson `protected` area classified by pipeline/nature.py from OSM; the mock rectangle has no `protect` */
export type Protect = 'nsg' | 'natura2000' | 'lsg'
export type ProtectedProps = { layer: 'protected'; id?: string; name: string | null; protect?: Protect }
/** context.geojson `forest`: Stadt Hamm, "Wald der Stadt Hamm" (open data): city-owned and planned forest parcels */
export type ForestProps = {
  layer: 'forest'; id: string; name: string | null; wald_nr: string | null; schutz: string | null; leitziel: string | null; area_m2: number | null
}
/** context.geojson `truck_restriction`: an OSM road section a 7.5 t feeder may not use (pipeline/trucks.py blocked()) */
export type TruckRestrictionProps = { layer: 'truck_restriction'; name?: string | null; kind: 'ban' | 'height' | 'weight'; value?: number | null }
/** context.geojson `depot` / `multihub` / `logistics`: a logistics site from data/raw/points.csv (pipeline/points.py).
 *  A depot or MultiHub without `category` is a mock position (make_mock.py, while points.csv has none for its layer). */
export type LogisticsCategory = 'parcel_depot' | 'intermodal_terminal' | 'port' | 'distribution_centre' | 'warehouse' | 'logistics_park'
export type LogisticsProps = {
  layer: 'depot' | 'multihub' | 'logistics'; name: string; id?: string; category?: LogisticsCategory | null; status?: 'operating' | 'planned' | null
  operator?: string | null; osm?: string | null; source?: string | null; note_en?: string | null; note_de?: string | null; coord_verified?: boolean
}
export type Meta ={ generated_at: string; mock: boolean; sources: string[] }
export type NetworkEntry = { k: number; site_ids: string[]; covered_pd: number; share: number }
export type Tour = {
  site_id: string
  synthetic: boolean
  stops: [number, number][]
  bike: { km: number; min: number; geometry: [number, number][] }
  van: { km: number; min: number; geometry: [number, number][] }
}
export type Layers = {
  demand: FeatureCollection | null
  catchments: FeatureCollection | null
  context: FeatureCollection | null
  network: NetworkEntry[] | null
  tour: Tour | null
}

const get = async <T,>(file: string): Promise<T> => {
  const r = await fetch(`${import.meta.env.BASE_URL}data/${file}`)
  if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`)
  return r.json() as Promise<T>
}
const optional = <T,>(file: string) => get<T>(file).catch((e: unknown) => { console.warn(e); return null })

export function usePlanData() {
  const [meta, setMeta] = useState<Meta | null>(null)
  const [sites, setSites] = useState<Site[] | null>(null)
  const [layers, setLayers] = useState<Layers>({ demand: null, catchments: null, context: null, network: null, tour: null })
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([get<Meta>('meta.json'), get<FeatureCollection<Point, SiteProps>>('sites.geojson')])
      .then(([m, s]) => { setMeta(m); setSites(s.features) })
      .catch((e: unknown) => { console.error(e); setError(e instanceof Error ? e.message : String(e)) })
    Promise.all([
      optional<FeatureCollection>('demand.geojson'),
      optional<FeatureCollection>('catchments.geojson'),
      optional<FeatureCollection>('context.geojson'),
      optional<NetworkEntry[]>('network.json'),
      optional<Tour>('tour.json'),
    ]).then(([demand, catchments, context, network, tour]) => setLayers({ demand, catchments, context, network, tour }))
  }, [])

  return { meta, sites, layers, error }
}

export const lineFeature = (coords: [number, number][], properties: Record<string, unknown> = {}): Feature<LineString> =>
  ({ type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties })
