/* Baker's Bridge admin - saving records and publishing the public copy. Shared by every page. */
import { S, toast, fail, busy } from "./ui.js";
import { esc, emptyBaker, emptyVerification, emptySub, buildSnapshot, snapshotDocument, friendly, isImageRef, VERIF_NAME, tidyCity, isLive, subState } from "./lib.js";

export function normalize(raw) {
  const e = emptyBaker();
  const sub = { ...emptySub(), ...(raw.subscription || {}) };
  return {
    ...e, ...raw,
    verification: { ...emptyVerification(), ...(raw.verification || {}) },
    subscription: { ...sub, history: Array.isArray(sub.history) ? sub.history : [] },
    specs: Array.isArray(raw.specs) ? raw.specs : [],
    products: Array.isArray(raw.products) ? raw.products : []
  };
}
export const strip = rec => { const { id, ...rest } = rec; return rest; };
export const byId = id => S.bakers.find(b => b.id === id);
export const initial = b => esc((String(b.name || "B").trim().charAt(0) || "B").toUpperCase());
export const imgSrc = u => String(u || "").replace(/ /g, "%20");
export const who = () => ({ uid: S.user ? S.user.uid : "", email: S.user ? S.user.email : "" });

/* ---------- publishing (the public copy of published bakers) ---------- */
/* The list is read again from the database first, so a tab that has been open for a while can never publish an old list. */
export async function publish() {
  S.bakers = (await S.be.listBakers()).map(normalize);
  const doc = snapshotDocument(buildSnapshot(S.bakers));
  await S.be.setSnapshot(doc);
  S.snap = { generatedAt: doc.generatedAt, count: doc.count, size: doc.json.length };
  return doc.count;
}
export async function publishNow(btn) {
  await busy(btn, async () => {
    try { const n = await publish(); toast(`Done. The website now shows ${n} baker${n === 1 ? "" : "s"}.`); } catch (e) { fail(e, "Could not publish."); }
  }, "Publishing…");
}

/* Writes one baker record (no publishing). */
async function write(id, data) {
  // The round trip removes any "undefined" values, which Firestore refuses to store.
  const doc = JSON.parse(JSON.stringify(strip({ ...data, updatedAt: Date.now() })));
  await S.be.setBaker(id, doc);
  const rec = normalize({ id, ...doc });
  const i = S.bakers.findIndex(b => b.id === id);
  if (i >= 0) S.bakers[i] = rec; else S.bakers.push(rec);
}
async function publishAfter(okMsg) {
  try {
    const n = await publish();
    toast(`${okMsg} The website shows ${n} baker${n === 1 ? "" : "s"}.`);
  } catch (e) {
    console.error(e);
    toast(`${okMsg} But the website copy was not updated (${friendly(e)}). Press “Publish to website”.`, "warn", 12000);
  }
}

/* Saves one baker, then refreshes the public copy. */
export async function saveBaker(id, data, okMsg) {
  await write(id, data);
  await publishAfter(okMsg);
  return true;
}
/* Saves several bakers, then refreshes the public copy once. */
export async function saveMany(items, okMsg) {
  for (const { id, data } of items) await write(id, data);
  await publishAfter(okMsg);
  return true;
}

/* ---------- small pieces shared by the pages ---------- */
export const chip = (cls, text) => `<span class="chip ${cls}">${esc(text)}</span>`;
export const verChip = b => chip({ verified: "ok", pending: "warn", rejected: "bad" }[b.verification.status] || "", VERIF_NAME[b.verification.status] || "Pending");
export const availChip = b => b.available ? chip("ok", "Available") : chip("bad", "Unavailable");
export const planChip = b => chip(b.plan === "basic_growth" ? "gold" : "", b.plan === "basic_growth" ? "Basic Growth" : "Free");
export const subChip = b => { const s = subState(b); return s.kind === "due" ? chip("warn", "Renewal due") : s.kind === "expired" ? chip("bad", "Plan expired") : s.kind === "undated" ? chip("warn", "No dates set") : ""; };
export const liveChip = b => b.published && b.consent ? chip("ok", "On website") : chip("", b.published && !b.consent ? "Needs consent" : "Not on website");
export const logoEl = (b, cls = "") => `<span class="lg ${cls}${b.logo ? "" : " mono"}">${b.logo && isImageRef(b.logo) ? `<img src="${esc(imgSrc(b.logo))}" alt="" loading="lazy" data-fb="${initial(b)}">` : initial(b)}</span>`;
export const cityNames = () => [...new Set([...S.cities.map(c => c.name), ...S.bakers.map(b => tidyCity(b.city))].filter(Boolean))].sort();
