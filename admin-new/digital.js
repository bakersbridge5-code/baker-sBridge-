/* Baker's Bridge admin - Digital Store: products people pay to download, and every purchase.
   Products, files and purchases live on the store server (store-api/), not in Firebase. The server checks your Firebase sign-in on every request. */
import { S, $, $$, toast, busy, confirmBox, fld, setErrors, selectHtml } from "./ui.js";
import { esc, fmtDateTime, isImageRef } from "./lib.js";
import { chip } from "./data.js";
import { imageField, wireImageFields } from "./bakers.js";
import { drawPath } from "./path.js";

const CATS = ["PDF Guides", "Recipe Books", "Business Strategy", "Growth Guides", "Excel Templates", "Costing Sheets", "Marketing Strategy", "Educational Resources", "Training Materials"];
const ORDER = { paid: ["ok", "Paid"], failed: ["bad", "Failed"], created: ["warn", "Not finished"], cancelled: ["", "Cancelled"], refunded: ["gold", "Refunded"] };
const MAIL = { sent: "Email sent", failed: "Email failed", sending: "Sending email" };
const rupees = p => "₹" + (p / 100).toLocaleString("en-IN", { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 });
const size = b => b >= 1048576 ? (b / 1048576).toFixed(1).replace(".0", "") + " MB" : Math.max(1, Math.round(b / 1024)) + " KB";
const D = { tab: "products", products: [], orders: [], next: "", info: null, q: "", st: "" };

let api = null;
export async function base() {
  if (api === null) {
    await new Promise(r => { const s = document.createElement("script"); s.src = "/store/config.js"; s.onload = s.onerror = r; document.head.appendChild(s); });
    api = ((window.BB_STORE || {}).api || "").replace(/\/$/, "");
  }
  return api;
}
export async function call(method, path, body) {
  const raw = body instanceof Blob, headers = { Authorization: "Bearer " + await S.be.idToken() };
  if (body !== undefined) headers["Content-Type"] = raw ? "application/octet-stream" : "application/json";
  let r; try { r = await fetch(api + path, { method, headers, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) }); }
  catch (e) { throw new Error("The store server could not be reached. Check your internet connection and try again."); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.message || "Something went wrong (" + r.status + ")."), { field: j.error });
  return j;
}
const bad = e => { console.error(e); toast(e.message, "err"); };

export async function digitalPage(el) {
  const head = `<div class="page-head"><div><h1>Digital Store</h1><p class="sub">Guides, sheets and templates that customers pay for and download.</p></div><div class="actions"><button type="button" class="btn gold" id="dgAdd" disabled>+ Add product</button></div></div>`;
  el.innerHTML = head + `<p class="boot" role="status">Loading the store…</p>`;
  if (!await base()) { el.innerHTML = head + `<div class="note warn"><b>The store server is not connected yet.</b> Follow <code>store-api/SETUP.md</code> in the website repository, then reload this page.</div>`; return; }
  try {
    const [info, p, o] = await Promise.all([call("GET", "/admin/overview"), call("GET", "/admin/products"), call("GET", "/admin/orders")]);
    Object.assign(D, { info, products: p.products, orders: o.orders, next: o.next });
  } catch (e) {
    console.error(e); if (!el.isConnected || !$("#dgAdd", el)) return;
    el.innerHTML = head + `<div class="note warn"><b>The store could not load.</b> ${esc(e.message)}</div><button type="button" class="btn gold" id="dgRetry">Try again</button>`; $("#dgRetry", el).onclick = () => digitalPage(el); return;
  }
  if (!$("#dgAdd", el)) return;   // moved to another page while loading
  const i = D.info, setup = [!i.ready && "the Razorpay keys", !i.webhookReady && "the Razorpay webhook secret", !i.emailReady && "the email password"].filter(Boolean);
  el.innerHTML = head + `${setup.length ? `<div class="note warn"><b>Setup is not finished.</b> Still missing: ${esc(setup.join(", "))}. ${i.ready ? "" : "Customers cannot buy until this is done."}</div>` : ""}
    ${i.mode === "test" && i.ready ? `<div class="note warn"><b>Test mode.</b> Payments are practice payments and no money moves. Purchases made now will not show after you switch to your live Razorpay keys.</div>` : ""}
    <div class="stats">${[["Total revenue", rupees(i.revenue), "After refunds"], ["This month", rupees(i.month), "By purchase date"], ["Successful payments", i.paid, i.refunded ? `${i.refunded} more refunded` : "No refunds"], ["Failed payments", i.failed, "Money not received"], ["Not finished", i.unfinished, "Left before paying"]].map(([k, v, s]) => `<div class="stat cs"><span>${k}</span><b>${v}</b><small>${esc(s)}</small></div>`).join("")}</div>
    <div class="toolbar cs"><div class="seg" role="tablist"><button type="button" role="tab" data-tab="products" aria-selected="${D.tab === "products"}">Products (${D.products.length})</button><button type="button" role="tab" data-tab="orders" aria-selected="${D.tab === "orders"}">Purchases</button><button type="button" role="tab" data-tab="path" aria-selected="${D.tab === "path"}">Click to purchase</button></div></div><div id="dgBox"></div>`;
  const add = $("#dgAdd", el); add.disabled = false; add.onclick = () => edit(null, () => digitalPage(el));
  $$("[data-tab]", el).forEach(b => b.onclick = () => { D.tab = b.dataset.tab; $$("[data-tab]", el).forEach(x => x.setAttribute("aria-selected", String(x === b))); draw(el); });
  draw(el);
}
const draw = el => D.tab === "path" ? drawPath($("#dgBox", el), D.products) : D.tab === "orders" ? drawOrders(el) : drawProducts(el);

