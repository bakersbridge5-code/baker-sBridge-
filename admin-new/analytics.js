/* Baker's Bridge admin - Analytics: simple counts and charts worked out from your own saved records.
   Nothing here is estimated. Money shown is only what was typed in when a plan was activated or renewed. */
import { S } from "./ui.js";
import { esc, fmtDay, fmtDateTime } from "./lib.js";
import { analyze, ENQ_STATUS, ENQ_TYPE, ENQ_SOURCE, PROMO_STATUS, PROMO_CHANNEL } from "./lib-content.js";

const inr = n => "₹" + Math.round(n).toLocaleString("en-IN");
const monthName = m => new Date(m + "-15T12:00:00Z").toLocaleDateString("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" });

/* A list of bars. Every row shows its words and number as text, so the chart is readable without seeing the bars. */
function barList(rows, { fmt = String, empty = "Nothing to show yet." } = {}) {
  const max = Math.max(1, ...rows.map(r => r.value));
  if (!rows.length || rows.every(r => !r.value)) return `<p class="hint">${esc(empty)}</p>`;
  return `<ul class="bars">${rows.map(r => `<li><span class="bl">${esc(r.label)}</span><span class="btrack" aria-hidden="true"><span class="bfill${r.alt ? " alt" : ""}" style="width:${Math.max(r.value ? 3 : 0, Math.round(r.value / max * 100))}%"></span></span><b class="bv">${esc(fmt(r.value))}</b></li>`).join("")}</ul>`;
}
/* Columns for the last six months. */
function columns(rows, { fmt = String, label = "" } = {}) {
  const max = Math.max(1, ...rows.map(r => r.value));
  if (rows.every(r => !r.value)) return `<p class="hint">Nothing recorded in the last six months.</p>`;
  return `<div class="cols" role="group" aria-label="${esc(label)}">${rows.map(r => `<div class="col"><b>${esc(fmt(r.value))}</b><span class="ctrack" aria-hidden="true"><span class="cfill" style="height:${Math.max(r.value ? 4 : 0, Math.round(r.value / max * 100))}%"></span></span><small>${esc(monthName(r.month))}</small></div>`).join("")}</div>`;
}
const fromMap = (map, names) => Object.entries(map).map(([k, v]) => ({ label: names[k] || k, value: v })).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
const panel = (title, inner, note = "") => `<section class="cs panel"><h2>${esc(title)}</h2>${inner}${note ? `<p class="hint">${note}</p>` : ""}</section>`;

