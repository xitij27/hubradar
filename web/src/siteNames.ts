// German display names for the starter candidates. sites.geojson carries one `name` (English qualifiers from
// data/raw/candidates.csv); the UI opens in German, so these ids read in German there. Unknown ids keep `name`.
// shortcut: keyed by id in the UI; upgrade by adding name_de/name_en to the data contract (AGENTS.md rule 1).
import type { Lang } from '@/i18n'
import type { SiteProps } from '@/data'

const DE: Record<string, string> = {
  wilhelm_viktoria: 'Wilhelmstraße / Viktoriastraße (Leerstand)',
  oststrasse65: 'Oststraße 65 (Ladenlokal)',
  santa_monica_tg: 'Tiefgarage Santa-Monica-Platz (geplant)',
  koenigstrasse_ph: 'Parkhaus Königstraße (geplant)',
  gustav_heinemann_ph: 'Parkhaus Gustav-Heinemann-Straße (geplant)',
  hbf_mobility_station: 'Mobilstation Hauptbahnhof (geplant)',
  ring_strip: 'Parkstreifen am Innenring (Dortmunder Modell)',
  osm_parking_1: 'Parkplatz (OSM-Fund, Testdaten)',
  osm_brownfield_1: 'Brachfläche (OSM-Fund, Testdaten)',
}

export const siteName = (lang: Lang, p: Pick<SiteProps, 'id' | 'name'>) => (lang === 'de' ? DE[p.id] ?? p.name : p.name)
