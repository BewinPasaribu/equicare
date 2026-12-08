import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { getSession, getRows, cancelRow } from "../services/dataService";
import { departmentLabel } from "../data/constants";
import { useApp } from "../AppContext";
import { useAuth } from "../AuthContext";
import { categoryLabel, categoryTone, MONTHS } from "../utils/batch";
import { PageHeader, Card, Button, Badge, Spinner, EmptyState } from "../components/UI";
import EditPemakaianModal from "../components/EditPemakaianModal";
import EditPembersihanModal from "../components/EditPembersihanModal";
import "./SessionDetail.css";

export default function SessionDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { setDepartment, setMachine } = useApp();
  const { profile, ready } = useAuth();
  const [session, setSession] = useState(null);
  const [pemakaian, setPemakaian] = useState([]);
  const [pembersihan, setPembersihan] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [editRow, setEditRow] = useState(null); // { kind, row }
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!ready) return;
    if (!profile) {
      navigate(`/login?redirect=${encodeURIComponent(`/sesi/${id}`)}`);
      return;
    }
    load();
    // eslint-disable-next-line
  }, [id, ready, profile]);

  async function load() {
    setLoading(true);
    setLoadError(false);
    try {
      const s = await getSession(id);
      setSession(s);
      if (s) {
        // Keep the global Departemen/Mesin context in sync with whatever
        // session we're viewing, so "+ Baris Pemakaian/Pembersihan" always
        // lands on the correct form — even if this session was opened
        // straight from Sesi Aktif / Riwayat instead of the usual
        // Beranda → Departemen → Mesin flow.
        setDepartment(s.department);
        setMachine(s.machineName);
        // Cancelled ("dibatalkan") rows are intentionally left out here.
        // They remain stored in Firestore and fully traceable via Riwayat
        // Perubahan — they just don't clutter the working view of a session.
        setPemakaian(await getRows(id, "pemakaian"));
        setPembersihan(await getRows(id, "pembersihan"));
      }
    } catch (e) {
      console.error(e);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(row) {
    const label = row.kind === "pemakaian" ? "Catatan Pemakaian Alat" : "Catatan Pembersihan Alat";
    const reason = prompt(`Batalkan ${label} untuk batch ${row.noBatch}?\n\nWajib isi alasan pembatalan (untuk jejak audit — data tidak akan benar-benar terhapus, cuma disembunyikan dari tampilan):`);
    if (reason === null) return; // user cancelled the prompt
    if (!reason.trim()) {
      alert("Alasan pembatalan wajib diisi.");
      return;
    }
    setBusy(true);
    try {
      await cancelRow(id, row.kind, row.id, {
        reason: reason.trim(),
        performedByName: profile?.name || "Tidak diketahui",
        performedByUid: profile?.uid || null,
        performedByRole: profile?.role || null,
      });
      await load();
    } finally {
      setBusy(false);
    }
  }

  if (!ready || !profile || loading) return <Spinner />;
  if (loadError) return <EmptyState icon="⚠️" title="Gagal memuat Sesi" description="Terjadi kesalahan saat mengambil data. Coba refresh halaman ini." />;
  if (!session) return <EmptyState icon="❓" title="Sesi tidak ditemukan" />;

  const activePemakaian = pemakaian.filter((r) => !r.archived && !r.dibatalkan);
  const activePembersihan = pembersihan.filter((r) => !r.archived && !r.dibatalkan);

  const pemakaianBatches = [...new Set(activePemakaian.map((r) => r.noBatch))];
  const pembersihanBatches = new Set(activePembersihan.map((r) => r.noBatch));
  const unwashedBatches = pemakaianBatches.filter((b) => !pembersihanBatches.has(b));

  function mergeAndSort(pemakaianList, pembersihanList) {
    return [
      ...pemakaianList.map((r) => ({ ...r, kind: "pemakaian", sortKey: `${r.mulaiTgl || ""} ${r.mulaiJam || ""}` })),
      ...pembersihanList.map((r) => ({ ...r, kind: "pembersihan", sortKey: `${r.tanggal || ""} ${r.jamMulai || ""}` })),
    ].sort((a, b) => a.sortKey.localeCompare(b.sortKey));
  }

  function renderRows(list) {
    let prevBatch = null;
    return list.map((r, i) => {
      const isNewBatchGroup = r.noBatch !== prevBatch;
      prevBatch = r.noBatch;
      return (
        <div key={`${r.kind}-${r.id}`}>
          {isNewBatchGroup && i > 0 && <div className="rowtable__divider" />}
          <Card className="rowtable__row">
            <div className="rowtable__num">{i + 1}</div>
            <div className="rowtable__main">
              <div className="rowtable__batch">
                {r.noBatch} <Badge tone={categoryTone(r.batchCategory)}>{categoryLabel(r.batchCategory)}</Badge>
                {unwashedBatches.includes(r.noBatch) && r.kind === "pemakaian" && (
                  <Badge tone="warn">⚠ Belum dibersihkan</Badge>
                )}
              </div>
              <div className="rowtable__meta">
                {r.kind === "pemakaian"
                  ? `${r.mulaiTgl} ${r.mulaiJam} → ${r.selesaiTgl || "-"} ${r.selesaiJam || ""}`
                  : `${r.tanggal} ${r.jamMulai}–${r.jamSelesai || ""}`} · oleh {r.dilakukanNama}
              </div>
            </div>
            <Badge tone={r.kind === "pemakaian" ? "teal" : "amber"}>
              {r.kind === "pemakaian" ? "Catatan Pemakaian Alat" : "Catatan Pembersihan Alat"}
            </Badge>
            <Button variant="subtle" onClick={() => setEditRow({ kind: r.kind, row: r })}>Edit</Button>
            <Button variant="danger" onClick={() => handleDelete(r)}>Batalkan</Button>
          </Card>
        </div>
      );
    });
  }

  return (
    <div>
      <PageHeader
        eyebrow={`${departmentLabel(session.department)} · ${session.machineName}`}
        title={session.productName}
        description={session.monthCode ? `Kode Bulan ${session.monthCode} · ${MONTHS[session.monthCode]}` : "Tanpa Kode Bulan (No. Batch tidak mengandung huruf)"}
        actions={
          <Badge tone={session.status === "active" ? "success" : "neutral"}>
            <span data-i18n-en={session.status === "active" ? "Active Session" : "Session Completed"}>
              {session.status === "active" ? "Sesi Aktif" : "Sesi Selesai"}
            </span>
          </Badge>
        }
      />

      {session.status === "active" && (
        <div className="sessdetail__closedNote">
          ℹ️ Batch di sesi ini otomatis ditandai selesai & pindah ke Persetujuan Dept. Head setelah Leader/SPV yang ditugaskan menandatangani lewat halaman <strong>Verifikasi Leader</strong> — tidak ada lagi tombol "Selesaikan" manual di sini.
        </div>
      )}

      {session.status !== "active" && (
        <div className="sessdetail__closedNote">
          Sesi ini sudah selesai — semua batch di dalamnya sudah diarsipkan. Data tetap bisa dilihat &amp; dicari lewat halaman <strong>Riwayat</strong>. Kalau mau mencatat produk ini lagi, cukup isi Catatan Pemakaian baru seperti biasa — sistem akan otomatis membuatkan sesi baru.
        </div>
      )}

      <div className="sessdetail__actions">
        <Button onClick={() => navigate("/pemakaian")}>+ Baris Pemakaian</Button>
        <Button variant="accent" onClick={() => navigate("/pembersihan", { state: { sessionId: session.id, productName: session.productName } })}>
          + Baris Pembersihan
        </Button>
      </div>

      {unwashedBatches.length > 0 && (
        <div className="sessdetail__warn">
          ⚠ Batch berikut sudah dipakai tapi <strong>belum ada Catatan Pembersihan</strong>: {unwashedBatches.join(", ")} — batch ini akan tetap tinggal di sesi sampai Pembersihan-nya diisi.
        </div>
      )}

      <h2 className="sessdetail__sub">Catatan Aktif ({activePemakaian.length + activePembersihan.length})</h2>
      {activePemakaian.length === 0 && activePembersihan.length === 0 ? (
        <EmptyState icon="📋" title="Tidak ada catatan aktif" description="Semua batch di sesi ini sudah diselesaikan dan sudah masuk ke halaman Persetujuan, atau belum ada catatan sama sekali." />
      ) : (
        <div className="rowtable">{renderRows(mergeAndSort(activePemakaian, activePembersihan))}</div>
      )}

      {editRow?.kind === "pemakaian" && (
        <EditPemakaianModal sessionId={session.id} row={editRow.row} onClose={() => setEditRow(null)} onSaved={() => { setEditRow(null); load(); }} />
      )}
      {editRow?.kind === "pembersihan" && (
        <EditPembersihanModal sessionId={session.id} row={editRow.row} onClose={() => setEditRow(null)} onSaved={() => { setEditRow(null); load(); }} />
      )}
    </div>
  );
}
