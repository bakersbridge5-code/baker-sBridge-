/* Baker's Bridge admin - Website Content: the few parts of the homepage that change often.
   An announcement strip, one promotional banner and up to three featured articles.
   Everything else on the website stays as it is. Nothing is shown to visitors until you press Save, and each part has its own on/off switch and dates. */
import { S, $, $$, toast, fail, busy, fld, setErrors } from "./ui.js";
import { esc, fmtDay, fmtDateTime, istToday, isImageRef, sortLive, isLive } from "./lib.js";
import { mergeContent, validateContent, contentLive, articleCard, postState } from "./lib-content.js";
import { who, chip, imgSrc } from "./data.js";
import { imageField, wireImageFields } from "./bakers.js";

/* The working copy lives here, so changes are not lost when you click to another page and come back.
   It is null when there is nothing unsaved. */
let draft = null;
const savedCopy = () => mergeContent(S.content);
const same = (a, b) => JSON.stringify({ ...a, updatedAt: 0, updatedBy: "" }) === JSON.stringify({ ...b, updatedAt: 0, updatedBy: "" });
const isDirty = () => !!draft && !same(draft, savedCopy());
export const resetContentDraft = () => { draft = null; };
window.addEventListener("beforeunload", e => { if (isDirty()) { e.preventDefault(); e.returnValue = ""; } });

const livePosts = () => S.posts.filter(p => postState(p).kind === "live").sort((a, b) => String(b.date).localeCompare(String(a.date)));

/* Why a part is, or is not, visible today. Based on the SAVED copy: that is what visitors get. */
function blockState(b, textKey, today) {
  if (!b.active) return ["", "Switched off"];
  if (!String(b[textKey] || "").trim()) return ["warn", "Needs " + (textKey === "text" ? "text" : "a heading")];
  if (b.start && b.start > today) return ["warn", "Starts " + fmtDay(b.start)];
  if (b.end && b.end < today) return ["bad", "Ended " + fmtDay(b.end)];
  return ["ok", "Showing on the website"];
}

