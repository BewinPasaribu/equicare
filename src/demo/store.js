// Penyimpanan data mode demo: seluruh "database" disimpan di memori dan
// disalin ke localStorage browser pengunjung. Tidak ada server.
const KEY = "equicare-demo-db-v1";

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    // localStorage tidak tersedia (mode privat, dsb.) — pakai memori saja
  }
  return { docs: {}, auth: { users: {}, currentUid: null } };
}

export const state = load();

let saveTimer = null;
export function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      // abaikan — data tetap ada selama tab terbuka
    }
  }, 50);
}

export function isEmpty() {
  return Object.keys(state.docs).length === 0;
}

export function resetDemo() {
  try {
    localStorage.removeItem(KEY);
  } catch (e) {
    // abaikan
  }
}

let counter = 0;
export function newId() {
  counter += 1;
  return (
    Date.now().toString(36) +
    Math.random().toString(36).slice(2, 10) +
    counter.toString(36)
  ).slice(0, 20);
}
