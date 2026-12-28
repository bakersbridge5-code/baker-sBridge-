/* Baker's Bridge admin - Online Class: people who registered on /online-class/, and the follow-up with each one.
   The records live on the store server (store-api/src/class.js), not in Firebase. */
import { $, $$, store, toast, busy, confirmBox, fld, selectHtml } from "./ui.js";
import { esc, fmtDay, fmtDateTime } from "./lib.js";
import { chip } from "./data.js";
import { base, call } from "./digital.js";

const STATUS = { "": "New", messaged: "Messaged", joining: "Will join", attended: "Attended", no: "Not interested" };
const TONE = { "": "warn", messaged: "gold", joining: "ok", attended: "ok", no: "" }, LANG = { tamil: "Tamil", english: "English", either: "Tamil or English" };
const VIEW = [["all", "Registered", "Everyone"], ["", "New", "Not messaged yet"], ["messaged", "Messaged", "Waiting for an answer"], ["joining", "Will join", "Said yes"], ["attended", "Attended", "Came to the class"], ["no", "Not interested", "Said no"]];
const FIRST = "Hi {name}, this is Baker’s Bridge. Thank you for registering for our online class. The class fee is ₹399. We will send you the date and time here as soon as they are fixed.";
const C = { list: [], q: "", st: "all" };
const day = ms => fmtDay(new Date(ms + 19800000).toISOString().slice(0, 10));
const bad = e => { console.error(e); toast(e.message, "err"); };
const put = p => { const i = C.list.findIndex(x => x.phone === p.phone); if (i >= 0) C.list[i] = p; };
const text = () => store.get("bb.classMsg") || FIRST;

export async function classPage(el) {
  const head = `<div class="page-head"><div><h1>Online Class</h1><p class="sub">Everyone who registered for the class on your website. Message them, then note who will join.</p></div><div class="actions"><button type="button" class="btn ghost" id="clLink">Copy form link</button><button type="button" class="btn ghost" id="clRef">Refresh</button></div></div>`;
  const wire = () => {
    $("#clRef", el).onclick = () => classPage(el);
    $("#clLink", el).onclick = async () => { const link = location.origin + "/online-class/"; try { await navigator.clipboard.writeText(link); toast("Link copied. Send it to anyone who asks about the class."); } catch (e) { toast("The link is " + link, "ok", 15000); } };
  };
  el.innerHTML = head + `<p class="boot" role="status">Loading…</p>`; wire(); const mine = $("#clRef", el);
  try {
    if (!await base()) throw new Error("The store server is not connected yet.");
    const all = []; let next = "";
    do { const r = await call("GET", "/admin/class" + (next ? "?before=" + encodeURIComponent(next) : "")); all.push(...r.people); next = r.next; } while (next);
    C.list = all;
  } catch (e) {
    console.error(e); if (!mine.isConnected) return;
    el.innerHTML = head + `<div class="note warn"><b>The list could not load.</b> ${esc(e.message)}</div>`; wire(); return;
  }
  if (mine.isConnected) { el.innerHTML = head + `<div id="clPage"></div>`; wire(); page($("#clPage", el)); }   // unless another page was opened while loading
}

function page(el) {
  el.innerHTML = `<div class="stats" style="grid-template-columns:repeat(auto-fit,minmax(145px,1fr))">${VIEW.map(([k, t, s]) => `<button type="button" class="stat cs statbtn" data-st="${k}"><span>${t}</span><b>${C.list.filter(p => k === "all" || p.status === k).length}</b><small>${s}</small></button>`).join("")}</div>
    <div class="cs" style="padding:16px;margin-bottom:16px">${fld("clMsg", "Message to send", `<textarea id="clMsg" rows="3" maxlength="1500">${esc(text())}</textarea>`, { hint: "The WhatsApp button opens a chat with this message ready to send. {name} becomes the person’s name. When the date and time are fixed, write them here. It is saved in this browser." })}</div>
    <div class="toolbar cs"><label class="sr" for="clQ">Search</label><input id="clQ" type="search" placeholder="Search by name, number, town or topic" value="${esc(C.q)}"></div><div id="clBox"></div>`;
  const again = () => page(el);
  $("#clMsg", el).oninput = e => store.set("bb.classMsg", e.target.value.trim());
  $("#clQ", el).oninput = e => { C.q = e.target.value; draw(el); };
  $$(".statbtn", el).forEach(b => b.onclick = () => { C.st = b.dataset.st; draw(el); });
  $("#clBox", el).onclick = e => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const p = C.list.find(x => x.phone === b.closest("[data-p]").dataset.p);
    if (b.dataset.act === "open") openPerson(p, again); else message(p, b, again);
  };
  draw(el);
}

