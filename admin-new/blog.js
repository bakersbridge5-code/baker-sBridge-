/* Baker's Bridge admin - Blog Management: write, draft, publish and unpublish posts, and move the old posts over.
   Publishing works like this: pressing Publish saves the post in Firebase. A scheduled GitHub job (sync-blog.yml) copies every
   published post into the website's _posts folder about once an hour, or straight away when you run it by hand. */
import { S, $, $$, toast, fail, busy, confirmBox, fld, setErrors, selectHtml } from "./ui.js";
import { esc, fmtDay, fmtDateTime, istToday } from "./lib.js";
import { POST_STATUS, emptyPost, validatePost, buildPost, postState, postSlug, tagsFromText, mdToHtml, readMinutes, diffPost, newId } from "./lib-content.js";
import { chip } from "./data.js";
import { imageField, wireImageFields, uploadImage, uploadReady, uploadMsg } from "./bakers.js";

const SITE = "https://www.bakersbridge.in";
const F = { q: "", st: "", cat: "" };
const live = {};            // id -> true / false, filled by "Check what is live"
const byId = id => S.posts.find(p => p.id === id);
const clean = rec => JSON.parse(JSON.stringify((({ id, ...r }) => r)(rec)));
const toForm = p => ({ ...p, tags: [...(p.tags || [])] });

async function save(rec) {
  const doc = clean({ ...rec, updatedAt: Date.now() });
  await S.be.setPost(rec.id, doc);
  const full = { id: rec.id, ...doc }, i = S.posts.findIndex(p => p.id === rec.id);
  if (i >= 0) S.posts[i] = full; else S.posts.push(full);
  return full;
}

const stateOf = p => postState(p);
const stateChip = p => { const s = stateOf(p); return s.kind === "draft" ? chip("", "Draft") : s.kind === "scheduled" ? chip("warn", "Scheduled " + fmtDay(s.date)) : chip("ok", "Published"); };
const liveChip = p => { const s = stateOf(p); if (s.kind !== "live" || live[p.id] === undefined) return ""; return live[p.id] ? chip("ok", "On the website") : chip("warn", "Not on the website yet"); };
const categories = () => [...new Set(S.posts.map(p => p.category).filter(Boolean))].sort();
const HOW = `Pressing <b>Publish</b> saves the post here. A scheduled job on GitHub then copies published posts to the website, about once an hour. To publish straight away, open GitHub, then <b>Actions</b>, then <b>Sync blog from Firebase</b>, then <b>Run workflow</b>. Drafts stay private. A post dated in the future appears on that day.`;
const PUBLISHED_MSG = p => postState(p).kind === "scheduled"
  ? `“${p.title}” is scheduled for ${fmtDay(p.date)}. It will appear on the website on that day.`
  : `“${p.title}” is published here. It reaches the website at the next sync (about an hour). To publish now, run “Sync blog from Firebase” in GitHub, Actions.`;

function filtered() {
  const s = F.q.trim().toLowerCase();
  return S.posts.filter(p => (!s || [p.title, p.slug, p.category, (p.tags || []).join(" ")].join(" ").toLowerCase().includes(s)) && (!F.st || stateOf(p).kind === F.st) && (!F.cat || p.category === F.cat))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(a.title).localeCompare(String(b.title)));
}

