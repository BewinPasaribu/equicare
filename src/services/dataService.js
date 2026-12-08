import {
  collection, collectionGroup, doc, addDoc, setDoc, updateDoc,
  getDocs, getDoc, query, where, orderBy, limit, serverTimestamp, Timestamp, arrayUnion,
} from "firebase/firestore";
import { db, auth } from "../firebase";
import { validateBatch } from "../utils/batch";

const SESSIONS = "sessions";

// ---------- Sessions ----------

/**
 * Find an active session matching department+machine+product+monthCode,
 * or create a new one if none exists.
 */
export async function findOrCreateSession({ department, machineName, productName, monthCode }) {
  const q = query(
    collection(db, SESSIONS),
    where("department", "==", department),
    where("machineName", "==", machineName),
    where("productName", "==", productName),
    where("monthCode", "==", monthCode),
    where("status", "==", "active")
  );
  const snap = await getDocs(q);
  if (!snap.empty) {
    return snap.docs[0].id;
  }
  const ref = await addDoc(collection(db, SESSIONS), {
    department,
    machineName,
    productName,
    monthCode,
    status: "active",
    createdAt: serverTimestamp(),
    closedAt: null,
  });
  return ref.id;
}

export async function closeSession(sessionId) {
  await updateDoc(doc(db, SESSIONS, sessionId), {
    status: "closed",
    closedAt: serverTimestamp(),
  });
}

export async function reopenSession(sessionId) {
  await updateDoc(doc(db, SESSIONS, sessionId), {
    status: "active",
    closedAt: null,
  });
}

export async function getActiveSessions({ department, machineName } = {}) {
  const clauses = [where("status", "==", "active")];
  if (department) clauses.push(where("department", "==", department));
  if (machineName) clauses.push(where("machineName", "==", machineName));
  const q = query(collection(db, SESSIONS), ...clauses);
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function getSession(sessionId) {
  const snap = await getDoc(doc(db, SESSIONS, sessionId));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() };
}

