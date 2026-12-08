/**
 * Urutan proses di lapangan: alat DIPAKAI dulu, baru DIBERSIHKAN.
 *
 * Modul ini menghitung batas waktu paling awal sebuah Catatan Pembersihan
 * boleh dicatat untuk suatu No. Batch, yaitu setelah pemakaian alat selesai.
 *
 * Perhitungan dilakukan sampai tingkat MENIT, bukan jam. Kalau pemakaian
 * selesai pukul 08:00, pembersihan boleh dicatat mulai 08:01 — tidak perlu
 * menunggu jam 09. Memaksa operator menunggu satu jam penuh justru membuat
 * mereka menulis jam yang tidak sesuai kenyataan.
 */

/**
 * Apakah menit SELESAI pemakaian ikut diblokir?
 *
 * true  -> pemakaian selesai 08:00 memblokir sampai 08:00, sehingga
 *          pembersihan paling cepat 08:01
 * false -> 08:00 sendiri sudah boleh dipakai untuk pembersihan
 *
 * Disetel true: satu alat tidak mungkin berada dalam dua keadaan pada menit
 * yang sama persis.
 */
export const BLOKIR_MENIT_SELESAI = true;

function toDayNumber(tgl) {
  if (!tgl) return null;
  const t = Date.parse(`${tgl}T00:00:00`);
  return Number.isFinite(t) ? Math.round(t / 86400000) : null;
}

function fromDayNumber(day) {
  return new Date(day * 86400000).toISOString().slice(0, 10);
}

/** "08:30" -> { jam: 8, menit: 30 } */
function parseJam(jam) {
  if (!jam) return null;
  const [h, m] = String(jam).split(":");
  const jamNum = parseInt(h, 10);
  const menitNum = parseInt(m ?? "0", 10);
  if (!Number.isFinite(jamNum)) return null;
  return { jam: jamNum, menit: Number.isFinite(menitNum) ? menitNum : 0 };
}

const MENIT_PER_HARI = 1440;

/**
 * Mencari saat pemakaian PALING AKHIR selesai, dari seluruh baris Catatan
 * Pemakaian untuk satu No. Batch. Bila sebuah batch dipakai beberapa kali,
 * pembersihan harus setelah pemakaian yang terakhir.
 *
 * Baris yang dibatalkan diabaikan. Mengembalikan null bila tidak ada Catatan
 * Pemakaian sama sekali -- pembersihan tanpa pemakaian tetap diperbolehkan
 * (mis. pembersihan rutin), jadi tidak ada waktu yang perlu diblokir.
 */
export function getUsageEnd(pemakaianRows) {
  if (!Array.isArray(pemakaianRows)) return null;
  let latestAbs = null;

  for (const row of pemakaianRows) {
    if (!row || row.dibatalkan) continue;

    const startDay = toDayNumber(row.mulaiTgl);
    const startJam = parseJam(row.mulaiJam);
    if (startDay === null || !startJam) continue;

    // Bila tanggal/jam selesai belum diisi, pakai waktu mulai sebagai acuan --
    // jangan menebak-nebak sampai kapan alat dipakai.
    const endDay = toDayNumber(row.selesaiTgl) ?? startDay;
    const endJam = parseJam(row.selesaiJam) ?? startJam;

    const startAbs = startDay * MENIT_PER_HARI + startJam.jam * 60 + startJam.menit;
    const endAbs = endDay * MENIT_PER_HARI + endJam.jam * 60 + endJam.menit;
    if (endAbs < startAbs) continue; // data tidak masuk akal -- lewati

    if (latestAbs === null || endAbs > latestAbs) latestAbs = endAbs;
  }

  if (latestAbs === null) return null;
  const day = Math.floor(latestAbs / MENIT_PER_HARI);
  const sisa = latestAbs - day * MENIT_PER_HARI;
  return {
    abs: latestAbs,
    tanggal: fromDayNumber(day),
    jam: String(Math.floor(sisa / 60)).padStart(2, "0"),
    menit: String(sisa % 60).padStart(2, "0"),
  };
}

/** Menit absolut paling akhir yang TIDAK boleh dipakai untuk pembersihan. */
function batasAbs(usageEnd) {
  return BLOKIR_MENIT_SELESAI ? usageEnd.abs : usageEnd.abs - 1;
}