/* ---------- products ---------- */
function drawProducts(el) {
  const box = $("#dgBox", el), again = () => digitalPage(el);
  if (!D.products.length) { box.innerHTML = `<div class="empty cs"><h3>No products yet</h3><p>Press “Add product”, fill in the details, choose the file and publish it.</p></div>`; return; }
  box.innerHTML = `<div class="tablewrap cs"><table class="tbl"><thead><tr><th>Product</th><th>Price</th><th>File</th><th>Sold</th><th>Status</th><th></th></tr></thead><tbody>${D.products.map(p => `<tr data-id="${esc(p.id)}">
    <td><b>${esc(p.title)}</b><br><small>${esc(p.category)}</small></td><td>${rupees(p.price)}</td><td>${p.fileName ? `${esc(p.format)}<br><small>${size(p.size)}</small>` : chip("warn", "No file yet")}</td><td>${p.sales}</td><td>${p.published ? chip("ok", "On website") : chip("", "Hidden")}</td>
    <td class="tact"><button type="button" class="btn ghost sm" data-act="edit">Edit</button> <button type="button" class="btn ghost sm" data-act="pub">${p.published ? "Unpublish" : "Publish"}</button> <button type="button" class="btn ghost sm danger-t" data-act="del">Delete</button></td></tr>`).join("")}</tbody></table></div>
    <p class="sub">Private file space used: ${size(D.info.usedBytes || 1)} of 1 GB.</p>`;
  box.onclick = async e => {
    const b = e.target.closest("[data-act]"); if (!b) return; const p = D.products.find(x => x.id === b.closest("[data-id]").dataset.id);
    if (b.dataset.act === "edit") edit(p, again);
    if (b.dataset.act === "pub") await busy(b, async () => { try { await call("PUT", "/admin/products/" + p.id, { ...p, published: !p.published }); toast(p.published ? `${p.title} is hidden from the website.` : `${p.title} is on the website.`); again(); } catch (x) { bad(x); } });
    if (b.dataset.act === "del" && await confirmBox({ title: "Delete this product?", ok: "Delete", danger: true, body: `<p><b>${esc(p.title)}</b> will disappear from the website and from this list. ${p.sales ? "People who already bought it keep their download." : "Its file will be erased if nobody has ordered it."} This cannot be undone.</p>` }))
      await busy(b, async () => { try { await call("DELETE", "/admin/products/" + p.id); toast("Product deleted."); again(); } catch (x) { bad(x); } });
  };
}

