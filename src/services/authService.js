import {
  signInWithEmailAndPassword, createUserWithEmailAndPassword,
  signOut as firebaseSignOut, onAuthStateChanged,
} from "firebase/auth";
import {
  collection, doc, setDoc, getDoc, getDocs, updateDoc, deleteDoc, query, where, serverTimestamp,
} from "firebase/firestore";
import { auth, secondaryAuth, db } from "../firebase";
import { logAudit } from "./dataService";

const USERS = "users";

// Firebase Auth requires an email address. Personnel only ever see their
// Nama + Password — this synthetic email is purely an internal plumbing
// detail they never need to know about.
function syntheticEmail(name, role, department) {
  const slug = (name || "")
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "") // strip accents just in case
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  const dept = department || "all";
  return `${slug}.${role}.${dept}@internal.alat-system.app`;
}

/**
 * Creates a brand-new login for an Operator / Leader-SPV / Dept. Head.
 * Runs on a SEPARATE Firebase Auth instance so it never disturbs whoever
 * (the admin) is currently logged in on the main app.
 *
 * The Firestore document ID is set to the Firebase Auth UID itself
 * (instead of an auto-generated ID with a separate `uid` field) — this is
 * what lets Firestore Security Rules cheaply look up "what role does the
 * currently logged-in person have" via a direct document path
 * (`/users/{request.auth.uid}`) instead of an unsupported query.
 */
export async function createPersonAccount({ name, password, role, department }, meta = {}) {
  const email = syntheticEmail(name, role, department);
  let cred;
  try {
    cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
  } catch (e) {
    if (e.code === "auth/email-already-in-use") {
      throw new Error(`Nama "${name}" dengan role ini sudah terdaftar di departemen tersebut. Gunakan nama yang berbeda, atau edit akun yang sudah ada.`);
    }
    if (e.code === "auth/weak-password") {
      throw new Error("Password terlalu pendek — minimal 6 karakter.");
    }
    throw e;
  }
  const uid = cred.user.uid;
  // Sign the secondary instance back out immediately — we only needed it
  // for the split-second account creation.
  await firebaseSignOut(secondaryAuth);

  await setDoc(doc(db, USERS, uid), {
    uid,
    name,
    role, // 'operator' | 'leader' | 'depthead' | 'admin'
    department, // 'pharma' | 'kosmetik' | 'ipc' | null
    email,
    active: true,
    createdAt: serverTimestamp(),
  });

  await logAudit({
    action: "create", kind: "user", rowId: uid,
    performedByName: meta.performedByName, performedByUid: meta.performedByUid, performedByRole: meta.performedByRole,
    after: { name, role, department },
  });

  return uid;
}

/**
 * Creates the very first Admin account on a fresh/wiped project. This is
 * the ONLY time an account can be created while logged out — Firestore
 * Security Rules allow it specifically because the `/system/config`
 * bootstrap flag doesn't exist yet. The moment this succeeds, we set that
 * flag to true, permanently closing that door — every account created
 * after this must go through an already-authenticated Admin instead.
 */
export async function bootstrapFirstAdmin({ name, password }) {
  const uid = await createPersonAccount({ name, password, role: "admin", department: null });
  // Sign in as the new admin so the write to /system/config (which
  // requires being an admin OR the flag not existing yet) is allowed —
  // it still qualifies via "!adminBootstrapped()" at this exact moment.
  await signInWithEmailAndPassword(auth, syntheticEmail(name, "admin", null), password);
  await setDoc(doc(db, "system", "config"), { adminBootstrapped: true }, { merge: true });
  return uid;
}

