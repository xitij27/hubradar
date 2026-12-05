// "Data sources": each source and what it gives the map, the score and the site card, beside "How scores work".
// Provenance: docs/05_pipeline.md, docs/02_data_contract.md, docs/04_economics.md. Figures come from meta.json's
// calibration, lib/model.js and lib/suitability.js, so the list follows the data and the model.
import { Database } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { DEFAULTS, EVIDENCE, PARTICIPATION } from '@/lib/model.js'
import { MAJOR_ROAD_KFZ } from '@/lib/suitability.js'
import { hexCriterionLabel } from '@/criteria'
import { fill, type Dict, type Lang } from '@/i18n'
import { num } from '@/format'
import type { Meta } from '@/data'

/** What an item feeds: a criterion key of lib/scoring.js, 'ko' (excludes hexes) or 'map' (shown, not scored). */
type Item = [keyof Dict, string[]]
type Source = [keyof Dict, Item[]]

const SCORE: Source[] = [
  ['dsN_zensus', [['ds_zensus_people', ['demand_2km', 'stem_km']], ['ds_zensus_near', ['neighbours_50m']]]],
  ['dsN_osm', [
    ['ds_osm_biz', ['demand_2km', 'stem_km']], ['ds_osm_ped', ['pressure']], ['ds_osm_bike', ['bike_route_m']],
    ['ds_osm_exit', ['feeder_min']], ['ds_osm_plot', ['ko']], ['ds_osm_nature', ['ko']], ['ds_osm_truck', ['map']],
    ['ds_osm_sites', ['map']],
  ]],
  ['dsN_icem', [['ds_icem_parcels', ['demand_2km']]]],
  ['dsN_bpex', [['ds_bpex', ['demand_2km']]]],
  ['dsN_ke', [['ds_ke', ['demand_2km']]]],
  ['dsN_truck', [['ds_truck_route', ['truck_route_m']], ['ds_truck_sign', ['map']]]],
  ['dsN_traffic', [['ds_traffic_kfz', ['pressure']], ['ds_traffic_bn', ['map']]]],
  ['dsN_forest', [['ds_forest', ['ko']]]],
  ['dsN_rent', [['ds_rent', ['rent_m2']]]],
]
const COST: Source[] = [
  ['dsN_iml', [['ds_iml_rate', []], ['ds_iml_days', []], ['ds_iml_site', []], ['ds_iml_co2', []]]],
  ['dsN_ihk', [['ds_ihk_share', []], ['ds_ihk_mgmt', []], ['ds_ihk_h', []]]],
  ['dsN_icem', [['ds_icem_bike', []], ['ds_icem_dpd', []]]],
  ['dsN_own', [['ds_own_staff', []], ['ds_own_van', []]]],
]

export function DataSources({ lang, t, meta }: { lang: Lang; t: Dict; meta: Meta }) {
  const cal = meta.calibration, pct = (v: number) => num(lang, v * 100)
  const b = EVIDENCE.bench
  const vars = {
    d: num(lang, cal.parcels_per_day_2018), g: num(lang, cal.growth, 2),
    b2c: pct(cal.split.b2c), b2b: pct(cal.split.b2b), c2c: pct(cal.split.c2c), yr: num(lang, Math.round(MAJOR_ROAD_KFZ * 365)),
    pb: b.pb, pv: b.pv, s: pct(b.s), M: num(lang, b.M), days: DEFAULTS.days, fit: DEFAULTS.fit, rent: DEFAULTS.rent,
    co2p: DEFAULTS.co2p, co2b: DEFAULTS.co2b, H: DEFAULTS.H, B: num(lang, DEFAULTS.B), c: pct(PARTICIPATION.dpd),
    L: num(lang, DEFAULTS.L), V: DEFAULTS.V,
  }
  const tag = (use: string) =>
    use === 'ko' || use === 'map'
      ? <span key={use} className="border border-ink-3 px-1 text-ink-2">{use === 'ko' ? t.dsKo : t.dsMap}</span>
      : <span key={use} className="border border-ink px-1">{hexCriterionLabel(lang, t, use)}</span>
  const table = (head: string, rows: Source[]) => (
    <>
      <h3 className="caps mt-4 mb-1">{head}</h3>
      <table className="w-full border-collapse text-[0.8125rem]">
        <thead>
          <tr className="border-b border-ink text-left">
            <th className="w-[34%] py-1 pr-3 font-semibold">{t.dsColSrc}</th>
            <th className="py-1 font-semibold">{t.dsColGives}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, items]) => (
            <tr key={name} className="border-b border-ink-3/50 align-top">
              <td className="py-1.5 pr-3 font-semibold">{t[name]}</td>
              <td className="py-1.5">
                <ul className="space-y-1">
                  {items.map(([text, uses]) => (
                    <li key={text} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="text-ink-2">{fill(t[text], vars)}</span>
                      {uses.length > 0 && <span className="flex flex-wrap gap-1 text-[0.75rem]">{uses.map(tag)}</span>}
                    </li>
                  ))}
                </ul>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm"><Database aria-hidden />{t.dsButton}</Button>
      </DialogTrigger>
      <DialogContent closeLabel={t.fxClose} aria-describedby={undefined} className="max-w-[940px] text-sm">
        <DialogTitle>{t.dsTitle}</DialogTitle>
        <p className="mt-2">{t.dsIntro}</p>
        {table(t.dsScore, SCORE)}
        {table(t.dsCost, COST)}
      </DialogContent>
    </Dialog>
  )
}
