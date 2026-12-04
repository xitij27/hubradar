// Nature & forest: protected areas (OpenStreetMap, classified by pipeline/nature.py) and the city's own forest (Stadt
// Hamm open data, "Wald der Stadt Hamm"). Nature reserves, Natura 2000 sites and the city's forest are knock-outs for a
// hub (lib/nature.js); a landscape protection area is drawn lighter, as something to check. All in the plan's context
// green (DESIGN.md, Route Green): reserves as a dashed boundary over a light fill (as protected land was drawn before),
// landscape protection as a dotted boundary without fill, the city's forest as a solid edge over a stronger fill.
import { Layer, Source } from 'react-map-gl/maplibre'
import type { ExpressionSpecification } from 'maplibre-gl'
import type { FeatureCollection } from 'geojson'
import { STRICT } from '@/lib/nature.js'
import { fill, type Dict, type Lang } from '@/i18n'
import { num } from '@/format'
import type { ForestProps, ProtectedProps } from '@/data'

const GREEN = '#2f7d3a'
export const NATURE_HIT = 'nature-hit'
export type NatureHit = ProtectedProps | ForestProps

const isForest: ExpressionSpecification = ['==', ['get', 'layer'], 'forest']
const isClassified: ExpressionSpecification = ['all', ['==', ['get', 'layer'], 'protected'], ['has', 'protect']]
const isReserve = ['all', isClassified, ['any', ...STRICT.map((c: string) => ['==', ['get', 'protect'], c])]] as unknown as ExpressionSpecification
const isLandscape: ExpressionSpecification = ['all', isClassified, ['==', ['get', 'protect'], 'lsg']]
const isNature: ExpressionSpecification = ['any', isForest, isClassified]

/** One <Source> with its <Layer>s as direct children (react-map-gl passes `source` only to direct children). Always
 *  mounted once the data has the layer; the toggle switches `visibility`, so the stack order stays fixed (below the
 *  city context, traffic and truck routes; above the hexes, which sit below the roads). */
export function NatureLayers({ data, visible }: { data: FeatureCollection; visible: boolean }) {
  const visibility = visible ? 'visible' : 'none'
  return (
    <Source id="nature" type="geojson" data={data}>
      <Layer id="nature-lsg-line" type="line" filter={isLandscape} layout={{ visibility }}
        paint={{ 'line-color': GREEN, 'line-width': 1.25, 'line-opacity': 0.85, 'line-dasharray': [1, 2] }} />
      <Layer id="nature-reserve-fill" type="fill" filter={isReserve} layout={{ visibility }} paint={{ 'fill-color': GREEN, 'fill-opacity': 0.12 }} />
      <Layer id="nature-reserve-line" type="line" filter={isReserve} layout={{ visibility }}
        paint={{ 'line-color': GREEN, 'line-width': 1.5, 'line-dasharray': [3, 2] }} />
      <Layer id="nature-forest-fill" type="fill" filter={isForest} layout={{ visibility }} paint={{ 'fill-color': GREEN, 'fill-opacity': 0.28 }} />
      <Layer id="nature-forest-line" type="line" filter={isForest} layout={{ visibility }} paint={{ 'line-color': GREEN, 'line-width': 1 }} />
      <Layer id={NATURE_HIT} type="fill" filter={isNature} layout={{ visibility }} paint={{ 'fill-color': GREEN, 'fill-opacity': 0.001 }} />
    </Source>
  )
}

/** Hover / tap box: every nature area under the pointer (city forest first, then the strictest protection), each with
 *  its name, what it means for a hub, and its source. Positioned in the map field's own pixels. */
export function NatureTip({ hits, x, y, width, lang, t }: { hits: NatureHit[]; x: number; y: number; width: number; lang: Lang; t: Dict }) {
  const left = x + 16 + 300 > width ? x - 16 - 300 : x + 16
  return (
    <div role="status" className="pointer-events-none absolute z-[4] flex w-max max-w-[300px] flex-col gap-2 border border-ink bg-paper px-2.5 py-2 text-[0.8125rem] leading-snug text-ink"
      style={{ left: Math.max(4, left), top: Math.max(4, y - 12) }}>
      {hits.slice(0, 3).map((p, i) => p.layer === 'forest' ? (
        <span key={p.id ?? i} className="flex flex-col">
          <b className="font-semibold">{t.forestHead}</b>
          {(p.wald_nr || p.name) && <span>{[p.wald_nr && fill(t.ttForestNr, { nr: p.wald_nr }), p.name].filter(Boolean).join(' · ')}</span>}
          {p.area_m2 != null && <span className="num">{fill(t.ttArea, { ha: num(lang, p.area_m2 / 1e4, 1) })}</span>}
          {p.schutz && <span>{fill(t.ttForestProtect, { s: p.schutz })}</span>}
          {p.leitziel && <span>{fill(t.ttForestGoal, { g: p.leitziel })}</span>}
          <span className="text-cost">{t.ttNatureKo}</span>
          <span className="text-ink-2">{t.ttSrcCity}</span>
        </span>
      ) : (
        <span key={p.id ?? i} className="flex flex-col">
          {p.protect && <b className="font-semibold">{t[`protect_${p.protect}`]}</b>}
          {p.name && <span>{p.name}</span>}
          <span className={p.protect === 'lsg' ? 'text-ink-2' : 'text-cost'}>{p.protect === 'lsg' ? t.ttNatureCheck : t.ttNatureKo}</span>
          <span className="text-ink-2">{t.ttSrcOsm}</span>
        </span>
      ))}
    </div>
  )
}
