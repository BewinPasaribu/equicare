import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { getPendingForLeader, approveRowsByLeader } from "../services/dataService";
import { departmentLabel } from "../data/constants";
import { categoryLabel, categoryTone } from "../utils/batch";
import { TextField } from "../components/Fields";
import SignaturePad from "../components/SignaturePad";
import { PageHeader, Card, Button, Badge, Spinner, EmptyState } from "../components/UI";
import "./LeaderVerification.css";

export default function LeaderVerification() {
  const { profile, ready } = useAuth();
  const navigate = useNavigate();
  const [rows, setRows] = useState(null);
  const [signature, setSignature] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!ready) return;
    if (!profile || profile.role !== "leader") {
      navigate(`/login?role=leader&redirect=${encodeURIComponent("/verifikasi-leader")}`);
      return;
    }
    load();
    // eslint-disable-next-line
  }, [ready, profile]);

  async function load() {
    setRows(null);
    setDone(false);
    setError(null);
    try {
      const data = await getPendingForLeader(profile.name);
      setRows(data);
    } catch (e) {
      console.error(e);
      if (e?.code === "failed-precondition" || /index/i.test(e?.message || "")) {
        setError("index");
      } else {
        setError("generic");
      }
    }
  }

  const canApprove = signature && rows && rows.length > 0;

  async function handleApprove() {
    if (!canApprove) return;
    setSubmitting(true);
    try {
      await approveRowsByLeader(rows, { leaderName: profile.name, signature, performedByRole: profile.role });
      setDone(true);
      await load();
      setSignature("");
    } finally {
      setSubmitting(false);
    }
  }

  if (!ready || !profile) return <Spinner />;

  // Group rows by session+batch for a readable, non-repetitive list.
  const grouped = {};
  (rows || []).forEach((r) => {
    const key = `${r.session.id}__${r.noBatch}`;
    grouped[key] = grouped[key] || { session: r.session, noBatch: r.noBatch, category: r.batchCategory, kinds: [] };
    grouped[key].kinds.push(r.kind);
  });
  const groups = Object.values(grouped);

  return (
    <div>
      <PageHeader
        eyebrow="Verifikasi Leader / SPV"
        title={`Halo, ${profile.name}`}
        description="Semua baris Pemakaian atau Pembersihan yang mencantumkan nama Anda sebagai Leader/SPV, dan belum Anda tandatangani — baik pasangannya (Pemakaian/Pembersihan) sudah ditandatangani leader lain atau belum."
      />

      {rows === null && !error && <Spinner />}

      {error === "index" && (
        <EmptyState
          icon="⚠️"
          title="Firestore butuh index tambahan"
          description="Halaman ini pakai pencarian data lintas-sesi yang butuh index khusus — biasanya cuma perlu dibuat sekali. Buka Console browser (F12 → tab Console), cari pesan error dari Firestore, lalu klik link biru di situ untuk membuat index-nya otomatis. Setelah index selesai dibuat (1-2 menit), refresh halaman ini lagi."
        />
      )}
      {error === "generic" && (
        <EmptyState icon="⚠️" title="Gagal memuat data" description="Terjadi kesalahan saat mengambil data. Coba refresh halaman ini." action={<Button variant="subtle" onClick={load}>🔄 Coba Lagi</Button>} />
      )}

      {rows && groups.length === 0 && (
        <EmptyState icon="✅" title="Tidak ada yang perlu ditandatangani" description="Semua batch dengan nama Anda sudah beres, atau belum ada batch yang lengkap." />
      )}

      {rows && groups.length > 0 && (
        <>
          <div className="leaderverif__summary">
            <Badge tone="warn">{groups.length} batch menunggu tanda tangan Anda</Badge>
          </div>

          <div className="leaderverif__list">
            {groups.map((g) => (
              <Card key={`${g.session.id}-${g.noBatch}`} className="leaderverif__row">
                <Badge tone={categoryTone(g.category)}>{categoryLabel(g.category)}</Badge>
                <div className="leaderverif__rowMain">
                  <div className="leaderverif__rowTitle">{g.session.productName} · {g.session.machineName}</div>
                  <div className="leaderverif__rowMeta">
                    {departmentLabel(g.session.department)} · No. Batch {g.noBatch} · {g.kinds.map((k) => (k === "pemakaian" ? "Pemakaian" : "Pembersihan")).join(" + ")}
                  </div>
                </div>
              </Card>
            ))}
          </div>

          <Card className="leaderverif__signCard">
            <h2 className="leaderverif__signTitle">Tanda Tangan Verifikasi</h2>
            <p className="leaderverif__signDesc">
              Menyetujui <strong>{groups.length}</strong> batch sekaligus dengan satu tanda tangan. Setelah ini, semuanya otomatis masuk ke antrean Persetujuan Production Dept. Head.
            </p>
            <div className="leaderverif__signGrid">
              <TextField label="Nama Leader/SPV" value={profile.name} onChange={() => {}} />
              <SignaturePad label="Tanda Tangan Verifikasi" value={signature} onChange={setSignature} penColor="#1B3FA8" />
            </div>
            <Button disabled={!canApprove || submitting} onClick={handleApprove}>
              {submitting ? "Menyimpan..." : `✓ Setujui Semua (${groups.length} batch)`}
            </Button>
            {done && <div className="leaderverif__done">✅ Berhasil disetujui, tercatat {new Date().toLocaleString("id-ID")}</div>}
          </Card>
        </>
      )}
    </div>
  );
}
