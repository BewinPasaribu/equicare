// Penerjemah tampilan Indonesia → Inggris.
//
// Teks sumber aplikasi tetap ditulis dalam Bahasa Indonesia (bahasa
// formulir resmi). Saat bahasa Inggris dipilih, modul ini menerjemahkan
// teks yang tampil di layar memakai kamus di ./en.js, lalu terus
// mengikuti perubahan tampilan lewat MutationObserver. Logika aplikasi,
// data di database, dan file export (Excel/PDF formulir resmi) tidak
// tersentuh sama sekali.
import { EN_DICT, EN_PATTERNS, EN_WORDS } from "./en.js";

const STORAGE_KEY = "app-lang";
const ATTRS = ["placeholder", "title", "aria-label", "alt"];
const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "NOSCRIPT", "CODE"]);

let lang = "id";
const listeners = new Set();
const textState = new WeakMap(); // Text node -> { orig, tr }
const attrState = new WeakMap(); // Element -> { [attr]: { orig, tr } }
let observer = null;
let applying = false;

const norm = (s) => s.replace(/\s+/g, " ").trim();

// ---------- Kamus ----------
const PATTERNS = EN_PATTERNS.map(([id, en]) => {
  const parts = id.split(/(\{\d+\})/);
  const order = [];
  const src = parts
    .map((p) => {
      const m = p.match(/^\{(\d+)\}$/);
      if (m) { order.push(Number(m[1])); return "(.+?)"; }
      return p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("");
  return { re: new RegExp(`^${src}$`, "s"), order, en };
});

function translateWords(s) {
  if (!/\d/.test(s)) return null;
  let changed = false;
  const out = s.replace(/[A-Za-z]+/g, (w) => {
    if (EN_WORDS[w] !== undefined) { changed = true; return EN_WORDS[w]; }
    return w;
  });
  return changed ? out : null;
}

export function translateText(s, depth = 0) {
  const n = norm(s);
  if (!n || !/\p{L}/u.test(n)) return null;
  let r = EN_DICT[n];
  if (r === undefined && depth < 3) {
    for (const p of PATTERNS) {
      const m = n.match(p.re);
      if (!m) continue;
      const vals = {};
      p.order.forEach((idx, i) => {
        const v = m[i + 1];
        vals[idx] = translateText(v, depth + 1) ?? v;
      });
      r = p.en.replace(/\{(\d+)\}/g, (_, i) => (vals[i] ?? ""));
      break;
    }
  }
  // Daftar dipisah koma, mis. "Tanggal, Jam Mulai, Paraf (tanda tangan)"
  if (r === undefined && depth < 3 && n.includes(", ")) {
    const parts = n.split(", ");
    const tr = parts.map((x) => translateText(x, depth + 1));
    if (tr.some((x) => x != null)) r = parts.map((x, i) => (tr[i] ?? x).trim()).join(", ");
  }
  if (r === undefined) r = translateWords(n);
  if (r == null || r === n) return null;
  const lead = s.match(/^\s*/)[0];
  const trail = s.match(/\s*$/)[0];
  return lead + r + trail;
}

// ---------- DOM ----------
function skipped(el, allowSelfTag = false) {
  for (let e = el; e; e = e.parentElement) {
    if (allowSelfTag && e === el) {
      if (e.hasAttribute("data-i18n-skip") || e.getAttribute("translate") === "no") return true;
      continue;
    }
    if (SKIP_TAGS.has(e.tagName)) return true;
    if (e.hasAttribute && (e.hasAttribute("data-i18n-skip") || e.getAttribute("translate") === "no")) return true;
  }
  return false;
}

function doText(node) {
  const st = textState.get(node);
  const cur = node.nodeValue;
  if (st && cur === st.tr) {
    if (lang === "id") node.nodeValue = st.orig;
    return;
  }
  if (st && cur === st.orig && lang === "en") {
    node.nodeValue = st.tr;
    return;
  }
  if (lang !== "en" || !node.parentElement || skipped(node.parentElement)) return;
  // Teks yang sama bisa butuh terjemahan berbeda sesuai konteks:
  // elemen induk boleh menetapkan terjemahannya lewat data-i18n-en.
  const forced = node.parentElement.getAttribute("data-i18n-en");
  const tr = forced && norm(cur) ? forced : translateText(cur);
  if (tr) {
    textState.set(node, { orig: cur, tr });
    node.nodeValue = tr;
  } else {
    textState.delete(node);
    if (import.meta.env.DEV && /\p{L}{3}/u.test(cur)) missing.add(norm(cur));
  }
}

function doAttrs(el) {
  let st = attrState.get(el);
  for (const a of ATTRS) {
    if (!el.hasAttribute(a)) continue;
    const cur = el.getAttribute(a);
    const s = st && st[a];
    if (s && cur === s.tr) { if (lang === "id") el.setAttribute(a, s.orig); continue; }
    if (s && cur === s.orig && lang === "en") { el.setAttribute(a, s.tr); continue; }
    if (lang !== "en" || skipped(el, true)) continue;
    const tr = translateText(cur);
    if (tr) {
      if (!st) { st = {}; attrState.set(el, st); }
      st[a] = { orig: cur, tr };
      el.setAttribute(a, tr);
    }
  }
}

function walk(root) {
  if (!root) return;
  if (root.nodeType === Node.TEXT_NODE) { doText(root); return; }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  if (SKIP_TAGS.has(root.tagName) && root.tagName !== "INPUT" && root.tagName !== "TEXTAREA") return;
  doAttrs(root);
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n = tw.nextNode();
  while (n) {
    if (n.nodeType === Node.TEXT_NODE) doText(n);
    else doAttrs(n);
    n = tw.nextNode();
  }
}

function applyAll() {
  applying = true;
  try {
    walk(document.body);
    const title = document.querySelector("title");
    if (title) walk(title);
  } finally {
    applying = false;
    observer && observer.takeRecords();
  }
}

function onMutations(records) {
  if (applying) return;
  applying = true;
  try {
    for (const r of records) {
      if (r.type === "characterData") doText(r.target);
      else if (r.type === "attributes") doAttrs(r.target);
      else r.addedNodes.forEach(walk);
    }
  } finally {
    applying = false;
    observer.takeRecords();
  }
}

// ---------- Dialog bawaan browser ----------
function translateDialog(msg) {
  if (lang !== "en" || typeof msg !== "string") return msg;
  const whole = translateText(msg);
  if (whole) return whole.trim();
  return msg.split("\n").map((line) => translateText(line) ?? line).join("\n");
}

// ---------- API ----------
export const missing = new Set();

export function getLang() { return lang; }

export function setLang(next) {
  if (next !== "id" && next !== "en") return;
  lang = next;
  try { localStorage.setItem(STORAGE_KEY, next); } catch (e) { /* abaikan */ }
  document.documentElement.lang = next;
  applyAll();
  listeners.forEach((cb) => cb(next));
}

export function onLangChange(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function startTranslator() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "en" || saved === "id") lang = saved;
  } catch (e) { /* abaikan */ }
  document.documentElement.lang = lang;

  for (const fn of ["alert", "confirm", "prompt"]) {
    const orig = window[fn].bind(window);
    window[fn] = (msg, ...rest) => orig(translateDialog(msg), ...rest);
  }

  observer = new MutationObserver(onMutations);
  observer.observe(document.documentElement, {
    subtree: true, childList: true, characterData: true,
    attributes: true, attributeFilter: ATTRS,
  });
  if (import.meta.env.DEV) window.__i18nMissing = missing;
  applyAll();
}
