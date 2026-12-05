import { useEffect, useMemo, useState } from 'react'
import { PROFILES } from '@/lib/scoring.js'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Header } from '@/components/Header'
import { Controls, Ranking } from '@/components/LeftPanel'
import { SiteMap, type MapLayers } from '@/components/SiteMap'
import { SiteEntry, SiteRail } from '@/components/SiteEntry'
import { CompareTray } from '@/components/CompareTray'
import { STRINGS, fill, type Lang } from '@/i18n'
import { cn } from '@/lib/utils'
import { usePlanData } from '@/data'
import { DEFAULT_SCENARIO, usePicks, usePlacedHubs, useSiteEconomics, useSuitability, type Dim, type ProfileId, type Scenario, type Weights } from '@/plan'

const LANG_KEY = 'hh-lang'
const storedLang = (): Lang => (localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'de') // German unless English was chosen

export default function App() {
  const [lang, setLang] = useState<Lang>(storedLang)
  const t = STRINGS[lang]
  const { meta, layers: data, error } = usePlanData()

  const [profile, setProfile] = useState<ProfileId>('bal')
  const [weights, setWeights] = useState<Weights>({ ...PROFILES.bal })
  const [scenario, setScenario] = useState<Scenario>(DEFAULT_SCENARIO)
  const [picked, setSelected] = useState<string | null>(null)
  const [compare, setCompare] = useState<string[]>([])
  // The truck layers (the city's LKW-Routenplan, digitised) start on. Nature & forest
  // (pipeline/nature.py) starts off, like traffic: the heat map already greys out what it excludes.
  const [mapLayers, setMapLayers] = useState<MapLayers>({ hexes: 'hex', nature: false, trucks: true, traffic: false })
  const [focus, setFocus] = useState<{ id: string; n: number } | null>(null)
  // New hubs set on the map ([lon, lat], in the order set): each counts as reaching its surroundings, so the heat map
  // shows where one more adds the most.
  const [placed, setPlaced] = useState<[number, number][]>([])

  const suit = useSuitability(data.demand, data.context, meta, weights, placed)
  // The ranking is the best hexes (plan.ts usePicks). Any other hex can be opened from the map and pinned: usePicks builds
  // those too, so a pinned or open hex stays when placing a hub or a new weighting moves it out of the list.
  const plan = usePicks(suit, data.context, scenario, t, picked ? [picked, ...compare] : compare)
  const pins = compare.filter((id) => plan.byId.has(id))
  const hubs = usePlacedHubs(placed, suit, scenario)
  // Nothing is open until the user picks a site or a hex; picking it again (or the entry's close button) closes it,
  // so the map can show the whole area without a tag drawn over it.
  const selected = picked
  const toggleSite = (id: string) => setSelected((s) => (s === id ? null : id))
  // The entry can fold to a narrow rail (desktop) so the map gets its width back; picking another site opens it again.
  const [foldedFor, setFoldedFor] = useState<string | null>(null)
  const folded = !!selected && foldedFor === selected
  const site = selected ? plan.byId.get(selected) : undefined
  const detail = useSiteEconomics(site, scenario)

  useEffect(() => {
    localStorage.setItem(LANG_KEY, lang)
    document.documentElement.lang = lang
    document.title = `${t.appName} · ${t.subtitle}`
  }, [lang, t])

  const weightingLabel = useMemo(() => {
    if (profile !== 'custom') return t[`profile_${profile}`]
    const sum = Object.values(weights).reduce((a, b) => a + b, 0) || 1
    return `${t.profile_custom} ${(['demand', 'feeder', 'cost', 'city'] as Dim[]).map((d) => Math.round((weights[d] / sum) * 100)).join('/')}`
  }, [profile, weights, t])

  const chooseProfile = (p: Exclude<ProfileId, 'custom'>) => { setProfile(p); setWeights({ ...PROFILES[p] }) }
  const moveWeight = (d: Dim, v: number) => { setProfile('custom'); setWeights((w) => ({ ...w, [d]: v })) }
  const togglePin = (id: string) => setCompare((c) => { c = c.filter((x) => plan.byId.has(x)); return c.includes(id) ? c.filter((x) => x !== id) : c.length < 4 ? [...c, id] : c })

  return (
    <TooltipProvider>
      <div className="app">
        <Header lang={lang} t={t} meta={meta} onLang={setLang} />
        {error ? (
          <p role="alert" className="m-6 max-w-[70ch] rounded-sm border border-cost bg-cost/5 px-4 py-3 text-body text-cost">{fill(t.loadError, { detail: error })}</p>
        ) : !meta ? (
          <p role="status" className="m-6 text-body text-ink-2">{t.loading}</p>
        ) : (
          // Desktop: controls over the ranking | map | entry. Phone: map, ranking, entry, controls.
          // The entry column exists only while a site is open; otherwise the map takes its width.
          <main className={cn('grid min-h-0 flex-1 grid-cols-1 lg:grid-rows-[auto_minmax(0,1fr)]',
            site ? (folded ? 'lg:grid-cols-[384px_minmax(0,1fr)_48px]' : 'lg:grid-cols-[384px_minmax(0,1fr)_400px]') : 'lg:grid-cols-[384px_minmax(0,1fr)]')}>
            {/* settings sit on the panel surface, results on paper */}
            <div className="order-4 border-t border-line bg-panel lg:order-none lg:col-start-1 lg:row-start-1 lg:max-h-[64vh] lg:overflow-y-auto lg:border-t-0 lg:border-r">
              <Controls
                lang={lang} t={t}
                profile={profile} weights={weights} onProfile={chooseProfile} onWeight={moveWeight}
                scenario={scenario} onScenario={setScenario}
                results={plan.results} scored={plan.scored} byId={plan.byId} robust={plan.robust}
                selected={selected} onSelect={setSelected} onToggle={toggleSite} compare={pins}
                weightingLabel={weightingLabel}
              />
            </div>
            <div className="order-2 min-h-0 overflow-y-auto border-t border-line bg-paper lg:order-none lg:col-start-1 lg:row-start-2 lg:border-t-0 lg:border-r">
              <Ranking
                lang={lang} t={t}
                profile={profile} weights={weights} onProfile={chooseProfile} onWeight={moveWeight}
                scenario={scenario} onScenario={setScenario}
                results={plan.results} scored={plan.scored} byId={plan.byId} robust={plan.robust}
                selected={selected} onSelect={setSelected} onToggle={toggleSite} compare={pins}
                weightingLabel={weightingLabel}
              />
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
                lang={lang} t={t} ids={pins} byId={plan.byId} results={plan.resultById} econ={plan.econ} robust={plan.robust}
                selected={selected} onSelect={setSelected} onRemove={togglePin} onClear={() => setCompare([])}
              />
            </div>
            {site && folded && selected && plan.resultById.get(selected) && (
            <div className="hidden min-h-0 lg:col-start-3 lg:row-span-2 lg:row-start-1 lg:flex">
              <SiteRail lang={lang} t={t} site={site} result={plan.resultById.get(selected)!} onExpand={() => setFoldedFor(null)} />
            </div>
            )}
            {site && (
            <div className={cn('order-3 flex min-h-0 flex-col border-t border-line lg:order-none lg:col-start-3 lg:row-span-2 lg:row-start-1 lg:border-t-0', folded && 'lg:hidden')}>
              <SiteEntry
                lang={lang} t={t} site={site} result={selected ? plan.resultById.get(selected) : undefined} detail={detail}
                scored={plan.scored} robust={plan.robust} scenario={scenario}
                pinned={!!selected && pins.includes(selected)} compareFull={pins.length >= 4}
                onPin={() => selected && togglePin(selected)}
                onClose={() => setSelected(null)}
                onCollapse={() => setFoldedFor(selected)}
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