export function contentPage(el) {
  const today = istToday(), saved = savedCopy();
  if (!draft) draft = JSON.parse(JSON.stringify(saved));
  const c = draft, A = c.announcement, B = c.banner;
  const sa = blockState(saved.announcement, "text", today), sb = blockState(saved.banner, "heading", today), liveNow = contentLive(saved, today);
  const posts = livePosts(), chosen = new Set(c.articles.map(a => a.slug)), choices = posts.filter(p => !chosen.has(p.slug));
  const order = sortLive(S.bakers.filter(isLive)).slice(0, 8);
  const staleSaved = saved.articles.filter(a => !S.postsError && !posts.some(p => p.slug === a.slug));
  /* each part has one on/off switch: a real checkbox, drawn as a switch */
  const switchRow = (id, label, on) => `<label class="sw"><input type="checkbox" id="${id}"${on ? " checked" : ""}><span class="sw-l"><span class="sr">${esc(label)}. </span><i class="s-on">On</i><i class="s-off">Off</i></span></label>`;
  const group = (title, inner) => `<fieldset class="ct-g"><legend>${title}</legend>${inner}</fieldset>`;
  const dates = (pre, o) => group("Schedule", `<div class="two">${fld(pre + "_start", "Show from (optional)", `<input id="${pre}_start" type="date" value="${esc(o.start)}">`, { hint: "Leave empty to start as soon as you save." })}${fld(pre + "_end", "Show until (optional)", `<input id="${pre}_end" type="date" value="${esc(o.end)}">`, { hint: "The last day it shows. Leave empty to keep showing it." })}</div>`);
  const secHead = (n, title, hint, right) => `<header class="ct-h"><span class="ct-n" aria-hidden="true">${n}</span><div class="ct-t"><h2>${title}</h2><p class="hint">${hint}</p></div><div class="ct-r">${right}</div></header>`;
  const nowItem = (title, s) => `<li class="${s[0] === "ok" ? "pass" : s[0] === "" ? "" : "warn"}"><span class="dot" aria-hidden="true"></span><div><b>${title}</b><small>${esc(s[1])}</small></div></li>`;
  el.innerHTML = `<div class="page-head ct-head"><div><h1>Website Content</h1><p class="sub">The parts of the homepage that change often: an announcement strip, one promotional banner and featured articles. The rest of the homepage stays as it is. Each part has its own switch, and nothing appears until you press Save.</p></div>
      <div class="actions"><span id="ctDirty" class="chip warn" role="status"${isDirty() ? "" : " hidden"}>Unsaved changes</span><button type="button" class="btn ghost" id="ctDiscard"${isDirty() ? "" : " disabled"}>Discard changes</button><button type="button" class="btn gold" id="ctSave"${S.contentError ? " disabled" : ""}>Save</button></div></div>
    ${S.contentError ? `<div class="note warn"><b>The saved website content could not be loaded.</b> Your Firebase security rules probably do not include the latest version yet. Paste the new <code>firestore.rules</code> into Firestore, Rules, and press Publish. Then reload this page.</div>` : ""}
    ${staleSaved.length ? `<div class="note warn" role="status"><b>${staleSaved.length === 1 ? "A featured article is" : staleSaved.length + " featured articles are"} no longer published:</b> ${staleSaved.map(a => esc(a.title || a.slug)).join(", ")}. The homepage still links to ${staleSaved.length === 1 ? "it" : "them"}. Remove ${staleSaved.length === 1 ? "it" : "them"} below and press Save.</div>` : ""}
    <section class="cs panel ct-now"><div class="ct-nowh"><h2>What visitors see today</h2><p class="hint">${saved.updatedAt ? `Last saved ${esc(fmtDateTime(saved.updatedAt))}${saved.updatedBy ? " by " + esc(saved.updatedBy) : ""}.` : "Nothing has been saved yet, so the homepage shows no extra content."} Dates use Indian time.</p></div>
      <ul class="checks nowlist">${nowItem("Announcement strip", sa)}${nowItem("Promotional banner", sb)}<li class="${liveNow.articles ? "pass" : ""}"><span class="dot" aria-hidden="true"></span><div><b>Featured articles</b><small>${liveNow.articles ? liveNow.articles + " shown" : "None chosen"}</small></div></li></ul></section>

    <div class="ctp"><div class="ctp-main">
    <section class="cs panel ct-sec">${secHead(1, "Announcement strip", "One short line across the top of the homepage, for example about festival ordering dates.", switchRow("c_ann_active", "Show the announcement", A.active))}
      <div class="ct-b">
        ${fld("c_ann_text", "Announcement text", `<input id="c_ann_text" value="${esc(A.text)}" maxlength="140" autocomplete="off">`, { hint: `<span id="n_ann_text">${A.text.length}</span> of 140 characters.` })}
        ${group("Button", `<div class="two">${fld("c_ann_linkLabel", "Button words (optional)", `<input id="c_ann_linkLabel" value="${esc(A.linkLabel)}" maxlength="30" autocomplete="off">`)}
          ${fld("c_ann_linkUrl", "Button link (optional)", `<input id="c_ann_linkUrl" value="${esc(A.linkUrl)}" maxlength="300" autocomplete="off" placeholder="#bakers or /blog/ or https://…">`, { hint: "A full https:// link, a page on this site starting with /, or #bakers to jump to a section." })}</div>`)}
        ${dates("c_ann", { start: A.start, end: A.end })}</div></section>

    <section class="cs panel ct-sec">${secHead(2, "Promotional banner", "One banner under the top of the homepage for a festival, offer or announcement. Only write what is true. Do not invent customer numbers, results or offers.", switchRow("c_ban_active", "Show the banner", B.active))}
      <div class="ct-b">
        ${fld("c_ban_heading", "Heading", `<input id="c_ban_heading" value="${esc(B.heading)}" maxlength="80" autocomplete="off">`, { hint: `<span id="n_ban_heading">${B.heading.length}</span> of 80 characters.` })}
        ${fld("c_ban_text", "Text (optional)", `<textarea id="c_ban_text" rows="2" maxlength="220">${esc(B.text)}</textarea>`, { hint: `<span id="n_ban_text">${B.text.length}</span> of 220 characters.` })}
        ${group("Picture", `<div class="ct-pic">${imageField("c_ban_image", "Banner picture", B.image, { shape: "wide" })}
          ${fld("c_ban_imageAlt", "Describe the picture", `<input id="c_ban_imageAlt" value="${esc(B.imageAlt)}" maxlength="150" autocomplete="off">`, { hint: "Needed when there is a picture. For Google and screen readers." })}</div>`)}
        ${group("Button", `<div class="two">${fld("c_ban_buttonLabel", "Button words (optional)", `<input id="c_ban_buttonLabel" value="${esc(B.buttonLabel)}" maxlength="30" autocomplete="off">`)}
          ${fld("c_ban_buttonUrl", "Button link (optional)", `<input id="c_ban_buttonUrl" value="${esc(B.buttonUrl)}" maxlength="300" autocomplete="off" placeholder="#bakers or /blog/ or https://…">`)}</div>`)}
        ${dates("c_ban", { start: B.start, end: B.end })}</div></section>

    <section class="cs panel ct-sec">${secHead(3, "Featured articles", "Up to three articles from the blog, shown on the homepage under “From the blog”. Only published articles can be chosen.", chip(c.articles.length ? "gold" : "", c.articles.length + " of 3 chosen"))}
      <div class="ct-b">
      <div id="ctArts">${c.articles.length ? `<ol class="artlist">${c.articles.map((a, i) => { const live = posts.some(p => p.slug === a.slug) || S.postsError; return `<li data-i="${i}"><span class="ar-n" aria-hidden="true">${i + 1}</span><span class="at"><b>${esc(a.title || a.slug)}</b><small>/blog/${esc(a.slug)}/${live ? "" : " · not published any more"}</small></span>
        <span class="aact"><button type="button" class="btn ghost sm" data-a="up" aria-label="Move ${esc(a.title || a.slug)} up"${i ? "" : " disabled"}>↑</button><button type="button" class="btn ghost sm" data-a="down" aria-label="Move ${esc(a.title || a.slug)} down"${i < c.articles.length - 1 ? "" : " disabled"}>↓</button><button type="button" class="btn ghost sm" data-a="rm" aria-label="Remove ${esc(a.title || a.slug)}">Remove</button></span></li>`; }).join("")}</ol>` : `<p class="ct-empty">No articles chosen.</p>`}</div>
      <p class="ferr" id="e_c_articles" role="alert"></p>
      <div class="inline-row"><label class="sr" for="ctPick">Choose an article to add</label><select id="ctPick"${choices.length && c.articles.length < 3 ? "" : " disabled"}><option value="">${S.postsError ? "Blog posts could not be loaded" : !posts.length ? "No published articles yet" : c.articles.length >= 3 ? "Three chosen (the most you can show)" : !choices.length ? "Every published article is chosen" : "Choose an article to add"}</option>${choices.map(p => `<option value="${esc(p.slug)}">${esc(p.title)}</option>`).join("")}</select>
        <button type="button" class="btn ghost" id="ctAddArt"${choices.length && c.articles.length < 3 ? "" : " disabled"}>Add article</button></div>
      <p class="hint">The card copies the article’s title, description and picture when you press Save, so press Save again after you edit an article.</p></div></section>

    <section class="cs panel ct-sec">${secHead(4, "Featured bakers and suppliers", "These follow the order set elsewhere, so there is nothing to switch here.", "")}
      <div class="ct-b ct-info">
      <p><b>Bakers.</b> There is no separate control, so the homepage order stays honest. Bakers show in the order below. The order comes from the website order number in <a href="#/plans">Plans &amp; Subscriptions</a> (Basic Growth priority) and the slot limits in <a href="#/cities">Cities</a>.</p>
      ${order.length ? `<ol class="artlist ro">${order.map(b => `<li><span class="at"><b>${esc(b.name)}</b><small>${esc(b.city)}</small></span><span class="aact">${chip(b.plan === "basic_growth" ? "gold" : "", b.plan === "basic_growth" ? "Basic Growth" : "Free")}</span></li>`).join("")}</ol>` : `<p class="hint">No baker is on the website yet.</p>`}
      <p><b>Suppliers.</b> There is no public supplier page yet, so there is nothing to feature. This will be added together with that page.</p></div></section>
    </div>

    <aside class="ctp-side"><section class="cs panel ct-prev"><h2>Preview</h2><p class="hint">An approximate picture of what visitors will see after you press Save. Parts that are switched off are not shown.</p><div id="ctPrev" class="pvbox"></div></section></aside></div>`;

  /* ----- read the form into the working copy ----- */
  const val = id => ($("#" + id, el) || {}).value || "", chk = id => !!($("#" + id, el) || {}).checked;
  const collect = () => {
    draft = { ...draft,
      announcement: { active: chk("c_ann_active"), text: val("c_ann_text").trim(), linkLabel: val("c_ann_linkLabel").trim(), linkUrl: val("c_ann_linkUrl").trim(), start: val("c_ann_start"), end: val("c_ann_end") },
      banner: { active: chk("c_ban_active"), heading: val("c_ban_heading").trim(), text: val("c_ban_text").trim(), image: val("c_ban_image"), imageAlt: val("c_ban_imageAlt").trim(), buttonLabel: val("c_ban_buttonLabel").trim(), buttonUrl: val("c_ban_buttonUrl").trim(), start: val("c_ban_start"), end: val("c_ban_end") } };
  };
  const preview = () => {
    const a = draft.announcement, b = draft.banner, parts = [];
    if (a.active && a.text) parts.push(`<div class="pv-ann"><span>${esc(a.text)}</span>${a.linkLabel && a.linkUrl ? `<span class="pv-btn">${esc(a.linkLabel)}</span>` : ""}</div>`);
    if (b.active && b.heading) parts.push(`<div class="pv-ban">${b.image && isImageRef(b.image) ? `<img src="${esc(imgSrc(b.image))}" alt="${esc(b.imageAlt)}">` : ""}<div><h3>${esc(b.heading)}</h3>${b.text ? `<p>${esc(b.text)}</p>` : ""}${b.buttonLabel && b.buttonUrl ? `<span class="pv-btn">${esc(b.buttonLabel)}</span>` : ""}</div></div>`);
    if (draft.articles.length) parts.push(`<div class="pv-arts"><h3>From the blog</h3><div class="pv-cards">${draft.articles.map(x => `<div class="pv-card">${x.image && isImageRef(x.image) ? `<img src="${esc(imgSrc(x.image))}" alt="">` : ""}<b>${esc(x.title)}</b>${x.description ? `<small>${esc(x.description)}</small>` : ""}</div>`).join("")}</div></div>`);
    $("#ctPrev", el).innerHTML = parts.length ? parts.join("") : `<p class="hint">Nothing is switched on, so the homepage shows no extra content.</p>`;
  };
  const touch = () => {
    collect(); preview();
    for (const [k, id] of [["ann_text", "c_ann_text"], ["ban_heading", "c_ban_heading"], ["ban_text", "c_ban_text"]]) { const n = $("#n_" + k, el); if (n) n.textContent = val(id).length; }
    const dirty = isDirty(); $("#ctDirty", el).hidden = !dirty; $("#ctDiscard", el).disabled = !dirty;
  };
  preview();
  el.oninput = e => { if (!e.target.closest("#ctPick")) touch(); };
  el.onchange = e => { if (!e.target.closest("#ctPick")) touch(); };
  // picture upload and removal change a hidden field without an input event, so watch the picture box
  const iw = $(".imgw", el); if (iw) new MutationObserver(touch).observe(iw, { childList: true, subtree: true });
  wireImageFields(el);

  /* ----- featured articles ----- */
  $("#ctAddArt", el).onclick = () => {
    const slug = $("#ctPick", el).value; if (!slug) return;
    const p = posts.find(x => x.slug === slug); if (!p || draft.articles.length >= 3) return;
    collect(); draft.articles = [...draft.articles, articleCard(p)]; contentPage(el);
  };
  $("#ctArts", el).onclick = e => {
    const b = e.target.closest("[data-a]"); if (!b) return; const i = Number(b.closest("[data-i]").dataset.i);
    collect(); const arr = [...draft.articles];
    if (b.dataset.a === "rm") arr.splice(i, 1); else { const j = b.dataset.a === "up" ? i - 1 : i + 1; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; }
    draft.articles = arr; contentPage(el);
  };

  /* ----- save and discard ----- */
  $("#ctDiscard", el).onclick = () => { draft = null; toast("Changes discarded."); contentPage(el); };
  $("#ctSave", el).onclick = async e => {
    collect();
    // refresh each article card from its post, so a changed title or picture is picked up
    const fresh = draft.articles.map(a => { const p = posts.find(x => x.slug === a.slug); return p ? articleCard(p) : a; });
    const doc = { announcement: draft.announcement, banner: draft.banner, articles: fresh };
    const errs = validateContent({ ...doc }, { posts: S.posts, today: istToday() });
    setErrors(el, Object.fromEntries(Object.entries(errs).map(([k, m]) => ["c_" + k, m])));
    if (Object.keys(errs).length) { toast("Please fix the highlighted fields.", "err"); return; }
    const rec = JSON.parse(JSON.stringify({ ...doc, updatedAt: Date.now() }));
    delete rec.updatedBy;   // this record is public, so no email address is kept in it
    await busy(e.currentTarget, async () => {
      try { await S.be.setContent(rec); S.content = rec; draft = null; toast("Saved. The homepage will show this within a minute."); contentPage(el); }
      catch (err) { fail(err, "Could not save."); }
    }, "Saving…");
  };
}