function edit(p, done) {
  const d = $("#dlg"), v = p || { title: "", short: "", description: "", includes: [], audience: [], category: "", price: 15000, cover: "", previews: [], published: false };
  const pics = [0, 1, 2, 3];
  d.innerHTML = `<form class="dlg-in" novalidate><div class="dlg-head"><h2>${p ? "Edit product" : "Add product"}</h2><button type="button" class="x" data-close aria-label="Close">×</button></div><div class="dlg-body">
    ${fld("dg_title", "Title", `<input id="dg_title" maxlength="100" value="${esc(v.title)}" autocomplete="off">`)}
    <div class="two">${fld("dg_price", "Price (₹)", `<input id="dg_price" type="number" inputmode="decimal" min="1" max="50000" step="0.01" value="${v.price / 100}">`)}
      ${fld("dg_category", "Category", `<input id="dg_category" maxlength="40" list="dg_cats" value="${esc(v.category)}" autocomplete="off"><datalist id="dg_cats">${[...new Set([...CATS, ...D.products.map(x => x.category)])].map(c => `<option value="${esc(c)}">`).join("")}</datalist>`, { hint: "Pick one or type your own." })}</div>
    ${fld("dg_short", "Short description", `<textarea id="dg_short" rows="2" maxlength="200">${esc(v.short)}</textarea>`, { hint: "One or two lines for the product card." })}
    ${fld("dg_description", "Full description", `<textarea id="dg_description" rows="6" maxlength="8000">${esc(v.description)}</textarea>`)}
    <div class="two">${fld("dg_includes", "What is included", `<textarea id="dg_includes" rows="4">${esc(v.includes.join("\n"))}</textarea>`, { hint: "One per line. The first 3 show on the card." })}
      ${fld("dg_audience", "Who should buy it", `<textarea id="dg_audience" rows="4">${esc(v.audience.join("\n"))}</textarea>`, { hint: "One per line." })}</div>
    <div class="fld"><label for="dg_file">File to sell</label><input id="dg_file" type="file" accept=".pdf,.xlsx,.xls,.docx,.doc,.pptx,.zip"><p class="hint" id="dg_fileNote" role="status">${v.fileName ? `Now: <b>${esc(v.fileName)}</b> (${size(v.size)}). Choose a file only to replace it. Earlier buyers will get the new one too.` : "PDF, Excel, Word, PowerPoint or ZIP, up to 100 MB. Only paying customers can download it."}</p><p class="ferr" id="e_dg_file" role="alert"></p></div>
    ${imageField("dg_cover", "Cover image", v.cover, { shape: "wide" })}
    ${pics.map(i => imageField("dg_prev" + i, "Preview picture " + (i + 1), v.previews[i] || "", { shape: "square" })).join("")}
    <p class="hint">Pictures are public. Use a few sample pages only, never the whole file.</p>
    <label class="ck"><input type="checkbox" id="dg_published"${v.published ? " checked" : ""}> Show this product on the website</label>
    </div><div class="dlg-foot"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn gold" id="dg_save">Save</button></div></form>`;
  wireImageFields(d);
  let working = false, made = false;
  d.oncancel = e => { if (working) e.preventDefault(); };
  $$("[data-close]", d).forEach(b => b.onclick = () => { if (working) return; d.close(); if (made) done(); });
  const val = id => $("#dg_" + id, d).value.trim(), lines = id => val(id).split("\n").map(x => x.trim()).filter(Boolean);
  $("form", d).onsubmit = async e => {
    e.preventDefault();
    const file = $("#dg_file", d).files[0], want = $("#dg_published", d).checked, errs = {}, price = Math.round(Number(val("price")) * 100);
    if (!val("title")) errs.dg_title = "Enter a title."; if (!val("short")) errs.dg_short = "Enter a short description."; if (!val("category")) errs.dg_category = "Choose a category.";
    if (!(price >= 100 && price <= 5000000)) errs.dg_price = "Enter a price from ₹1 to ₹50,000.";
    if (file && !/\.(pdf|xlsx?|docx?|pptx|zip)$/i.test(file.name)) errs.dg_file = "Choose a PDF, Excel, Word, PowerPoint or ZIP file."; else if (file && file.size > 104857600) errs.dg_file = "The file is larger than 100 MB.";
    else if (want && !file && !v.fileName) errs.dg_file = "Choose the file before you show this product on the website.";
    setErrors(d, errs); if (Object.keys(errs).length) return;
    const data = { title: val("title"), short: val("short"), description: val("description"), includes: lines("includes"), audience: lines("audience"), category: val("category"), price, cover: val("cover"), previews: pics.map(i => val("prev" + i)).filter(isImageRef), published: want };
    working = true;
    await busy($("#dg_save", d), async () => {
      try {
        // Saved hidden first when there is no file yet, then the file, then published: customers never see a half-finished product.
        if (!p || !v.fileName) { const s = await call(p ? "PUT" : "POST", "/admin/products" + (p ? "/" + p.id : ""), { ...data, published: false }); p = s; made = true; }
        if (file) { await upload(p.id, file, t => { $("#dg_fileNote", d).textContent = t; }); $("#dg_file", d).value = ""; v.fileName = file.name; v.size = file.size; }
        await call("PUT", "/admin/products/" + p.id, data);
        working = false; d.close(); toast(want ? "Saved. The product is on the website." : "Saved. The product is hidden."); done();
      } catch (x) { bad(x); if (x.field && $("#dg_" + x.field, d)) setErrors(d, { ["dg_" + x.field]: x.message }); else if (/^(file|part|incomplete)/.test(x.field || "")) setErrors(d, { dg_file: x.message }); }
      finally { working = false; }
    }, "Saving…");
  };
  d.showModal();
}

