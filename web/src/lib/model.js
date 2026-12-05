// web/src/lib/model.js
// Economics of a shared cargo-bike micro-hub. Spec and sources: docs/04_economics.md.
// run() is identical to the calculator on the team brief page. Tested in web/tests/model.test.mjs.
// Units: parcels/day, EUR, t CO2e. Pure functions, no DOM.

export const DEFAULTS = Object.freeze({
  D: 4000,     // parcels/day in the area, all carriers (ICEM 2018, Hamm-Mitte)
  g: 1.3,      // growth since 2017 (KEP shipments 3.35 bn 2017 -> 4.37 bn 2025, BPEX)
  s: 0.16,     // share of parcels that fit a cargo bike (ICEM 2018)
  c: 0.19,     // share of all parcels from carriers that join (DPD alone, 18.8 %, ICEM)
  pb: 80,      // parcels per cargo bike per day (DPD in ICEM)
  pv: 162,     // parcels per van round per day (DPD in ICEM)
  lam: 0,      // scenario: vans lose this share of productivity in the centre
  L: 32000,    // staff cost per full-time rider or driver, EUR/yr (assumption 2026; min. wage EUR 13.90/h)
  V: 45,       // van cost per day without driver, EUR (assumption)
  B: 2700,     // cargo bike cost per year, EUR (ICEM: 12,000 over 8 yrs + 100/month maintenance)
  days: 280,   // delivery days per year (Fraunhofer IML Herne 2022 p. 29; ICEM implies ~316)
  site: 'lot', // 'lot' = open lot with containers (ICEM) | 'bldg' = existing building, rented (IML)
  idx: 1,      // construction price index vs 2018 (open lot)
  fit: 300,    // fit-out EUR/m2 (IML: 150-500)
  rent: 7,     // rent EUR/m2 per month (IML: under 10)
  M: 0,        // hub management EUR/yr (IHK: ~0.3 FTE, ~21,000)
  sub: 0,      // subsidy share of site investment, 0..1
  co2p: 4,     // g CO2e saved per bike parcel (IML Herne 2022 p. 29: 17 km mean depot distance, HBEFA 3.3)
  co2b: 204,   // g CO2e per bike tour for charging: 20 km x 25 Wh/km x 0.408 kg/kWh (IML p. 30)
  H: 5,        // horizon in years: IHK handbook scenarios run 5 years; leases 2-5 years (docs/03_scoring.md)
});

// "Numbers from" presets on the brief page.
export const EVIDENCE = Object.freeze({
  icem:  { s: 0.16, pb: 80,  pv: 162, site: 'lot',  M: 0 },      // Hamm 2018 (ICEM / DPD)
  bench: { s: 0.30, pb: 120, pv: 180, site: 'bldg', M: 21000 },  // IML Herne 2022 (pb, pv, building); IHK 2019 (s, M)
});

// "Who uses the hub" presets: share of all parcels from joining carriers.
export const PARTICIPATION = Object.freeze({ dpd: 0.19, two: 0.40, four: 0.75, all: 1.0 });

/**
 * Annual economics of one hub. q = DEFAULTS overridden by the scenario.
 * Returns per-year EUR values; net > 0 means extra cost, net < 0 a saving.
 */
export function run(q) {
  const P = q.D * q.g * q.s * q.c;                       // bike parcels/day through the hub
  const fte = q.pb > 0 ? P / q.pb : 0;                    // riders, full-time equivalents
  const bikes = Math.max(1, Math.ceil(fte - 1e-9));      // physical bikes
  const R = P / Math.max(1, q.pv * (1 - q.lam));         // van rounds replaced per day
  let capex, siteYr, area = 0;
  if (q.site === 'lot') {
    capex = (277000 + 12500 * bikes) * q.idx;              // ICEM 2018: 302,000 with 2 bike containers
    siteYr = capex * (1 - q.sub) / 10 + 1000;              // 10-year depreciation + energy
  } else {
    area = Math.max(100, 20 * bikes + 15);                 // IML: >= 100 m2, 20 m2/bike; +15 m2 staff (IHK)
    capex = area * q.fit;
    siteYr = capex * (1 - q.sub) / 5 + area * q.rent * 12 + area * 1.15 * 12; // 5-yr fit-out + rent + utilities (IHK)
  }
  const bikeYr = bikes * q.B, riderYr = fte * q.L, mgmt = q.M;
  const cost = siteYr + mgmt + bikeYr + riderYr;
  const saveDrv = R * q.L, saveVan = R * q.V * q.days, save = saveDrv + saveVan;
  const net = cost - save;
  const per = P * q.days > 0 ? net / (P * q.days) : 0;   // EUR per bike parcel
  const co2t = (P * q.co2p - fte * q.co2b) * q.days / 1e6; // t CO2e avoided per year, net of charging (IML method)
  return {
    P, fte, bikes, R, capex, siteYr, area, bikeYr, riderYr, mgmt, cost, saveDrv, saveVan, save, net, per, co2t,
    netH: net * q.H, co2tH: co2t * q.H,                    // totals over the horizon (undiscounted)
  };
}

/** Smallest integer v in [from, to] for which setting q[key] = v * scale gives net <= 0, else null. */
export function scan(q, key, from, to, scale) {
  for (let v = from; v <= to; v++) {
    const o = Object.assign({}, q);
    o[key] = v * scale;
    if (run(o).net <= 0) return v;
  }
  return null;
}

/** "What it would take", everything else unchanged: parcels per bike, % participation, % van slowdown. */
export function whatItTakes(q) {
  return {
    pb: scan(q, 'pb', 30, 400, 1),
    c: scan(q, 'c', 1, 100, 0.01),
    lam: scan(q, 'lam', 0, 80, 0.01),
  };
}

/** Scenario for one site: its 2 km demand replaces D (it already includes growth, so g = 1). */
export function siteScenario(siteFeature, scenario = {}) {
  const m = (siteFeature && siteFeature.properties && siteFeature.properties.m) || {};
  return Object.assign({}, DEFAULTS, scenario, { D: Number.isFinite(m.demand_2km) ? m.demand_2km : 0, g: 1 });
}

/** Extra cost per parcel for pb = from..to (step); be = first pb with cost <= 0 or null. */
export function breakEvenCurve(q, from = 60, to = 220, step = 2) {
  const xs = [], ys = [];
  for (let x = from; x <= to; x += step) { xs.push(x); ys.push(run(Object.assign({}, q, { pb: x })).per); }
  const i = ys.findIndex((y) => y <= 0);
  return { xs, ys, be: i >= 0 ? xs[i] : null };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Uncertainty ranges for monteCarlo(): uniform draws, labelled in the UI. Ends = ICEM 2018 vs IML 2022/IHK; lam assumed. */
export const MC_RANGES = Object.freeze({ s: [0.16, 0.30], pb: [80, 120], pv: [162, 180], lam: [0, 0.25] });

/** Share of n random draws (seeded) in which the hub breaks even. */
export function monteCarlo(q, n = 1000, seed = 7, ranges = MC_RANGES) {
  const rnd = mulberry32(seed);
  let ok = 0;
  for (let i = 0; i < n; i++) {
    const o = Object.assign({}, q);
    for (const [k, [lo, hi]] of Object.entries(ranges)) o[k] = lo + (hi - lo) * rnd();
    if (run(o).net <= 0) ok++;
  }
  return ok / n;
}
