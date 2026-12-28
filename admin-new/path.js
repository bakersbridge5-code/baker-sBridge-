/* Baker's Bridge admin - Digital Store > Click to purchase: how far each visitor got, from opening the product page to downloading the file.
   Page opens and Buy Now presses are known only for visitors who allowed cookies. Details, payments and downloads are known for everyone. */
import { $, $$, toast, selectHtml } from "./ui.js";
import { esc } from "./lib.js";
import { chip } from "./data.js";
import { call } from "./digital.js";

const FROM = { dm: "Instagram DM", instagram: "Instagram", whatsapp: "WhatsApp", youtube: "YouTube", facebook: "Facebook", google: "Google", website: "Another page of the website", direct: "Link opened directly", other: "Another website" };
const SHARE = [["dm", "Instagram DM"], ["instagram", "Instagram bio or story"], ["whatsapp", "WhatsApp"], ["youtube", "YouTube"]];
const STAGE = { paid: ["ok", "Paid"], refunded: ["gold", "Refunded"], details: ["warn", "Typed details, not paid"], buy: ["", "Pressed Buy Now"], open: ["", "Opened the page"] };
const DAYS = [["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "Last 90 days"], ["180", "Last 6 months"]];
const P = { days: "30", product: "", stage: "", from: "", data: null };
const time = ms => new Date(ms).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const fromName = s => FROM[s] || s || "Not known";

/* One line for each person and product. Someone who tried to pay three times is still one person. */
export function people({ visits, orders }) {
  const at = new Map(visits.map(v => [v.id + " " + v.productId, v])), used = new Set(), out = new Map();
  for (const o of [...orders].sort((a, b) => a.createdAt - b.createdAt)) {
    const key = o.email + " " + o.productId, v = o.visit && at.get(o.visit + " " + o.productId);
    let r = out.get(key);
    if (!r) out.set(key, r = { productId: o.productId, product: o.product, source: "", openedAt: 0, buyAt: 0, detailsAt: o.createdAt, paidAt: 0, downloads: 0, downloadedAt: 0, refunded: false });
    Object.assign(r, { name: o.name, email: o.email, phone: o.phone || r.phone || "" });
    if (v) { used.add(v); if (!r.openedAt) Object.assign(r, { source: v.source, openedAt: v.openedAt, buyAt: v.buyAt }); }
    if (o.paidAt) { r.paidAt = r.paidAt || o.paidAt; r.refunded = o.status === "refunded"; }
    r.downloads += o.downloads; r.downloadedAt = Math.max(r.downloadedAt, o.downloadedAt);
  }
  const all = [...out.values(), ...visits.filter(v => !used.has(v)).map(v => ({ productId: v.productId, product: "", source: v.source, openedAt: v.openedAt, buyAt: v.buyAt, detailsAt: 0, paidAt: 0, downloads: 0, downloadedAt: 0 }))];
  for (const r of all) { r.stage = r.refunded ? "refunded" : r.paidAt ? "paid" : r.detailsAt ? "details" : r.buyAt ? "buy" : "open"; r.last = Math.max(r.openedAt, r.buyAt, r.detailsAt, r.paidAt, r.downloadedAt); }
  return all.sort((a, b) => b.last - a.last);
}

export async function drawPath(box, products) {
  box.onclick = null; box.innerHTML = `<p class="boot" role="status">Loading…</p>`;
  const mark = box.firstElementChild;
  try { P.data = await call("GET", "/admin/path?days=" + P.days); }
  catch (e) { console.error(e); if (!mark.isConnected) return; box.innerHTML = `<div class="note warn"><b>This list could not load.</b> ${esc(e.message)}</div><button type="button" class="btn gold" id="ptRetry">Try again</button>`; $("#ptRetry", box).onclick = () => drawPath(box, products); return; }
  if (!mark.isConnected) return;   // another tab was opened while loading
  const title = r => (products.find(p => p.id === r.productId) || {}).title || r.product || r.productId, all = people(P.data);
  const names = [...new Map([...products.map(p => [p.id, p.title]), ...all.map(r => [r.productId, title(r)])])], live = products.filter(p => p.published);
  box.innerHTML = `<div class="toolbar cs">${selectHtml("ptDays", "Period", DAYS, P.days).replace('<option value="">Period</option>', "")}${selectHtml("ptProduct", "All products", names, P.product)}</div>
    <div id="ptTop"></div>
    ${live.length ? `<div class="card cs pt-share"><h2>Links to share</h2><p class="sub">Use a different link in each place, so this page can show which one brings buyers.</p><div class="pt-row">${live.length > 1 ? selectHtml("ptLink", "", live.map(p => [p.id, p.title]), live[0].id).replace('<option value=""></option>', "").replace('class="sr" for="ptLink">', 'class="sr" for="ptLink">Product') : ""}${SHARE.map(([k, n]) => `<button type="button" class="btn ghost sm" data-share="${k}">Copy for ${esc(n)}</button>`).join("")}</div></div>` : ""}
    <div class="toolbar cs">${selectHtml("ptStage", "All steps", Object.entries(STAGE).map(([k, x]) => [k, x[1]]), P.stage)}${selectHtml("ptFrom", "All places", [...new Set(all.map(r => r.source))].map(s => [s || "none", fromName(s)]), P.from)}</div><div id="ptRows"></div>`;
  const show = () => {
    const mine = all.filter(r => !P.product || r.productId === P.product), count = f => mine.filter(f).length;
    const steps = [["Opened the page", count(r => r.openedAt), "Allowed cookies"], ["Pressed Buy Now", count(r => r.buyAt), "Allowed cookies"], ["Typed their details", count(r => r.detailsAt), "Everyone"], ["Paid", count(r => r.paidAt), "Everyone"], ["Downloaded", count(r => r.downloads), "Everyone"]];
    const from = [...new Set(mine.map(r => r.source))].map(s => { const x = mine.filter(r => r.source === s), n = f => x.filter(f).length; return [fromName(s), n(r => r.openedAt), n(r => r.buyAt), n(r => r.detailsAt), n(r => r.paidAt)]; }).sort((a, b) => b[4] - a[4] || b[1] - a[1]);
    $("#ptTop", box).innerHTML = `<div class="stats">${steps.map(([k, v, s]) => `<div class="stat cs"><span>${k}</span><b>${v}</b><small>${s}</small></div>`).join("")}</div>
      <div class="note"><b>What these numbers leave out.</b> Page opens and Buy Now presses are counted only for visitors who pressed “Allow cookies”, so the real numbers are higher. Everyone who typed details or paid is counted. A visitor’s name is known only after they type it at checkout.${P.data.more ? " Only the latest 5,000 records are shown." : ""}</div>
      ${from.length ? `<div class="tablewrap cs pt-from"><table class="tbl"><thead><tr><th>Came from</th><th>Opened</th><th>Buy Now</th><th>Details</th><th>Paid</th></tr></thead><tbody>${from.map(r => `<tr>${r.map((c, i) => `<td>${i ? c : esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : ""}`;
    const list = mine.filter(r => (!P.stage || r.stage === P.stage) && (!P.from || (r.source || "none") === P.from)), some = list.slice(0, 300);
    const when = (t, no = "Not yet") => t ? esc(time(t)) : `<small>${no}</small>`;
    $("#ptRows", box).innerHTML = `<p class="count" aria-live="polite">${list.length} ${list.length === 1 ? "person" : "people"}${list.length > 300 ? ", latest 300 shown" : ""}</p>${list.length ? `<div class="tablewrap cs"><table class="tbl"><thead><tr><th>Who</th><th>Reached</th><th>Product</th><th>Came from</th><th>Opened</th><th>Buy Now</th><th>Details</th><th>Paid</th><th>Downloaded</th></tr></thead><tbody>${some.map(r => `<tr>
      <td>${r.email ? `<b>${esc(r.name)}</b><br><small>${esc(r.email)}${r.phone ? "<br>+" + esc(r.phone) : ""}</small>` : "Visitor<br><small>No name yet</small>"}</td><td>${chip(...STAGE[r.stage])}</td><td>${esc(title(r))}</td><td>${esc(fromName(r.source))}</td>
      <td>${when(r.openedAt, "Not recorded")}</td><td>${when(r.buyAt, r.detailsAt ? "Not recorded" : "Not yet")}</td><td>${when(r.detailsAt)}</td><td>${when(r.paidAt)}</td><td>${r.downloads ? `${r.downloads} time${r.downloads === 1 ? "" : "s"}` : "<small>Not yet</small>"}</td></tr>`).join("")}</tbody></table></div>` : `<div class="empty cs"><h3>Nobody here yet</h3><p>Visitors show here after they open a product page.</p></div>`}`;
  };
  for (const [id, k] of [["ptProduct", "product"], ["ptStage", "stage"], ["ptFrom", "from"]]) $("#" + id, box).onchange = e => { P[k] = e.target.value; show(); };
  $("#ptDays", box).onchange = e => { P.days = e.target.value; drawPath(box, products); };
  $$("[data-share]", box).forEach(b => b.onclick = async () => {
    const id = live.length > 1 ? $("#ptLink", box).value : live[0].id, url = `https://www.bakersbridge.in/store/item/?p=${encodeURIComponent(id)}&from=${b.dataset.share}`;
    try { await navigator.clipboard.writeText(url); toast("Link copied. Paste it where you want to share it."); } catch (e) { toast("Copy this link: " + url, "ok", 15000); }
  });
  // A filter kept from before may no longer be in the list.
  for (const [id, k] of [["ptProduct", "product"], ["ptFrom", "from"]]) if ($("#" + id, box).selectedIndex < 1) P[k] = "";
  show();
}
