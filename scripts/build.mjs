// Build data/*.csv from the archived EIA series (archive/intl-selected-series.jsonl.gz).
//   node scripts/build.mjs        (no dependencies; Node 18+)
//
// The build stops if any check fails (see archive/PROVENANCE.md), so a broken,
// truncated or reshaped download can never replace the published data.

import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { toCSV } from "./csv.mjs";
import { SERIES_RE, FUELS, ACTIVITY, WANTED, NAME_PREFIX } from "./series.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const FIRST_YEAR = 1980;
// Last year already published: a refresh whose latest year is earlier is a truncated or broken download.
const MIN_LAST_YEAR = 2024;
const fail = (m) => { console.error(`build: ${m}`); process.exit(1); };

// EIA geography codes. World and the regions we keep; every other multi-country grouping is dropped.
const REGIONS = {
  WORL: ["World", "WLD"], AFRC: ["Africa", "AFRC"], ASOC: ["Asia & Oceania", "ASOC"],
  CSAM: ["Central & South America", "CSAM"], EURA: ["Eurasia", "EURA"], EURO: ["Europe", "EURO"],
  MIDE: ["Middle East", "MIDE"], NOAM: ["North America", "NOAM"], EU27: ["European Union", "EU27"],
  OECD: ["OECD", "OECD"], NOEC: ["Non-OECD", "NOEC"], OPEC: ["OPEC", "OPEC"],
};
// EIA's own sub-areas of the United States (not countries); dropped.
const US_SUBAREAS = new Set(["HITZ", "USIQ", "USOH", "WAK"]);
// Former states EIA still reports for the years before they split (ISO 3166-3 codes; West Germany has none).
const FORMER = { SUN: "SUN", DDR: "DDR", CSK: "CSK", YUG: "YUG", SCG: "SCG", NLDA: "ANT", DEUW: "" };
// EIA codes that differ from ISO 3166-1 alpha-3.
const ISO_OVERRIDE = { XKS: "XKX" };

const lines = gunzipSync(readFileSync(join(ROOT, "archive/intl-selected-series.jsonl.gz"))).toString("utf8").split("\n").filter(Boolean);
const series = new Map(); // `${product}-${activity}` -> Map(geo code -> Map(year -> number))
const skipped = { "--": 0, NA: 0, ie: 0 };
const entityNames = new Map(); // geo code -> name
const geographies = new Map(); // geo code -> geography field
const seen = new Set();
for (const line of lines) {
  const d = JSON.parse(line);
  const m = SERIES_RE.exec(d.series_id);
  if (!m) fail(`unexpected series id ${d.series_id}`);
  const [, product, activity, code, unit] = m;
  if (!WANTED.has(`${product}-${activity}-${unit}`)) fail(`unexpected series ${d.series_id}`);
  const key = `${product}-${activity}`;
  const prefix = NAME_PREFIX[key];
  if (!d.name.startsWith(prefix) || !d.name.endsWith(", Annual")) fail(`${d.series_id} is named "${d.name}", expected "${prefix}..."`);
  if (seen.has(d.series_id)) fail(`duplicate series ${d.series_id}`);
  seen.add(d.series_id);
  if (d.f !== "A") fail(`${d.series_id} is not annual`);
  if (!series.has(key)) series.set(key, new Map());
  const name = d.name.slice(prefix.length, -", Annual".length);
  if (entityNames.has(code) && entityNames.get(code) !== name) fail(`${code} is named both "${entityNames.get(code)}" and "${name}"`);
  entityNames.set(code, name);
  geographies.set(code, d.geography);
  const years = new Map();
  for (const [y, v] of d.data) {
    if (!/^\d{4}$/.test(y)) fail(`${d.series_id}: bad year ${y}`);
    if (typeof v === "number") {
      if (!Number.isFinite(v)) fail(`${d.series_id} ${y}: ${v}`);
      if (years.has(+y)) fail(`${d.series_id}: duplicate year ${y}`);
      years.set(+y, v);
    } else if (v in skipped) skipped[v]++;
    else fail(`${d.series_id} ${y}: unexpected value ${JSON.stringify(v)}`);
  }
  series.get(key).set(code, years);
}
for (const k of ["44-1", "44-2", "47-33", "4702-33", ...Object.keys(FUELS).flatMap((p) => [`${p}-1`, `${p}-2`])]) {
  if (!series.has(k)) fail(`no series of type ${k}`);
}

