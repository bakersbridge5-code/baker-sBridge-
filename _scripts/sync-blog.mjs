#!/usr/bin/env node
/* Baker's Bridge - copies published blog posts from Firebase into the website.

   Why this exists: GitHub Pages can only show files that are saved in the repository. Posts written in the new admin
   live in Firebase, so this script (run by .github/workflows/sync-blog.yml about once an hour, or by hand) reads the
   published posts and writes them as normal Jekyll files in _posts/. The website address of each post stays exactly
   what the admin shows.

   Safety rules:
   - It only reads posts that are published. Drafts are private in Firebase and are never fetched.
   - It only changes files that carry a "cms_id" line (files it made, or old posts the admin adopted).
     Files you or the old admin wrote by hand without cms_id are never touched.
   - It refuses to remove many posts at once (default limit 3) so a mistake in Firebase cannot empty the blog.
   - It never needs a password or a secret: the published posts are public data. */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

// The Firebase key only answers requests that come from this website, so this job names the site too.
const SITE_REFERER = "https://www.bakersbridge.in/";

const SITE_URL = process.env.SITE_URL || "https://www.bakersbridge.in";
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

/* The address Jekyll gives a post (same rule as the admin uses). */
export const jekyllSlug = s => String(s).replace(/[^\p{M}\p{L}\p{Nd}._~!$&'()+,;=@]+/gu, "-").replace(/^-|-$/g, "").toLowerCase();

export const istToday = (now = Date.now()) => new Date(now + 19800000).toISOString().slice(0, 10);
const realDay = s => { if (!DAY_RE.test(s)) return false; const d = new Date(s + "T00:00:00Z"); return !isNaN(d) && d.toISOString().slice(0, 10) === s; };

/* ---------- reading Firebase (REST, no sign-in) ---------- */
export function decodeValue(v) {
  if (v == null) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(decodeValue);
  if ("mapValue" in v) return decodeFields(v.mapValue.fields || {});
  return null;
}
export const decodeFields = f => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, decodeValue(v)]));
export const decodeDoc = d => ({ id: String(d.name || "").split("/").pop(), ...decodeFields(d.fields) });