export function analyticsPage(el) {
  const A = analyze({ bakers: S.bakers, cities: S.cities, vendors: S.vendors, enquiries: S.enquiries, posts: S.posts, promos: S.promos });
  const miss = [S.citiesError && "cities", S.enquiriesError && "enquiries", S.vendorsError && "suppliers", S.postsError && "blog posts", S.promosError && "promotions"].filter(Boolean);
  const dash = (bad, v) => bad ? "—" : v;
  const stats = [
    ["Total bakers", A.bakers.total], ["On the website", A.bakers.live], ["Verified", A.bakers.verified], ["Available", A.bakers.available],
    ["Active subscriptions", A.bakers.activeSubs], ["Recorded payments", inr(A.revenue.total)], ["Products listed", A.products.total],
    ["Customer enquiries", dash(S.enquiriesError, A.enquiries.total)], ["Live blog posts", dash(S.postsError, A.blog.live)], ["Promotion campaigns", dash(S.promosError, A.promos.total)]
  ];
  const cityRows = A.cities.map(c => ({ label: c.city, value: c.total, alt: false }));
  const slotRows = A.cities.filter(c => c.limit != null);
  const r = A.revenue;
  el.innerHTML = `<div class="page-head"><div><h1>Analytics</h1><p class="sub">Counts worked out from the records you have saved. Nothing here is estimated or guessed.</p></div></div>
    ${miss.length ? `<div class="note warn"><b>Some records could not be loaded:</b> ${esc(miss.join(", "))}. Those numbers show a dash. Publish the latest Firebase security rules, then reload.</div>` : ""}
    <div class="stats">${stats.map(([k, v]) => `<div class="stat cs"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join("")}</div>
    <div class="grid2">
      ${panel("Bakers by city", barList(cityRows, { empty: "No bakers yet." }), "Every baker, whether or not they are on the website.")}
      ${panel("Baker status", barList([{ label: "On the website", value: A.bakers.live }, { label: "Verified", value: A.bakers.verified }, { label: "Available", value: A.bakers.available }, { label: "On Basic Growth", value: A.bakers.basic }, { label: "Active subscription", value: A.bakers.activeSubs }, { label: "Renewal due in 7 days", value: A.bakers.due, alt: true }, { label: "Expired", value: A.bakers.expired, alt: true }], { empty: "No bakers yet." }), `Out of ${A.bakers.total} baker${A.bakers.total === 1 ? "" : "s"}.`)}
    </div>
    ${panel("City slots", slotRows.length ? `<div class="tablewrap"><table class="tbl"><thead><tr><th>City</th><th>On the website</th><th>Slot limit</th><th>Free slots</th><th>Status</th></tr></thead><tbody>${slotRows.map(c => `<tr><td><b>${esc(c.city)}</b></td><td>${c.live}</td><td>${c.limit}</td><td>${c.free}</td><td>${c.status === "paused" ? `<span class="chip warn">Paused</span>` : `<span class="chip ok">Open</span>`}</td></tr>`).join("")}</tbody></table></div>` : `<p class="hint">${S.citiesError ? "Cities could not be loaded." : "No city limits set yet. Add them in Cities."}</p>`)}
    <div class="grid2">
      ${panel("Recorded subscription payments", `<dl class="kv"><dt>All time</dt><dd><b>${esc(inr(r.total))}</b> from ${r.records} payment${r.records === 1 ? "" : "s"}</dd><dt>This month</dt><dd><b>${esc(inr(r.thisMonth))}</b></dd></dl>${columns(r.byMonth, { fmt: inr, label: "Recorded payments by month" })}`,
        "These are the amounts you typed in when you activated or renewed a plan. They are not estimates and they are not bank records, so check them against your own payment records. A plan that was activated without an amount adds nothing here.")}
      ${panel("Latest recorded payments", r.recent.length ? `<ul class="hist">${r.recent.map(p => `<li><b>${esc(p.name)}</b> ${esc(inr(p.amount))} <span>${esc(p.action)} ${esc(fmtDateTime(p.at))}${p.expiryDate ? " · until " + esc(fmtDay(p.expiryDate)) : ""}</span></li>`).join("")}</ul>` : `<p class="hint">No payments recorded yet. When you activate or renew a plan, enter the amount received.</p>`)}
    </div>
    <div class="grid2">
      ${panel("Enquiries by month", S.enquiriesError ? `<p class="hint">Enquiries could not be loaded.</p>` : columns(A.enquiries.byMonth, { label: "Enquiries logged by month" }), "Only enquiries you logged by hand.")}
      ${panel("Enquiries by status", S.enquiriesError ? `<p class="hint">Enquiries could not be loaded.</p>` : barList(fromMap(A.enquiries.byStatus, ENQ_STATUS), { empty: "No enquiries logged yet." }))}
    </div>
    <div class="grid2">
      ${panel("Enquiries by type", S.enquiriesError ? `<p class="hint">Enquiries could not be loaded.</p>` : barList(fromMap(A.enquiries.byType, ENQ_TYPE), { empty: "No enquiries logged yet." }))}
      ${panel("Enquiries by source", S.enquiriesError ? `<p class="hint">Enquiries could not be loaded.</p>` : barList(fromMap(A.enquiries.bySource, ENQ_SOURCE), { empty: "No enquiries logged yet." }))}
    </div>
    <div class="grid2">
      ${panel("Bakers customers asked about", S.enquiriesError ? `<p class="hint">Enquiries could not be loaded.</p>` : barList(A.enquiries.topBakers.map(t => ({ label: t.name, value: t.count })), { empty: "No enquiry has been linked to a baker yet." }))}
      ${panel("Products per baker", barList(A.products.perBaker.map(t => ({ label: t.name, value: t.count })), { empty: "No products yet." }), `${A.products.onLive} product${A.products.onLive === 1 ? "" : "s"} on bakers who are on the website. ${A.products.bakersWithNone} baker${A.products.bakersWithNone === 1 ? " has" : "s have"} no products.`)}
    </div>
    <div class="grid2">
      ${panel("Blog", S.postsError ? `<p class="hint">Blog posts could not be loaded.</p>` : `<dl class="kv"><dt>Live</dt><dd>${A.blog.live}</dd><dt>Scheduled</dt><dd>${A.blog.scheduled}</dd><dt>Drafts</dt><dd>${A.blog.drafts}</dd></dl>${columns(A.blog.byMonth, { label: "Blog posts published by month" })}`,
        "<b>Page views are not tracked yet</b>, so no reader numbers are shown. Add a privacy-friendly counter later if you want them.")}
      ${panel("Promotion campaigns", S.promosError ? `<p class="hint">Campaigns could not be loaded.</p>` : `<h3 class="h3s">By status</h3>${barList(fromMap(A.promos.byStatus, PROMO_STATUS), { empty: "No campaigns recorded yet." })}<h3 class="h3s">By channel</h3>${barList(fromMap(A.promos.byChannel, PROMO_CHANNEL), { empty: "No campaigns recorded yet." })}`, "Campaign records only. They do not show how many sales or enquiries a campaign brought.")}
    </div>
    ${A.suppliers.total || S.vendorsError ? panel("Suppliers", S.vendorsError ? `<p class="hint">Suppliers could not be loaded.</p>` : `<dl class="kv"><dt>Recorded</dt><dd>${A.suppliers.total}</dd><dt>Approved</dt><dd>${A.suppliers.approved}</dd><dt>Waiting for a decision</dt><dd>${A.suppliers.pending}</dd></dl>`, "Approved Packaging suppliers switched to “Show on website” appear in the website’s Packaging section.") : ""}`;
}
