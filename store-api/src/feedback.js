/* Customer feedback for bakers. Nothing reaches a baker's page until the owner approves it.
   A customer's own words are never edited here: they are shown, hidden or deleted. Only feedback the owner typed in can be corrected. */
import { Oops, clean, limit, newId, oneLine, tidyPhone } from "./util.js";

const STATUS = ["", "shown", "hidden"], BAKER = /^[A-Za-z0-9][\w-]{0,99}$/, bad = (f, m) => new Oops(400, f, m);
const today = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10);
const shape = f => ({ id: f.id, bakerId: f.baker_id, rating: f.rating, text: f.body, item: f.item, name: f.name, phone: f.phone, source: f.source, status: f.status, givenOn: f.given_on, createdAt: f.created_at });
const one = async (env, id) => await env.DB.prepare("SELECT * FROM feedback WHERE id = ?").bind(id).first() || (() => { throw new Oops(404, "no_feedback", "This feedback was not found."); })();

function read(b, lowest) {
  const f = { bakerId: String(b.bakerId || ""), rating: b.rating, text: clean(b.text, 1000), item: oneLine(b.item, 80), name: oneLine(b.name, 60), phone: tidyPhone(b.phone) };
  if (!BAKER.test(f.bakerId)) throw bad("baker", "Please choose the baker.");
  if (!Number.isInteger(f.rating) || f.rating < lowest || f.rating > 5) throw bad("rating", "Please choose the stars.");
  if (f.text.length < 3) throw bad("text", "Please write the feedback.");
  if (f.name.length < 2) throw bad("name", "Please enter the name.");
  if (f.phone === null) throw bad("phone", "Please enter a valid WhatsApp number.");
  return f;
}
const save = (env, id, f, source, status, day) => env.DB.prepare("INSERT INTO feedback (id, baker_id, rating, body, item, name, phone, source, status, given_on, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
  .bind(id, f.bakerId, f.rating, f.text, f.item, f.name, f.phone, source, status, day, Date.now()).run();

/* From the baker's page. It waits for the owner. */
export async function add(env, b, ip) {
  await limit(env, "feedback:" + ip, 15, 600);
  const f = read(b, 1);
  if (!f.phone) throw bad("phone", "Please enter a valid WhatsApp number.");
  if (b.agree !== true) throw bad("agree", "Please tick the box so we may show your feedback.");
  await save(env, newId(), f, "site", "", today());
  return { ok: true };
}
/* For the baker's page: approved feedback only, and never a phone number. */
export async function shown(env, bakerId) {
  if (!BAKER.test(bakerId || "")) throw bad("baker", "The request was not understood.");
  const { results } = await env.DB.prepare("SELECT * FROM feedback WHERE baker_id = ? AND status = 'shown' ORDER BY given_on DESC, created_at DESC LIMIT 60").bind(bakerId).all();
  return { feedback: results.map(f => ({ rating: f.rating, text: f.body, item: f.item, name: f.name, month: f.given_on.slice(0, 7) })) };
}

/* Admin side */
export async function list(env, before) {
  const [, at, id] = /^(\d+)_(\w+)$/.exec(before || "") || [];
  const { results } = await env.DB.prepare("SELECT * FROM feedback WHERE created_at < ?1 OR (created_at = ?1 AND id < ?2) ORDER BY created_at DESC, id DESC LIMIT 1001").bind(Number(at) || 9e15, id || "").all();
  const page = results.slice(0, 1000), last = page[page.length - 1];
  return { feedback: page.map(shape), next: results.length > 1000 ? `${last.created_at}_${last.id}` : "" };
}
function day(v) {
  const d = String(v || today());
  if (!/^20\d\d-\d\d-\d\d$/.test(d) || Number.isNaN(Date.parse(d)) || new Date(d).toISOString().slice(0, 10) !== d || d > today()) throw bad("givenOn", "Please choose the day the customer said this.");
  return d;
}
export async function addOwn(env, b) {
  const id = newId(), f = read(b, 0), on = day(b.givenOn);
  await save(env, id, f, "admin", "shown", on);
  return shape(await one(env, id));
}
export async function edit(env, id, b) {
  const f = read(b, 0), on = day(b.givenOn);
  if ((await one(env, id)).source !== "admin") throw new Oops(409, "own_words", "A customer wrote this, so it cannot be changed. You can show, hide or delete it.");
  await env.DB.prepare("UPDATE feedback SET baker_id = ?, rating = ?, body = ?, item = ?, name = ?, phone = ?, given_on = ? WHERE id = ?").bind(f.bakerId, f.rating, f.text, f.item, f.name, f.phone, on, id).run();
  return shape(await one(env, id));
}
export async function decide(env, id, b) {
  if (!STATUS.includes(b.status)) throw bad("status", "Please choose one of the choices.");
  await one(env, id);
  await env.DB.prepare("UPDATE feedback SET status = ? WHERE id = ?").bind(b.status, id).run();
  return shape(await one(env, id));
}
export async function remove(env, id) { await one(env, id); await env.DB.prepare("DELETE FROM feedback WHERE id = ?").bind(id).run(); return { ok: true }; }