async function upload(id, file, say) {
  const u = await call("POST", `/admin/products/${id}/upload`, { name: file.name, size: file.size });
  for (let n = 0; n < u.parts; n++) {
    say(`Uploading ${file.name}: ${Math.round(n / u.parts * 100)}%. Keep this window open.`);
    const part = file.slice(n * u.partSize, (n + 1) * u.partSize);
    for (let t = 1; ; t++) { try { await call("PUT", `/admin/uploads/${u.uploadId}/${n}`, part); break; } catch (e) { if (t === 3 || e.field === "file_content") throw e; await new Promise(r => setTimeout(r, 1500 * t)); } }
  }
  await call("POST", `/admin/uploads/${u.uploadId}/finish`, {}); say(`${file.name} uploaded.`);
}

/* ---------- purchases ---------- */
const found = o => { const s = D.q.trim().toLowerCase(); return (!D.st || o.status === D.st) && (!s || [o.name, o.email, o.phone, o.invoiceNo, o.product, o.paymentId, o.id].join(" ").toLowerCase().includes(s)); };
function drawOrders(el) {
  const box = $("#dgBox", el);
  box.onclick = null;
  if (!D.orders.length) { box.innerHTML = `<div class="empty cs"><h3>No purchases yet</h3><p>Every payment, successful or not, will show here.</p></div>`; return; }
  box.innerHTML = `<div class="toolbar cs"><label class="sr" for="dgQ">Search purchases</label><input id="dgQ" type="search" placeholder="Search by name, email, product or transaction ID" value="${esc(D.q)}">${selectHtml("dgSt", "All payments", Object.entries(ORDER).map(([k, x]) => [k, x[1]]), D.st)}<button type="button" class="btn ghost sm" id="dgCsv">Export to Excel (CSV)</button></div><div id="dgRows"></div>`;
  const rows = () => {
    const list = D.orders.filter(found);
    $("#dgRows", box).innerHTML = `<p class="count" aria-live="polite">${list.length} of ${D.orders.length}${D.next ? " loaded" : ""}</p>${list.length ? `<div class="tablewrap cs"><table class="tbl"><thead><tr><th>Date</th><th>Customer</th><th>Product</th><th>Amount</th><th>Payment</th><th>Transaction ID</th><th></th></tr></thead><tbody>${list.map(o => `<tr data-id="${esc(o.id)}">
      <td>${esc(fmtDateTime(o.paidAt || o.createdAt))}</td><td><b>${esc(o.name)}</b><br><small>${esc(o.email)}${o.phone ? "<br>+" + esc(o.phone) : ""}</small></td><td>${esc(o.product)}</td><td>${rupees(o.amount)}${o.refunded ? `<br><small>${rupees(o.refunded)} refunded</small>` : ""}</td>
      <td>${chip(...ORDER[o.status])}${o.method ? ` <small>${esc(o.method.toUpperCase())}</small>` : ""}${o.error ? `<br><small>${esc(o.error)}</small>` : ""}${o.status === "paid" ? `<br><small>${MAIL[o.emailStatus] || "Email waiting"} · ${o.downloads} download${o.downloads === 1 ? "" : "s"}</small>` : ""}</td>
      <td><code>${esc(o.paymentId || "—")}</code><br><small>${esc(o.id)}${o.invoiceNo ? "<br>Invoice " + esc(o.invoiceNo) : ""}</small></td>
      <td class="tact"><div style="display:grid;gap:6px">${o.invoiceNo ? `<button type="button" class="btn ghost sm" data-act="invoice">Invoice</button> ` : ""}${o.status === "paid" ? `<button type="button" class="btn ghost sm" data-act="wa">WhatsApp</button> <button type="button" class="btn ghost sm" data-act="email">Resend email</button>` : o.status === "refunded" ? "" : `<button type="button" class="btn ghost sm" data-act="check">Check with Razorpay</button>`}</div></td></tr>`).join("")}</tbody></table></div>` : `<div class="empty cs"><h3>No purchases match</h3><p>Try a different search or clear the filter.</p></div>`}
      ${D.next ? `<div class="actions"><button type="button" class="btn ghost" data-act="more">Load older purchases</button></div>` : ""}`;
  };
  rows();
  $("#dgQ", box).oninput = e => { D.q = e.target.value; rows(); }; $("#dgSt", box).onchange = e => { D.st = e.target.value; rows(); };
  const more = async () => { const r = await call("GET", "/admin/orders?before=" + encodeURIComponent(D.next)); D.orders.push(...r.orders); D.next = r.next; };
  $("#dgCsv", box).onclick = e => busy(e.currentTarget, async () => { try { while (D.next) await more(); rows(); csv(D.orders.filter(found)); } catch (x) { bad(x); } }, "Preparing…");
  $("#dgRows", box).onclick = async e => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const tab = b.dataset.act === "wa" ? window.open("", "_blank") : null;   // opened now, because browsers block a window that opens later
    await busy(b, async () => {
      try {
        if (b.dataset.act === "invoice" || b.dataset.act === "wa") {
          const o = D.orders.find(x => x.id === b.closest("[data-id]").dataset.id), bill = { ...o, orderId: o.id, title: o.product };
          await invoiceTools();
          if (b.dataset.act === "invoice") { await window.BBInvoice.save(bill); return; }
          const { link } = await call("POST", `/admin/orders/${o.id}/link`, {}), url = window.BBInvoice.whatsapp(bill, link);
          if (tab) { tab.opener = null; tab.location.href = url; } else location.href = url;
          return;
        }
        if (b.dataset.act === "more") { await more(); rows(); return; }
        const id = b.closest("[data-id]").dataset.id, o = await call("POST", `/admin/orders/${id}/${b.dataset.act}`, {});
        const was = D.orders.findIndex(x => x.id === id), changed = D.orders[was].status !== o.status; D.orders[was] = o;
        toast(b.dataset.act === "email" ? "Email sent to " + o.email + "." : o.status === "paid" ? "Razorpay says this was paid. The customer now has the file." : "Razorpay has no successful payment for this order.");
        if (changed) digitalPage(el); else rows();
      } catch (x) { if (tab) tab.close(); bad(x); }
    });
  };
}
/* The same invoice drawing that customers get. */
const invoiceTools = () => window.BBInvoice ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement("script"); s.src = "/store/invoice.js"; s.onload = ok; s.onerror = () => { s.remove(); no(new Error("The invoice could not load. Check your internet connection and try again.")); }; document.head.appendChild(s); });

function csv(list) {
  // A name typed by a customer must never run as a formula when the file is opened in Excel.
  const cell = v => { let s = String(v ?? ""); if (typeof v !== "number" && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  const day = ms => ms ? new Date(ms + 19800000).toISOString().slice(0, 16).replace("T", " ") : "";
  const rows = [["Ordered (IST)", "Paid (IST)", "Invoice", "Customer", "Email", "WhatsApp", "Product", "Amount (INR)", "Refunded (INR)", "Status", "Method", "Transaction ID", "Order ID", "Downloads", "Reason if failed"],
    ...list.map(o => [day(o.createdAt), day(o.paidAt), o.invoiceNo, o.name, o.email, o.phone, o.product, o.amount / 100, o.refunded / 100, ORDER[o.status][1], o.method, o.paymentId, o.id, o.downloads, o.error])];
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + rows.map(r => r.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
  a.download = `digital-store-purchases-${day(Date.now()).slice(0, 10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  toast(`${list.length} purchase${list.length === 1 ? "" : "s"} exported.`);
}
