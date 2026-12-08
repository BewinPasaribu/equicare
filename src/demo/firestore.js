// Pengganti "firebase/firestore" untuk mode demo (dipasang lewat alias Vite).
// Hanya mengimplementasikan bagian API yang dipakai aplikasi ini.
import { state, persist, newId } from "./store";

// ---------- Timestamp ----------
export class Timestamp {
  constructor(millis) {
    this._ms = millis;
    this.seconds = Math.floor(millis / 1000);
    this.nanoseconds = (millis % 1000) * 1e6;
  }
  toDate() { return new Date(this._ms); }
  toMillis() { return this._ms; }
  static now() { return new Timestamp(Date.now()); }
  static fromDate(d) { return new Timestamp(d.getTime()); }
  static fromMillis(ms) { return new Timestamp(ms); }
}

const SENTINEL = "__demoSentinel";
export function serverTimestamp() { return { [SENTINEL]: "ts" }; }
export function arrayUnion(...items) { return { [SENTINEL]: "union", items }; }
export function deleteField() { return { [SENTINEL]: "delete" }; }

// Simpan ke "disk": Timestamp -> { __ts: ms }
function encode(v) {
  if (v instanceof Timestamp) return { __ts: v.toMillis() };
  if (v instanceof Date) return { __ts: v.getTime() };
  if (Array.isArray(v)) return v.map(encode);
  if (v && typeof v === "object") {
    const o = {};
    for (const k of Object.keys(v)) o[k] = encode(v[k]);
    return o;
  }
  return v;
}
// Baca dari "disk": { __ts: ms } -> Timestamp
function decode(v) {
  if (Array.isArray(v)) return v.map(decode);
  if (v && typeof v === "object") {
    if (typeof v.__ts === "number" && Object.keys(v).length === 1) return new Timestamp(v.__ts);
    const o = {};
    for (const k of Object.keys(v)) o[k] = decode(v[k]);
    return o;
  }
  return v;
}

function applyWrite(existing, data) {
  const out = { ...(existing || {}) };
  for (const [k, v] of Object.entries(data)) {
    if (v && typeof v === "object" && v[SENTINEL]) {
      if (v[SENTINEL] === "ts") out[k] = { __ts: Date.now() };
      else if (v[SENTINEL] === "delete") delete out[k];
      else if (v[SENTINEL] === "union") {
        const arr = Array.isArray(out[k]) ? [...out[k]] : [];
        for (const it of v.items) if (!arr.includes(it)) arr.push(it);
        out[k] = arr;
      }
    } else {
      out[k] = encode(v);
    }
  }
  return out;
}

// ---------- Refs ----------
export function getFirestore() { return { __demo: true }; }

function makeCollectionRef(path) {
  const parts = path.split("/");
  return {
    type: "collection",
    path,
    id: parts[parts.length - 1],
    get parent() { return parts.length > 1 ? makeDocRef(parts.slice(0, -1).join("/")) : null; },
  };
}
function makeDocRef(path) {
  const parts = path.split("/");
  return {
    type: "document",
    path,
    id: parts[parts.length - 1],
    get parent() { return makeCollectionRef(parts.slice(0, -1).join("/")); },
  };
}

function joinPath(base, segs) {
  return [base, ...segs].filter(Boolean).join("/");
}

export function collection(parent, ...segs) {
  const base = parent && parent.path ? parent.path : "";
  return makeCollectionRef(joinPath(base, segs));
}
export function doc(parent, ...segs) {
  if (parent && parent.type === "collection" && segs.length === 0) {
    return makeDocRef(`${parent.path}/${newId()}`);
  }
  const base = parent && parent.path ? parent.path : "";
  return makeDocRef(joinPath(base, segs));
}
export function collectionGroup(_db, id) {
  return { type: "group", id };
}

