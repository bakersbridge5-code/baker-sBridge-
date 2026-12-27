/* Baker's Bridge admin - the real Firebase connection (Authentication + Cloud Firestore).
   The screens in app.js only talk to the small interface returned here, so nothing else needs to know about Firebase. */
import { FIREBASE } from "./config.js";

const V = "10.14.1";
const CDN = "https://www.gstatic.com/firebasejs/" + V + "/";

export async function createBackend() {
  const [appMod, A, F] = await Promise.all([
    import(CDN + "firebase-app.js"),
    import(CDN + "firebase-auth.js"),
    import(CDN + "firebase-firestore.js")
  ]);
  const app = appMod.initializeApp(FIREBASE);
  const auth = A.getAuth(app);
  // Long-polling auto-detect keeps the admin working on slow mobile networks and behind proxies.
  const db = F.initializeFirestore(app, { experimentalAutoDetectLongPolling: true });

  const snapRef = () => F.doc(db, "site_content", "bakers_snapshot");
  const withId = d => ({ id: d.id, ...d.data() });

  return {
    kind: "firebase",
    onAuth: cb => A.onAuthStateChanged(auth, u => cb(u ? { uid: u.uid, email: u.email || "" } : null)),
    signIn: (email, pw) => A.signInWithEmailAndPassword(auth, email, pw),
    signOut: () => A.signOut(auth),
    idToken: () => auth.currentUser.getIdToken(),   // proves to the Digital Store server who is signed in
    resetPassword: email => A.sendPasswordResetEmail(auth, email),

    async getAdmin(uid) { const s = await F.getDoc(F.doc(db, "admin_users", uid)); return s.exists() ? s.data() : null; },
    async listCities() { return (await F.getDocs(F.collection(db, "cities"))).docs.map(withId); },
    async setCity(id, data) { await F.setDoc(F.doc(db, "cities", id), data); },
    async deleteCity(id) { await F.deleteDoc(F.doc(db, "cities", id)); },
    async listVendors() { return (await F.getDocs(F.collection(db, "vendors"))).docs.map(withId); },
    setVendor: (id, data) => F.setDoc(F.doc(db, "vendors", id), data),
    deleteVendor: id => F.deleteDoc(F.doc(db, "vendors", id)),
    setVendorSnapshot: doc => F.setDoc(F.doc(db, "site_content", "vendors_snapshot"), doc),
    async listEnquiries() { return (await F.getDocs(F.collection(db, "enquiries"))).docs.map(withId); },
    setEnquiry: (id, data) => F.setDoc(F.doc(db, "enquiries", id), data),
    deleteEnquiry: id => F.deleteDoc(F.doc(db, "enquiries", id)),
    async listPosts() { return (await F.getDocs(F.collection(db, "blog_posts"))).docs.map(withId); },
    setPost: (id, data) => F.setDoc(F.doc(db, "blog_posts", id), data),
    deletePost: id => F.deleteDoc(F.doc(db, "blog_posts", id)),
    async listPromotions() { return (await F.getDocs(F.collection(db, "promotions"))).docs.map(withId); },
    setPromotion: (id, data) => F.setDoc(F.doc(db, "promotions", id), data),
    deletePromotion: id => F.deleteDoc(F.doc(db, "promotions", id)),
    async getContent() { const s = await F.getDoc(F.doc(db, "site_content", "homepage")); return s.exists() ? s.data() : null; },
    setContent: data => F.setDoc(F.doc(db, "site_content", "homepage"), data),
    async listAdmins() { return (await F.getDocs(F.collection(db, "admin_users"))).docs.map(withId); },
    setAdmin: (uid, data) => F.setDoc(F.doc(db, "admin_users", uid), data),

    async listBakers() { return (await F.getDocs(F.collection(db, "bakers"))).docs.map(withId); },
    setBaker: (id, data) => F.setDoc(F.doc(db, "bakers", id), data),
    deleteBaker: id => F.deleteDoc(F.doc(db, "bakers", id)),

    async getSnapshotMeta() {
      const s = await F.getDoc(snapRef());
      if (!s.exists()) return null;
      const d = s.data();
      return { generatedAt: d.generatedAt || 0, count: d.count || 0, size: (d.json || "").length };
    },
    setSnapshot: doc => F.setDoc(snapRef(), doc)
  };
}
