import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getActiveSessions } from "../services/dataService";
import { DEPARTMENTS, departmentLabel } from "../data/constants";
import { useApp } from "../AppContext";
import { useAuth } from "../AuthContext";
import { MONTHS } from "../utils/batch";
import { PageHeader, Card, Badge, Spinner, EmptyState } from "../components/UI";
import "./ActiveSessions.css";

export default function ActiveSessions() {
  const navigate = useNavigate();
  const { department: contextDept } = useApp();
  const { profile, ready } = useAuth();
  const [sessions, setSessions] = useState(null);
  const [error, setError] = useState(false);
  const [deptFilter, setDeptFilter] = useState(contextDept || "all");
  const [term, setTerm] = useState("");

  // Wait for Firebase Auth to finish restoring the session before firing
  // any Firestore read — querying too early (before the auth token is
  // attached) gets rejected as "Missing or insufficient permissions" even
  // for someone who is, a moment later, clearly logged in.
  useEffect(() => {
    if (!ready) return;
    if (!profile) {
      navigate(`/login?redirect=${encodeURIComponent("/sesi-aktif")}`);
      return;
    }
    load();
    // eslint-disable-next-line
  }, [ready, profile]);

  async function load() {
    setSessions(null);
    setError(false);
    try {
      const all = await getActiveSessions();
      setSessions(all);
    } catch (e) {
      console.error(e);
      setError(true);
    }
  }

  const filtered = (sessions || []).filter((s) => {
    if (deptFilter !== "all" && s.department !== deptFilter) return false;
    if (!term.trim()) return true;
    const t = term.trim().toLowerCase();
    const matchesProduct = s.productName?.toLowerCase().includes(t);
    const matchesBatch = (s.batches || []).some((b) => b.toLowerCase().includes(t));
    const matchesMachine = s.machineName?.toLowerCase().includes(t);
    return matchesProduct || matchesBatch || matchesMachine;
  });

  if (!ready || !profile) return <Spinner />;

  return (
    <div>
      <PageHeader
        eyebrow={deptFilter === "all" ? "Semua Departemen" : departmentLabel(deptFilter)}
        title="Sesi Aktif"
        description={deptFilter === "all" ? "Sesi yang sedang berjalan (belum diselesaikan) di seluruh departemen." : `Sesi yang sedang berjalan di ${departmentLabel(deptFilter)}. Ganti chip di bawah untuk lihat departemen lain.`}
      />

      <div className="asfilter">
        <button className={`asfilter__chip ${deptFilter === "all" ? "asfilter__chip--active" : ""}`} onClick={() => setDeptFilter("all")}>Semua</button>
        {DEPARTMENTS.map((d) => (
          <button key={d.key} className={`asfilter__chip ${deptFilter === d.key ? "asfilter__chip--active" : ""}`} onClick={() => setDeptFilter(d.key)}>
            {d.label}
          </button>
        ))}
      </div>

      <input
        className="assearch"
        type="text"
        placeholder="🔍 Cari nama produk, No. Batch, atau nama mesin..."
        value={term}
        onChange={(e) => setTerm(e.target.value)}
      />

      {sessions === null && !error && <Spinner />}
      {error && (
        <EmptyState icon="⚠️" title="Gagal memuat Sesi Aktif" description="Terjadi kesalahan saat mengambil data. Coba refresh halaman ini." action={<button className="btn btn--subtle" onClick={load}>🔄 Coba Lagi</button>} />
      )}
      {sessions && filtered.length === 0 && (
        <EmptyState icon="🗂️" title="Tidak ada sesi aktif" description="Sesi baru akan muncul di sini setelah ada input Pemakaian/Pembersihan Alat." />
      )}

      <div className="aslist">
        {filtered.map((s) => (
          <Card key={s.id} className="ascard" onClick={() => navigate(`/sesi/${s.id}`)}>
            <div className="ascard__top">
              <Badge tone="teal">{departmentLabel(s.department)}</Badge>
              <Badge tone="amber">{s.monthCode ? `Kode ${s.monthCode} · ${MONTHS[s.monthCode]}` : "Tanpa Kode Bulan"}</Badge>
            </div>
            <div className="ascard__product">{s.productName}</div>
            <div className="ascard__machine">{s.machineName}</div>
            {s.batches && s.batches.length > 0 && (
              <div className="ascard__batches">
                {s.batches.map((b) => <span key={b} className="ascard__batchtag">{b}</span>)}
              </div>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