export async function getAllSessionsByDepartment(department) {
  const q = query(collection(db, SESSIONS), where("department", "==", department));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// ---------- Rows (pemakaian / pembersihan subcollections) ----------

const AUDIT_LOG = "auditLog";

/**
 * Records a permanent, append-only trail of who did what and when —
 * required for ALCOA+ "Original"/"Complete" data-integrity principles.
 * Failures here are swallowed (logged to console only) so a logging
 * hiccup never blocks the actual data operation the person is trying to do.
 */
export async function logAudit({ action, kind, sessionId, rowId, performedByName, performedByUid, performedByRole, before, after, reason }) {
  // The UID is taken from the live auth session rather than from the
  // caller. Security Rules require performedByUid to equal the signed-in
  // UID — sourcing it here means a caller that forgets to pass `meta` can
  // never produce an entry that gets silently rejected, and no caller can
  // attribute an action to somebody else even by mistake.
  const uid = auth.currentUser ? auth.currentUser.uid : (performedByUid || null);
  try {
    await addDoc(collection(db, AUDIT_LOG), {
      action, kind: kind || null, sessionId: sessionId || null, rowId: rowId || null,
      performedByName: performedByName || null, performedByUid: uid, performedByRole: performedByRole || null,
      before: before || null, after: after || null, reason: reason || null,
      timestamp: serverTimestamp(),
    });
  } catch (e) {
    console.error("Gagal mencatat audit log:", e);
  }
}

export async function addRow(sessionId, kind, data) {
  const ref = await addDoc(collection(db, SESSIONS, sessionId, kind), {
    ...data,
    dibatalkan: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  // Keep a denormalized list of batch numbers on the session doc itself,
  // so the "Sesi Aktif" list can be searched by No. Batch without having
  // to fetch every row of every session.
  if (data.noBatch) {
    try {
      await updateDoc(doc(db, SESSIONS, sessionId), { batches: arrayUnion(data.noBatch) });
    } catch (e) {
      // non-critical — search will just miss this batch if it fails
    }
  }
  await logAudit({
    action: "create", kind, sessionId, rowId: ref.id,
    performedByName: data.dilakukanNama, performedByUid: data.dilakukanUid,
    after: data,
  });
  return ref.id;
}

/**
 * Memeriksa baris pasangan mana saja yang BISA ikut diubah No. Batch-nya oleh
 * pengguna saat ini — dipanggil SEBELUM perubahan apapun ditulis.
 *
 * Pemeriksaan di muka ini penting: Security Rules melarang Operator mengubah
 * baris milik operator lain. Tanpa pemeriksaan ini, baris milik sendiri sudah
 * terlanjur berubah lebih dulu, lalu penulisan ke baris pasangan ditolak
 * server — pasangan batch menjadi terputus tanpa disadari siapapun.
 *
 * Skenario nyatanya: Operator A mengisi Pemakaian, Operator B mengisi
 * Pembersihan, lalu A mengoreksi No. Batch.
 */
export async function checkBatchSyncTargets(sessionId, kind, oldBatch, meta = {}) {
  const otherKind = kind === "pemakaian" ? "pembersihan" : "pemakaian";
  const rows = await getRows(sessionId, otherKind);
  const matching = rows.filter((r) => r.noBatch === oldBatch);

  // Baris yang sudah ditandatangani Leader tidak boleh diubah oleh siapapun
  // lewat jalur ini — itu dokumen yang sudah dibubuhi tanda tangan orang lain.
  const terkunci = matching.filter((r) => r.leaderApprovalDate || r.archived);
  const belumTerkunci = matching.filter((r) => !r.leaderApprovalDate && !r.archived);

  // Leader/Dept. Head/Admin boleh mengoreksi baris milik siapa saja;
  // Operator hanya barisnya sendiri.
  const bolehLintasPemilik = ["admin", "leader", "depthead"].includes(meta.performedByRole);
  const bisaDiubah = belumTerkunci.filter(
    (r) => bolehLintasPemilik || r.dilakukanUid === meta.performedByUid
  );
  const milikOperatorLain = belumTerkunci.filter(
    (r) => !bolehLintasPemilik && r.dilakukanUid !== meta.performedByUid
  );

  return {
    otherKind,
    bisaDiubah,
    terkunci,
    milikOperatorLain,
    namaOperatorLain: [...new Set(milikOperatorLain.map((r) => r.dilakukanNama).filter(Boolean))],
  };
}

/**
 * Sebuah No. Batch menghubungkan baris Pemakaian dengan pasangan
 * Pembersihan-nya — keduanya dua sisi dari satu proses yang sama. Saat salah
 * satu sisi dikoreksi, fungsi ini mengubah sisi lainnya agar tetap berpasangan.
 *
 * Hanya baris yang memang boleh diubah pengguna ini yang disentuh; daftarnya
 * ditentukan lebih dulu oleh checkBatchSyncTargets().
 *
 * Setiap perubahan ditulis lewat updateRow(), sehingga tiap baris mendapat
 * catatan audit sendiri — bukan satu aksi yang diam-diam mengubah dua dokumen.
 */
export async function syncBatchNumberToCounterpart(sessionId, kind, oldBatch, newBatch, meta = {}) {
  if (!oldBatch || !newBatch || oldBatch === newBatch) {
    return { renamed: 0 };
  }
  const { otherKind, bisaDiubah } = await checkBatchSyncTargets(sessionId, kind, oldBatch, meta);

  const info = validateBatch(newBatch);
  for (const r of bisaDiubah) {
    await updateRow(sessionId, otherKind, r.id, {
      noBatch: newBatch,
      batchCategory: info.category,
      monthCode: info.monthCode,
    }, meta);
  }
  return { renamed: bisaDiubah.length };
}

export async function updateRow(sessionId, kind, rowId, data, meta = {}) {
  const beforeSnap = await getDoc(doc(db, SESSIONS, sessionId, kind, rowId));
  const before = beforeSnap.exists() ? beforeSnap.data() : null;

  await updateDoc(doc(db, SESSIONS, sessionId, kind, rowId), {
    ...data,
    updatedAt: serverTimestamp(),
  });
  if (data.noBatch) {
    try {
      await updateDoc(doc(db, SESSIONS, sessionId), { batches: arrayUnion(data.noBatch) });
    } catch (e) {
      // non-critical
    }
  }
  await logAudit({
    action: "update", kind, sessionId, rowId,
    performedByName: meta.performedByName, performedByUid: meta.performedByUid, performedByRole: meta.performedByRole,
    before, after: data,
  });
}

export async function getRows(sessionId, kind, { includeCancelled = false } = {}) {  const q = query(collection(db, SESSIONS, sessionId, kind), orderBy("createdAt", "asc"));
  const snap = await getDocs(q);
  const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  // Cancelled ("dibatalkan") rows stay in Firestore for the audit trail,
  // but disappear from every normal screen (Catatan Aktif, Leader queue,
  // Persetujuan, Export, Riwayat) automatically — nothing else needs to
  // change to respect that.
  return includeCancelled ? rows : rows.filter((r) => !r.dibatalkan);
}

export async function getRow(sessionId, kind, rowId) {
  const snap = await getDoc(doc(db, SESSIONS, sessionId, kind, rowId));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() };
}

/**
 * Permanently deletes a single row (Pemakaian or Pembersihan) — used when
 * an operator made a mistake and needs to remove a bad entry entirely.
 */
/**
 * Soft-deletes a row — instead of physically erasing it (which would
 * violate the ALCOA+ "Original"/"Complete" data-integrity principles),
 * the row stays in Firestore forever but is marked "dibatalkan" (cancelled)
 * with a mandatory reason, who cancelled it, and when. Every normal screen
 * automatically stops showing it (see getRows), but it remains fully
 * recoverable/auditable in the database and in the audit log.
 */
export async function cancelRow(sessionId, kind, rowId, { reason, performedByName, performedByUid, performedByRole }) {
  const beforeSnap = await getDoc(doc(db, SESSIONS, sessionId, kind, rowId));
  const before = beforeSnap.exists() ? beforeSnap.data() : null;

  await updateDoc(doc(db, SESSIONS, sessionId, kind, rowId), {
    dibatalkan: true,
    dibatalkanAlasan: reason,
    dibatalkanOlehNama: performedByName || null,
    dibatalkanOlehUid: performedByUid || null,
    dibatalkanPada: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await logAudit({
    action: "cancel", kind, sessionId, rowId,
    performedByName, performedByUid, performedByRole,
    before, reason,
  });

  // If cancelling this row leaves the session with nothing active left at
  // all (every Pemakaian row is either cancelled or none ever existed),
  // close the session too — otherwise it would linger forever in
  // "Sesi Aktif" with an empty Detail Sesi behind it.
  const remainingPemakaian = await getRows(sessionId, "pemakaian");
  if (remainingPemakaian.length === 0) {
    await closeSession(sessionId);
  }
}

/**
 * Marks a row as archived — i.e. its batch is fully done (has both a
 * Pemakaian and a matching Pembersihan) and should no longer clutter the
 * "active" view of a session, without closing the whole session (which
 * may still have other, incomplete batches in progress).
 *
 * When freshly marking a row as done (archived: true), any leftover
 * approval stamp from a previous cycle is cleared too, so it always
 * starts fresh in the Dept. Head's "Menunggu" queue rather than
 * accidentally inheriting an old approval. `archivedAt` records exactly
 * when the operator clicked "Selesaikan Batch yang Lengkap", so the
 * Persetujuan page can show Dept. Head precisely when each batch was
 * completed — separate from the batch's own Pemakaian/Pembersihan dates.
 */
export async function setRowArchived(sessionId, kind, rowId, archived) {
  const payload = { archived, updatedAt: serverTimestamp() };
  if (archived) {
    payload.approvalDate = null;
    payload.approvalSignature = null;
    payload.approvedBy = null;
    payload.archivedAt = serverTimestamp();
  } else {
    payload.archivedAt = null;
  }
  await updateDoc(doc(db, SESSIONS, sessionId, kind, rowId), payload);
}

/**
 * Collection-group fetch of all rows of a kind ("pemakaian"|"pembersihan")
 * for a department within [startDate, endDate] inclusive.
 * Filtering by date/session-details is done client-side after an
 * initial department-scoped fetch to avoid requiring composite indexes.
 */
export async function getRowsForExport({ department, kind, startDate, endDate }) {
  const sessions = await getAllSessionsByDepartment(department);
  const bySession = {};
  for (const s of sessions) bySession[s.id] = s;

  const results = [];
  for (const s of sessions) {
    const rows = await getRows(s.id, kind);
    for (const r of rows) {
      const rowDate = r.tanggal || r.mulaiTgl; // pembersihan uses `tanggal`, pemakaian uses `mulaiTgl`
      if (!rowDate) continue;
      if (rowDate < startDate || rowDate > endDate) continue;
      results.push({ ...r, session: s });
    }
  }
  return results;
}

export async function getRowsForHistory({ department, machineName, startDate, endDate }) {
  const sessions = await getAllSessionsByDepartment(department);
  const filtered = machineName ? sessions.filter((s) => s.machineName === machineName) : sessions;

  const out = [];
  for (const s of filtered) {
    const pemakaian = await getRows(s.id, "pemakaian");
    const pembersihan = await getRows(s.id, "pembersihan");
    for (const r of pemakaian) {
      if (startDate && endDate && (r.mulaiTgl < startDate || r.mulaiTgl > endDate)) continue;
      out.push({ ...r, session: s, kind: "pemakaian" });
    }
    for (const r of pembersihan) {
      if (startDate && endDate && (r.tanggal < startDate || r.tanggal > endDate)) continue;
      out.push({ ...r, session: s, kind: "pembersihan" });
    }
  }
  out.sort((a, b) => (b.mulaiTgl || b.tanggal || "").localeCompare(a.mulaiTgl || a.tanggal || ""));
  return out;
}

// ---------- Monthly Dept. Head approval ----------

function pad2(n) { return String(n).padStart(2, "0"); }

/**
 * Fetch every Pemakaian/Pembersihan row for a department within a given
 * calendar month (year, month = 1-12), including rows already approved.
 */
export async function getRowsForMonth({ department, year, month }) {
  const startDate = `${year}-${pad2(month)}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const endDate = `${year}-${pad2(month)}-${pad2(lastDay)}`;

  // Rows created directly within this department's own sessions...
  const ownSessions = await getAllSessionsByDepartment(department);
  // ...plus rows that physically originated from IPC (which has no
  // Leaders of its own) but were assigned to a Leader who belongs to
  // this department — those batches route into that Leader's
  // department for Dept. Head approval, even though the work itself
  // happened on an IPC machine.
  const ipcSessions = department === "ipc" ? [] : await getAllSessionsByDepartment("ipc");

  const out = [];
  async function collectFrom(session, requireLeaderDept) {
    const pemakaian = await getRows(session.id, "pemakaian");
    const pembersihan = await getRows(session.id, "pembersihan");
    for (const r of pemakaian) {
      if (!r.mulaiTgl || r.mulaiTgl < startDate || r.mulaiTgl > endDate) continue;
      if (requireLeaderDept && r.leaderDepartment !== department) continue;
      out.push({ ...r, session, kind: "pemakaian" });
    }
    for (const r of pembersihan) {
      if (!r.tanggal || r.tanggal < startDate || r.tanggal > endDate) continue;
      if (requireLeaderDept && r.leaderDepartment !== department) continue;
      out.push({ ...r, session, kind: "pembersihan" });
    }
  }

  for (const s of ownSessions) await collectFrom(s, false);
  for (const s of ipcSessions) await collectFrom(s, true);

  return out;
}

/**
 * Batch-stamp every given row with the Production Dept. Head's approval
 * signature and a real-time timestamp. Each row is updated individually
 * (Firestore doesn't support cross-subcollection batched writes across
 * many parents in one call without the Admin SDK, so we fire them in
 * parallel from the client instead).
 */
export async function approveRowsBatch(rows, { approverName, signature, performedByRole } = {}) {
  const approvalDate = new Date().toISOString();
  await Promise.all(
    rows.map((r) =>
      updateDoc(doc(db, SESSIONS, r.session.id, r.kind, r.id), {
        approvedBy: approverName,
        approvalSignature: signature,
        approvalDate,
        updatedAt: serverTimestamp(),
      })
    )
  );

  // Final approval is the point at which a record becomes exportable as an
  // official report — the single most important moment to be able to trace
  // back to a named person.
  await Promise.all(
    rows.map((r) =>
      logAudit({
        action: "approve", kind: r.kind, sessionId: r.session.id, rowId: r.id,
        performedByName: approverName, performedByRole: performedByRole || "depthead",
        after: { noBatch: r.noBatch, batchCategory: r.batchCategory, approvedBy: approverName, approvalDate },
      })
    )
  );

  return approvalDate;
}

/**
 * Quick check across all departments for the current month: does any
 * department still have unapproved rows? Used for the Beranda reminder
 * banner. Keeps reads light by only checking the current month.
 */
/**
 * Sends an entire batch (both its Pemakaian AND Pembersihan rows) back to
 * the operator's active session for correction — used when the Production
 * Dept. Head spots something wrong while reviewing. Un-archives every row
 * that shares the same No. Batch within that session as one package (so
 * the operator sees the full Pemakaian + Pembersihan pair back together
 * under "Catatan Aktif"), and clears any partial approval stamp they may
 * have had. Also reopens the parent session if it had been auto-closed
 * (e.g. this was the last remaining batch when "Selesaikan Batch yang
 * Lengkap" was clicked) — otherwise the rows would be active again but
 * invisible from "Sesi Aktif".
 */
export async function rejectBatch(sessionId, noBatch, { reason, performedByName, performedByUid, performedByRole } = {}) {
  const [pemakaian, pembersihan] = await Promise.all([
    getRows(sessionId, "pemakaian"),
    getRows(sessionId, "pembersihan"),
  ]);
  const matching = [
    ...pemakaian.filter((r) => r.noBatch === noBatch).map((r) => ({ kind: "pemakaian", id: r.id, before: r })),
    ...pembersihan.filter((r) => r.noBatch === noBatch).map((r) => ({ kind: "pembersihan", id: r.id, before: r })),
  ];
  await Promise.all(
    matching.map((r) =>
      updateDoc(doc(db, SESSIONS, sessionId, r.kind, r.id), {
        archived: false,
        archivedAt: null,
        approvalDate: null,
        approvalSignature: null,
        approvedBy: null,
        // A Dept. Head rejection means something needs re-checking — send
        // it all the way back to "needs Leader sign-off" too, not just
        // back to the operator. Otherwise the row gets stuck in limbo:
        // not archived (so it reappears as active), yet still considered
        // "already signed" by the Leader queue and the Edit modal, so
        // nobody can act on it again.
        leaderApprovalDate: null,
        leaderApprovedName: null,
        leaderSignature: null,
        updatedAt: serverTimestamp(),
      })
    )
  );

  // This undoes both the Leader's sign-off AND (if reached) the Dept.
  // Head's own prior approval — a more consequential action than an
  // operator cancelling a single row, so it gets the same mandatory-reason
  // + audit-log treatment, at minimum.
  await Promise.all(
    matching.map((r) =>
      logAudit({
        action: "cancel", kind: r.kind, sessionId, rowId: r.id,
        performedByName, performedByUid, performedByRole,
        before: r.before, reason,
      })
    )
  );

  await updateDoc(doc(db, SESSIONS, sessionId), {
    status: "active",
    closedAt: null,
  });
}

// ---------- Leader / SPV verification queue ----------

/**
 * Finds every complete batch (has BOTH a Pemakaian and a Pembersihan row)
 * assigned to a given Leader/SPV by name, across every department's
 * sessions, that hasn't been signed by that Leader yet. Uses a
 * collectionGroup query so it works regardless of which department the
 * session lives under (needed for IPC, whose operators pick a Leader from
 * Pharma or Kosmetik).
 */
export async function getPendingForLeader(leaderName) {
  const [pemakaianSnap, pembersihanSnap] = await Promise.all([
    getDocs(query(collectionGroup(db, "pemakaian"), where("leaderName", "==", leaderName))),
    getDocs(query(collectionGroup(db, "pembersihan"), where("leaderName", "==", leaderName))),
  ]);

  const sessionCache = new Map();
  async function getSessionCached(ref) {
    if (sessionCache.has(ref.id)) return sessionCache.get(ref.id);
    const snap = await getDoc(ref);
    const val = snap.exists() ? { id: snap.id, ...snap.data() } : null;
    sessionCache.set(ref.id, val);
    return val;
  }

  async function enrich(snap, kind) {
    const out = [];
    for (const d of snap.docs) {
      const data = d.data();
      if (data.leaderApprovalDate) continue; // already signed by this Leader
      if (data.dibatalkan) continue; // cancelled rows never need signing
      const session = await getSessionCached(d.ref.parent.parent);
      if (!session) continue;
      out.push({ id: d.id, ...data, kind, session });
    }
    return out;
  }

  // Every row where THIS Leader is the one listed — independent of who's
  // listed on the other side (Pemakaian and Pembersihan can be assigned to
  // different Leaders, e.g. different shifts). Each Leader signs exactly
  // what's theirs; the batch as a whole only moves on to the Dept. Head
  // once BOTH sides have been leader-signed (handled in approveRowsByLeader).
  const [pemakaianRows, pembersihanRows] = await Promise.all([
    enrich(pemakaianSnap, "pemakaian"),
    enrich(pembersihanSnap, "pembersihan"),
  ]);

  return [...pemakaianRows, ...pembersihanRows];
}

/**
 * Leader/SPV bulk-signs every row passed in with ONE signature. This is
 * also what marks the underlying batches as archived/complete — operators
 * no longer need to click "Selesaikan Batch yang Lengkap" separately once
 * a Leader is assigned, since the Leader's sign-off already proves the
 * batch is done. Rows then flow straight into the Production Dept. Head's
 * Persetujuan queue.
 */
export async function approveRowsByLeader(rows, { leaderName, signature, performedByRole } = {}) {
  const leaderApprovalDate = new Date().toISOString();
  await Promise.all(
    rows.map((r) =>
      updateDoc(doc(db, SESSIONS, r.session.id, r.kind, r.id), {
        leaderApprovalDate,
        leaderApprovedName: leaderName,
        leaderSignature: signature,
        updatedAt: serverTimestamp(),
      })
    )
  );

  // A Leader's verification is one of the two signatures the whole record
  // rests on, so it belongs in the audit trail just as much as an edit
  // does. The signature image itself is deliberately NOT copied into the
  // log — only the fact that it was applied, by whom, and when.
  await Promise.all(
    rows.map((r) =>
      logAudit({
        action: "sign", kind: r.kind, sessionId: r.session.id, rowId: r.id,
        performedByName: leaderName, performedByRole: performedByRole || "leader",
        after: { noBatch: r.noBatch, batchCategory: r.batchCategory, leaderApprovedName: leaderName, leaderApprovalDate },
      })
    )
  );

  // Sebuah batch (No. Batch dalam satu sesi) baru lanjut ke antrean Dept. Head
  // setelah seluruh barisnya ditandatangani Leader — walaupun ditandatangani
  // oleh dua Leader berbeda (mis. beda shift). Seluruh sesi terdampak diperiksa
  // ulang di sini, bukan mengandalkan asumsi bahwa penandatanganan kali ini
  // sudah menuntaskan sesuatu.
  //
  // Aturannya sengaja TIDAK simetris:
  //   • Catatan Pembersihan WAJIB ada — alat yang dipakai harus dibersihkan,
  //     jadi batch yang baru punya Pemakaian saja tetap menunggu di sesi.
  //   • Catatan Pemakaian BOLEH tidak ada — ada kalanya operator hanya
  //     melakukan pembersihan tanpa didahului pemakaian (mis. pembersihan
  //     rutin, atau pembersihan sebelum ganti produk). Batch seperti ini
  //     tetap bisa lanjut ke Dept. Head.
  const sessionIds = [...new Set(rows.map((r) => r.session.id))];
  for (const sessionId of sessionIds) {
    const [pemakaian, pembersihan] = await Promise.all([
      getRows(sessionId, "pemakaian"),
      getRows(sessionId, "pembersihan"),
    ]);

    const semuaBatch = new Set([...pemakaian, ...pembersihan].map((r) => r.noBatch));
    const readyBatches = [...semuaBatch].filter((b) => {
      const barisPembersihan = pembersihan.filter((r) => r.noBatch === b);
      // Wajib ada Pembersihan, dan SELURUH barisnya sudah ditandatangani.
      // Memakai every() — bukan sekadar "ada yang sudah ditandatangani" —
      // supaya baris yang belum ditandatangani tidak ikut terbawa arsip.
      if (barisPembersihan.length === 0) return false;
      if (!barisPembersihan.every((r) => r.leaderApprovalDate)) return false;

      // Pemakaian boleh tidak ada; kalau ada, seluruhnya harus ditandatangani.
      const barisPemakaian = pemakaian.filter((r) => r.noBatch === b);
      return barisPemakaian.length === 0 || barisPemakaian.every((r) => r.leaderApprovalDate);
    });

    if (readyBatches.length > 0) {
      const rowsToArchive = [
        ...pemakaian.filter((r) => readyBatches.includes(r.noBatch) && !r.archived).map((r) => ({ kind: "pemakaian", id: r.id })),
        ...pembersihan.filter((r) => readyBatches.includes(r.noBatch) && !r.archived).map((r) => ({ kind: "pembersihan", id: r.id })),
      ];
      await Promise.all(
        rowsToArchive.map((r) =>
          updateDoc(doc(db, SESSIONS, sessionId, r.kind, r.id), {
            archived: true,
            archivedAt: serverTimestamp(),
            approvalDate: null,
            approvalSignature: null,
            approvedBy: null,
            updatedAt: serverTimestamp(),
          })
        )
      );
    }

    // Close the session once every one of its batches is archived.
    const freshPemakaian = await getRows(sessionId, "pemakaian");
    const stillIncomplete = freshPemakaian.some((r) => !r.archived);
    if (!stillIncomplete) {
      await closeSession(sessionId);
    }
  }

  return leaderApprovalDate;
}

/**
 * The audit trail is append-only and never pruned, so it grows without
 * bound over the life of the system. The row limit is therefore applied
 * in the QUERY rather than after fetching — otherwise every visit to
 * Riwayat Perubahan would read the entire collection just to display the
 * newest 200, which would quietly consume the daily read quota and get
 * slower every month.
 */
export async function getAuditLog({ limitCount = 200 } = {}) {
  const q = query(
    collection(db, AUDIT_LOG),
    orderBy("timestamp", "desc"),
    limit(limitCount)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

const MACHINES = "machines";
const PRODUCTS_COL = "products";

export async function getMachinesByDepartment(department) {
  const q = query(collection(db, MACHINES), where("department", "==", department), where("active", "==", true));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((m) => m.name);
}

export async function getAllMachines() {
  const snap = await getDocs(collection(db, MACHINES));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function addMachine({ name, department }, meta = {}) {
  const ref = await addDoc(collection(db, MACHINES), {
    name: name.trim(),
    department,
    active: true,
    createdAt: serverTimestamp(),
  });
  await logAudit({
    action: "create", kind: "machine", rowId: ref.id,
    performedByName: meta.performedByName, performedByUid: meta.performedByUid, performedByRole: meta.performedByRole,
    after: { name: name.trim(), department },
  });
  return ref.id;
}

export async function setMachineActive(machineId, active, meta = {}) {
  const beforeSnap = await getDoc(doc(db, MACHINES, machineId));
  const before = beforeSnap.exists() ? beforeSnap.data() : null;
  await updateDoc(doc(db, MACHINES, machineId), { active });
  await logAudit({
    action: active ? "update" : "cancel", kind: "machine", rowId: machineId,
    performedByName: meta.performedByName, performedByUid: meta.performedByUid, performedByRole: meta.performedByRole,
    before, after: { ...before, active },
    reason: active ? null : "Mesin dinonaktifkan lewat Kelola Mesin",
  });
}

/**
 * One-time migration from the old static machines.json file into
 * Firestore, so machines can be managed from "Kelola Mesin" going
 * forward instead of needing a code change + redeploy for every new
 * piece of equipment. Safe to run more than once — machines that already
 * exist (matched by name + department) are skipped.
 */
export async function migrateMachinesFromStaticData(staticData, meta = {}) {
  const existing = await getAllMachines();
  const existingKeys = new Set(existing.map((m) => `${m.department}__${m.name}`));
  let migrated = 0;
  for (const [department, names] of Object.entries(staticData)) {
    for (const name of names) {
      const key = `${department}__${name}`;
      if (existingKeys.has(key)) continue;
      await addMachine({ name, department }, meta);
      migrated += 1;
    }
  }
  return migrated;
}

export async function getProductsByDepartment(department) {
  const q = query(collection(db, PRODUCTS_COL), where("department", "==", department), where("active", "==", true));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => p.name);
}

export async function getAllProducts() {
  const snap = await getDocs(collection(db, PRODUCTS_COL));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function addProduct({ name, department }, meta = {}) {
  const ref = await addDoc(collection(db, PRODUCTS_COL), {
    name: name.trim(),
    department,
    active: true,
    createdAt: serverTimestamp(),
  });
  await logAudit({
    action: "create", kind: "product", rowId: ref.id,
    performedByName: meta.performedByName, performedByUid: meta.performedByUid, performedByRole: meta.performedByRole,
    after: { name: name.trim(), department },
  });
  return ref.id;
}

export async function setProductActive(productId, active, meta = {}) {
  const beforeSnap = await getDoc(doc(db, PRODUCTS_COL, productId));
  const before = beforeSnap.exists() ? beforeSnap.data() : null;
  await updateDoc(doc(db, PRODUCTS_COL, productId), { active });
  await logAudit({
    action: active ? "update" : "cancel", kind: "product", rowId: productId,
    performedByName: meta.performedByName, performedByUid: meta.performedByUid, performedByRole: meta.performedByRole,
    before, after: { ...before, active },
    reason: active ? null : "Produk dinonaktifkan lewat Kelola Produk",
  });
}

/**
 * One-time migration from the old static products.js/products_raw.json
 * file into Firestore, so products can be managed from "Kelola Produk"
 * going forward instead of needing a code change + redeploy for every
 * new product. Safe to run more than once — products that already exist
 * (matched by name + department) are skipped.
 */
export async function migrateProductsFromStaticData(staticData, meta = {}) {
  const existing = await getAllProducts();
  const existingKeys = new Set(existing.map((p) => `${p.department}__${p.name}`));
  let migrated = 0;
  for (const [department, names] of Object.entries(staticData)) {
    for (const name of names) {
      const key = `${department}__${name}`;
      if (existingKeys.has(key)) continue;
      await addProduct({ name, department }, meta);
      migrated += 1;
    }
  }
  return migrated;
}

export async function getPendingApprovalDepartments(departments) {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const pending = [];
  for (const dept of departments) {
    const rows = await getRowsForMonth({ department: dept, year, month });
    const readyForApproval = rows.filter((r) => r.archived);
    if (readyForApproval.length > 0 && readyForApproval.some((r) => !r.approvalDate)) {
      pending.push(dept);
    }
  }
  return pending;
}