export async function getAllUsers() {
  const snap = await getDocs(collection(db, USERS));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function getUsersByRole(role, department) {
  const clauses = [where("role", "==", role), where("active", "==", true)];
  if (department) clauses.push(where("department", "==", department));
  const q = query(collection(db, USERS), ...clauses);
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/**
 * Looks up exactly one user by name + role, without ever exposing the
 * full list of registered names for that role. Used for sensitive roles
 * like Admin, where letting anyone browse/search a public dropdown of
 * account names would make targeted password-guessing easier.
 */
export async function getUserByNameAndRole(name, role) {
  const q = query(
    collection(db, USERS),
    where("role", "==", role),
    where("name", "==", name),
    where("active", "==", true)
  );
  const snap = await getDocs(q);
  if (snap.empty) return null;
  return { id: snap.docs[0].id, ...snap.docs[0].data() };
}

export async function setUserActive(userDocId, active, meta = {}) {
  const beforeSnap = await getDoc(doc(db, USERS, userDocId));
  const before = beforeSnap.exists() ? beforeSnap.data() : null;
  await updateDoc(doc(db, USERS, userDocId), { active });
  await logAudit({
    action: active ? "update" : "cancel", kind: "user", rowId: userDocId,
    performedByName: meta.performedByName, performedByUid: meta.performedByUid, performedByRole: meta.performedByRole,
    before, after: { ...before, active },
    reason: active ? null : "Akun dinonaktifkan lewat Kelola Pengguna",
  });
}

export async function updateUserProfile(userDocId, { name }, meta = {}) {
  const beforeSnap = await getDoc(doc(db, USERS, userDocId));
  const before = beforeSnap.exists() ? beforeSnap.data() : null;
  await updateDoc(doc(db, USERS, userDocId), { name });
  await logAudit({
    action: "update", kind: "user", rowId: userDocId,
    performedByName: meta.performedByName, performedByUid: meta.performedByUid, performedByRole: meta.performedByRole,
    before, after: { ...before, name },
  });
}

/**
 * Logs a person in using their registered Nama + Password. We look up
 * their synthetic email from Firestore first (matched by name, role, and
 * department, since that's the only combination guaranteed unique), then
 * authenticate with Firebase Auth using that email + the password they
 * typed.
 */
export async function loginWithNamePassword({ userDoc, password }) {
  await signInWithEmailAndPassword(auth, userDoc.email, password);
}

export async function logout() {
  await firebaseSignOut(auth);
}

export function watchAuthState(callback) {
  return onAuthStateChanged(auth, callback);
}

/**
 * Now a single direct document read (id === uid) instead of a query —
 * cheaper, and matches how Firestore Security Rules reference "my own"
 * user document. Falls back to the old query-based lookup for accounts
 * that haven't been migrated to the new ID scheme yet (see
 * migrateLegacyUserDocs), so nobody gets stuck unable to log in before
 * they've had a chance to migrate.
 */
export async function getUserProfileByUid(uid) {
  const directSnap = await getDoc(doc(db, USERS, uid));
  if (directSnap.exists()) {
    return { id: directSnap.id, ...directSnap.data() };
  }
  const q = query(collection(db, USERS), where("uid", "==", uid));
  const snap = await getDocs(q);
  if (snap.empty) return null;
  const d = snap.docs[0];
  return { id: d.id, ...d.data() };
}

/**
 * One-time migration helper for accounts created before this ID-scheme
 * change (old docs had a random auto-generated ID with `uid` stored as a
 * plain field). Re-writes each old-format doc under its own UID as the
 * doc ID, then removes the old doc. Safe to run more than once — already
 *-migrated docs (id === uid) are skipped automatically.
 */
export async function migrateLegacyUserDocs() {
  const snap = await getDocs(collection(db, USERS));
  let migrated = 0;
  for (const d of snap.docs) {
    const data = d.data();
    if (d.id === data.uid) continue; // already on the new scheme
    if (!data.uid) continue; // malformed doc, nothing we can do
    await setDoc(doc(db, USERS, data.uid), data);
    await deleteDoc(doc(db, USERS, d.id));
    migrated += 1;
  }
  return migrated;
}
