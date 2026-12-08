// Mengisi data contoh saat mode demo pertama kali dibuka. Seluruh data
// dibuat lewat fungsi layanan aplikasi yang sama dengan versi produksi,
// sehingga bentuk datanya identik dengan pemakaian sungguhan.
import { setDoc, doc } from "firebase/firestore";
import { db } from "../firebase";
import { createPersonAccount, logout } from "../services/authService";
import {
  migrateMachinesFromStaticData, migrateProductsFromStaticData,
  findOrCreateSession, addRow, getPendingForLeader,
  approveRowsByLeader, approveRowsBatch,
} from "../services/dataService";
import machines from "../data/machines.json";
import { PRODUCTS } from "../data/products";
import { isEmpty } from "./store";
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from "./accounts";

// Tanda tangan contoh, digambar di kanvas.
function signature(seed) {
  const c = document.createElement("canvas");
  c.width = 300; c.height = 110;
  const g = c.getContext("2d");
  g.strokeStyle = "#1a2a6c"; g.lineWidth = 2.6; g.lineCap = "round"; g.lineJoin = "round";
  g.beginPath();
  let x = 24, y = 70;
  g.moveTo(x, y);
  for (let i = 0; i < 9; i += 1) {
    const dx = 22 + ((seed * (i + 3)) % 13);
    const dy = ((seed + i * 7) % 2 === 0 ? -1 : 1) * (18 + ((seed * i) % 20));
    g.quadraticCurveTo(x + dx / 2, y + dy, x + dx, y);
    x += dx;
  }
  g.moveTo(30, 88); g.lineTo(x - 10, 82);
  g.stroke();
  return c.toDataURL("image/png");
}

const pad = (n) => String(n).padStart(2, "0");

export async function seedDemoIfEmpty() {
  if (!isEmpty()) return;

  const meta = { performedByName: "Admin Demo", performedByRole: "admin" };
  const users = {};
  for (const a of DEMO_ACCOUNTS) {
    const uid = await createPersonAccount({ ...a, password: DEMO_PASSWORD }, meta);
    users[a.name] = { uid, ...a };
  }
  await setDoc(doc(db, "system", "config"), { adminBootstrapped: true }, { merge: true });
  await migrateMachinesFromStaticData(machines, meta);
  await migrateProductsFromStaticData(PRODUCTS, meta);

  const now = new Date();
  const ym = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const day = (offset) => `${ym}-${pad(Math.max(1, now.getDate() - offset))}`;
  const L = "ABCDEFGHIJKL"[now.getMonth()];
  const yy = String(now.getFullYear()).slice(2);
  const batch = (n) => `${L}${yy}00${n}`;

  const op = (name) => ({ dilakukanNama: name, dilakukanUid: users[name].uid, dilakukanParaf: signature(name.length) });
  const lead = (name) => ({ leaderName: name, leaderDepartment: users[name].department, verifikasiNama: "", verifikasiParaf: "" });

  const pemakaian = (b, tgl, mulai, selesai, operator, leader) => ({
    noBatch: b, batchCategory: "normal", monthCode: L,
    kelengkapanPartSebelum: "MS", visualSebelum: "MS", bau: "MS", tidakAdaSisaProdukSebelum: "MS",
    mulaiTgl: tgl, mulaiJam: mulai, selesaiTgl: tgl, selesaiJam: selesai,
    kelengkapanPartSetelah: "MS", visualSetelah: "MS",
    ...op(operator), ...lead(leader), keterangan: "",
  });
  const pembersihan = (b, tgl, mulai, selesai, operator, leader, keterangan = "") => ({
    noBatch: b, batchCategory: "normal", monthCode: L,
    tanggal: tgl, jamMulai: mulai, jamSelesai: selesai,
    ...op(operator), visual: "MS", bau: "MS", tidakAdaSisaProduk: "MS",
    ...lead(leader), keterangan,
  });

  // Sesi 1 — Pharma: tiga batch dengan status berbeda
  const m1 = machines.pharma[0], p1 = PRODUCTS.pharma[0];
  const s1 = await findOrCreateSession({ department: "pharma", machineName: m1, productName: p1, monthCode: L });
  await addRow(s1, "pemakaian", pemakaian(batch(1), day(6), "08:00", "11:00", "Andi Pratama", "Budi Santoso"));
  await addRow(s1, "pembersihan", pembersihan(batch(1), day(6), "11:15", "12:00", "Andi Pratama", "Budi Santoso"));
  await addRow(s1, "pemakaian", pemakaian(batch(2), day(4), "08:00", "10:30", "Andi Pratama", "Budi Santoso"));
  await addRow(s1, "pembersihan", pembersihan(batch(2), day(4), "10:45", "11:30", "Andi Pratama", "Budi Santoso"));
  await addRow(s1, "pemakaian", pemakaian(batch(3), day(1), "13:00", "15:00", "Andi Pratama", "Budi Santoso"));

  // Sesi 2 — Kosmetik: menunggu verifikasi Leader
  const m2 = machines.kosmetik[0], p2 = PRODUCTS.kosmetik[0];
  const s2 = await findOrCreateSession({ department: "kosmetik", machineName: m2, productName: p2, monthCode: L });
  await addRow(s2, "pemakaian", pemakaian(batch(4), day(2), "09:00", "12:00", "Sari Wulandari", "Maya Lestari"));
  await addRow(s2, "pembersihan", pembersihan(batch(4), day(2), "12:30", "13:15", "Sari Wulandari", "Maya Lestari"));

  // Sesi 3 — Pharma: pembersihan rutin tanpa pemakaian
  const m3 = machines.pharma[5], p3 = PRODUCTS.pharma[2];
  const s3 = await findOrCreateSession({ department: "pharma", machineName: m3, productName: p3, monthCode: L });
  await addRow(s3, "pembersihan", pembersihan(batch(5), day(3), "07:30", "08:15", "Andi Pratama", "Budi Santoso", "Pembersihan rutin sebelum ganti produk"));

  // Leader menandatangani batch 1 & 2 → masuk antrean Dept. Head
  const pending = await getPendingForLeader("Budi Santoso");
  const signed = pending.filter((r) => r.session.id === s1 && [batch(1), batch(2)].includes(r.noBatch));
  await approveRowsByLeader(signed, { leaderName: "Budi Santoso", signature: signature(7), performedByRole: "leader" });

  // Dept. Head menyetujui batch 1 → siap di-export
  await approveRowsBatch(signed.filter((r) => r.noBatch === batch(1)), {
    approverName: "Dewi Anggraini", signature: signature(11), performedByRole: "depthead",
  });

  await logout();
}