export function blogPage(el) {
  el.innerHTML = `<div class="page-head"><div><h1>Blog Management</h1><p class="sub">Write articles, keep drafts, and publish them to the website blog.</p></div>
      <div class="actions"><button type="button" class="btn ghost" id="bgCheck">Check what is live</button><button type="button" class="btn gold" id="bgAdd"${S.postsError ? " disabled" : ""}>+ New post</button></div></div>
    ${S.postsError ? `<div class="note warn"><b>The blog posts could not be loaded.</b> Your Firebase security rules probably do not include the latest version yet. Paste the new <code>firestore.rules</code> into Firestore, Rules, and press Publish. Then reload this page.</div>` : ""}
    <p class="note">${HOW}</p>
    <div id="bgLegacy"></div>
    <div class="toolbar cs"><label class="sr" for="bgQ">Search posts</label><input id="bgQ" type="search" placeholder="Search by title, address or category" value="${esc(F.q)}">
      ${selectHtml("bgSt", "All posts", [["draft", "Drafts"], ["live", "Published"], ["scheduled", "Scheduled"]], F.st)}${selectHtml("bgCat", "All categories", categories().map(c => [c, c]), F.cat)}</div>
    <div id="bgRes"></div>`;
  const again = () => blogPage(el);
  const draw = () => {
    const list = filtered(), box = $("#bgRes", el);
    if (!S.posts.length) { box.innerHTML = `<div class="empty cs"><h3>No posts here yet</h3><p>Write your first post, or move your existing posts over (the box above, if it appears).</p></div>`; return; }
    if (!list.length) { box.innerHTML = `<div class="empty cs"><h3>No posts match</h3><p>Try a different search or clear a filter.</p></div>`; return; }
    box.innerHTML = `<p class="count" aria-live="polite">${list.length} of ${S.posts.length} post${S.posts.length === 1 ? "" : "s"}</p>
      <div class="tablewrap cs"><table class="tbl"><thead><tr><th>Post</th><th>Category</th><th>Date</th><th>Status</th><th></th></tr></thead><tbody>${list.map(p => {
        const st = stateOf(p).kind;
        return `<tr data-id="${esc(p.id)}"><td><b>${esc(p.title)}</b><br><small>/blog/${esc(p.slug)}/</small></td><td>${esc(p.category || "—")}</td><td>${esc(fmtDay(p.date))}</td><td>${stateChip(p)} ${liveChip(p)}</td>
          <td class="tact"><button type="button" class="btn ghost sm" data-act="edit">Edit</button>${st === "draft" ? `<button type="button" class="btn ghost sm" data-act="publish">Publish</button>` : `<button type="button" class="btn ghost sm" data-act="unpublish">Unpublish</button>`}${st === "live" ? `<a class="btn ghost sm" href="/blog/${esc(p.slug)}/" target="_blank" rel="noopener">View</a>` : ""}<button type="button" class="btn ghost sm danger-t" data-act="delete">Delete</button></td></tr>`; }).join("")}</tbody></table></div>`;
  };
  draw(); legacyPanel($("#bgLegacy", el), again);
  $("#bgAdd", el).onclick = () => openPost(null, again);
  $("#bgQ", el).oninput = e => { F.q = e.target.value; draw(); };
  $("#bgSt", el).onchange = e => { F.st = e.target.value; draw(); };
  $("#bgCat", el).onchange = e => { F.cat = e.target.value; draw(); };
  $("#bgCheck", el).onclick = e => busy(e.currentTarget, async () => {
    const targets = S.posts.filter(p => stateOf(p).kind === "live");
    if (!targets.length) { toast("No published posts to check yet."); return; }
    await Promise.all(targets.map(async p => { try { const r = await fetch(`/blog/${p.slug}/`, { cache: "no-store" }); live[p.id] = r.ok; } catch (err) { live[p.id] = false; } }));
    const n = targets.filter(p => live[p.id]).length;
    toast(n === targets.length ? `All ${n} published post${n === 1 ? " is" : "s are"} on the website.` : `${n} of ${targets.length} published posts are on the website. The rest appear after the next sync.`, n === targets.length ? "ok" : "warn", 8000);
    draw();
  }, "Checking…");
  el.onclick = async e => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const p = byId(b.closest("[data-id]").dataset.id); if (!p) return;
    const act = b.dataset.act;
    if (act === "edit") { openPost(p.id, again); return; }
    if (act === "delete") {
      if (!(await confirmBox({ title: "Delete this post?", ok: "Delete post", danger: true, body: `<p>Delete <b>${esc(p.title)}</b> for good?${p.status === "published" ? " It is published, so it will be removed from the website at the next sync and its address will stop working." : ""} To keep it, use Unpublish instead.</p>` }))) return;
      try { await S.be.deletePost(p.id); S.posts = S.posts.filter(x => x.id !== p.id); toast("Post deleted."); } catch (err) { fail(err, "Could not delete."); }
      again(); return;
    }
    const intent = act, f = toForm(p), errs = validatePost(f, S.posts.filter(x => x.id !== p.id), intent);
    if (Object.keys(errs).length) { toast(`Cannot ${intent} yet: ${Object.values(errs)[0]} Open the post with Edit to fix it.`, "err", 9000); return; }
    await busy(b, async () => {
      try { const rec = await save(buildPost(p, f, intent)); toast(intent === "publish" ? PUBLISHED_MSG(rec) : `“${p.title}” is unpublished. It is taken off the website at the next sync.`, "ok", 10000); } catch (err) { fail(err, "Could not save."); }
    });
    again();
  };
}

