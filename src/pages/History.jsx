import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getRowsForHistory, getMachinesByDepartment } from "../services/dataService";
import { DEPARTMENTS, departmentLabel } from "../data/constants";
import { useApp } from "../AppContext";
import { useAuth } from "../AuthContext";
import { categoryLabel, categoryTone } from "../utils/batch";
import SearchSelect from "../components/SearchSelect";
import { DateField } from "../components/DateTimeField";
import { PageHeader, Card, Button, Badge, Spinner, EmptyState } from "../components/UI";
import "./History.css";

export default function History() {
  const navigate = useNavigate();
  const { department: contextDept, machine: contextMachine } = useApp();
  const { profile, ready } = useAuth();
  const [department, setDepartment] = useState(contextDept || "pharma");
  const [machine, setMachine] = useState(contextMachine || "");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [rows, setRows] = useState(null);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState(false);
  const [machines, setMachines] = useState([]);

  useEffect(() => {
    if (!ready) return;
    if (!profile) navigate(`/login?redirect=${encodeURIComponent("/riwayat")}`);
  }, [ready, profile, navigate]);

  useEffect(() => {
    if (!ready || !profile) return;
    getMachinesByDepartment(department).then(setMachines).catch(() => setMachines([]));
  }, [department, ready, profile]);

  async function handleSearch() {
    setRows(null);
    setSearched(true);
    setError(false);
    try {
      const data = await getRowsForHistory({
        department,
        machineName: machine || null,
        startDate: startDate || null,
        endDate: endDate || null,
      });
      // Batch anomali (NC/Spasi/Koma) sengaja tidak ditampilkan di Riwayat
      // — tetap bisa ditelusuri lewat Export Excel (sheet-nya cuma
      // disembunyikan, bukan dihilangkan).
      setRows(data.filter((r) => r.batchCategory === "normal"));
    } catch (e) {
      console.error(e);
      setError(true);
    }
  }

  if (!ready || !profile) return <Spinner />;

  return (
    <div>
      <PageHeader
        eyebrow="Semua Personil"
        title="Riwayat Pencatatan"
        description="Cari dan telusuri kembali catatan Pemakaian & Pembersihan Alat yang sudah tersimpan."
      />

      <Card className="histfilter">
        <div className="histfilter__grid">
          <div className="field">
            <label className="field__label">Departemen</label>
            <div className="histfilter__deptrow">
              {DEPARTMENTS.map((d) => (
                <button
                  key={d.key}
                  className={`histfilter__deptchip ${department === d.key ? "histfilter__deptchip--active" : ""}`}
                  onClick={() => { setDepartment(d.key); setMachine(""); }}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>
          <SearchSelect label="Mesin (opsional)" options={machines} value={machine} onChange={setMachine} placeholder="Semua mesin" />
          <DateField label="Dari Tanggal" value={startDate} onChange={setStartDate} />
          <DateField label="Sampai Tanggal" value={endDate} onChange={setEndDate} />
        </div>
        <div className="histfilter__submit">
          <Button onClick={handleSearch}>🔍 Cari Riwayat</Button>
          {machine && <Button variant="ghost" onClick={() => setMachine("")}>Reset mesin</Button>}
        </div>
      </Card>

      {rows === null && searched && !error && <Spinner />}
      {error && (
        <EmptyState icon="⚠️" title="Gagal memuat Riwayat" description="Terjadi kesalahan saat mengambil data. Coba lagi." action={<Button variant="subtle" onClick={handleSearch}>🔄 Coba Lagi</Button>} />
      )}
      {rows && rows.length === 0 && <EmptyState icon="🔎" title="Tidak ada data untuk filter ini" />}

      {rows && rows.length > 0 && (
        <div className="histlist">
          {rows.map((r) => (
            <Card key={`${r.kind}-${r.id}`} className="histrow" onClick={() => navigate(`/sesi/${r.session.id}`)}>
              <Badge tone={r.kind === "pemakaian" ? "teal" : "amber"}>
                {r.kind === "pemakaian" ? "Pemakaian" : "Pembersihan"}
              </Badge>
              <div className="histrow__main">
                <div className="histrow__title">{r.session.productName} · {r.session.machineName}</div>
                <div className="histrow__meta">
                  {departmentLabel(r.session.department)} · {r.noBatch}
                  <Badge tone={categoryTone(r.batchCategory)}>{categoryLabel(r.batchCategory)}</Badge>
                  · {r.mulaiTgl || r.tanggal} · oleh {r.dilakukanNama}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
