// web/src/lib/scoring.js
// Site ranking for HubCheck Hamm. Spec: docs/03_scoring.md. Tested in web/tests/scoring.test.mjs.
// Pure functions, no DOM. Input: features with properties { id, ko, m } (docs/02_data_contract.md, criteria); since contract
// v1.8 these are the hex stand-ins of lib/suitability.js, not a sites file.

export const DIMENSIONS = ['demand', 'feeder', 'cost', 'city'];

export const DIMENSION_LABELS = {
  demand: { en: 'Demand & bike productivity', de: 'Nachfrage & Rad-Produktivität' },
  feeder: { en: 'Feeder access & network', de: 'Zubringer & Netz' },
  cost:   { en: 'Cost & economics', de: 'Kosten & Wirtschaftlichkeit' },
  city:   { en: 'City fit & availability', de: 'Stadtverträglichkeit & Verfügbarkeit' },
};

// Dimension weights per profile (each sums to 1). ICEM = the 2018 factor list mapped to our dimensions:
// customer proximity 6 -> demand; traffic infra 5 + motorway 4 + canal 2 -> feeder; rent 3 + conversion 3 +
// funding 2 + power 1 -> cost; nothing for availability -> city 0.
export const PROFILES = {
  bal:  { demand: 0.35, feeder: 0.25, cost: 0.25, city: 0.15 },
  car:  { demand: 0.40, feeder: 0.30, cost: 0.25, city: 0.05 },
  city: { demand: 0.25, feeder: 0.15, cost: 0.20, city: 0.40 },
  icem: { demand: 0.23, feeder: 0.42, cost: 0.35, city: 0.00 },
};

export const PROFILE_LABELS = {
  bal:  { en: 'Balanced (ours)', de: 'Ausgewogen (unser Vorschlag)' },
  car:  { en: 'Carriers', de: 'Paketdienste' },
  city: { en: 'City', de: 'Stadt' },
  icem: { en: 'ICEM 2018', de: 'ICEM 2018' },
};

// share = weight inside its dimension (shares of one dimension sum to 1); dir +1 higher is better, -1 lower is better.
// No depot-distance criterion: per Fraunhofer IML Herne 2022 p. 15, the farther a carrier's depot, the keener it can be on a hub.
export const CRITERIA = [
  { key: 'demand_2km',         dim: 'demand', share: 0.40,  dir: +1, label: { en: 'Parcel demand within 2 km', de: 'Paketnachfrage im 2-km-Radnetz' } },
  { key: 'pressure',           dim: 'demand', share: 0.25,  dir: +1, label: { en: 'Stop density & van parking pressure', de: 'Stoppdichte & Parkdruck' } },
  { key: 'stem_km',            dim: 'demand', share: 0.20,  dir: -1, label: { en: 'Stem distance to demand', de: 'Anfahrtsweg zur Nachfrage' } },
  { key: 'barriers',           dim: 'demand', share: 0.075, dir: -1, label: { en: 'Barriers on bike routes', de: 'Barrieren auf Radrouten' } },
  { key: 'bike_route_m',       dim: 'demand', share: 0.075, dir: -1, label: { en: 'Distance to main bike route', de: 'Abstand zur Rad-Hauptroute' } },
  { key: 'feeder_min',         dim: 'feeder', share: 0.35,  dir: -1, label: { en: 'Feeder time from motorway', de: 'Zubringerzeit ab Autobahn' } },
  { key: 'feeder_sensitive_m', dim: 'feeder', share: 0.20,  dir: -1, label: { en: 'Feeder through sensitive streets', de: 'Zubringer durch sensible Straßen' } },
  { key: 'truck_route_m',      dim: 'feeder', share: 0.20,  dir: -1, label: { en: 'Distance from signed truck route', de: 'Abstand zur Lkw-Route' } },
  { key: 'manoeuvre',          dim: 'feeder', share: 0.25,  dir: +1, label: { en: 'Manoeuvring on site', de: 'Rangieren vor Ort' } },
  { key: 'rent_m2',            dim: 'cost',   share: 0.30,  dir: -1, label: { en: 'Rent', de: 'Miete' } },
  { key: 'conv_eur',           dim: 'cost',   share: 0.30,  dir: -1, label: { en: 'Conversion cost', de: 'Umbaukosten' } },
  { key: 'units',              dim: 'cost',   share: 0.25,  dir: +1, label: { en: 'Room for several carriers', de: 'Platz für mehrere Dienste' } },
  { key: 'funding',            dim: 'cost',   share: 0.15,  dir: +1, label: { en: 'Funding fit', de: 'Förderfähigkeit' } },
  { key: 'available',          dim: 'city',   share: 0.40,  dir: +1, label: { en: 'Availability & ownership', de: 'Verfügbarkeit & Eigentum' } },
  { key: 'neighbours_50m',     dim: 'city',   share: 0.20,  dir: -1, label: { en: 'Neighbours within 50 m', de: 'Anwohner im 50-m-Umkreis' } },
  { key: 'planning',           dim: 'city',   share: 0.20,  dir: +1, label: { en: 'Planning law', de: 'Planungsrecht' } },
  { key: 'synergy',            dim: 'city',   share: 0.20,  dir: +1, label: { en: 'Synergy with planned projects', de: 'Synergie mit geplanten Projekten' } },
];

