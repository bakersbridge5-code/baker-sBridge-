/* Baker's Bridge admin - shared state and small interface helpers. */
import { esc, friendly } from "./lib.js";

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* Browser storage can be blocked, so every use is wrapped. It is only used for the card/table choice. */
export const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
};

/* The one shared state object. */
export const S = {
  be: null,            // backend (Firebase, or a stand-in when testing)
  user: null,          // { uid, email }
  admin: null,         // record from admin_users
  bakers: [],          // all baker records
  cities: [],          // city records (slot limits)
  citiesError: false,  // true when the cities could not be read (for example the new security rules are not published yet)
  vendors: [],         // supplier records (Phase 3)
  enquiries: [],       // enquiry log (Phase 3)
  posts: [],           // blog posts, drafts included (Phase 3)
  promos: [],          // promotion campaigns (Phase 4)
  content: null,       // website content record site_content/homepage (Phase 4), or null when never saved
  vendorsError: false, enquiriesError: false, postsError: false, promosError: false, contentError: false,   // same idea as citiesError, for each new collection
  backupAt: 0,         // when a backup was downloaded in this session
  securityOk: null,    // result of the last security check in this session: true / false / null (not run)
  snap: null,          // { generatedAt, count, size } of the published copy
  loaded: false,
  view: store.get("bb.view") === "table" ? "table" : "cards",
  f: { q: "", city: "", ver: "", plan: "", sub: "", avail: "", pub: "" }
};

export function toast(msg, kind = "ok", ms = 4500) {
  const box = $("#toasts"); if (!box) return;
  const t = document.createElement("div");
  t.className = "toast " + kind; t.textContent = msg;
  box.appendChild(t);
  setTimeout(() => t.remove(), kind === "err" ? Math.max(ms, 8000) : ms);
}
export const fail = (e, prefix = "") => { console.error(e); toast((prefix ? prefix + " " : "") + friendly(e), "err"); };

/* Runs an async action while a button shows "Working…" and cannot be clicked twice. */
export async function busy(btn, fn, label = "Working…") {
  if (!btn || btn.disabled) return;
  const old = btn.innerHTML; btn.disabled = true; btn.innerHTML = esc(label);
  try { return await fn(); } finally { btn.disabled = false; btn.innerHTML = old; }
}

/* Confirmation dialog. Resolves true / false. */
export function confirmBox({ title, body, ok = "Confirm", danger = false }) {
  return new Promise(res => {
    const d = $("#dlgConfirm");
    d.innerHTML = `<form method="dialog" class="dlg-in sm"><h2>${esc(title)}</h2><div class="dlg-body">${body}</div>
      <div class="dlg-foot"><button class="btn ghost" value="no">Cancel</button><button class="btn ${danger ? "danger" : "gold"}" value="yes">${esc(ok)}</button></div></form>`;
    d.addEventListener("close", () => res(d.returnValue === "yes"), { once: true });
    d.returnValue = "no"; d.showModal();
  });
}

/* A filter drop-down for the toolbar of a list page. opts = [[value, text], ...] */
export const selectHtml = (id, label, opts, val) => `<label class="sr" for="${id}">${esc(label)}</label><select id="${id}"><option value="">${esc(label)}</option>${opts.map(([v, t]) => `<option value="${esc(v)}"${v === val ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`;

/* Plain label + input helper used by the forms. */
export const fld = (id, label, inner, { hint = "", err = "", cls = "" } = {}) =>
  `<div class="fld ${cls}"><label for="${id}">${label}</label>${inner}${hint ? `<p class="hint">${hint}</p>` : ""}<p class="ferr" id="e_${id}" role="alert">${esc(err)}</p></div>`;

export function setErrors(root, errs) {
  $$(".ferr", root).forEach(p => { p.textContent = ""; });
  $$("[aria-invalid]", root).forEach(x => x.removeAttribute("aria-invalid"));
  let first = null;
  for (const [k, m] of Object.entries(errs)) {
    const p = $("#e_" + k, root); if (p) p.textContent = m;
    const i = $("#" + k, root); if (i) { i.setAttribute("aria-invalid", "true"); first = first || i; }
  }
  if (first) first.focus();
}
