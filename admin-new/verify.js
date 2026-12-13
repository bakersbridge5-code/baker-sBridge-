/* Baker's Bridge admin - verification: document checklist, private Drive link, approve / reject. */
import { S, $, $$, toast, fail, busy, confirmBox, fld, setErrors } from "./ui.js";
import { esc, fmtDateTime, verifyPatch, VERIF_NAME } from "./lib.js";
import { byId, saveBaker, verChip, who } from "./data.js";

export function openVerification(id, done) {
  const b0 = byId(id); if (!b0) return;
  const d = $("#dlg");
  const draw = () => {
    const b = byId(id), v = b.verification, st = v.status;
    const last = v.updatedAt ? `Last decision: <b>${esc(VERIF_NAME[st] || st)}</b> on ${esc(fmtDateTime(v.updatedAt))}${v.byEmail ? ` by ${esc(v.byEmail)}` : ""}.` : "No decision yet.";
    d.innerHTML = `<form class="dlg-in" id="vfForm" novalidate>
      <div class="dlg-head"><div><h2>Verification: ${esc(b.name)}</h2><p class="sub">${verChip(b)} ${last}</p></div><button type="button" class="x" data-close aria-label="Close">×</button></div>
      <div class="dlg-body">
        <p class="note">Verification is free and does not depend on the plan. Ask the baker to send the documents on WhatsApp, save them in <b>your own private Google Drive folder</b>, and paste the link below. The website never shows the documents or the link. It shows only the “Verified by Baker’s Bridge” badge, and only after you approve.</p>
        <fieldset class="checks"><legend>Documents you have received and checked</legend>
          <label class="ck"><input type="checkbox" id="v_fssai"${v.fssai ? " checked" : ""}> FSSAI certificate</label>
          <label class="ck"><input type="checkbox" id="v_menu"${v.menu ? " checked" : ""}> Bakery menu card</label>
          <p class="ferr" id="e_v_docs" role="alert"></p></fieldset>
        ${fld("v_other", "Other supporting documents (optional)", `<input id="v_other" value="${esc(v.other)}" maxlength="100" placeholder="For example GST certificate">`)}
        ${fld("v_driveLink", "Private Google Drive link (optional, only you can see this)", `<input id="v_driveLink" type="url" value="${esc(v.driveLink)}" maxlength="300" placeholder="https://drive.google.com/…">`, { hint: "Make sure the Drive folder is not shared with “anyone with the link”." })}
        ${v.driveLink ? `<p class="hint"><a href="${esc(v.driveLink)}" target="_blank" rel="noopener noreferrer">Open the documents folder</a></p>` : ""}
        ${fld("v_note", "Private note (for example why it was rejected)", `<textarea id="v_note" rows="2" maxlength="200">${esc(v.note)}</textarea>`)}
      </div>
      <div class="dlg-foot">
        <button type="button" class="btn ghost" data-close>Close</button>
        <button type="button" class="btn ghost" data-d="save">Save progress</button>
        ${st === "verified" ? `<button type="button" class="btn ghost danger-t" data-d="pending">Remove the badge</button>` : `
          ${st === "rejected" ? `<button type="button" class="btn ghost" data-d="pending">Move back to Pending</button>` : `<button type="button" class="btn ghost danger-t" data-d="reject">Reject</button>`}
          <button type="button" class="btn gold" data-d="approve">Approve and show the badge</button>`}
      </div></form>`;
    $$("[data-close]", d).forEach(x => x.onclick = () => d.close());
    $("#vfForm", d).onsubmit = e => e.preventDefault();
    $$("[data-d]", d).forEach(btn => btn.onclick = () => decide(btn));
  };
  const decide = async btn => {
    const decision = btn.dataset.d, b = byId(id);
    const f = { fssai: $("#v_fssai", d).checked, menu: $("#v_menu", d).checked, other: $("#v_other", d).value, driveLink: $("#v_driveLink", d).value, note: $("#v_note", d).value };
    const { errors, verification } = verifyPatch(b.verification, f, decision, who());
    setErrors(d, { ...(errors.docs ? { v_docs: errors.docs } : {}), ...(errors.driveLink ? { v_driveLink: errors.driveLink } : {}), ...(errors.note ? { v_note: errors.note } : {}), ...(errors.other ? { v_other: errors.other } : {}) });
    if (Object.keys(errors).length) return;
    if (decision === "pending" && b.verification.status === "verified" && !(await confirmBox({ title: "Remove the badge?", ok: "Remove badge", danger: true, body: `<p><b>${esc(b.name)}</b> will lose the “Verified by Baker’s Bridge” badge on the website straight away.</p>` }))) return;
    const msg = { save: `Verification details saved for ${b.name}.`, approve: `${b.name} is now verified.`, reject: `${b.name} was rejected. No badge is shown.`, pending: `${b.name} is back to Pending.` }[decision];
    await busy(btn, async () => {
      try { await saveBaker(id, { ...b, verification }, msg); if (decision === "save") draw(); else { d.close(); } } catch (err) { fail(err, "Could not save."); }
    }, "Saving…");
  };
  const hash0 = location.hash; d.addEventListener("close", () => { if (done && location.hash === hash0) done(); }, { once: true });
  draw(); d.showModal();
}
