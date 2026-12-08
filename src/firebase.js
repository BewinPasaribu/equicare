import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getAuth } from "firebase/auth";

// Konfigurasi dibaca dari file .env (lihat .env.example) —
// tidak ada ID project yang ditanam di kode.
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};
const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

// A SECOND, independent Firebase app instance — used only when an admin
// creates a brand-new account for someone else via "Kelola Pengguna".
// Firebase's client SDK ties auth state to the app instance it was
// created on, so creating a user on the *same* instance the admin is
// using would silently sign the admin out and sign them in as the new
// person instead. Using a separate named app avoids that entirely.
const secondaryApp = initializeApp(firebaseConfig, "AdminUserCreation");
export const secondaryAuth = getAuth(secondaryApp);
