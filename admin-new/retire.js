/* Baker's Bridge admin - Settings (owner): a full backup. Nothing here changes or deletes any data. */
import { S, $, toast, fail, busy } from "./ui.js";
import { buildBackup, backupName } from "./lib-content.js";
import { who } from "./data.js";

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
      const n = Object.values(b.counts).reduce((x, y) => x + y, 0);
      $("#bkMsg", box).textContent = `Downloaded ${backupName(now)} with ${n} records.${miss.length ? " NOT included because they could not be read: " + miss.join(", ") + ". Publish the latest security rules and download again." : ""}`;
      toast(miss.length ? "Backup downloaded, but some records were missing." : "Backup downloaded.", miss.length ? "err" : "ok");
    } catch (err) { fail(err, "Could not make the backup."); }
  }, "Preparing…");
}