export const KO_KEYS = ['space', 'feeder', 'building', 'power', 'reach', 'allowed'];

export const KO_LABELS = {
  space:    { en: 'Space', de: 'Fläche' },
  feeder:   { en: 'Feeder access', de: 'Zubringer' },
  building: { en: 'Bike-friendly building', de: 'Radtaugliches Gebäude' },
  power:    { en: 'Power and safety', de: 'Strom und Sicherheit' },
  reach:    { en: 'Within reach', de: 'Reichweite' },
  allowed:  { en: 'Allowed and obtainable', de: 'Zulässig und verfügbar' },
};

/** 'fail' if any knock-out is false, 'verify' if any is null/missing, else 'pass'. */
export function koStatus(props) {
  const ko = (props && props.ko) || {};
  let verify = false;
  for (const k of KO_KEYS) {
    if (ko[k] === false) return 'fail';
    if (ko[k] !== true) verify = true;
  }
  return verify ? 'verify' : 'pass';
}

/** Clamp negatives to 0 and rescale so the four dimension weights sum to 1 (equal weights if all 0). */
export function normaliseWeights(w) {
  const raw = DIMENSIONS.map((d) => Math.max(0, Number((w && w[d]) || 0)));
  const sum = raw.reduce((a, b) => a + b, 0);
  const out = {};
  DIMENSIONS.forEach((d, i) => { out[d] = sum > 0 ? raw[i] / sum : 1 / DIMENSIONS.length; });
  return out;
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * Score all sites. Returns one item per feature, sorted by rank (failed knock-outs last):
 * { id, ko: 'pass'|'verify'|'fail', score: 0..100|null, rank: 1..n|null,
 *   contributions: [{ key, dim, value, norm, points, max, missing }],
 *   strengths: [key], weaknesses: [key] }
 * Normalisation is min-max over sites that do not fail a knock-out. Missing values and
 * criteria where all sites are equal get norm 0.5 (neutral).
 */
export function scoreSites(features, weights = PROFILES.bal) {
  const W = normaliseWeights(weights);
  const items = features.map((f) => ({ id: f.properties.id, props: f.properties, ko: koStatus(f.properties) }));
  const eligible = items.filter((i) => i.ko !== 'fail');

  const ranges = {};
  for (const c of CRITERIA) {
    const vals = eligible.map((i) => i.props.m && i.props.m[c.key]).filter(isNum);
    ranges[c.key] = vals.length ? [Math.min(...vals), Math.max(...vals)] : null;
  }

  for (const i of items) {
    if (i.ko === 'fail') {
      Object.assign(i, { score: null, contributions: [], strengths: [], weaknesses: [] });
      continue;
    }
    let total = 0;
    i.contributions = CRITERIA.map((c) => {
      const v = i.props.m ? i.props.m[c.key] : null;
      const missing = !isNum(v);
      const r = ranges[c.key];
      let norm = 0.5;
      if (!missing && r && r[1] > r[0]) {
        norm = (v - r[0]) / (r[1] - r[0]);
        if (c.dir < 0) norm = 1 - norm;
      }
      const max = 100 * W[c.dim] * c.share;
      const points = max * norm;
      total += points;
      return { key: c.key, dim: c.dim, value: missing ? null : v, norm, points, max, missing };
    });
    i.score = total;
    // Impact relative to a neutral site: positive = strength, negative = weakness.
    const impact = i.contributions
      .filter((x) => !x.missing && x.max > 0)
      .map((x) => ({ key: x.key, d: (x.norm - 0.5) * x.max }));
    i.strengths = impact.filter((x) => x.d > 0).sort((a, b) => b.d - a.d).slice(0, 3).map((x) => x.key);
    i.weaknesses = impact.filter((x) => x.d < 0).sort((a, b) => a.d - b.d).slice(0, 3).map((x) => x.key);
  }

  const scored = items.filter((i) => i.score !== null)
    .sort((a, b) => b.score - a.score || String(a.id).localeCompare(String(b.id)));
  scored.forEach((i, idx) => { i.rank = idx + 1; });
  items.filter((i) => i.score === null).forEach((i) => { i.rank = null; });

  return items
    .sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity))
    .map(({ props, ...rest }) => rest);
}

/** Rank of every site under every profile; robust = top `topN` under all profiles. */
export function robustness(features, topN = 3) {
  const out = {};
  for (const [name, w] of Object.entries(PROFILES)) {
    for (const r of scoreSites(features, w)) {
      if (!out[r.id]) out[r.id] = { ranks: {}, robust: true };
      out[r.id].ranks[name] = r.rank;
      if (r.rank === null || r.rank > topN) out[r.id].robust = false;
    }
  }
  return out;
}
