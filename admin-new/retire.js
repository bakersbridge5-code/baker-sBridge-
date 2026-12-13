/* Baker's Bridge admin - Settings (owner): a full backup, and the checklist for retiring the old admin.
   Nothing here changes any data or deletes anything. The old admin is removed by you on GitHub, only after every line below is green. */
import { S, $, toast, fail, busy } from "./ui.js";
import { esc, fmtDateTime } from "./lib.js";
import { buildBackup, backupName, readiness } from "./lib-content.js";
import { who } from "./data.js";

let redraw = null;
export const refreshRetire = () => { if (redraw) redraw(); };

/* Which collections could not be read in this visit (so a backup would be missing them). */
const incomplete = () => [S.citiesError && "cities", S.vendorsError && "vendors", S.enquiriesError && "enquiries", S.postsError && "blog_posts", S.promosError && "promotions", S.contentError && "homepage_content"].filter(Boolean);

export function backupSection(box) {
  box.innerHTML = `<h2>Backup</h2><p>Downloads everything saved in Firebase as one file: bakers, cities, suppliers, enquiries, blog posts, promotions and website content. Do this before any big change. The file holds phone numbers and customer names, so keep it private and do not upload it anywhere public.</p>
    <div class="actions"><button type="button" class="btn gold" id="bkDl">Download a full backup</button></div><p class="note" id="bkMsg" role="status"></p>`;
  $("#bkDl", box).onclick = e => busy(e.currentTarget, async () => {
    try {
      const miss = incomplete(), now = Date.now();
      const b = buildBackup({ bakers: S.bakers, cities: S.cities, vendors: S.vendors, enquiries: S.enquiries, posts: S.posts, promos: S.promos, content: S.content, snap: S.snap, incomplete: miss }, who(), now);
      const url = URL.createObjectURL(new Blob([JSON.stringify(b, null, 2)], { type: "application/json" }));
      const a = document.createElement("a"); a.href = url; a.download = backupName(now); document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      S.backupAt = now;
      const n = Object.values(b.counts).reduce((x, y) => x + y, 0);
      $("#bkMsg", box).textContent = `Downloaded ${backupName(now)} with ${n} records.${miss.length ? " NOT included because they could not be read: " + miss.join(", ") + ". Publish the latest security rules and download again." : ""}`;
      toast(miss.length ? "Backup downloaded, but some records were missing." : "Backup downloaded.", miss.length ? "err" : "ok");
      refreshRetire();
    } catch (err) { fail(err, "Could not make the backup."); }
  }, "Preparing…");
}

const web = { blogUp: null, fallbackIds: null, at: 0 };
const getJson = async url => { const r = await fetch(url, { cache: "no-store" }); if (!r.ok) throw new Error(String(r.status)); return r.json(); };

export function retireSection(box) {
  box.innerHTML = `<h2>Retire the old admin</h2><p>The old admin (the page at <code>/admin/</code>) can be removed once the new one has everything. Every line below must be green first. This page never deletes anything: you remove the old admin yourself on GitHub, and the steps are at the bottom.</p>
    <div class="actions"><button type="button" class="btn ghost" id="rtWeb">Check the website</button></div><ul class="checks" id="rtList" aria-live="polite"><li><div>Checking…</div></li></ul><div id="rtSteps"></div>`;
  let legacy = null;
  const draw = () => {
    const lines = readiness({ bakers: S.bakers, legacyBakers: legacy ? legacy.bakers : [], posts: S.posts, legacyPosts: legacy ? legacy.posts : [], snap: S.snap, session: { backupAt: S.backupAt, securityOk: S.securityOk }, web: { blogUp: web.blogUp, fallbackIds: web.fallbackIds } });
    const all = lines.every(l => l.state === "pass");
    $("#rtList", box).innerHTML = lines.map(l => `<li class="${l.state === "pass" ? "pass" : l.state === "fail" ? "fail" : "warn"}" data-id="${l.id}"><span class="dot" aria-hidden="true"></span><div><b>${esc(l.title)}</b><span class="sr"> ${l.state === "pass" ? "passed" : l.state === "fail" ? "failed" : "still to do"}.</span>${l.detail ? `<small>${esc(l.detail)}</small>` : ""}</div></li>`).join("")
      + (web.at ? `<li class="nodot"><div><small>Website checked ${esc(fmtDateTime(web.at))}.</small></div></li>` : "");
    $("#rtSteps", box).innerHTML = all
      ? `<div class="note ok" role="status"><b>Everything is green.</b> You can now retire the old admin. Your original bakers and blog posts are not deleted by these steps.</div>${steps()}`
      : `<p class="hint">The removal steps appear here when every line is green.</p>`;
  };
  redraw = draw;
  (async () => {
    const [bk, ps] = await Promise.all([getJson("migration/bakers.json").catch(() => null), getJson("migration/posts.json").catch(() => null)]);
    legacy = { bakers: Array.isArray(bk) ? bk : [], posts: Array.isArray(ps) ? ps : [] }; draw();
  })();
  draw();
  $("#rtWeb", box).onclick = e => busy(e.currentTarget, async () => {
    const posts = legacy ? legacy.posts : [];
    const up = {};
    await Promise.all(posts.map(async p => { try { const r = await fetch(`/blog/${encodeURIComponent(p.slug)}/`, { cache: "no-store" }); up[p.slug] = r.ok; } catch (err) { up[p.slug] = false; } }));
    web.blogUp = posts.length ? up : null;
    try { const l = await getJson("/bakers.json"); web.fallbackIds = Array.isArray(l) ? l.map(x => x && x.id).filter(Boolean) : null; } catch (err) { web.fallbackIds = null; }
    web.at = Date.now();
    if (web.fallbackIds === null) toast("The website's bakers.json could not be read.", "err");
    draw();
  }, "Checking…");
}

const steps = () => `<h3 class="h3s">How to retire the old admin</h3>
  <ol class="steps">
    <li><b>Make a safety copy.</b> On GitHub open your repository, click the branch button (it says <b>main</b>), type <code>pre-sveltia-removal</code> and choose <b>Create branch: pre-sveltia-removal from main</b>. This keeps a full copy of the old admin.</li>
    <li><b>Check the content check file.</b> Open <code>.github/workflows/check-content.yml</code>. It should contain the words <code>os.path.isfile(path)</code>. If it does not, replace its whole text with the new file from the Phase 4 package and commit. (Without it, GitHub shows a red cross on your commits after the old admin is gone. The website itself is not affected.)</li>
    <li><b>Remove the old admin.</b> On the main branch open the <code>admin</code> folder, click the three dots at the top right and choose <b>Delete directory</b>, then commit. Do <b>not</b> delete <code>admin-new</code>, <code>_bakers</code> or <code>_posts</code>.</li>
    <li><b>Check the site.</b> After about a minute open the homepage and one blog article, then come back here and run <b>Check the website</b> and <b>Run security check</b> again.</li>
  </ol>
  <h3 class="h3s">If you need to go back</h3>
  <p>On GitHub switch to the <code>pre-sveltia-removal</code> branch, click <b>Code, Download ZIP</b>, unzip it and drag the <code>admin</code> folder back into the repository with <b>Add file, Upload files</b>. Your downloaded backup file also holds every baker, enquiry and blog record.</p>
  <p class="hint">The old admin and the new admin must not be used for blog posts at the same time. After the old one is removed, write all posts here.</p>`;