/* ---------- moving the old posts over ---------- */
async function legacyPanel(box, again) {
  let list;
  try { const r = await fetch("migration/posts.json", { cache: "no-store" }); if (!r.ok) return; list = await r.json(); if (!Array.isArray(list) || !list.length) return; } catch (e) { return; }
  const rows = list.map(r => { const saved = S.posts.find(p => p.id === r.id); return { r, saved, diffs: saved ? diffPost(r, saved) : null }; });
  const todo = rows.filter(x => !x.saved), bad = rows.filter(x => x.saved && x.diffs.length);
  if (!todo.length && !bad.length) { box.innerHTML = `<p class="note ok">✓ Your ${rows.length} existing post${rows.length === 1 ? "" : "s"} from the old admin ${rows.length === 1 ? "is" : "are"} here and match the originals. Edit blog posts only in this admin from now on.</p>`; return; }
  box.innerHTML = `<section class="cs panel"><h2>Move your existing posts here</h2>
    <p>${todo.length ? `${todo.length} post${todo.length === 1 ? "" : "s"} from the old admin ${todo.length === 1 ? "has" : "have"} not been moved yet.` : "All posts are moved, but some differ from the originals."} Moving copies the text exactly and keeps each web address. Nothing on the website changes, and nothing in the old admin is deleted.</p>
    <div class="tablewrap"><table class="tbl"><thead><tr><th>Post</th><th>Web address</th><th>In this admin</th><th>Check against the original</th></tr></thead><tbody>${rows.map(({ r, saved, diffs }) => `<tr><td><b>${esc(r.title)}</b></td><td><small>/blog/${esc(r.slug)}/</small></td>
      <td>${saved ? chip("ok", "Moved") : chip("", "Not yet")}</td><td>${!saved ? "—" : diffs.length ? `${chip("bad", diffs.length + " difference" + (diffs.length === 1 ? "" : "s"))}<ul class="diffs">${diffs.map(d => `<li><code>${esc(d.field)}</code>: original <q>${esc(String(d.original))}</q>, now <q>${esc(String(d.saved))}</q></li>`).join("")}</ul>` : chip("ok", "All fields match")}</td></tr>`).join("")}</tbody></table></div>
    <div class="actions"><button type="button" class="btn gold" id="lgGo"${todo.length && !S.postsError ? "" : " disabled"}>${todo.length ? `Move ${todo.length} post${todo.length === 1 ? "" : "s"} here` : "Everything is moved"}</button></div></section>`;
  $("#lgGo", box).onclick = e => busy(e.currentTarget, async () => {
    let ok = 0;
    for (const { r } of todo) {
      const now = Date.now(), { id, ...rest } = r;
      try { await save({ id, ...rest, createdAt: now, publishedAt: now }); ok++; } catch (err) { fail(err, `Could not move “${r.title}”.`); }
    }
    if (ok) toast(`Moved ${ok} post${ok === 1 ? "" : "s"}. Next, in GitHub open Actions, Sync blog from Firebase, Run workflow, once. The website pages stay the same.`, "ok", 12000);
    again();
  }, "Moving…");
}

