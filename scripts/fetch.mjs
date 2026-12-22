// Download EIA's International Energy Statistics bulk file (INTL.zip), keep the
// series this dataset uses in archive/, and record the download in archive/sources.json.
//   node scripts/fetch.mjs        (no dependencies; Node 18+)
//
// INTL.zip is 25 MB (130 MB unzipped, JSON lines, one series per line with its
// whole time series). Only the 14 series types we use (about 3,700 series) are
// archived, gzipped, so each refresh adds about 1 MB to git, not 25. The
// download's sha256 and size go in sources.json. A failed or reshaped download
// stops the run and nothing is written. The EIA copyright page is archived for
// provenance only; if it fails (e.g. on a GitHub runner) the archived copy stays.

import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { gzipSync, gunzipSync, inflateRawSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SERIES_RE, WANTED } from "./series.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ARCHIVE = join(ROOT, "archive");
const UA = "datahub-commons-refresh/1.0 (+https://github.com/datasets; hello@datahub.io)";
const ZIP_URL = "https://www.eia.gov/opendata/bulk/INTL.zip";
const TERMS_URL = "https://www.eia.gov/about/copyrights_reuse.php";
const sha = (b) => createHash("sha256").update(b).digest("hex");
const fail = (m) => { console.error(`fetch: FAILED ${m}. Nothing written.`); process.exit(1); };

// Read the one file in a zip (central directory, stored or deflated; no zip64 needed under 4 GB, but the size fields can be 0xFFFFFFFF).
function unzipOne(buf) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error("not a zip file");
  const entries = buf.readUInt16LE(e + 10);
  if (entries !== 1) throw new Error(`expected 1 file in the zip, found ${entries}`);
  const cd = buf.readUInt32LE(e + 16);
  if (buf.readUInt32LE(cd) !== 0x02014b50) throw new Error("bad central directory");
  const method = buf.readUInt16LE(cd + 10), csize = buf.readUInt32LE(cd + 20), usize = buf.readUInt32LE(cd + 24);
  const name = buf.toString("utf8", cd + 46, cd + 46 + buf.readUInt16LE(cd + 28));
  const lh = buf.readUInt32LE(cd + 42);
  const start = lh + 30 + buf.readUInt16LE(lh + 26) + buf.readUInt16LE(lh + 28);
  if (csize === 0xffffffff || usize === 0xffffffff) throw new Error("zip64 not supported");
  const raw = buf.subarray(start, start + csize);
  const out = method === 0 ? raw : method === 8 ? inflateRawSync(raw) : null;
  if (!out) throw new Error(`zip method ${method} not supported`);
  if (out.length !== usize) throw new Error("unzipped size mismatch");
  return { name, data: out };
}

const res = await fetch(ZIP_URL, { headers: { "User-Agent": UA } }).catch((e) => fail(`${ZIP_URL}: ${e.message}`));
if (!res.ok) fail(`${ZIP_URL}: HTTP ${res.status}`);
const zip = Buffer.from(await res.arrayBuffer());
const lastModified = res.headers.get("last-modified") || "";
if (zip.length < 5e6) fail(`zip is only ${zip.length} bytes`);
let file;
try { file = unzipOne(zip); } catch (e) { fail(`unzip: ${e.message}`); }
if (file.name !== "INTL.txt") fail(`unexpected file in the zip: ${file.name}`);

// Keep the wanted series, in file order. Everything else (about 100,000 other lines) is dropped.
const kept = [];
const counts = new Map();
let total = 0;
for (const line of file.data.toString("utf8").split("\n")) {
  if (!line) continue;
  total++;
  if (!line.startsWith('{"series_id"')) continue;
  const id = line.slice(14, line.indexOf('"', 14));
  const m = SERIES_RE.exec(id);
  if (!m || !WANTED.has(`${m[1]}-${m[2]}-${m[4]}`)) continue;
  kept.push(line);
  counts.set(`${m[1]}-${m[2]}-${m[4]}`, (counts.get(`${m[1]}-${m[2]}-${m[4]}`) || 0) + 1);
}
// EIA sometimes ships a partial file: its 18 December 2026 edition left out every region except the World and all
// per-capita and population series, and changed no value in the rest. When series we already hold are missing,
// keep the archived copy: stop quietly if the file has nothing new in what is left, and fail if a value moved.
const archived = new Map();
const archivePath = join(ARCHIVE, "intl-selected-series.jsonl.gz");
if (existsSync(archivePath)) for (const l of gunzipSync(readFileSync(archivePath)).toString("utf8").split("\n")) {
  if (l) { const d = JSON.parse(l); archived.set(d.series_id, JSON.stringify(d.data)); }
}
const fresh = new Map(kept.map((l) => { const d = JSON.parse(l); return [d.series_id, JSON.stringify(d.data)]; }));
const missing = [...archived.keys()].filter((id) => !fresh.has(id));
if (missing.length) {
  const moved = [...fresh].filter(([id, data]) => archived.get(id) !== data).map(([id]) => id);
  const what = `EIA's file (last modified ${lastModified}) lacks ${missing.length} of the ${archived.size} series we hold, e.g. ${missing.slice(0, 3).join(", ")}`;
  if (fresh.size < 1000 || moved.length) fail(`${what}; ${moved.length} of its ${fresh.size} series are new or changed, e.g. ${moved.slice(0, 3).join(", ")}`);
  console.log(`::warning::${what}. The ${fresh.size} it has are unchanged, so the archived edition stays and nothing is written.`);
  process.exit(0);
}
for (const w of WANTED) if ((counts.get(w) || 0) < 200) fail(`only ${counts.get(w) || 0} series of type ${w} in the file (expected about 265)`);
console.log(`INTL.txt: ${total} lines, kept ${kept.length} series of ${WANTED.size} types`);

const retrieved = new Date().toISOString().slice(0, 10);
const srcPath = join(ARCHIVE, "sources.json");
const previous = existsSync(srcPath) ? JSON.parse(readFileSync(srcPath, "utf8")) : [];
const out = [{
  url: ZIP_URL, file: "intl-selected-series.jsonl.gz", retrieved, lastModified,
  bytes: zip.length, sha256: sha(zip), unzippedBytes: file.data.length, lines: total, seriesKept: kept.length,
}];
const gz = gzipSync(Buffer.from(kept.join("\n") + "\n"), { level: 9, mtime: 0 });

// The copyright page: provenance only.
let terms = null;
try {
  const r = await fetch(TERMS_URL, { headers: { "User-Agent": UA } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  terms = Buffer.from(await r.arrayBuffer());
  if (terms.length < 5000 || !/are in the public\s+domain/i.test(terms.toString("utf8"))) throw new Error("page changed");
  out.push({ url: TERMS_URL, file: "eia-copyrights-reuse.html", retrieved, bytes: terms.length, sha256: sha(terms) });
} catch (e) {
  const old = previous.find((p) => p.file === "eia-copyrights-reuse.html");
  if (!old) fail(`${TERMS_URL}: ${e.message} and no archived copy`);
  out.push(old);
  console.warn(`terms page: ${e.message}; keeping the archived copy from ${old.retrieved}`);
}

writeFileSync(join(ARCHIVE, "intl-selected-series.jsonl.gz"), gz);
if (terms) writeFileSync(join(ARCHIVE, "eia-copyrights-reuse.html"), terms);
writeFileSync(srcPath, JSON.stringify(out, null, 2) + "\n");
console.log(`archive: ${gz.length} bytes gzipped`);