function draw(el) {
  $$(".statbtn", el).forEach(b => b.setAttribute("aria-pressed", String(b.dataset.st === C.st)));
  const box = $("#clBox", el), s = C.q.trim().toLowerCase(), list = C.list.filter(p => (C.st === "all" || p.status === C.st) && (!s || [p.name, p.phone, p.city, p.learn, p.note].join(" ").toLowerCase().includes(s)));
  if (!C.list.length) { box.innerHTML = `<div class="empty cs"><h3>Nobody yet</h3><p>Press “Copy form link” and send the link to people who ask about the class. They will show here when they register.</p></div>`; return; }
  if (!list.length) { box.innerHTML = `<div class="empty cs"><h3>Nothing here</h3><p>Try another group or search.</p></div>`; return; }
  box.innerHTML = `<p class="count" aria-live="polite">${list.length} of ${C.list.length}</p><div class="tablewrap cs"><table class="tbl"><thead><tr><th>Registered</th><th>Person</th><th>Language</th><th>Wants to learn</th><th>Follow-up</th><th></th></tr></thead><tbody>${list.map(p => `<tr data-p="${esc(p.phone)}">
    <td>${esc(day(p.createdAt))}${p.againAt ? `<br><small>Again ${esc(day(p.againAt))}</small>` : ""}</td><td><b>${esc(p.name)}</b><br><small>+${esc(p.phone)}${p.city ? " · " + esc(p.city) : ""}</small></td><td>${esc(LANG[p.language] || "—")}</td><td class="msg">${esc(p.learn || "—")}</td>
    <td>${chip(TONE[p.status], STATUS[p.status])}${p.messagedAt ? `<br><small>Messaged ${esc(day(p.messagedAt))}</small>` : ""}${p.note ? `<br><small>${esc(p.note)}</small>` : ""}</td>
    <td class="tact"><div style="display:grid;gap:6px"><button type="button" class="btn ghost sm" data-act="wa">WhatsApp</button><button type="button" class="btn ghost sm" data-act="open">Update</button></div></td></tr>`).join("")}</tbody></table></div>`;
}

async function message(p, btn, done) {
  const tab = window.open("", "_blank"), url = `https://wa.me/${p.phone}?text=${encodeURIComponent(text().replaceAll("{name}", () => p.name))}`;   // opened now, because browsers block a window that opens later
  await busy(btn, async () => {
    try { put(await call("POST", `/admin/class/${p.phone}/messaged`, {})); if (tab) { tab.opener = null; tab.location.href = url; } else location.href = url; done(); }
    catch (e) { if (tab) tab.close(); bad(e); }
  });
}

function openPerson(p, done) {
  const d = $("#dlg");
  d.innerHTML = `<form class="dlg-in" novalidate><div class="dlg-head"><div><h2>${esc(p.name)}</h2><p class="sub">+${esc(p.phone)} · Registered ${esc(fmtDateTime(p.createdAt))}</p></div><button type="button" class="x" data-close aria-label="Close">×</button></div><div class="dlg-body">
    ${p.learn ? `<p><b>Wants to learn:</b> ${esc(p.learn)}</p>` : ""}
    ${fld("cl_s", "Follow-up", selectHtml("cl_s", STATUS[""], Object.entries(STATUS).filter(([k]) => k), p.status))}
    ${fld("cl_n", "Private note (only you see this)", `<input id="cl_n" maxlength="500" value="${esc(p.note)}">`)}
    </div><div class="dlg-foot"><button type="button" class="btn ghost danger-t" id="cl_del" style="margin-right:auto">Delete</button><button type="button" class="btn ghost" data-close>Close</button><button type="submit" class="btn gold" id="cl_save">Save</button></div></form>`;
  $$("[data-close]", d).forEach(x => x.onclick = () => d.close());
  $("form", d).onsubmit = async e => {
    e.preventDefault();
    await busy($("#cl_save", d), async () => { try { put(await call("PUT", "/admin/class/" + p.phone, { status: $("#cl_s", d).value, note: $("#cl_n", d).value })); toast("Saved."); d.close(); done(); } catch (x) { bad(x); } }, "Saving…");
  };
  $("#cl_del", d).onclick = async () => {
    if (!await confirmBox({ title: "Delete this registration?", ok: "Delete", danger: true, body: `<p><b>${esc(p.name)}</b> will be erased from the class list. This cannot be undone.</p>` })) return;
    try { await call("DELETE", "/admin/class/" + p.phone); C.list = C.list.filter(x => x.phone !== p.phone); toast("Deleted."); d.close(); done(); } catch (x) { bad(x); }
  };
  d.showModal();
}
