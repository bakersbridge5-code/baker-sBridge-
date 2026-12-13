/* Baker's Bridge admin settings.
   Everything in this file is PUBLIC by design (it is sent to every browser that opens the website).
   Never put a password, a service-account key or an API secret here. */

export const FIREBASE = {
  apiKey: "AIzaSyCtkGXq8suc8SqFT7269QjZZKOpjhz2FZE",
  authDomain: "bakers-bridge.firebaseapp.com",
  projectId: "bakers-bridge",
  storageBucket: "bakers-bridge.firebasestorage.app",
  messagingSenderId: "204920316048",
  appId: "1:204920316048:web:9b062e3af4f682d959f815"
};

/* Image hosting (free Cloudinary account). Fill these two in after creating the account:
   cloudName  = the "cloud name" shown on the Cloudinary dashboard
   uploadPreset = the name of an UNSIGNED upload preset (Settings > Upload > Upload presets) */
export const CLOUDINARY = {
  cloudName: "ept2dlkv",
  uploadPreset: "bb_unsigned",
  folder: "baker-bridge"
};