export async function fetchPublished({ project, apiKey, fetchImpl = fetch }) {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(project)}/databases/(default)/documents:runQuery?key=${encodeURIComponent(apiKey)}`;
  const body = { structuredQuery: { from: [{ collectionId: "blog_posts" }], where: { fieldFilter: { field: { fieldPath: "status" }, op: "EQUAL", value: { stringValue: "published" } } } } };
  const r = await fetchImpl(url, { method: "POST", headers: { "Content-Type": "application/json", Referer: SITE_REFERER }, body: JSON.stringify(body) });
  const text = await r.text();
  let j; try { j = JSON.parse(text); } catch (e) { throw new Error(`Firebase answered with something that is not JSON (HTTP ${r.status}).`); }
  if (!r.ok) {
    const msg = (j && j.error && j.error.message) || text.slice(0, 200);
    throw new Error(`Firebase refused the request (HTTP ${r.status}): ${msg}. If it says permission denied, the latest firestore.rules have not been published yet.`);
  }
  if (!Array.isArray(j)) throw new Error("Firebase gave an unexpected answer (not a list).");
  return j.filter(x => x && x.document).map(x => decodeDoc(x.document));
}

/* ---------- checking and writing one post ---------- */
export function problemsWith(p) {
  const bad = [];
  if (typeof p.title !== "string" || !p.title.trim()) bad.push("no title");
  if (typeof p.slug !== "string" || !SLUG_RE.test(p.slug) || p.slug.length > 100) bad.push("the web address is not valid");
  if (typeof p.date !== "string" || !realDay(p.date)) bad.push("the date is not valid");
  if (typeof p.body !== "string" || !p.body.trim()) bad.push("the article is empty");
  if (typeof p.description !== "string") bad.push("the short description is missing");
  for (const k of ["title", "description", "category", "author", "seoTitle", "metaDescription", "image", "imageAlt"]) if (typeof p[k] === "string" && CONTROL_RE.test(p[k])) bad.push(`${k} has a hidden control character`);
  for (const k of ["title", "description", "category", "author", "seoTitle", "metaDescription", "imageAlt"]) if (typeof p[k] === "string" && /[<>]/.test(p[k])) bad.push(`${k} contains < or >`);
  if (Array.isArray(p.tags) && p.tags.some(t => typeof t === "string" && /[<>]/.test(t))) bad.push("a tag contains < or >");
  if (typeof p.image === "string" && p.image && !/^(\/images\/|https:\/\/)[^\u0000-\u001f"<>\\]+$/.test(p.image)) bad.push("the cover picture link is not valid");
  return bad;
}

// A JSON string is also a valid YAML text in double quotes. The three line-separator characters are written as escapes so YAML cannot fold them.
const q = s => JSON.stringify(String(s ?? "")).replace(/[\u0085\u2028\u2029]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));

/* Makes an article safe to build: its text can never run as code on the website or stop the website from building.
   Normal Markdown is left exactly as written. Web code is shown as plain text instead of being used. */
const SAFE_TO = /^(https?:\/\/|mailto:|tel:|\/(?!\/)|#|[a-z0-9][a-z0-9_.\/-]*([?#]|$))/i;
export function safeBody(text) {
  return String(text)
    .replace(/\[([^\]\n]+)\]\((?:<>|#)?\)/g, (m, t) => /^https?:\/\/[^\s<>()]+$/.test(t.trim()) ? `[${t}](${t.trim()})` : t)      // a link that goes nowhere: use its own address, or keep only the words
    .replace(/<(?!(?:https?:\/\/|mailto:)[^\s<>"']+>|br\s*\/?>)(?=[a-z\/!?])/gi, "&lt;")                                          // HTML tags
    .replace(/\]\((\s*<?)([^\s)>]*)(?=(>?\s*\)|>?\s+["'])|)/g, (m, open, to, end) => SAFE_TO.test(to) && (end || /^(https?|mailto|tel):|^[\/#]/i.test(to)) ? m : "]\\(" + open.replace("<", "&lt;") + to)              // links to anything but web, mail, phone or this site
    .replace(/\]:(\s*<?)([^\s>]*)/g, (m, open, to) => /[:&]/.test(to.split(/[\/?#]/)[0]) && !SAFE_TO.test(to) ? "]\\:" + open + to : m)  // the same, for links written as [name]: address
    .replace(/\{(?=:)/g, "\\{")                                                                                               // Markdown attribute blocks
    .replace(/\{(?=[{%])/g, '{{ "{" }}');                                                                                     // template code
}

export function renderPost(p) {
  const lines = ["---", `cms_id: ${q(p.id)}`, `title: ${q(p.title)}`, `date: ${p.date}`, `description: ${q(p.description)}`];
  if (p.seoTitle) lines.push(`seo_title: ${q(p.seoTitle)}`);
  if (p.metaDescription) lines.push(`meta_description: ${q(p.metaDescription)}`);
  if (p.category) lines.push(`category: ${q(p.category)}`);
  const tags = (Array.isArray(p.tags) ? p.tags : []).filter(t => typeof t === "string" && t.trim());
  if (tags.length) lines.push("tags:", ...tags.map(t => `  - ${q(t)}`));
  if (p.author) lines.push(`author: ${q(p.author)}`);
  if (p.image) lines.push(`image: ${q(p.image)}`);
  lines.push(`image_alt: ${q(p.imageAlt || "")}`, "published: true", "---", "");
  const text = String(p.body).replace(/\r\n?/g, "\n").replace(/\]\((?:https:\/\/www\.bakersbridge\.in)?\/#baker-([a-z0-9-]+)\)/g, (m, id) => fs.existsSync(`bakers/${id}.html`) ? `](/bakers/${id}/)` : m);   // links to a baker go to the baker's own page, if there is one
  const body = safeBody(text).replace(/^\n+/, "").replace(/\n*$/, "\n");
  return lines.join("\n") + "\n" + body;
}

export function renderRedirect(id, newSlug) {
  const to = `/blog/${newSlug}/`;
  return `---\nlayout: null\nsitemap: false\ncms_redirect: ${q(id)}\n---\n<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>This article has moved</title>\n<link rel="canonical" href="${SITE_URL}${to}">\n<meta http-equiv="refresh" content="0; url=${to}">\n<meta name="robots" content="noindex">\n<script>location.replace(${JSON.stringify(to)});</script></head>\n<body><p>This article has moved to <a href="${to}">${SITE_URL}${to}</a>.</p></body></html>\n`;
}

const frontMatterOf = text => { const m = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text); return m ? m[1] : ""; };
const readKey = (text, key) => { const m = new RegExp(`^${key}:[ \\t]*(.+?)[ \\t]*$`, "m").exec(frontMatterOf(text)); if (!m) return ""; let v = m[1]; try { if (v.startsWith('"')) v = JSON.parse(v); else v = v.replace(/^'|'$/g, ""); } catch (e) { /* keep as written */ } return String(v); };
export const cmsIdOf = text => readKey(text, "cms_id");
export const redirectIdOf = text => readKey(text, "cms_redirect");
const POST_FILE = /^(\d{4}-\d{2}-\d{2})-(.+)\.md$/;

/* ---------- the plan: what to write and what to remove ----------
   existing: { "_posts/x.md": "file text", "blog/old/index.html": "file text", ... } (only _posts/*.md and blog/<name>/index.html are needed)
   Returns { writes: {path: text}, deletes: [path], notes: [text], errors: [text], skipped: n } and touches nothing. */
export function plan(posts, existing, { today = istToday(), maxDeletes = 3 } = {}) {
  const notes = [], errors = [], desired = new Map();
  const postFiles = Object.keys(existing).filter(f => /^_posts\/[^/]+\.md$/.test(f));
  const ownerOf = f => cmsIdOf(existing[f]);
  const usedSlugs = new Map();           // slug -> post id (live posts in this run)
  const kept = new Set();                // posts that were skipped because of a problem: their last good copy stays on the website
  let scheduled = 0, skipped = 0;
  const sorted = [...posts].sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.slug).localeCompare(String(b.slug)));
  for (const p of sorted) {
    const label = `"${p.title || p.id}"`;
    const bad = problemsWith(p);
    if (bad.length) { errors.push(`${label} was skipped: ${bad.join(", ")}. If it was already on the website, the last good copy stays.`); skipped++; kept.add(p.id); continue; }
    if (p.date > today) { scheduled++; notes.push(`${label} is scheduled for ${p.date} and will appear on or after that day.`); continue; }
    if (usedSlugs.has(p.slug)) { errors.push(`${label} was skipped: another published post already uses the web address ${p.slug}.`); skipped++; continue; }
    // which file?
    let file = `${p.date}-${p.slug}.md`;
    const legacy = typeof p.legacyFile === "string" ? p.legacyFile : "";
    const lm = POST_FILE.exec(legacy);
    if (lm && !legacy.includes("/") && jekyllSlug(lm[2]) === p.slug && existing["_posts/" + legacy] !== undefined) file = legacy;
    const target = "_posts/" + file;
    const owner = existing[target] !== undefined ? ownerOf(target) : null;
    const adopting = file === legacy && owner === "";
    if (existing[target] !== undefined && owner !== "" && owner !== p.id) { errors.push(`${label} was skipped: the file ${file} belongs to a different post.`); skipped++; continue; }
    if (existing[target] !== undefined && owner === "" && !adopting) { errors.push(`${label} was skipped: a hand-made file ${file} already exists. Nothing was overwritten.`); skipped++; continue; }
    // another hand-made file with the same web address would give two pages one address
    const clash = postFiles.find(f => f !== target && ownerOf(f) === "" && POST_FILE.test(f.slice(7)) && jekyllSlug(POST_FILE.exec(f.slice(7))[2]) === p.slug);
    if (clash) { errors.push(`${label} was skipped: ${clash.slice(7)} is a hand-made post with the same web address.`); skipped++; continue; }
    usedSlugs.set(p.slug, p.id);
    desired.set(target, renderPost(p));
    if (adopting) notes.push(`${label}: the existing file ${file} is now managed from the admin.`);
  }
  // old web addresses of renamed posts -> small redirect pages
  for (const p of sorted) {
    if (!usedSlugs.has(p.slug) || usedSlugs.get(p.slug) !== p.id) continue;
    for (const old of Array.isArray(p.slugHistory) ? p.slugHistory : []) {
      if (typeof old !== "string" || !SLUG_RE.test(old) || old === p.slug || usedSlugs.has(old)) continue;
      const rp = `blog/${old}/index.html`;
      if (existing[rp] !== undefined && redirectIdOf(existing[rp]) === "") { errors.push(`The old address /blog/${old}/ was left alone: a hand-made page is there.`); continue; }
      if (postFiles.some(f => ownerOf(f) === "" && POST_FILE.test(f.slice(7)) && jekyllSlug(POST_FILE.exec(f.slice(7))[2]) === old)) { errors.push(`The old address /blog/${old}/ is used by a hand-made post, so no redirect was made.`); continue; }
      desired.set(rp, renderRedirect(p.id, p.slug));
    }
  }
  const writes = {}, deletes = [];
  for (const [f, text] of desired) if (existing[f] !== text) writes[f] = text;
  for (const f of Object.keys(existing)) {
    if (desired.has(f) || kept.has(cmsIdOf(existing[f])) || kept.has(redirectIdOf(existing[f]))) continue;
    const managedPost = /^_posts\/[^/]+\.md$/.test(f) && cmsIdOf(existing[f]) !== "";
    const managedStub = /^blog\/[^/]+\/index\.html$/.test(f) && redirectIdOf(existing[f]) !== "";
    if (managedPost || managedStub) deletes.push(f);
  }
  deletes.sort();
  if (deletes.length > maxDeletes) errors.push(`Stopped: this run would remove ${deletes.length} files (${deletes.slice(0, 5).join(", ")}${deletes.length > 5 ? ", …" : ""}). That looks like a mistake, so nothing was removed. If it is right, run the workflow by hand and tick "allow bulk delete".`);
  return { writes, deletes: deletes.length > maxDeletes ? [] : deletes, notes, errors, skipped, scheduled, desiredCount: desired.size, blocked: deletes.length > maxDeletes };
}

/* ---------- running it ---------- */
function readExisting(root) {
  const out = {};
  const pd = path.join(root, "_posts");
  if (fs.existsSync(pd)) for (const f of fs.readdirSync(pd)) if (f.endsWith(".md")) out["_posts/" + f] = fs.readFileSync(path.join(pd, f), "utf8");
  const bd = path.join(root, "blog");
  if (fs.existsSync(bd)) for (const d of fs.readdirSync(bd, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const fp = path.join(bd, d.name, "index.html");
    if (fs.existsSync(fp)) out[`blog/${d.name}/index.html`] = fs.readFileSync(fp, "utf8");
  }
  return out;
}
function configOf(root) {
  const t = fs.readFileSync(path.join(root, "admin-new", "config.js"), "utf8");
  const pick = k => { const m = new RegExp(`${k}:\\s*"([^"]+)"`).exec(t); if (!m) throw new Error(`Could not find ${k} in admin-new/config.js`); return m[1]; };
  return { project: pick("projectId"), apiKey: pick("apiKey") };
}