// Classify each geography.
const countries = []; // [code, name, iso3, status]
const regions = [];
for (const [code, name] of entityNames) {
  const geo = geographies.get(code);
  if (REGIONS[code]) { regions.push(code); continue; }
  if (US_SUBAREAS.has(code) || /^WP\d\d$/.test(code)) continue; // WPnn are duplicates of single countries/groups
  if (code in FORMER) { countries.push([code, name, FORMER[code], "former"]); continue; }
  if (/^[A-Z]{3}$/.test(code) && geo === code) { countries.push([code, name, ISO_OVERRIDE[code] || code, "current"]); continue; }
  // other groupings (OECD sub-groups, OPEC sub-groups, Persian Gulf, ...) are dropped
  if (!String(geo).includes("+") && !/^[A-Z]{4}$/.test(code)) console.warn(`build: unclassified geography ${code} (${name}, ${geo}); dropped`);
}
countries.sort((a, b) => a[1].localeCompare(b[1], "en"));
const isoSeen = new Set();
for (const [, name, iso] of countries) {
  if (iso) { if (isoSeen.has(iso)) fail(`duplicate iso3 ${iso}`); isoSeen.add(iso); }
}

const lastYear = Math.max(...[...series.get("44-2").get("WORL").keys()]);
if (lastYear < MIN_LAST_YEAR) fail(`latest year ${lastYear} is before the last published year ${MIN_LAST_YEAR}`);
const r6 = (v) => Number(v.toFixed(6));

const anomalies = [];
// EIA's "total energy production from petroleum and other liquids" (and so the all-fuels production total built on it)
// is 0, not a gap, for 1980-1983 everywhere except the United States, and for the Soviet Union in every year: EIA's
// own oil-production series (in barrels per day) has real values for those years, but the Btu series does not.
// A zero would read as "no oil", so those oil and total production values are left out, for the aggregates
// that contain the missing countries too (the world, Eurasia and Non-OECD hold the Soviet Union up to 1991).
const OIL_START = 1984;
const HAS_SOVIET = new Set(["WORL", "EURA", "NOEC"]);
const oilProductionMissing = (code, y) => (y < OIL_START && code !== "USA") || code === "SUN" || (HAS_SOVIET.has(code) && y <= 1991);
let oilDropped = 0;
const FUEL_ORDER = Object.entries(FUELS).map(([p, f]) => [p, f]);
function rowsFor(code, nameCols) {
  const rows = [];
  const years = new Set();
  for (const p of Object.keys(FUELS)) for (const a of ["1", "2"]) for (const y of series.get(`${p}-${a}`).get(code)?.keys() || []) years.add(y);
  for (const y of [...years].sort((a, b) => a - b)) {
    if (y < FIRST_YEAR || y > lastYear) continue;
    for (const [p, fuel] of FUEL_ORDER) for (const a of ["1", "2"]) {
      const v = series.get(`${p}-${a}`).get(code)?.get(y);
      if (v === undefined) continue;
      if (a === "1" && (fuel === "oil" || fuel === "total") && oilProductionMissing(code, y)) { oilDropped++; continue; }
      rows.push({ ...nameCols, year: y, fuel, measure: ACTIVITY[a], value: r6(v), unit: "quad Btu" });
    }
    const pc = series.get("47-33").get(code)?.get(y);
    // EIA writes a per-capita value of 0, not a gap, where it has no population (and for Guadeloupe and Reunion in 2011): dropped when the entity consumes energy.
    if (pc === 0 && series.get("44-2").get(code)?.get(y) > 0) anomalies.push(`${code} ${y}`);
    else if (pc !== undefined) rows.push({ ...nameCols, year: y, fuel: "total", measure: "consumption_per_capita", value: Number(pc.toFixed(3)), unit: "million Btu per person" });
  }
  return rows;
}

