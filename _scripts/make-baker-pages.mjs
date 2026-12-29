#!/usr/bin/env node
/* Baker's Bridge - makes one page for every published baker, for example /bakers/tira-tiramisu-club/.

   It reads _data/bakers.json (the copy of the published bakers) and writes one small file per baker into bakers/.
   Each file holds only the page address, the Google title and description, and a few ready-made values.
   The look of the page is in _layouts/baker.html, and the rest of the details are read from _data/bakers.json.

   A baker who is no longer published loses the page. Only files with a baker_page line are ever changed or removed.
   Run by .github/workflows/refresh-bakers-json.yml. To run by hand: node _scripts/make-baker-pages.mjs */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const q = s => JSON.stringify(String(s ?? "")).replace(/[\u007f-\u009f\u2028\u2029]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
const flat = s => String(s ?? "").replace(/\s+/g, " ").trim();
const cap = s => { s = flat(s); return s.charAt(0).toUpperCase() + s.slice(1); };
const list = a => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
/* "Brownies" becomes "Brownie" in "Brownie Home Baker"; other words are left as they are */
const single = s => s.replace(/\b(cake|brownie|blondie|cookie|cupcake|muffin|dessert|hamper|chocolate|tart|donut)s$/i, "$1");

export function number(v) { let d = String(v || "").replace(/\D/g, ""); if (d.length === 10) d = "91" + d; return /^\d{11,15}$/.test(d) ? d : ""; }

/* "Maduravoyal, Chennai", but a district goes after the town: "Cumbum, Theni District" */
export function place(b) {
  const area = cap(b.area), city = cap(b.city);
  if (!area || area.toLowerCase() === city.toLowerCase()) return city;
  return /district$/i.test(area) ? `${city}, ${area}` : `${area}, ${city}`;
}

export function pageFor(b) {
  const name = flat(b.name), city = cap(b.city), loc = place(b), specs = (Array.isArray(b.specs) ? b.specs : []).map(cap).filter(Boolean);
  const what = specs[0] && specs[0].length <= 26 ? single(specs[0]) + " " : "";
  const title = [`${name}: ${what}Home Baker in ${loc}`, `${name}: ${what}Home Baker in ${city}`, `${name}: Home Baker in ${loc}`, `${name}: Home Baker in ${city}`].find(t => t.length <= 60) || `${name}, ${city}`;
  /* as many specialities as fit: Google shows about 155 letters */
  const photos = (b.products || []).some(p => p && p.image);
  const desc = n => `${name}, a home baker in ${loc}.${n ? ` Makes ${list(specs.slice(0, n))}.` : ""} ${photos ? "See photos and order" : "Order directly"} on WhatsApp.`;
  let n = Math.min(specs.length, 5); while (n && desc(n).length > 155) n--;
  const img = ((b.products || []).find(p => p && p.image) || {}).image || b.photo || b.logo || "";
  return { name, city, loc, title, description: desc(n), image: String(img).replace(/ /g, "%20"), wa: number(b.whatsapp), call: number(b.phone) };
}

export function render(b, today, before = "") {
  const p = pageFor(b), f = v => v ? (v.startsWith("91") && v.length === 12 ? `+91 ${v.slice(2, 7)} ${v.slice(7)}` : "+" + v) : "";
  const hash = createHash("sha256").update(JSON.stringify([b, p])).digest("hex").slice(0, 16);
  const old = /^baker_hash: "?([0-9a-f]+)/m.exec(before), day = /^last_modified_at: (\d{4}-\d\d-\d\d)/m.exec(before);
  const date = old && day && old[1] === hash ? day[1] : today;   // the date moves only when the baker's details change
  return `---
# Made by _scripts/make-baker-pages.mjs. Do not edit: change the baker in the admin instead.
baker_page: true
layout: baker
permalink: /bakers/${b.id}/
baker_id: ${q(b.id)}
baker_hash: "${hash}"
title: ${q(p.name)}
seo_title: ${q(p.title)}
description: ${q(p.description)}
image: ${q(p.image)}
image_alt: ${q("Made by " + p.name + ", home baker in " + p.loc)}
place: ${q(p.loc)}
wa: ${q(p.wa)}
wa_label: ${q(f(p.wa))}
call: ${q(p.call)}
call_label: ${q(f(p.call))}
sitemap: true
last_modified_at: ${date}
---
`;
}

export function run({ dataFile = "_data/bakers.json", dir = "bakers", today = new Date(Date.now() + 19800000).toISOString().slice(0, 10), log = console.log } = {}) {
  const bakers = JSON.parse(fs.readFileSync(dataFile, "utf8"));
  if (!Array.isArray(bakers)) throw new Error(`${dataFile} is not a list, so no page was changed.`);
  fs.mkdirSync(dir, { recursive: true });
  const keep = new Set(), done = { written: 0, removed: 0 };
  for (const b of bakers) {
    if (!b || !ID_RE.test(b.id || "") || b.id === "index" || !flat(b.name) || !flat(b.city)) continue;
    const file = path.join(dir, b.id + ".html"), before = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
    keep.add(b.id + ".html");
    const next = render(b, today, before);
    if (next !== before) { fs.writeFileSync(file, next); done.written++; }
  }
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith(".html") || keep.has(f)) continue;
    if (/^baker_page: true$/m.test(fs.readFileSync(path.join(dir, f), "utf8"))) { fs.unlinkSync(path.join(dir, f)); done.removed++; }
  }
  log(`Baker pages: ${keep.size} bakers, ${done.written} pages written, ${done.removed} removed.`);
  return done;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  try { run(); } catch (e) { console.error("::error::" + e.message); process.exit(1); }
}
