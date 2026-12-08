// Pengganti "firebase/auth" untuk mode demo (dipasang lewat alias Vite).
import { state, persist, newId } from "./store";

const instances = new Map();

function authError(code) {
  const e = new Error(code);
  e.code = code;
  return e;
}

export function getAuth(app) {
  const name = (app && app.name) || "[DEFAULT]";
  if (!instances.has(name)) {
    const isDefault = name === "[DEFAULT]";
    const uid = isDefault ? state.auth.currentUid : null;
    instances.set(name, {
      name,
      isDefault,
      currentUser: uid ? { uid, email: state.auth.users[uid]?.email } : null,
      listeners: new Set(),
    });
  }
  return instances.get(name);
}

function setUser(auth, user) {
  auth.currentUser = user;
  if (auth.isDefault) {
    state.auth.currentUid = user ? user.uid : null;
    persist();
  }
  auth.listeners.forEach((cb) => cb(user));
}

export async function createUserWithEmailAndPassword(auth, email, password) {
  if (!password || password.length < 6) throw authError("auth/weak-password");
  if (Object.values(state.auth.users).some((u) => u.email === email)) {
    throw authError("auth/email-already-in-use");
  }
  const uid = newId();
  state.auth.users[uid] = { email, password };
  persist();
  const user = { uid, email };
  setUser(auth, user);
  return { user };
}

export async function signInWithEmailAndPassword(auth, email, password) {
  const entry = Object.entries(state.auth.users).find(([, u]) => u.email === email);
  if (!entry || entry[1].password !== password) throw authError("auth/invalid-credential");
  const user = { uid: entry[0], email };
  setUser(auth, user);
  return { user };
}

export async function signOut(auth) {
  setUser(auth, null);
}

export function onAuthStateChanged(auth, cb) {
  auth.listeners.add(cb);
  setTimeout(() => cb(auth.currentUser), 0);
  return () => auth.listeners.delete(cb);
}
