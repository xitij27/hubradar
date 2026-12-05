import { useEffect, useMemo, useState } from 'react'
import { PROFILES } from '@/lib/scoring.js'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Header } from '@/components/Header'
import { Controls, Ranking } from '@/components/LeftPanel'
import { SiteMap, type MapLayers } from '@/components/SiteMap'
import { SiteEntry } from '@/components/SiteEntry'
import { CompareTray } from '@/components/CompareTray'
import { STRINGS, fill, type Lang } from '@/i18n'
import { cn } from '@/lib/utils'
import { usePlanData } from '@/data'
import { DEFAULT_SCENARIO, usePicks, usePlacedHubs, useSiteEconomics, useSuitability, type Dim, type Scenario, type Weights } from '@/plan'

const LANG_KEY = 'hh-lang'
const storedLang = (): Lang => (localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'de') // German unless English was chosen

export default function App() {
  const [lang, setLang] = useState<Lang>(storedLang)
  const t = STRINGS[lang]
  const { meta, layers: data, error } = usePlanData()

  const [weights, setWeights] = useState<Weights>({ ...PROFILES.bal })
  const [scenario, setScenario] = useState<Scenario>(DEFAULT_SCENARIO)
  const [picked, setSelected] = useState<string | null>(null)
  const [compare, setCompare] = useState<string[]>([])
  // The truck layers (the city's LKW-Routenplan, digitised) start on. Nature & forest
  // (pipeline/nature.py) starts off: the heat map already greys out what it excludes.
  const [mapLayers, setMapLayers] = useState<MapLayers>({ hexes: 'hex', nature: false, trucks: true })
  const [focus, setFocus] = useState<{ id: string; n: number } | null>(null)
  // New hubs set on the map ([lon, lat], in the order set): each counts as reaching its surroundings, so the heat map
  // shows where one more adds the most.
  const [placed, setPlaced] = useState<[number, number][]>([])

  const suit = useSuitability(data.demand, data.context, meta, weights, placed)
  // The ranking is the best hexes (plan.ts usePicks); placing a hub changes them, so pins of hexes that left the list drop.
  // Any other hex can be opened from the map and pinned: usePicks builds those too, so a pinned or open hex stays when
  // placing a hub or a new weighting moves it out of the list.
  const plan = usePicks(suit, data.context, scenario, t, picked ? [picked, ...compare] : compare)
  const pins = compare.filter((id) => plan.byId.has(id))
  const hubs = usePlacedHubs(placed, suit, scenario)
  // Nothing is open until the user picks a site; picking it again (or the entry's close button) closes it,
  // so the map can show the whole area without a tag drawn over it.
  const selected = picked
  const toggleSite = (id: string) => setSelected((s) => (s === id ? null : id))
  const site = selected ? plan.byId.get(selected) : undefined
  const detail = useSiteEconomics(site, scenario)

  useEffect(() => {
    localStorage.setItem(LANG_KEY, lang)
    document.documentElement.lang = lang
    document.title = `${t.appName} · ${t.subtitle}`
  }, [lang, t])

  const weightingLabel = useMemo(() => {
    const sum = Object.values(weights).reduce((a, b) => a + b, 0) || 1
    return (['demand', 'feeder', 'cost', 'city'] as Dim[]).map((d) => Math.round((weights[d] / sum) * 100)).join('/')
  }, [weights])

  const moveWeight = (d: Dim, v: number) => { setWeights((w) => ({ ...w, [d]: v })) }
  // the #1 area, worked through in the "How scores work" panel
  const top = plan.sites[0], topResult = top ? plan.resultById.get(top.properties.id) : undefined
  const example = top && topResult ? { name: top.properties.name, result: topResult } : null
  const togglePin = (id: string) => setCompare((c) => { c = c.filter((x) => plan.byId.has(x)); return c.includes(id) ? c.filter((x) => x !== id) : c.length < 4 ? [...c, id] : c })

  return (
    <TooltipProvider>
      <div className="sheet">
        <Header lang={lang} t={t} meta={meta} onLang={setLang} weights={weights} radius={suit?.radius.r ?? null} example={example} results={suit?.results ?? null} />
        {error ? (
          <p role="alert" className="m-6 max-w-[70ch] border border-cost px-4 py-3 text-cost">{fill(t.loadError, { detail: error })}</p>
        ) : !meta ? (
          <p role="status" className="m-6 text-ink-2">{t.loading}</p>
        ) : (
          // Desktop: controls over the ranking | map | entry. Phone: map, ranking, entry, controls.
          // The entry column exists only while a site is open; otherwise the map takes its width.
          <main className={cn('grid min-h-0 flex-1 grid-cols-1 lg:grid-rows-[auto_minmax(0,1fr)]', site ? 'lg:grid-cols-[380px_minmax(0,1fr)_400px]' : 'lg:grid-cols-[380px_minmax(0,1fr)]')}>
            <div className="order-4 border-t border-ink lg:order-none lg:col-start-1 lg:row-start-1 lg:border-t-0 lg:border-r">
              <Controls
                lang={lang} t={t}
                weights={weights} onWeight={moveWeight} onResetWeights={() => setWeights({ ...PROFILES.bal })}
                scenario={scenario} onScenario={setScenario}
                results={plan.results} scored={plan.scored} byId={plan.byId} econ={plan.econ}
                selected={selected} onSelect={setSelected} onToggle={toggleSite} compare={pins}
              />
            </div>
            <div className="order-2 min-h-0 overflow-y-auto border-t border-ink lg:order-none lg:col-start-1 lg:row-start-2 lg:border-t-0 lg:border-r">
              <Ranking
                lang={lang} t={t}
                weights={weights} onWeight={moveWeight} onResetWeights={() => setWeights({ ...PROFILES.bal })}
                scenario={scenario} onScenario={setScenario}
                results={plan.results} scored={plan.scored} byId={plan.byId} econ={plan.econ}
                selected={selected} onSelect={setSelected} onToggle={toggleSite} compare={pins}
              onPlace={(ll) => setPlaced((p) => [...p, ll])} bestLeft={plan.bestLeft} />
            </div>
            <div className="order-1 flex min-h-0 flex-col lg:order-none lg:col-start-2 lg:row-span-2 lg:row-start-1">
              <SiteMap
                lang={lang} t={t} meta={meta} sites={plan.sites} data={data} suit={suit}
                results={plan.resultById} econ={plan.econ} weightingLabel={weightingLabel}
                selected={selected} onSelect={setSelected}
                layers={mapLayers} onLayers={setMapLayers} focus={focus} trayOpen={pins.length >= 2}
                hubs={hubs} onPlace={(ll) => setPlaced((p) => [...p, ll])}
                onRemoveHub={(i) => setPlaced((p) => p.filter((_, j) => j !== i))} onClearHubs={() => setPlaced([])}
              />
              <CompareTray
                lang={lang} t={t} ids={pins} byId={plan.byId} results={plan.resultById} econ={plan.econ}
                selected={selected} onSelect={setSelected} onRemove={togglePin} onClear={() => setCompare([])}
              />
            </div>
            {site && (
            <div className="order-3 flex min-h-0 flex-col border-t border-ink lg:order-none lg:col-start-3 lg:row-span-2 lg:row-start-1 lg:border-t-0">
              <SiteEntry
                lang={lang} t={t} site={site} result={selected ? plan.resultById.get(selected) : undefined} detail={detail}
                scored={plan.scored} scenario={scenario}
                pinned={!!selected && pins.includes(selected)} compareFull={pins.length >= 4}
                onPin={() => selected && togglePin(selected)}
                onClose={() => setSelected(null)}
                onZoom={() => selected && setFocus({ id: selected, n: Date.now() })}
              />
            </div>
            )}
          </main>
        )}
      </div>
    </TooltipProvider>
  )
}