/**
 * Jam (0-23) yang TIDAK bisa dipilih sama sekali pada `targetDate`, yaitu
 * jam yang seluruh menitnya berada sebelum batas.
 *
 * Jam tempat pemakaian berakhir TIDAK termasuk di sini — jam itu tetap bisa
 * dipilih, hanya sebagian menitnya yang dinonaktifkan (lihat
 * getBlockedMinutes).
 */
export function getBlockedHours(pemakaianRows, targetDate) {
  const blocked = new Set();
  const usageEnd = getUsageEnd(pemakaianRows);
  if (!usageEnd) return blocked;

  const target = toDayNumber(targetDate);
  if (target === null) return blocked;

  const batas = batasAbs(usageEnd);
  for (let h = 0; h <= 23; h++) {
    // Diblokir penuh hanya bila menit TERAKHIR jam itu pun masih <= batas
    const menitTerakhir = target * MENIT_PER_HARI + h * 60 + 59;
    if (menitTerakhir <= batas) blocked.add(h);
  }
  return blocked;
}

/**
 * Menit (0-59) yang tidak bisa dipilih untuk jam tertentu pada `targetDate`.
 * Inilah yang membuat pembersihan bisa dicatat 08:01 padahal pemakaian baru
 * selesai 08:00.
 */
export function getBlockedMinutes(pemakaianRows, targetDate, selectedJam) {
  const blocked = new Set();
  const usageEnd = getUsageEnd(pemakaianRows);
  if (!usageEnd) return blocked;

  const target = toDayNumber(targetDate);
  const jamDipilih = parseJam(selectedJam);
  if (target === null || !jamDipilih) return blocked;

  const batas = batasAbs(usageEnd);
  for (let m = 0; m <= 59; m++) {
    if (target * MENIT_PER_HARI + jamDipilih.jam * 60 + m <= batas) blocked.add(m);
  }
  return blocked;
}

/** Ubah Set angka menjadi Set string dua digit untuk dipakai di <select> */
export function toTwoDigitStrings(set) {
  return new Set([...set].map((n) => String(n).padStart(2, "0")));
}

/**
 * Keterangan untuk ditampilkan di bawah kolom jam, menjelaskan kenapa
 * sebagian pilihan tidak bisa dipilih. Mengembalikan null bila tidak ada
 * Catatan Pemakaian (tidak ada yang perlu dijelaskan).
 */
export function getUsageEndNote(pemakaianRows, noBatch) {
  const usageEnd = getUsageEnd(pemakaianRows);
  if (!usageEnd) return null;
  const batch = noBatch ? ` No. Batch ${noBatch}` : "";
  return (
    `Pemakaian alat untuk${batch} selesai pada ${usageEnd.tanggal} pukul ` +
    `${usageEnd.jam}:${usageEnd.menit}. Pembersihan harus dicatat setelah waktu ` +
    `tersebut — waktu sebelumnya tidak bisa dipilih.`
  );
}

/**
 * Memeriksa apakah tanggal & waktu pembersihan yang dipilih masih berada
 * sebelum pemakaian selesai. Dipakai sebagai pengaman saat submit — pilihan
 * di layar bisa saja sudah dinonaktifkan, tapi data pemakaian mungkin baru
 * selesai dimuat setelah operator terlanjur memilih.
 *
 * Mengembalikan pesan siap tampil, atau null bila tidak ada masalah.
 */
export function findTimeConflict({ pemakaianRows, tanggal, jamMulai, jamSelesai, noBatch }) {
  const usageEnd = getUsageEnd(pemakaianRows);
  if (!usageEnd) return null;

  const day = toDayNumber(tanggal);
  if (day === null) return null;

  const batas = batasAbs(usageEnd);
  const bentrok = [];

  const cek = (label, jam) => {
    const p = parseJam(jam);
    if (!p) return;
    if (day * MENIT_PER_HARI + p.jam * 60 + p.menit <= batas) {
      bentrok.push(`${label} (${tanggal} ${jam})`);
    }
  };
  cek("Jam Mulai", jamMulai);
  cek("Jam Selesai", jamSelesai);
  if (bentrok.length === 0) return null;

  const batch = noBatch ? ` No. Batch ${noBatch}` : "";
  return (
    `Pembersihan harus dicatat SETELAH pemakaian alat selesai.\n\n` +
    `Pemakaian${batch} selesai pada ${usageEnd.tanggal} pukul ` +
    `${usageEnd.jam}:${usageEnd.menit}, sedangkan yang dipilih:\n` +
    `${bentrok.map((b) => `\u2022 ${b}`).join("\n")}\n\n` +
    `Silakan pilih waktu setelah pemakaian selesai.`
  );
}