/* ---------- the editor ---------- */
export function openPost(id, done) {
  const existing = id ? byId(id) : null, d = $("#dlg"), p = existing ? toForm(existing) : emptyPost();
  const everPublic = !!existing && (existing.status === "published" || (existing.publishedAt || 0) > 0);
  let slugTouched = !!existing, slugLocked = everPublic, tab = "write";
  const hasSeo = !!(p.seoTitle || p.metaDescription);
  d.innerHTML = `<form class="dlg-in wide" id="bpForm" novalidate><div class="dlg-head"><div><h2>${existing ? "Edit post" : "New post"}</h2><p class="sub">${existing ? stateChip(existing).replace(/<[^>]+>/g, "") : "Draft"} ${existing && postState(existing).kind === "live" ? "· on the website after the next sync" : ""}</p></div><button type="button" class="x" data-close aria-label="Close">×</button></div>
    <div class="dlg-body">
      ${fld("bp_title", "Title", `<input id="bp_title" value="${esc(p.title)}" maxlength="150" autocomplete="off">`)}
      ${fld("bp_slug", "Web address", `<div class="slugrow"><span>${SITE}/blog/</span><input id="bp_slug" value="${esc(p.slug)}" maxlength="100" autocomplete="off"${slugLocked ? " readonly" : ""}><span>/</span>${slugLocked ? `<button type="button" class="btn ghost sm" id="bp_unlock">Change</button>` : ""}</div>`,
        { hint: slugLocked ? "Locked because this post has been public. If you change it, visitors using the old address are sent to the new one." : "Small letters, numbers and dashes. It is made from the title until you edit it." })}
      ${fld("bp_description", "Short description (blog list and Google)", `<textarea id="bp_description" rows="2" maxlength="300">${esc(p.description)}</textarea>`, { hint: `<span id="cnt_description"></span> Aim for 120 to 155 characters.` })}
      <div class="two">${fld("bp_category", "Category (optional)", `<input id="bp_category" list="bpCats" value="${esc(p.category)}" maxlength="40" autocomplete="off"><datalist id="bpCats">${categories().map(c => `<option value="${esc(c)}">`).join("")}</datalist>`)}
        ${fld("bp_tags", "Tags (optional, separate with commas)", `<input id="bp_tags" value="${esc((p.tags || []).join(", "))}" autocomplete="off">`)}</div>
      <div class="two">${fld("bp_author", "Author (optional)", `<input id="bp_author" value="${esc(p.author)}" maxlength="60" placeholder="Baker’s Bridge" autocomplete="off">`, { hint: "Left empty, the blog shows Baker’s Bridge." })}
        ${fld("bp_date", "Publication date", `<input id="bp_date" type="date" value="${esc(p.date)}">`, { hint: "A published post with a future date appears on that day." })}</div>
      ${imageField("bp_image", "Featured image", p.image, { shape: "wide" })}
      ${fld("bp_imageAlt", "Describe the featured image (for Google and screen readers)", `<input id="bp_imageAlt" value="${esc(p.imageAlt)}" maxlength="200" autocomplete="off">`)}
      <details class="seo"${hasSeo ? " open" : ""}><summary>Search engine settings (optional)</summary>
        ${fld("bp_seoTitle", "SEO title", `<input id="bp_seoTitle" value="${esc(p.seoTitle)}" maxlength="70" autocomplete="off">`, { hint: `<span id="cnt_seoTitle"></span> Shown as the page title on Google. Left empty, the post title is used.` })}
        ${fld("bp_metaDescription", "Meta description", `<textarea id="bp_metaDescription" rows="2" maxlength="170">${esc(p.metaDescription)}</textarea>`, { hint: `<span id="cnt_metaDescription"></span> Shown under the title on Google. Left empty, the short description is used.` })}</details>
      <div class="fld"><label for="bp_body">Article</label>
        <div class="mdbar" role="toolbar" aria-label="Formatting">
          <div class="seg" role="tablist"><button type="button" role="tab" id="tabW" aria-selected="true">Write</button><button type="button" role="tab" id="tabP" aria-selected="false">Preview</button></div>
          <div class="mdbtns" id="mdBtns"><button type="button" data-md="bold" title="Bold"><b>B</b></button><button type="button" data-md="italic" title="Italic"><i>I</i></button><button type="button" data-md="h2" title="Heading">H2</button><button type="button" data-md="h3" title="Smaller heading">H3</button>
            <button type="button" data-md="ul" title="Bullet list">• List</button><button type="button" data-md="ol" title="Numbered list">1. List</button><button type="button" data-md="quote" title="Quote">“ ”</button><button type="button" data-md="link" title="Link">Link</button><button type="button" data-md="image" title="Picture">Picture</button>
            <input type="file" id="mdFile" accept="image/png,image/jpeg,image/webp" hidden></div></div>
        <textarea id="bp_body" rows="18" spellcheck="true">${esc(p.body)}</textarea>
        <div id="bp_preview" class="mdprev" hidden></div>
        <p class="hint" id="mdInfo" role="status"></p><p class="ferr" id="e_bp_body" role="alert"></p></div>
    </div>
    <div class="dlg-foot">${existing ? `<button type="button" class="btn ghost danger-t" id="bp_del" style="margin-right:auto">Delete</button>` : ""}<button type="button" class="btn ghost" data-close>Close</button>
      ${p.status === "published" ? `<button type="button" class="btn ghost" id="bp_unpub">Unpublish</button><button type="button" class="btn gold" id="bp_save">Save changes</button>` : `<button type="button" class="btn ghost" id="bp_save">Save draft</button><button type="button" class="btn gold" id="bp_pub">Publish</button>`}</div></form>`;
  wireImageFields(d);
  const val = k => $("#bp_" + k, d).value;
  const snapshot = () => JSON.stringify(["title", "slug", "description", "category", "tags", "author", "date", "image", "imageAlt", "seoTitle", "metaDescription", "body"].map(k => val(k)));
  let initial = snapshot();
  const dirty = () => snapshot() !== initial;
  const counter = (k, max) => { const c = $("#cnt_" + k, d), t = $("#bp_" + k, d), upd = () => { c.textContent = `${t.value.length} of ${max} characters.`; }; t.addEventListener("input", upd); upd(); };
  counter("description", 300); counter("seoTitle", 70); counter("metaDescription", 170);
  const info = m => { $("#mdInfo", d).textContent = m; };
  const upBody = () => info(`${val("body").trim().split(/\s+/).filter(Boolean).length} words · about ${readMinutes(val("body"))} min read`); upBody();
  $("#bp_body", d).addEventListener("input", upBody);
  // the web address follows the title until you edit it yourself
  $("#bp_title", d).addEventListener("input", () => { if (!slugTouched && !slugLocked) $("#bp_slug", d).value = postSlug(val("title")); });
  $("#bp_slug", d).addEventListener("input", () => { slugTouched = true; });
  const unlock = $("#bp_unlock", d);
  if (unlock) unlock.onclick = async () => {
    if (!(await confirmBox({ title: "Change the web address?", ok: "Change it", danger: true, body: `<p>This post has been public at <b>/blog/${esc(existing.slug)}/</b>. If you change the address, the website sends visitors from the old address to the new one, but links shared on social media and search results take time to update. Only change it if you must.</p>` }))) return;
    slugLocked = false; $("#bp_slug", d).readOnly = false; unlock.remove(); $("#bp_slug", d).focus();
  };
  // write / preview
  const show = t => { tab = t; $("#tabW", d).setAttribute("aria-selected", String(t === "write")); $("#tabP", d).setAttribute("aria-selected", String(t === "preview"));
    $("#bp_body", d).hidden = t !== "write"; $("#bp_preview", d).hidden = t !== "preview"; $("#mdBtns", d).hidden = t !== "write";
    if (t === "preview") $("#bp_preview", d).innerHTML = `<p class="hint">Preview. The real page may format tables and special blocks a little differently.</p>${p.image || val("image") ? `<img class="cover" src="${esc(val("image"))}" alt="">` : ""}<h1>${esc(val("title") || "Untitled")}</h1>${mdToHtml(val("body")) || "<p>Nothing written yet.</p>"}`; };
  $("#tabW", d).onclick = () => show("write"); $("#tabP", d).onclick = () => show("preview");
  // formatting buttons
  const ta = $("#bp_body", d);
  const wrap = (pre, post, ph) => { const s = ta.selectionStart, e = ta.selectionEnd, sel = ta.value.slice(s, e) || ph; ta.setRangeText(pre + sel + post, s, e, "select"); ta.setSelectionRange(s + pre.length, s + pre.length + sel.length); ta.focus(); upBody(); };
  const linePrefix = (fn, ph) => { const s = ta.selectionStart, a = ta.value.lastIndexOf("\n", s - 1) + 1; let e = ta.selectionEnd; if (e === s) { const nl = ta.value.indexOf("\n", s); e = nl < 0 ? ta.value.length : nl; } const chunk = ta.value.slice(a, e) || ph; const out = chunk.split("\n").map(fn).join("\n"); ta.setRangeText(out, a, e, "select"); ta.focus(); upBody(); };
  $("#mdBtns", d).onclick = e => {
    const b = e.target.closest("[data-md]"); if (!b) return;
    ({ bold: () => wrap("**", "**", "bold text"), italic: () => wrap("*", "*", "italic text"), h2: () => linePrefix(l => "## " + l.replace(/^#+\s*/, ""), "Heading"), h3: () => linePrefix(l => "### " + l.replace(/^#+\s*/, ""), "Heading"),
      ul: () => linePrefix(l => "- " + l.replace(/^[-*]\s+/, ""), "List item"), ol: () => linePrefix((l, i) => `${i + 1}. ` + l.replace(/^\d+[.)]\s+/, ""), "List item"), quote: () => linePrefix(l => "> " + l.replace(/^>\s?/, ""), "Quote"),
      link: () => wrap("[", "](https://)", "link text"),
      image: () => { if (!uploadReady()) { info(uploadMsg(new Error("UPLOAD_NOT_READY"))); return; } $("#mdFile", d).click(); } }[b.dataset.md] || (() => {}))();
  };
  $("#mdFile", d).onchange = async e => {
    const f = e.target.files[0]; if (!f) return; info("Uploading the picture…");
    try { const url = await uploadImage(f); wrap("![", `](${url})`, "Describe the picture"); info("Picture added. Replace the words in the square brackets with a short description."); } catch (err) { console.error(err); info(uploadMsg(err)); }
    e.target.value = "";
  };
  // saving
  const submit = async (intent, btn) => {
    const f = { title: val("title").trim(), slug: val("slug").trim(), description: val("description").trim(), category: val("category").trim(), tags: tagsFromText(val("tags")), author: val("author").trim(), date: val("date"), image: val("image").trim(), imageAlt: val("imageAlt").trim(),
      seoTitle: val("seoTitle").trim(), metaDescription: val("metaDescription").trim(), body: val("body") };
    const errs = validatePost(f, S.posts.filter(x => !existing || x.id !== existing.id), intent);
    setErrors(d, Object.fromEntries(Object.entries(errs).map(([k, m]) => ["bp_" + k, m])));
    if (Object.keys(errs).length) { if (errs.body && tab === "preview") show("write"); toast(Object.values(errs)[0], "err"); return; }
    const cur = existing || { ...emptyPost(), id: newId("b") };
    await busy(btn, async () => {
      try {
        const rec = await save(buildPost(cur, f, intent));
        initial = snapshot();
        toast(intent === "publish" ? PUBLISHED_MSG(rec) : intent === "unpublish" ? `“${rec.title}” is unpublished. It is taken off the website at the next sync.` : rec.status === "published" ? "Saved. Changes reach the website at the next sync." : "Draft saved. It stays private.", "ok", intent === "publish" ? 10000 : 4500);
        d.close();
      } catch (err) { fail(err, "Could not save."); }
    }, "Saving…");
  };
  const wireBtn = (id, intent) => { const b = $("#" + id, d); if (b) b.onclick = () => submit(intent, b); };
  wireBtn("bp_save", "save"); wireBtn("bp_pub", "publish"); wireBtn("bp_unpub", "unpublish");
  $("#bpForm", d).onsubmit = e => e.preventDefault();
  const del = $("#bp_del", d);
  if (del) del.onclick = async () => {
    if (!(await confirmBox({ title: "Delete this post?", ok: "Delete post", danger: true, body: `<p>Delete <b>${esc(existing.title)}</b> for good?${existing.status === "published" ? " It is published, so it will be removed from the website at the next sync." : ""} To keep it, use Unpublish instead.</p>` }))) return;
    try { await S.be.deletePost(existing.id); S.posts = S.posts.filter(x => x.id !== existing.id); toast("Post deleted."); initial = snapshot(); d.close(); } catch (err) { fail(err, "Could not delete."); }
  };
  // closing never loses a long article by accident
  const askClose = async () => { if (!dirty() || await confirmBox({ title: "Close without saving?", ok: "Close and lose changes", danger: true, body: "<p>You have changes that are not saved. Close anyway?</p>" })) { initial = snapshot(); d.close(); } };
  $$("[data-close]", d).forEach(x => x.onclick = askClose);
  const onCancel = e => { e.preventDefault(); askClose(); };
  d.addEventListener("cancel", onCancel);
  const warn = e => { if (dirty()) { e.preventDefault(); e.returnValue = ""; } };
  window.addEventListener("beforeunload", warn);
  const hash0 = location.hash;
  d.addEventListener("close", () => { d.removeEventListener("cancel", onCancel); window.removeEventListener("beforeunload", warn); if (done && location.hash === hash0) done(); }, { once: true });
  d.showModal();
}
