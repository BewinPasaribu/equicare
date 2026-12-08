// ===========================================================
// No. Batch rules (relaxed)
// - Boleh mengandung karakter apapun (simbol, spasi, koma, dll)
// - Kode bulan diambil dari huruf A-L pertama yang ditemukan
//   (di posisi manapun, huruf besar/kecil disamakan) — kalau tidak
//   ada huruf sama sekali, batch dianggap tidak punya kode bulan
//   dan sesi dikelompokkan berdasarkan Alat+Produk saja.
// - Kategori export ditentukan oleh karakter penanda yang dikandung:
//     titik (.)  -> NC (Non-Conformance)
//     spasi      -> Spasi
//     koma (,)   -> Koma
//     lainnya    -> Normal
//   (titik diperiksa lebih dulu; kalau ada titik DAN spasi/koma,
//   tetap dianggap NC.)
// ===========================================================

export const MONTHS = {
  A: "Januari", B: "Februari", C: "Maret", D: "April",
  E: "Mei", F: "Juni", G: "Juli", H: "Agustus",
  I: "September", J: "Oktober", K: "November", L: "Desember",
};

/**
 * Validates (very permissively) a raw batch number string.
 * @returns {{ valid: boolean, error?: string, monthCode?: string|null, monthName?: string|null, category: 'normal'|'nc'|'spasi'|'koma' }}
 */
export function validateBatch(raw) {
  const value = (raw || "").trim();
  if (!value) return { valid: false, error: "No. Batch tidak boleh kosong" };

  const letterMatch = value.match(/[A-La-l]/);
  const monthCode = letterMatch ? letterMatch[0].toUpperCase() : null;

  const hasDot = value.includes(".");
  const hasSpace = /\s/.test(value);
  const hasComma = value.includes(",");

  let category = "normal";
  if (hasDot) category = "nc";
  else if (hasSpace) category = "spasi";
  else if (hasComma) category = "koma";

  return {
    valid: true,
    monthCode,
    monthName: monthCode ? MONTHS[monthCode] : null,
    category,
  };
}

export function categoryLabel(category) {
  switch (category) {
    case "nc": return "NC (Non-Conformance)";
    case "spasi": return "Spasi";
    case "koma": return "Koma";
    default: return "Normal";
  }
}

/** Badge tone helper so every screen shows category colors consistently. */
export function categoryTone(category) {
  switch (category) {
    case "nc": return "danger";
    case "spasi": return "info";
    case "koma": return "amber";
    default: return "success";
  }
}
