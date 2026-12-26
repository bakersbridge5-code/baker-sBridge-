#!/usr/bin/env node
/* Baker's Bridge - refreshes bakers.json and vendors.json, the BACKUP lists of bakers and suppliers on the website.

   The homepage reads the published bakers straight from Firebase. If Firebase cannot be reached (for example a very
   slow phone connection), it falls back to bakers.json. This script (run by .github/workflows/refresh-bakers-json.yml
   once a night, or by hand) copies the same published list into bakers.json so the backup is never out of date.

   Safety rules:
   - It only reads the public "published bakers" copy. No password or secret is needed.
   - If Firebase cannot be read, or the copy looks wrong, it changes NOTHING and says why.
   - It refuses to replace a list that has bakers with an empty one, unless you allow it by hand.
   - It refuses a copy that contains private fields (consent, subscription, verification documents, notes).
   - Each file is only written when its list really changed.

   Suppliers work the same way: KIND=vendors copies the published suppliers into vendors.json. */
import fs from "node:fs";
import { pathToFileURL } from "node:url";

// The Firebase key only answers requests that come from this website, so this job names the site too.
const SITE_REFERER = "https://www.bakersbridge.in/";

const PRIVATE_KEYS = ["consent", "subscription", "verification", "history", "note", "notes", "driveLink", "amount", "payments", "published"];
const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/* Reads the Firestore REST document and returns the list of bakers, or throws an Error with a plain explanation. */
export function listFromDocument(doc, kind = "bakers") {
  const f = doc && doc.fields;
  const j = f && f.json && f.json.stringValue;
  if (typeof j !== "string") throw new Error("The published copy is missing its list.");
  let o; try { o = JSON.parse(j); } catch (e) { throw new Error("The published copy is not valid JSON."); }
  if (!o || !Array.isArray(o[kind])) throw new Error(`The published copy has no list of ${kind}.`);
  const all = o[kind];
  const declared = f.count && f.count.integerValue !== undefined ? Number(f.count.integerValue) : null;
  if (declared !== null && declared !== all.length) throw new Error(`The published copy says it holds ${declared} records but lists ${all.length}. It may be half-written, so nothing was changed.`);
  const out = [], seen = new Set();
  for (const b of all) {
    if (!b || typeof b !== "object") continue;
    const bad = PRIVATE_KEYS.filter(k => k in b);
    if (bad.length) throw new Error(`The published copy contains private fields (${bad.join(", ")}). Nothing was written to the website.`);
    if (typeof b.id !== "string" || !ID_RE.test(b.id) || seen.has(b.id) || typeof b.name !== "string" || !b.name.trim() || typeof b.city !== "string" || !b.city.trim()) continue;
    seen.add(b.id); out.push(b);
  }
  if (all.length && !out.length) throw new Error("None of the records in the published copy are usable, so nothing was changed.");
  return out;
}

export const render = list => JSON.stringify(list, null, 1) + "\n";

/* Counts how many records an existing file holds (an unreadable file counts its "id" lines). */
export const countExisting = text => { try { const l = JSON.parse(text); if (Array.isArray(l)) return l.length; } catch (e) { /* not plain JSON */ } return (String(text || "").match(/"id"\s*:/g) || []).length; };

export async function run({ base = "https://firestore.googleapis.com", project = "bakers-bridge", apiKey, kind = "bakers", outFile = kind + ".json", allowEmpty = false, fetchImpl = fetch, fsImpl = fs, log = console.log } = {}) {
  if (!apiKey) throw new Error("FIREBASE_API_KEY is not set.");
  const url = `${base}/v1/projects/${encodeURIComponent(project)}/databases/(default)/documents/site_content/${kind}_snapshot?key=${encodeURIComponent(apiKey)}`;
  let r;
  try { r = await fetchImpl(url, { headers: { Accept: "application/json", Referer: SITE_REFERER } }); } catch (e) { throw new Error("Could not reach Firebase: " + (e && e.message || e)); }
  if (r.status === 404) { log(`Nothing has been published from the admin yet, so ${outFile} was left as it is.`); return { status: "skipped", reason: "not-published" }; }
  const text = await r.text();
  if (!r.ok) throw new Error(`Firebase refused the request (HTTP ${r.status}). If it says permission denied, the latest firestore.rules have not been published yet. ${text.slice(0, 160)}`);
  let doc; try { doc = JSON.parse(text); } catch (e) { throw new Error("Firebase answered with something that is not JSON."); }
  const list = listFromDocument(doc, kind);
  const existing = fsImpl.existsSync(outFile) ? fsImpl.readFileSync(outFile, "utf8") : "";
  const had = countExisting(existing);
  if (!list.length && had > 0 && !allowEmpty) {
    log(`The published copy lists no ${kind} but ${outFile} lists ${had}. Left as it is. If you really unpublished everyone, run this again with "Allow an empty list" ticked.`);
    return { status: "skipped", reason: "empty" };
  }
  const next = render(list);
  if (existing === next) { log(`${outFile} already matches the published ${kind} (${list.length}).`); return { status: "unchanged", count: list.length }; }
  fsImpl.writeFileSync(outFile, next);
  log(`${outFile} now lists the ${list.length} published ${kind} (it listed ${had}).`);
  return { status: "written", count: list.length, was: had };
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  run({ base: process.env.FIRESTORE_BASE || undefined, project: process.env.FIREBASE_PROJECT || "bakers-bridge", apiKey: process.env.FIREBASE_API_KEY || "AIzaSyCtkGXq8suc8SqFT7269QjZZKOpjhz2FZE", kind: process.env.KIND === "vendors" ? "vendors" : "bakers", outFile: process.env.OUT_FILE || undefined, allowEmpty: process.env.ALLOW_EMPTY === "true" })
    .catch(e => { console.error("::error::" + e.message); process.exit(1); });
}
