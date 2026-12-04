// Nature layer helpers: protected areas (OpenStreetMap, classified by pipeline/nature.py) and the city's own forest
// (Stadt Hamm open data, "Wald der Stadt Hamm"). Plain JS so node --test can check them, like traffic.js.
// Spec: docs/03_scoring.md (knock-out `allowed`, heat map), docs/02_data_contract.md (context layers `protected`, `forest`).

/** Classes that knock a hub out: Naturschutzgebiet (§ 23 Abs. 2 BNatSchG) and, by our decision, Natura 2000
 *  (§ 34 BNatSchG: a project needs an assessment and is inadmissible if it can significantly impair the site).
 *  A Landschaftsschutzgebiet (lsg, § 26 Abs. 2 BNatSchG) is drawn but is no knock-out: its rules must be checked. */
export const STRICT = ['nsg', 'natura2000']

/** Which hovered feature the tip names first: the city's parcel, then the strictest protection. */
const RANK = { forest: 0, nsg: 1, natura2000: 2, lsg: 3 }

/** True if a context feature's area is no place for a hub (`allowed` fails): a nature reserve or Natura 2000 site,
 *  a mock `protected` shape (it has no class, so it keeps the old rule), or the city's forest (§ 9 Abs. 1 BWaldG;
 *  ICEM 2018 pp. 14, 16, 20: sealed land, not greenfield). */
export function excludes(p) {
  if (!p) return false
  if (p.layer === 'forest') return true
  if (p.layer === 'protected') return p.protect == null || STRICT.includes(p.protect)
  return false
}

const isArea = (f) => !!f.geometry && (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon')

/** The real nature features in context.geojson: classified reserves and city forest parcels (empty until
 *  pipeline/nature.py has run; the mock protected rectangle has no `protect` and is not among them). */
export function natureFeatures(context) {
  const all = (context && context.features) || []
  return {
    reserves: all.filter((f) => isArea(f) && f.properties && f.properties.layer === 'protected' && f.properties.protect != null),
    forests: all.filter((f) => isArea(f) && f.properties && f.properties.layer === 'forest'),
  }
}

/** Properties of the features under the pointer, one per area, city forest first, then nsg, natura2000, lsg. */
export function rankHits(props) {
  const key = (p) => (p.layer === 'forest' ? 'forest' : p.protect)
  const seen = new Set()
  return (props || [])
    .filter((p) => p && key(p) in RANK)
    .sort((a, b) => RANK[key(a)] - RANK[key(b)])
    .filter((p) => { const id = String(p.id ?? `${p.layer}:${p.name}`); if (seen.has(id)) return false; seen.add(id); return true })
}
