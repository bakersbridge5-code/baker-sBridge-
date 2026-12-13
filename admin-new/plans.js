/* Baker's Bridge admin - Plans & Subscriptions page and the subscription dialog. Everything is entered by hand: no payment is collected here. */
import { S, $, $$, fail, busy, confirmBox, fld, setErrors } from "./ui.js";
import { esc, tidyCity, PLAN_PRICE, PLAN_LIMIT, FREE_MAX, BASIC_MIN, DUE_DAYS, istToday, addMonths, fmtDay, fmtDateTime, subState, validateSubForm, subActivate, subEdit, subExpire, subFree, paymentsTotal } from "./lib.js";
import { byId, saveBaker, chip, planChip, subChip, logoEl, who } from "./data.js";

const stateChip = b => { const s = subState(b); return s.kind === "free" ? chip("", "Free") : chip({ active: "ok", due: "warn", expired: "bad", undated: "warn" }[s.kind], s.label); };
const left = b => { const s = subState(b); if (s.daysLeft == null) return ""; return s.daysLeft < 0 ? `${-s.daysLeft} day${s.daysLeft === -1 ? "" : "s"} ago` : s.daysLeft === 0 ? "today" : `${s.daysLeft} day${s.daysLeft === 1 ? "" : "s"} left`; };

export function plansPage(el) {
  const f = { q: "", plan: "", st: "", city: "" };
  const B = S.bakers, ks = B.map(b => subState(b).kind);
  const count = k => ks.filter(x => x === k).length, total = paymentsTotal(B);
  el.innerHTML = `<div class="page-head"><div><h1>Plans &amp; Subscriptions</h1><p class="sub">Assign plans and record subscriptions by hand. No payment is collected on this website.</p></div></div>
    <div class="stats">
      <div class="stat cs"><span>Active subscriptions</span><b>${count("active") + count("due") + count("undated")}</b></div>
      <div class="stat cs"><span>Renewal due in ${DUE_DAYS} days</span><b>${count("due")}</b></div>
      <div class="stat cs"><span>Expired</span><b>${count("expired")}</b></div>
      <div class="stat cs"><span>Payments you have recorded</span><b>₹${total.toLocaleString("en-IN")}</b></div></div>
    <p class="hint soonnote">The payments total adds up only the amounts you typed in when you activated or renewed a plan. It is not an estimate.</p>
    <section class="cs panel"><h2>The two plans</h2><div class="grid2">
      <div><h3>Free: Standard listing</h3><p><b>₹0</b></p><ul class="bul"><li>Baker profile</li><li>Maximum ${FREE_MAX} product listings</li><li>Standard city listing</li><li>Contact and WhatsApp enquiries</li><li>Free verification after document approval</li></ul></div>
      <div><h3>Basic Growth</h3><p><b>₹${PLAN_PRICE}/month</b></p><ul class="bul"><li>More than ${FREE_MAX} product listings (you set the number, ${PLAN_LIMIT.basic_growth} to start)</li><li>Priority visibility on the website</li><li>Promotional opportunities through Baker’s Bridge Instagram</li><li>Website advertising and promotional exposure</li><li>Increased visibility within the baker’s city</li></ul></div></div></section>
    <div class="toolbar cs">
      <label class="sr" for="plQ">Search bakers</label><input id="plQ" type="search" placeholder="Search by baker or city">
      <label class="sr" for="plPlan">Plan</label><select id="plPlan"><option value="">All plans</option><option value="free">Free</option><option value="basic_growth">Basic Growth</option></select>
      <label class="sr" for="plSt">Subscription</label><select id="plSt"><option value="">Any subscription</option><option value="active">Active</option><option value="due">Renewal due in ${DUE_DAYS} days</option><option value="expired">Expired</option><option value="undated">No dates set</option></select></div>
    <div id="plRes"></div>`;
  const draw = () => {
    const q = f.q.trim().toLowerCase();
    const list = B.filter(b => (!q || (b.name + " " + b.city).toLowerCase().includes(q)) && (!f.plan || b.plan === f.plan) && (!f.st || subState(b).kind === f.st))
      .sort((a, b) => String(a.name).localeCompare(String(b.name), "en", { sensitivity: "base" }));
    $("#plRes", el).innerHTML = !B.length ? `<div class="empty cs"><h3>No bakers yet</h3><p>Add a baker first. Then you can assign a plan here.</p></div>`
      : !list.length ? `<div class="empty cs"><h3>No bakers match</h3><p>Try a different search or filter.</p></div>`
      : `<div class="tablewrap cs"><table class="tbl"><thead><tr><th>Baker</th><th>City</th><th>Plan</th><th>Subscription</th><th>Starts</th><th>Ends</th><th>Products</th><th></th></tr></thead><tbody>${list.map(b => {
        const s = b.subscription;
        return `<tr data-id="${esc(b.id)}"><td><div class="tname">${logoEl(b, "sm")}<span>${esc(b.name)}</span></div></td><td>${esc(tidyCity(b.city))}</td><td>${planChip(b)}</td><td>${stateChip(b)}</td>
          <td>${esc(b.plan === "basic_growth" ? fmtDay(s.startDate) || "—" : "—")}</td><td>${b.plan === "basic_growth" && fmtDay(s.expiryDate) ? `${esc(fmtDay(s.expiryDate))}<br><small>${esc(left(b))}</small>` : "—"}</td>
          <td>${b.products.length}/${b.productLimit}</td><td class="tact"><button type="button" class="btn ghost sm" data-act="manage">Manage</button></td></tr>`; }).join("")}</tbody></table></div>`;
  };
  draw();
  $("#plQ", el).oninput = e => { f.q = e.target.value; draw(); };
  $("#plPlan", el).onchange = e => { f.plan = e.target.value; draw(); };
  $("#plSt", el).onchange = e => { f.st = e.target.value; draw(); };
  el.onclick = e => { const bt = e.target.closest("[data-act=manage]"); if (bt) openSubscription(bt.closest("[data-id]").dataset.id, () => plansPage(el)); };
}

