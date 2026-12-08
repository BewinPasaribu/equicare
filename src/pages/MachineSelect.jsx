import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useApp } from "../AppContext";
import { useAuth } from "../AuthContext";
import { getMachinesByDepartment } from "../services/dataService";
import { departmentLabel } from "../data/constants";
import { PageHeader, Card, Button, Spinner, EmptyState } from "../components/UI";
import "./MachineSelect.css";

export default function MachineSelect() {
  const { department, setMachine } = useApp();
  const { profile, ready } = useAuth();
  const navigate = useNavigate();
  const [term, setTerm] = useState("");
  const [machines, setMachines] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!department) { navigate("/"); return; }
    if (!ready) return;
    if (!profile) {
      navigate(`/login?role=operator&department=${department}&redirect=${encodeURIComponent("/pilih-mesin")}`);
      return;
    }
    load();
    // eslint-disable-next-line
  }, [department, ready, profile]);

  async function load() {
    setMachines(null);
    setError(false);
    try {
      const data = await getMachinesByDepartment(department);
      setMachines(data);
    } catch (e) {
      console.error(e);
      setError(true);
    }
  }

  const filtered = useMemo(() => {
    const list = machines || [];
    if (!term.trim()) return list;
    const t = term.toLowerCase();
    return list.filter((m) => m.toLowerCase().includes(t));
  }, [term, machines]);

  const choose = (name) => {
    setMachine(name);
    navigate("/mesin");
  };

  if (!ready || !profile) return <Spinner />;

  return (
    <div>
      <PageHeader
        eyebrow={departmentLabel(department)}
        title="Pilih nama mesin"
        description={machines ? `${machines.length} mesin terdaftar di departemen ini. Ketik untuk mencari lebih cepat.` : "Memuat daftar mesin..."}
      />
      <input
        className="machsearch"
        type="text"
        placeholder="🔍 Cari nama mesin..."
        value={term}
        onChange={(e) => setTerm(e.target.value)}
        autoFocus
      />
      {machines === null && !error && <Spinner />}
      {error && (
        <EmptyState icon="⚠️" title="Gagal memuat daftar mesin" description="Terjadi kesalahan saat mengambil data. Coba refresh halaman ini." action={<Button variant="subtle" onClick={load}>🔄 Coba Lagi</Button>} />
      )}
      {machines && (
        <div className="machgrid">
          {filtered.map((m) => (
            <Card key={m} className="machcard" >
              <button className="machcard__btn" onClick={() => choose(m)}>
                <span className="machcard__name">{m}</span>
                <span className="machcard__arrow">→</span>
              </button>
            </Card>
          ))}
          {filtered.length === 0 && (
            <EmptyState icon="🔍" title="Mesin tidak ditemukan" description={machines.length === 0 ? "Belum ada mesin terdaftar untuk departemen ini — minta Admin tambahkan lewat Panel Admin → Kelola Mesin." : undefined} />
          )}
        </div>
      )}
    </div>
  );
}
