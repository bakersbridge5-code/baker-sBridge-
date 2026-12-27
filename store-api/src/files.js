/* The paid files. They live in a private store (Workers KV) that has no public address: the only way out is download() below. */
import { Oops, sign, open, newId, oneLine, mode } from "./util.js";
import { buyerOrder } from "./orders.js";

export const PART = 10 * 1024 * 1024, MAX_FILE = 100 * 1024 * 1024, DOWNLOAD_SECONDS = 300;
const zip = [0x50, 0x4b, 0x03, 0x04], ole = [0xd0, 0xcf, 0x11, 0xe0], pdf = [0x25, 0x50, 0x44, 0x46];
const TYPES = {
  pdf: ["application/pdf", pdf], zip: ["application/zip", zip],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", zip], xls: ["application/vnd.ms-excel", ole],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", zip], doc: ["application/msword", ole],
  pptx: ["application/vnd.openxmlformats-officedocument.presentationml.presentation", zip]
};
const extOf = name => (/\.([a-z0-9]+)$/i.exec(name) || [])[1]?.toLowerCase() || "";
export const formatOf = name => extOf(name).toUpperCase();
const key = (id, n) => `file/${id}/${n}`;
const partSize = (size, n) => Math.min(PART, size - n * PART);

export async function dropFile(env, id, parts) { if (id) for (let n = 0; n < parts; n++) await env.FILES.delete(key(id, n)); }
const dropUpload = (env, id) => env.DB.batch([env.DB.prepare("DELETE FROM uploads WHERE id = ?").bind(id), env.DB.prepare("DELETE FROM upload_parts WHERE upload_id = ?").bind(id)]);

/* ---------- admin upload, in 10 MB parts ---------- */
export async function startUpload(env, productId, body) {
  if (!await env.DB.prepare("SELECT 1 FROM products WHERE id = ? AND deleted = 0").bind(productId).first()) throw new Oops(404, "no_product", "Save the product first.");
  const name = oneLine(body.name, 120).replace(/[\\/:*?"<>|]/g, "-"), size = Number(body.size), t = TYPES[extOf(name)];
  if (!t) throw new Oops(400, "file_type", "Choose a PDF, Excel, Word, PowerPoint or ZIP file.");
  if (!Number.isInteger(size) || size < 1) throw new Oops(400, "file_empty", "This file is empty.");
  if (size > MAX_FILE) throw new Oops(400, "file_big", "The file is larger than 100 MB. Make it smaller and try again.");
  const old = await env.DB.prepare("SELECT id, parts FROM uploads WHERE created_at < ? LIMIT 3").bind(Date.now() - 86400000).all();
  for (const u of old.results) { await dropFile(env, u.id, u.parts); await dropUpload(env, u.id); }   // uploads abandoned half-way
  const id = newId(24), parts = Math.ceil(size / PART);
  await env.DB.prepare("INSERT INTO uploads (id, product_id, name, type, size, parts, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(id, productId, name, t[0], size, parts, Date.now()).run();
  return { uploadId: id, parts, partSize: PART };
}
const getUpload = async (env, id) => await env.DB.prepare("SELECT * FROM uploads WHERE id = ?").bind(id).first() || (() => { throw new Oops(404, "no_upload", "This upload was not found. Please start again."); })();

export async function putPart(env, id, n, request) {
  const u = await getUpload(env, id);
  if (!(n >= 0 && n < u.parts)) throw new Oops(400, "part", "Unexpected file part.");
  if (Number(request.headers.get("Content-Length") || 0) > PART) throw new Oops(413, "part", "This file part is too large.");
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength !== partSize(u.size, n)) throw new Oops(400, "part", "A part of the file did not arrive completely. Please try again.");
  if (n === 0) {
    const head = new Uint8Array(bytes, 0, Math.min(4, bytes.byteLength)), want = TYPES[extOf(u.name)][1];
    if (!want.every((b, i) => head[i] === b)) throw new Oops(400, "file_content", `This does not look like a real ${formatOf(u.name)} file. Open it on your computer to check, then try again.`);
  }
  await env.FILES.put(key(id, n), bytes);
  await env.DB.prepare("INSERT OR REPLACE INTO upload_parts (upload_id, n, size) VALUES (?, ?, ?)").bind(id, n, bytes.byteLength).run();
  return { ok: true };
}

export async function finishUpload(env, id) {
  const u = await getUpload(env, id);
  const got = await env.DB.prepare("SELECT COUNT(*) AS c, SUM(size) AS s FROM upload_parts WHERE upload_id = ?").bind(id).first();
  if (got.c !== u.parts || got.s !== u.size) throw new Oops(409, "incomplete", "The file did not arrive completely. Please upload it again.");
  const p = await env.DB.prepare("SELECT file_id, file_parts FROM products WHERE id = ? AND deleted = 0").bind(u.product_id).first();
  if (!p) throw new Oops(404, "no_product", "This product was deleted.");
  await env.DB.prepare("UPDATE products SET file_id = ?, file_name = ?, file_type = ?, file_size = ?, file_parts = ?, updated_at = ? WHERE id = ?").bind(u.id, u.name, u.type, u.size, u.parts, Date.now(), u.product_id).run();
  await dropUpload(env, id);
  await dropFile(env, p.file_id, p.file_parts);
  return { ok: true };
}

/* ---------- customer download ---------- */
const purchasedFile = async (env, o) => {
  if (o.mode !== mode(env) || o.status !== "paid") throw new Oops(403, "not_paid", o.status === "refunded" ? "This purchase was refunded, so the file is no longer available." : "This product has not been paid for.");
  const p = await env.DB.prepare("SELECT file_id, file_name, file_type, file_size, file_parts FROM products WHERE id = ?").bind(o.product_id).first();
  if (!p || !p.file_id) throw new Oops(404, "no_file", "The file is missing. Please contact us and we will send it.");
  return p;
};

export async function downloadLink(env, id, body, origin) {
  const o = await buyerOrder(env, id, body);
  await purchasedFile(env, o);
  return { url: `${origin}/download?t=${await sign(env, "file", { o: o.id }, DOWNLOAD_SECONDS)}`, seconds: DOWNLOAD_SECONDS };
}

export async function download(env, token, ctx) {
  const t = await open(env, "file", token);
  const o = await env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(t.o).first();
  if (!o) throw new Oops(404, "no_order", "This purchase was not found.");
  const p = await purchasedFile(env, o);   // checked again here, so a refund stops links that were already made
  const first = await env.FILES.get(key(p.file_id, 0), "stream");
  if (!first) throw new Oops(404, "no_file", "The file is missing. Please contact us and we will send it.");
  const { readable, writable } = new FixedLengthStream(p.file_size);
  ctx.waitUntil((async () => {
    try {
      for (let n = 0; n < p.file_parts; n++) {
        const part = n ? await env.FILES.get(key(p.file_id, n), "stream") : first;
        if (!part) throw new Error("missing part " + n);
        await part.pipeTo(writable, { preventClose: true });
      }
      await writable.close();
    } catch (e) { console.error("download", o.id, String(e)); try { await writable.abort(e); } catch (x) { /* the buyer closed the page */ } }
  })());
  ctx.waitUntil(env.DB.prepare("UPDATE orders SET downloads = downloads + 1, last_download_at = ? WHERE id = ?").bind(Date.now(), o.id).run());
  const ascii = p.file_name.replace(/[^\x20-\x7e]|["\\%]/g, "_");
  return new Response(readable, { headers: { "Content-Type": p.file_type, "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(p.file_name).replace(/['()*]/g, c => "%" + c.charCodeAt(0).toString(16))}` } });
}