export async function main({ root = process.cwd(), env = process.env, fetchImpl = fetch, log = console.log } = {}) {
  const cfg = configOf(root);
  const posts = await fetchPublished({ ...cfg, fetchImpl });
  log(`Firebase has ${posts.length} published post${posts.length === 1 ? "" : "s"}.`);
  const existing = readExisting(root);
  const maxDeletes = String(env.ALLOW_BULK_DELETE).toLowerCase() === "true" ? 100000 : Number(env.MAX_DELETES || 3);
  const r = plan(posts, existing, { maxDeletes });
  for (const n of r.notes) log("• " + n);
  for (const e of r.errors) log(`::warning::${e}`);
  for (const [f, text] of Object.entries(r.writes)) {
    const fp = path.join(root, f); fs.mkdirSync(path.dirname(fp), { recursive: true }); fs.writeFileSync(fp, text, "utf8");
    log(`${existing[f] === undefined ? "Added" : "Updated"}: ${f}`);
  }
  for (const f of r.deletes) {
    const fp = path.join(root, f); fs.rmSync(fp);
    if (f.startsWith("blog/")) { try { fs.rmdirSync(path.dirname(fp)); } catch (e) { /* folder not empty: leave it */ } }
    log(`Removed: ${f}`);
  }
  const changed = Object.keys(r.writes).length + r.deletes.length;
  log(changed ? `Done. ${Object.keys(r.writes).length} file(s) written, ${r.deletes.length} removed.` : "Done. The website files already match Firebase. Nothing to change.");
  if (r.blocked) { log("::error::Removal was blocked for safety (see the warning above)."); return { ...r, changed, failed: true }; }
  return { ...r, changed, failed: false };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(r => { if (r.failed) process.exit(1); }).catch(e => { console.log(`::error::${e.message}`); process.exit(1); });
}
