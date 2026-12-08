import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useApp } from "../AppContext";
import { useAuth } from "../AuthContext";
import { departmentLabel } from "../data/constants";
import { getActiveSessions } from "../services/dataService";
import { PageHeader, Card, Button, Badge, Spinner, EmptyState } from "../components/UI";
import { MONTHS } from "../utils/batch";
import "./MachineHub.css";

export default function MachineHub() {
  const { department, machine } = useApp();
  const { profile, ready } = useAuth();
  const navigate = useNavigate();
  const [sessions, setSessions] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!department || !machine) { navigate("/"); return; }
    if (!ready) return;
    if (!profile) {
      navigate(`/login?role=operator&department=${department}&redirect=${encodeURIComponent("/mesin")}`);
      return;
    }
    load();
    // eslint-disable-next-line
  }, [department, machine, ready, profile]);

  async function load() {
    setSessions(null);
    setError(false);
    try {
      const data = await getActiveSessions({ department, machineName: machine });
      setSessions(data);
    } catch (e) {
      console.error(e);
      setError(true);
    }
  }

  if (!ready || !profile) return <Spinner />;

  return (
    <div>
      <PageHeader
        eyebrow={departmentLabel(department)}
        title={machine}
        description="Pilih formulir yang ingin diisi, atau lanjutkan sesi yang sedang berjalan di bawah."
      />

      <div className="hubgrid">
        <Card className="hubaction hubaction--teal">
          <div className="hubaction__icon">📝</div>
          <div className="hubaction__title">Catatan Pemakaian Alat</div>
          <div className="hubaction__desc">Isi baris pemakaian baru — produk, No. Batch, dan pemeriksaan.</div>
          <Button onClick={() => navigate("/pemakaian")}>Isi Pemakaian Alat</Button>
        </Card>
        <Card className="hubaction hubaction--amber">
          <div className="hubaction__icon">🧼</div>
          <div className="hubaction__title">Catatan Pembersihan Alat</div>
          <div className="hubaction__desc">Isi pembersihan untuk sesi yang sedang berjalan (boleh setiap hari).</div>
          <Button variant="accent" onClick={() => navigate("/pembersihan")}>Isi Pembersihan Alat</Button>
        </Card>
      </div>

      <h2 className="hubsub">Sesi aktif untuk mesin ini</h2>
      {sessions === null && !error && <Spinner />}
      {error && (
        <EmptyState icon="⚠️" title="Gagal memuat Sesi Aktif" description="Terjadi kesalahan saat mengambil data. Coba refresh halaman ini." action={<Button variant="subtle" onClick={load}>🔄 Coba Lagi</Button>} />
      )}
      {sessions && sessions.length === 0 && (
        <EmptyState
          icon="🗂️"
          title="Belum ada sesi aktif"
          description="Sesi akan otomatis terbentuk begitu Anda mengisi Catatan Pemakaian atau Pembersihan Alat."
        />
      )}
      {sessions && sessions.length > 0 && (
        <div className="sesslist">
          {sessions.map((s) => (
            <Card key={s.id} className="sessrow">
              <div className="sessrow__info">
                <div className="sessrow__product">{s.productName}</div>
                <div className="sessrow__meta">
                  <Badge tone="teal">{s.monthCode ? `Kode Bulan ${s.monthCode} · ${MONTHS[s.monthCode]}` : "Tanpa Kode Bulan"}</Badge>
                </div>
              </div>
              <div className="sessrow__actions">
                <Button onClick={() => navigate(`/sesi/${s.id}`)}>Lihat Detail &amp; Kelola Sesi</Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
