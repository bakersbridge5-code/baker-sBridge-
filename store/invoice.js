/* Draws the invoice for a Digital Store purchase and makes a PDF of it, all inside the browser.
   Used by the product page, My Purchases and the admin. It is drawn as a picture so that names in any language look right. */
window.BBInvoice = (function () {
  "use strict";
  var W = 1240, H = 1754, L = 96, R = W - 96, INK = "#1F1B13", SOFT = "#655D50", GOLD = "#735B25", LINE = "#D0C5B5";
  var SANS = "Manrope, Arial, sans-serif", SERIF = "'DM Serif Display', Georgia, serif";
  var rupees = function (p) { return "₹" + (p / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var day = function (ms) { return new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }); };
  var METHOD = { upi: "UPI", card: "Card", netbanking: "Net banking", wallet: "Wallet", emi: "EMI", paylater: "Pay later" };
  var logo;
  function getLogo() {
    return logo = logo || new Promise(function (ok) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { logo = null; ok(null); }; i.src = "/images/brand-logo.jpg"; });
  }
  function fonts() {
    return Promise.all(["400 40px 'DM Serif Display'", "500 24px Manrope", "700 24px Manrope"].map(function (f) { return document.fonts.load(f, "₹Aa"); })).catch(function () {});
  }
  /* Splits text into lines that fit. A single very long word is cut. */
  function lines(c, text, width, max) {
    var all = [], line = "";
    String(text).split(/\s+/).forEach(function (w) {
      while (c.measureText(w).width > width) { var n = w.length; while (n > 1 && c.measureText(w.slice(0, n)).width > width) n--; if (line) { all.push(line); line = ""; } all.push(w.slice(0, n)); w = w.slice(n); }
      var t = line ? line + " " + w : w; if (c.measureText(t).width > width) { all.push(line); line = w; } else line = t;
    });
    if (line) all.push(line);
    if (all.length > max) { all = all.slice(0, max); all[max - 1] += "…"; }
    return all;
  }

  function draw(o) {
    return Promise.all([getLogo(), fonts()]).then(function (got) {
      var cv = document.createElement("canvas"); cv.width = W; cv.height = H; var c = cv.getContext("2d"), y;
      var text = function (s, x, at, font, color, align) { c.font = font; c.fillStyle = color || INK; c.textAlign = align || "left"; c.fillText(s, x, at); };
      var block = function (s, x, at, font, color, width, gap, max) { c.font = font; var a = lines(c, s, width, max || 3); a.forEach(function (l, i) { text(l, x, at + i * gap, font, color); }); return at + a.length * gap; };
      var rule = function (at, color, h) { c.fillStyle = color || LINE; c.fillRect(L, at, R - L, h || 2); };
      var small = "700 19px " + SANS, body = "500 24px " + SANS, strong = "700 25px " + SANS;
      var test = /^TEST/.test(o.invoiceNo), back = o.status === "refunded";
      c.fillStyle = "#FFFFFF"; c.fillRect(0, 0, W, H);

      // Header band
      c.fillStyle = "#0B0B0A"; c.fillRect(0, 0, W, 250); c.fillStyle = "#C7A96B"; c.fillRect(0, 250, W, 8);
      if (got[0]) { c.save(); c.beginPath(); c.arc(L + 58, 125, 58, 0, 7); c.clip(); c.drawImage(got[0], L, 67, 116, 116); c.restore(); }
      text("Baker’s Bridge", L + 144, 122, "400 46px " + SERIF, "#F3EBDD"); text("www.bakersbridge.in", L + 144, 162, "500 22px " + SANS, "#C7A96B");
      text("Invoice", R, 126, "400 66px " + SERIF, "#F3EBDD", "right"); text(o.invoiceNo, R, 168, "700 25px " + SANS, "#C7A96B", "right");

      // Who sold it, who bought it, when
      y = 336; var half = L + 560;
      text("BILLED TO", L, y, small, GOLD); text("SOLD BY", half, y, small, GOLD);
      var a = block(o.name, L, y + 44, strong, INK, 480, 34, 2); a = block(o.email, L, a + 2, body, SOFT, 480, 34, 2); if (o.phone) { text("+" + o.phone.replace(/^91(\d{5})(\d{5})$/, "91 $1 $2"), L, a + 2, body, SOFT); a += 34; }
      text("Baker’s Bridge", half, y + 44, strong); text("bakersbridge5@gmail.com", half, y + 80, body, SOFT); text("+91 86376 21801", half, y + 114, body, SOFT);
      y = Math.max(a, y + 148) + 34; rule(y);
      [["INVOICE DATE", day(o.paidAt)], ["PAYMENT", METHOD[o.method] || "Online"], ["STATUS", back ? "Refunded" : "Paid"]].forEach(function (x, i) {
        var at = [L, L + 400, L + 740][i]; text(x[0], at, y + 50, small, GOLD); text(x[1], at, y + 90, strong, i === 2 ? (back ? "#8A3B12" : "#4B5A1E") : INK);
      });

      // What was bought
      y += 150; c.fillStyle = "#F3EBDD"; c.fillRect(L, y, R - L, 62);
      text("ITEM", L + 24, y + 39, small, SOFT); text("QTY", 850, y + 39, small, SOFT, "center"); text("AMOUNT", R - 24, y + 39, small, SOFT, "right");
      var top = y + 116; text("1", 850, top, body, INK, "center"); text(rupees(o.amount), R - 24, top, strong, INK, "right");
      y = block(o.title, L + 24, top, "700 27px " + SANS, INK, 600, 38, 4); text("Digital download", L + 24, y + 2, "500 21px " + SANS, SOFT);
      y += 44; rule(y);
      var sum = function (k, v, color) { y += 48; text(k, 648, y, body, SOFT); text(v, R - 24, y, body, color || INK, "right"); };
      sum("Subtotal", rupees(o.amount)); if (o.refunded) sum("Refunded", "− " + rupees(o.refunded), "#8A3B12");
      y += 34; c.fillStyle = "#0B0B0A"; c.fillRect(620, y, R - 620, 88);
      text(o.refunded ? "Net paid" : "Total paid", 648, y + 55, "700 25px " + SANS, "#F3EBDD"); text(rupees(o.amount - o.refunded), R - 24, y + 58, "400 40px " + SERIF, "#C7A96B", "right");

      // Proof of payment
      y += 160; text("PAYMENT DETAILS", L, y, small, GOLD);
      [["Transaction ID", o.paymentId], ["Order ID", o.orderId], ["Paid through", "Razorpay"]].forEach(function (x) { y += 42; text(x[0], L, y, body, SOFT); text(x[1], L + 230, y, "700 24px " + SANS); });

      if (test) { c.save(); c.translate(W / 2, 1010); c.rotate(-0.42); text("TEST, NOT A REAL BILL", 0, 0, "700 84px " + SANS, "rgba(138,59,18,.13)", "center"); c.restore(); }
      rule(H - 224); text("Thank you for baking with us.", L, H - 162, "400 32px " + SERIF);
      text("Download your file again any time at www.bakersbridge.in/store/purchases", L, H - 118, "500 21px " + SANS, SOFT);
      text("Made by computer, so no signature is needed. Files are for the buyer’s own use only.", L, H - 84, "500 21px " + SANS, SOFT);
      return cv;
    });
  }

  /* A PDF with one A4 page that holds the picture. */
  function pdf(o) {
    return draw(o).then(function (cv) { return new Promise(function (ok) { cv.toBlob(ok, "image/jpeg", 0.93); }); }).then(function (b) { return b.arrayBuffer(); }).then(function (jpg) {
      var parts = [], at = 0, off = [], enc = new TextEncoder(), page = "q 595.28 0 0 841.89 0 0 cm /I Do Q";
      var add = function (x) { var b = typeof x === "string" ? enc.encode(x) : new Uint8Array(x); parts.push(b); at += b.length; }, obj = function (n, s) { off[n] = at; add(n + " 0 obj\n" + s); };
      add("%PDF-1.4\n");
      obj(1, "<</Type/Catalog/Pages 2 0 R>>\nendobj\n"); obj(2, "<</Type/Pages/Kids[3 0 R]/Count 1>>\nendobj\n");
      obj(3, "<</Type/Page/Parent 2 0 R/MediaBox[0 0 595.28 841.89]/Contents 4 0 R/Resources<</XObject<</I 5 0 R>>>>>>\nendobj\n");
      obj(4, "<</Length " + page.length + ">>\nstream\n" + page + "\nendstream\nendobj\n");
      obj(5, "<</Type/XObject/Subtype/Image/Width " + W + "/Height " + H + "/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length " + jpg.byteLength + ">>\nstream\n"); add(jpg); add("\nendstream\nendobj\n");
      obj(6, "<</Title(Invoice " + o.invoiceNo.replace(/[^\w\/ -]/g, "") + ")/Author(Baker's Bridge)>>\nendobj\n");
      var x = at; add("xref\n0 7\n0000000000 65535 f \n" + off.slice(1).map(function (n) { return String(n).padStart(10, "0") + " 00000 n \n"; }).join("") + "trailer\n<</Size 7/Root 1 0 R/Info 6 0 R>>\nstartxref\n" + x + "\n%%EOF\n");
      return new File(parts, "Bakers-Bridge-Invoice-" + o.invoiceNo.replace(/[^\w-]+/g, "-") + ".pdf", { type: "application/pdf" });
    });
  }
  function save(o) {
    return pdf(o).then(function (f) { var a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 20000); });
  }
  function message(o, link) {
    return "*Baker’s Bridge*\nHi " + o.name + ", thank you for your purchase.\n\n*Invoice " + o.invoiceNo + "*\n" + o.title + "\nPaid: " + rupees(o.amount) + "\nDate: " + day(o.paidAt) + "\nTransaction ID: " + o.paymentId + "\n\n" + (o.status === "refunded" ? "This payment was refunded." : "Your file and invoice:\n" + link);
  }
  /* With no number, WhatsApp asks which chat to use. */
  function whatsapp(o, link) { return "https://wa.me/" + (o.phone || "") + "?text=" + encodeURIComponent(message(o, link)); }
  return { draw: draw, pdf: pdf, save: save, whatsapp: whatsapp };
})();