const byCountry = countries.flatMap(([code, name, iso]) => rowsFor(code, { country: name, iso3: iso }));
regions.sort((a, b) => (a === "WORL" ? -1 : b === "WORL" ? 1 : REGIONS[a][0].localeCompare(REGIONS[b][0], "en")));
const byRegion = regions.flatMap((code) => rowsFor(code, { region: REGIONS[code][0], code: REGIONS[code][1] }));
const population = countries.flatMap(([code, name, iso]) => {
  const m = series.get("4702-33").get(code);
  if (!m) return [];
  return [...m].filter(([y]) => y >= FIRST_YEAR && y <= lastYear).sort((a, b) => a[0] - b[0]).map(([y, v]) => ({ country: name, iso3: iso, year: y, population: r6(v) }));
});
const entities = countries.map(([code, name, iso, status]) => {
  const ys = byCountry.filter((r) => r.country === name).map((r) => r.year);
  return { iso3: iso, country: name, eia_code: code, status, first_year: ys.length ? Math.min(...ys) : "", last_year: ys.length ? Math.max(...ys) : "" };
}).filter((e) => e.first_year !== "");

// ---- checks ----
const get = (rows, key, v, fuel, measure, year) => rows.find((r) => r[key] === v && r.fuel === fuel && r.measure === measure && r.year === year)?.value;
// 1. Every kept entity has no gaps between its first and last year for the total series.
for (const [rows, key, label] of [[byCountry, "country", "country"], [byRegion, "region", "region"]]) {
  const by = new Map();
  for (const r of rows) if (r.fuel === "total" && r.measure !== "consumption_per_capita") {
    const k = `${r[key]}|${r.measure}`;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(r.year);
  }
  for (const [k, ys] of by) {
    ys.sort((a, b) => a - b);
    if (ys.at(-1) - ys[0] + 1 !== ys.length) fail(`${label} ${k}: gap in years ${ys[0]}-${ys.at(-1)} (${ys.length} values)`);
  }
}
// 2. Fuel parts add up to the total: production exactly (to rounding), consumption within a few percent (EIA's rounding and stock changes).
const grouped = new Map();
for (const r of [...byCountry, ...byRegion]) {
  if (r.measure === "consumption_per_capita") continue;
  const k = `${r.country ?? r.region}|${r.year}|${r.measure}`;
  if (!grouped.has(k)) grouped.set(k, {});
  grouped.get(k)[r.fuel] = r.value;
}
let worstProd = 0, worstCons = 0, worstProdKey = "", worstConsKey = "", nChecked = 0;
for (const [k, f] of grouped) {
  if (f.total === undefined) continue;
  const parts = ["coal", "gas", "oil", "nuclear", "renewables"];
  if (parts.some((p) => f[p] === undefined)) continue;
  const sum = parts.reduce((s, p) => s + f[p], 0);
  const gap = Math.abs(sum - f.total);
  nChecked++;
  if (k.endsWith("|production")) { if (gap > worstProd) { worstProd = gap; worstProdKey = k; } }
  else if (gap > worstCons) { worstCons = gap; worstConsKey = k; }
}
console.log(`fuel parts vs total over ${nChecked} country/region-years: worst production gap ${worstProd.toFixed(4)} quad (${worstProdKey}), worst consumption gap ${worstCons.toFixed(4)} quad (${worstConsKey})`);
if (worstProd > 0.05) fail(`fuel production parts differ from the total by up to ${worstProd} quad (${worstProdKey})`);
if (worstCons > 2.5) fail(`fuel consumption parts differ from the total by up to ${worstCons} quad (${worstConsKey})`);
// 3. EIA's World equals the sum of the countries, in every year, fuel and measure (largest gap on 2026-12-04: 0.14 quad, 0.11%).
const sums = new Map();
for (const r of byCountry) {
  if (r.measure === "consumption_per_capita") continue;
  const k = `${r.fuel}|${r.measure}|${r.year}`;
  sums.set(k, (sums.get(k) || 0) + r.value);
}
let worldGap = 0, worldGapKey = "", worldN = 0;
for (const r of byRegion) {
  if (r.region !== "World" || r.measure === "consumption_per_capita") continue;
  const k = `${r.fuel}|${r.measure}|${r.year}`;
  const s = sums.get(k);
  if (s === undefined) fail(`World ${k} has no country values`);
  const rel = Math.abs(s - r.value) / Math.max(Math.abs(r.value), 1e-9);
  worldN++;
  if (rel > worldGap) { worldGap = rel; worldGapKey = `${k}: world ${r.value}, countries ${s}`; }
}
console.log(`world vs sum of countries over ${worldN} values: worst gap ${(100 * worldGap).toFixed(3)}% (${worldGapKey})`);
if (worldGap > 0.005) fail(`world differs from the sum of countries by ${(100 * worldGap).toFixed(2)}% (${worldGapKey})`);
// 4. Sanity anchors that would break if units or ids were scrambled.
const usC = get(byCountry, "country", "United States", "total", "consumption", lastYear);
const cnC = get(byCountry, "country", "China", "total", "consumption", lastYear);
if (!(usC > 70 && usC < 130)) fail(`US consumption ${usC} quad outside 70-130`);
if (!(cnC > 90 && cnC < 250)) fail(`China consumption ${cnC} quad outside 90-250`);
if (!(byRegion.length > 2000 && byCountry.length > 100000)) fail(`row counts too low: ${byCountry.length} country rows, ${byRegion.length} region rows`);
// 5. Per-capita matches consumption / population (to 1%) wherever all three exist.
let pcBad = 0, pcN = 0, pcWorst = 0, pcWorstKey = "";
const popBy = new Map(population.map((r) => [`${r.country}|${r.year}`, r.population]));
for (const r of byCountry) {
  if (r.measure !== "consumption_per_capita") continue;
  const c = get(byCountry, "country", r.country, "total", "consumption", r.year);
  const pop = popBy.get(`${r.country}|${r.year}`);
  if (c === undefined || !pop) continue;
  const calc = (c * 1e6) / pop;
  const diff = Math.abs(calc - r.value) / Math.max(r.value, 1e-9);
  pcN++;
  if (diff > 0.01) pcBad++;
  if (diff > pcWorst) { pcWorst = diff; pcWorstKey = `${r.country} ${r.year}`; }
}
console.log(`per capita vs consumption/population: ${pcN} checked, ${pcBad} differ by more than 1%, worst ${(100 * pcWorst).toFixed(2)}% (${pcWorstKey})`);
if (pcN < 5000 || pcBad > pcN * 0.02) fail(`per-capita check: ${pcBad} of ${pcN} differ by more than 1%`);

writeFileSync(join(ROOT, "data/energy-by-country.csv"), toCSV(["country", "iso3", "year", "fuel", "measure", "value", "unit"], byCountry));
writeFileSync(join(ROOT, "data/world-and-regions.csv"), toCSV(["region", "code", "year", "fuel", "measure", "value", "unit"], byRegion));
writeFileSync(join(ROOT, "data/population.csv"), toCSV(["country", "iso3", "year", "population"], population));
writeFileSync(join(ROOT, "data/countries.csv"), toCSV(["iso3", "country", "eia_code", "status", "first_year", "last_year"], entities));
console.log(`wrote ${byCountry.length} country rows (${entities.length} entities), ${byRegion.length} region rows, ${population.length} population rows; years ${FIRST_YEAR}-${lastYear}; non-numeric values left out: ${JSON.stringify(skipped)}; per-capita zeros dropped: ${anomalies.length}; oil/total production values left out (EIA zero placeholders): ${oilDropped}`);