const ACTION_NAME = { activated: "Activated", renewed: "Renewed", edited: "Dates or limit edited", "marked expired": "Marked expired", "expired, moved to Free": "Expired and moved to Free", "moved to Free": "Moved to Free" };

export function openSubscription(id, done) {
  const b0 = byId(id); if (!b0) return;
  const d = $("#dlg"); let view = "overview";
  const shell = (b, title, body, foot) => `<form class="dlg-in" id="subForm" novalidate><div class="dlg-head"><div><h2>${esc(title)}</h2><p class="sub">${esc(b.name)} · ${esc(tidyCity(b.city))}</p></div><button type="button" class="x" data-close aria-label="Close">×</button></div><div class="dlg-body">${body}</div><div class="dlg-foot">${foot}</div></form>`;
  const wire = () => { $$("[data-close]", d).forEach(x => x.onclick = () => d.close()); const fm = $("#subForm", d); if (fm) fm.onsubmit = e => e.preventDefault(); $$("[data-go]", d).forEach(x => x.onclick = () => { view = x.dataset.go; draw(); }); };

  const overview = () => {
    const b = byId(id), s = b.subscription, st = subState(b), basic = b.plan === "basic_growth";
    const history = [...s.history].reverse();
    const kv = `<dl class="kv"><dt>Plan</dt><dd>${planChip(b)} ${stateChip(b)}</dd>
      ${basic ? `<dt>Starts</dt><dd>${esc(fmtDay(s.startDate) || "Not set")}</dd><dt>Ends</dt><dd>${esc(fmtDay(s.expiryDate) || "Not set")}${st.daysLeft != null ? ` <small>(${esc(left(b))})</small>` : ""}</dd>` : ""}
      <dt>Products</dt><dd>${b.products.length} of ${b.productLimit} used</dd></dl>`;
    const note = st.kind === "expired" ? `<p class="note warn">${st.auto ? "The end date has passed" : "This subscription was marked expired"}, but the baker is still on Basic Growth. Press “Mark as expired” to move them to Free, or “Renew” if they have paid again.</p>` : st.kind === "undated" ? `<p class="note warn">This baker is on Basic Growth but no dates are recorded. Use “Edit dates or limit”.</p>` : "";
    const hist = history.length ? `<h3 class="h3s">History</h3><ul class="hist">${history.map(h => `<li><b>${esc(ACTION_NAME[h.action] || h.action)}</b> <span>${esc(fmtDateTime(h.at))}${h.byEmail ? ` · ${esc(h.byEmail)}` : ""}</span>
        <small>${[h.startDate && h.expiryDate ? `${fmtDay(h.startDate)} to ${fmtDay(h.expiryDate)}` : "", Number(h.amount) > 0 ? `₹${Number(h.amount).toLocaleString("en-IN")} received` : "", h.note || ""].filter(Boolean).map(esc).join(" · ")}</small></li>`).join("")}</ul>` : `<p class="hint">No subscription history yet.</p>`;
    d.innerHTML = shell(b, "Plan and subscription", `${kv}${note}${hist}`, basic
      ? `<button type="button" class="btn ghost" data-close>Close</button><button type="button" class="btn ghost" data-go="edit">Edit dates or limit</button><button type="button" class="btn ghost danger-t" data-go="free">Move to Free</button><button type="button" class="btn ghost danger-t" data-go="expire">Mark as expired</button><button type="button" class="btn gold" data-go="activate">Renew</button>`
      : `<button type="button" class="btn ghost" data-close>Close</button><button type="button" class="btn gold" data-go="activate">Activate Basic Growth</button>`);
    wire();
  };

  const form = kind => {
    const b = byId(id), s = b.subscription, basic = b.plan === "basic_growth";
    const today = istToday(), renewing = basic && subState(b).kind !== "expired" && s.expiryDate && s.expiryDate >= today;
    const start0 = kind === "edit" ? s.startDate : renewing ? s.expiryDate : today;
    const lim0 = basic ? b.productLimit : PLAN_LIMIT.basic_growth;
    let body = "", foot = "", title = "";
    const note = fld("s_note", "Note (optional, for example the UPI reference)", `<input id="s_note" maxlength="120" autocomplete="off">`);
    const limit = fld("s_productLimit", `Product limit (${BASIC_MIN} to 100)`, `<input id="s_productLimit" type="number" min="${BASIC_MIN}" max="100" step="1" value="${lim0}">`, { hint: `Basic Growth allows more than ${FREE_MAX} products. ${PLAN_LIMIT.basic_growth} is the usual number.` });
    if (kind === "activate") {
      title = basic ? "Renew Basic Growth" : "Activate Basic Growth";
      body = `<p class="note">Record a payment you have already received. Nothing is charged from here. Basic Growth is ₹${PLAN_PRICE} a month.</p>
        <div class="two">${fld("s_startDate", "Start date", `<input id="s_startDate" type="date" value="${start0}">`)}${fld("s_months", "For how many months", `<select id="s_months">${[1, 2, 3, 6, 12].map(m => `<option value="${m}">${m}</option>`).join("")}</select>`)}</div>
        <div class="two">${fld("s_expiryDate", "Expiry date", `<input id="s_expiryDate" type="date" value="${addMonths(start0, 1)}">`, { hint: "Worked out for you. You can change it." })}${fld("s_amount", "Amount received in ₹ (optional)", `<input id="s_amount" inputmode="numeric" placeholder="for example ${PLAN_PRICE}" maxlength="6">`, { hint: "Leave empty if you are not recording a payment." })}</div>
        ${limit}${note}`;
      foot = `<button type="button" class="btn ghost" data-go="overview">Back</button><button type="submit" class="btn gold" id="sSave">${basic ? "Save renewal" : "Activate"}</button>`;
    } else if (kind === "edit") {
      title = "Edit dates or limit";
      body = `<p class="note">Use this to correct a date or change the product limit. It does not record a payment.</p>
        <div class="two">${fld("s_startDate", "Start date", `<input id="s_startDate" type="date" value="${esc(s.startDate)}">`)}${fld("s_expiryDate", "Expiry date", `<input id="s_expiryDate" type="date" value="${esc(s.expiryDate)}">`)}</div>${limit}${note}`;
      foot = `<button type="button" class="btn ghost" data-go="overview">Back</button><button type="submit" class="btn gold" id="sSave">Save</button>`;
    } else if (kind === "expire") {
      title = "Mark as expired";
      const over = b.products.length > FREE_MAX;
      body = `<p>Use this when the baker has not renewed. Their subscription is recorded as expired.</p>
        <label class="ck"><input type="checkbox" id="s_downgrade"${over ? " disabled" : " checked"}> Also move them to the Free plan now (${FREE_MAX} products, priority removed)</label>
        ${over ? `<p class="note warn">${esc(b.name)} has ${b.products.length} products and Free allows ${FREE_MAX}. Hide or delete ${b.products.length - FREE_MAX} first, then come back. For now you can record the expiry and keep the plan.</p>` : ""}
        <p class="ferr" id="e_s_downgrade" role="alert"></p>${note}`;
      foot = `<button type="button" class="btn ghost" data-go="overview">Back</button><button type="submit" class="btn danger" id="sSave">Mark as expired</button>`;
    } else {
      title = "Move to Free";
      body = `<p>This ends the Basic Growth plan. <b>${esc(b.name)}</b> keeps their profile, but only the first ${FREE_MAX} products stay on the website and priority placement is removed.</p><p class="ferr" id="e_s_products" role="alert"></p>${note}`;
      foot = `<button type="button" class="btn ghost" data-go="overview">Back</button><button type="submit" class="btn danger" id="sSave">Move to Free</button>`;
    }
    d.innerHTML = shell(b, title, body, foot); wire();
    if (kind === "activate") {
      const calc = () => { const s0 = $("#s_startDate", d).value, m = Number($("#s_months", d).value); if (s0) $("#s_expiryDate", d).value = addMonths(s0, m); };
      $("#s_startDate", d).onchange = calc; $("#s_months", d).onchange = calc;
    }
    $("#subForm", d).onsubmit = async e => {
      e.preventDefault();
      const g = k => { const el2 = $("#s_" + k, d); return el2 ? (el2.type === "checkbox" ? el2.checked : el2.value.trim()) : ""; };
      const fv = { startDate: g("startDate"), expiryDate: g("expiryDate"), productLimit: g("productLimit"), amount: g("amount"), note: g("note"), downgrade: g("downgrade") === true };
      const errs = validateSubForm(kind, byId(id), fv); setErrors(d, Object.fromEntries(Object.entries(errs).map(([k, m]) => ["s_" + k, m])));
      if (Object.keys(errs).length) return;
      const cur = byId(id);
      const patch = { activate: subActivate, edit: subEdit, expire: subExpire, free: subFree }[kind](cur, fv, who());
      const msg = { activate: `${cur.name} is on Basic Growth until ${fmtDay(fv.expiryDate)}.`, edit: "Saved.", expire: `${cur.name}’s subscription is marked expired.`, free: `${cur.name} is now on the Free plan.` }[kind];
      if (kind === "free" && !(await confirmBox({ title: "Move to Free?", ok: "Move to Free", danger: true, body: `<p>${esc(cur.name)} will lose priority placement and any products beyond ${FREE_MAX} will stop showing.</p>` }))) return;
      await busy($("#sSave", d), async () => {
        try { await saveBaker(id, { ...cur, ...patch }, msg); view = "overview"; draw(); } catch (err) { fail(err, "Could not save."); }
      }, "Saving…");
    };
  };
  const draw = () => view === "overview" ? overview() : form(view);
  const hash0 = location.hash; d.addEventListener("close", () => { if (done && location.hash === hash0) done(); }, { once: true });
  draw(); d.showModal();
}
