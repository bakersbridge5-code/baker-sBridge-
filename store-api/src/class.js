/* Online class: people who registered their interest, and how far the follow-up is. No payment here. */
import { Oops, clean, limit, oneLine, tidyPhone } from "./util.js";

const STATUS = ["", "messaged", "joining", "attended", "no"], LANGUAGE = ["", "tamil", "english", "either"];
const bad = (f, m) => new Oops(400, f, m);
const shape = p => ({ phone: p.phone, name: p.name, city: p.city, language: p.language, learn: p.learn, status: p.status, messagedAt: p.messaged_at, note: p.note, againAt: p.again_at, createdAt: p.created_at });
const one = async (env, phone) => await env.DB.prepare("SELECT * FROM class_signups WHERE phone = ?").bind(phone).first() || (() => { throw new Oops(404, "no_person", "This registration was not found."); })();

/* From the website. A number that is already on the list keeps its first details, so nobody can change another person's record,
   and the answer is the same either way, so the form does not reveal who has registered. */
export async function register(env, b, ip) {
  await limit(env, "class:" + ip, 20, 600);
  const name = oneLine(b.name, 60), phone = tidyPhone(b.phone), language = String(b.language || "");
  if (name.length < 2) throw bad("name", "Please enter your name.");
  if (!phone) throw bad("phone", "Please enter a valid WhatsApp number.");
  if (!LANGUAGE.includes(language)) throw bad("language", "Please choose one of the languages.");
  const now = Date.now();
  await env.DB.prepare("INSERT INTO class_signups (phone, name, city, language, learn, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT (phone) DO UPDATE SET again_at = ?6")
    .bind(phone, name, oneLine(b.city, 60), language, clean(b.learn, 300), now).run();
  return { ok: true };
}

/* Admin side */
export async function list(env, before) {
  const [, at, phone] = /^(\d+)_(\d+)$/.exec(before || "") || [];
  const { results } = await env.DB.prepare("SELECT * FROM class_signups WHERE created_at < ?1 OR (created_at = ?1 AND phone < ?2) ORDER BY created_at DESC, phone DESC LIMIT 1001").bind(Number(at) || 9e15, phone || "").all();
  const page = results.slice(0, 1000), last = page[page.length - 1];
  return { people: page.map(shape), next: results.length > 1000 ? `${last.created_at}_${last.phone}` : "" };
}
export async function update(env, phone, b) {
  const status = String(b.status || ""); if (!STATUS.includes(status)) throw bad("status", "Please choose one of the choices.");
  await one(env, phone);
  await env.DB.prepare("UPDATE class_signups SET status = ?, note = ? WHERE phone = ?").bind(status, clean(b.note, 500), phone).run();
  return shape(await one(env, phone));
}
/* WhatsApp was opened for this person. A person who already said yes or no keeps that answer. */
export async function messaged(env, phone) {
  await one(env, phone);
  await env.DB.prepare("UPDATE class_signups SET messaged_at = ?, status = CASE WHEN status = '' THEN 'messaged' ELSE status END WHERE phone = ?").bind(Date.now(), phone).run();
  return shape(await one(env, phone));
}
export async function remove(env, phone) { await one(env, phone); await env.DB.prepare("DELETE FROM class_signups WHERE phone = ?").bind(phone).run(); return { ok: true }; }