// ---------- Snapshots ----------
function docSnap(path) {
  const raw = state.docs[path];
  return {
    id: path.split("/").pop(),
    ref: makeDocRef(path),
    exists: () => raw !== undefined,
    data: () => (raw === undefined ? undefined : decode(JSON.parse(JSON.stringify(raw)))),
  };
}
function querySnap(paths) {
  const docs = paths.map(docSnap);
  return { docs, empty: docs.length === 0, size: docs.length, forEach: (fn) => docs.forEach(fn) };
}

// ---------- Query ----------
export function where(field, op, value) { return { kind: "where", field, op, value }; }
export function orderBy(field, dir = "asc") { return { kind: "orderBy", field, dir }; }
export function limit(n) { return { kind: "limit", n }; }
export function query(ref, ...constraints) { return { ...ref, constraints: [...(ref.constraints || []), ...constraints] }; }

function cmpVal(v) {
  if (v && typeof v === "object" && typeof v.__ts === "number") return v.__ts;
  return v;
}
function matches(data, c) {
  const a = cmpVal(data[c.field]);
  const b = cmpVal(c.value instanceof Timestamp ? { __ts: c.value.toMillis() } : c.value);
  switch (c.op) {
    case "==": return a === b;
    case "!=": return a !== b;
    case "<": return a < b;
    case "<=": return a <= b;
    case ">": return a > b;
    case ">=": return a >= b;
    case "in": return Array.isArray(b) && b.includes(a);
    case "not-in": return Array.isArray(b) && !b.includes(a);
    case "array-contains": return Array.isArray(data[c.field]) && data[c.field].includes(c.value);
    default: return false;
  }
}

function candidatePaths(ref) {
  const all = Object.keys(state.docs);
  if (ref.type === "group") {
    return all.filter((p) => {
      const parts = p.split("/");
      return parts.length >= 2 && parts[parts.length - 2] === ref.id;
    });
  }
  const depth = ref.path.split("/").length + 1;
  return all.filter((p) => p.startsWith(ref.path + "/") && p.split("/").length === depth);
}

export async function getDocs(ref) {
  const cs = ref.constraints || [];
  let paths = candidatePaths(ref).filter((p) =>
    cs.filter((c) => c.kind === "where").every((c) => matches(state.docs[p], c))
  );
  const orders = cs.filter((c) => c.kind === "orderBy");
  if (orders.length) {
    paths.sort((x, y) => {
      for (const o of orders) {
        const a = cmpVal(state.docs[x][o.field]);
        const b = cmpVal(state.docs[y][o.field]);
        if (a === b) continue;
        const r = a === undefined ? -1 : b === undefined ? 1 : a < b ? -1 : 1;
        return o.dir === "desc" ? -r : r;
      }
      return 0;
    });
  }
  const lim = cs.find((c) => c.kind === "limit");
  if (lim) paths = paths.slice(0, lim.n);
  return querySnap(paths);
}

export async function getDoc(ref) {
  return docSnap(ref.path);
}

// ---------- Writes ----------
export async function addDoc(colRef, data) {
  const ref = makeDocRef(`${colRef.path}/${newId()}`);
  state.docs[ref.path] = applyWrite(null, data);
  persist();
  return ref;
}

export async function setDoc(ref, data, opts = {}) {
  state.docs[ref.path] = applyWrite(opts.merge ? state.docs[ref.path] : null, data);
  persist();
}

export async function updateDoc(ref, data) {
  if (state.docs[ref.path] === undefined) {
    const e = new Error(`No document to update: ${ref.path}`);
    e.code = "not-found";
    throw e;
  }
  state.docs[ref.path] = applyWrite(state.docs[ref.path], data);
  persist();
}

export async function deleteDoc(ref) {
  delete state.docs[ref.path];
  persist();
}

export function writeBatch() {
  const ops = [];
  return {
    set: (ref, data, opts) => ops.push(() => setDoc(ref, data, opts)),
    update: (ref, data) => ops.push(() => updateDoc(ref, data)),
    delete: (ref) => ops.push(() => deleteDoc(ref)),
    commit: async () => { for (const op of ops) await op(); },
  };
}
