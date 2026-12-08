import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { getAllMachines, addMachine, setMachineActive, migrateMachinesFromStaticData } from "../services/dataService";
import machinesStaticData from "../data/machines.json";
import { DEPARTMENTS, departmentLabel } from "../data/constants";
import { TextField } from "../components/Fields";
import { PageHeader, Card, Button, Badge, Spinner, EmptyState } from "../components/UI";
import "./KelolaMesin.css";

export default function KelolaMesin() {
  const { profile, ready } = useAuth();
  const navigate = useNavigate();
  const [machines, setMachines] = useState(null);
  const [department, setDepartment] = useState("pharma");
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [error, setError] = useState("");
  const [filterDept, setFilterDept] = useState("pharma");

  useEffect(() => {
    if (!ready) return;
    if (!profile || profile.role !== "admin") {
      navigate(`/login?role=admin&redirect=${encodeURIComponent("/kelola-mesin")}`);
      return;
    }
    load();
    // eslint-disable-next-line
  }, [ready, profile]);

  async function load() {
    setMachines(await getAllMachines());
  }

  async function handleAdd(e) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError("");
    try {
      await addMachine({ name: name.trim(), department }, {
        performedByName: profile.name, performedByUid: profile.uid, performedByRole: profile.role,
      });
      setName("");
      await load();
    } catch (e2) {
      setError("Gagal menambahkan mesin. Coba lagi.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(id, active) {
    await setMachineActive(id, active, {
      performedByName: profile.name, performedByUid: profile.uid, performedByRole: profile.role,
    });
    load();
  }

  async function handleMigrate() {
    if (!confirm(`Impor daftar mesin awal (${machinesStaticData.pharma.length} Pharma + ${machinesStaticData.kosmetik.length} Kosmetik + ${machinesStaticData.ipc.length} IPC) ke sistem ini? Mesin yang sudah ada tidak akan diduplikasi — aman dijalankan berkali-kali.`)) return;
    setMigrating(true);
    try {
      const count = await migrateMachinesFromStaticData(machinesStaticData, {
        performedByName: profile.name, performedByUid: profile.uid, performedByRole: profile.role,
      });
      alert(count > 0 ? `${count} mesin berhasil diimpor.` : "Tidak ada mesin baru yang perlu diimpor — semuanya sudah ada.");
      await load();
    } catch (e) {
      alert("Gagal impor: " + (e.message || "Terjadi kesalahan."));
    } finally {
      setMigrating(false);
    }
  }

  if (!ready || !profile) return <Spinner />;

  const filtered = (machines || []).filter((m) => m.department === filterDept);

  return (
    <div>
      <PageHeader
        eyebrow="Admin"
        title="Kelola Mesin"
        description="Tambah mesin/alat baru per departemen, atau nonaktifkan mesin yang sudah tidak dipakai."
        actions={
          <Button variant="subtle" disabled={migrating} onClick={handleMigrate}>
            {migrating ? "Mengimpor..." : "📥 Impor Daftar Mesin Lama"}
          </Button>
        }
      />

      <Card className="kelolamesin__addCard">
        <h2 className="kelolamesin__sectionTitle">Tambah Mesin Baru</h2>
        <form onSubmit={handleAdd} className="kelolamesin__form">
          <div className="field">
            <label className="field__label">Departemen</label>
            <div className="kelolamesin__chiprow">
              {DEPARTMENTS.map((d) => (
                <button type="button" key={d.key} className={`kelolamesin__chip ${department === d.key ? "kelolamesin__chip--active" : ""}`} onClick={() => setDepartment(d.key)}>
                  {d.label}
                </button>
              ))}
            </div>
          </div>
          <TextField label="Nama Mesin / Alat" required value={name} onChange={setName} placeholder="Contoh: Mixer No. 12 Powder Baru" />
          {error && <div className="kelolamesin__error">⚠ {error}</div>}
          <Button type="submit" disabled={saving || !name.trim()}>{saving ? "Menambahkan..." : "+ Tambah Mesin Ini"}</Button>
        </form>
      </Card>

      <h2 className="kelolamesin__sectionTitle" style={{ marginTop: 32 }}>Daftar Mesin</h2>
      <div className="kelolamesin__chiprow" style={{ marginBottom: 16 }}>
        {DEPARTMENTS.map((d) => (
          <button key={d.key} className={`kelolamesin__chip ${filterDept === d.key ? "kelolamesin__chip--active" : ""}`} onClick={() => setFilterDept(d.key)}>
            {d.label}
          </button>
        ))}
      </div>

      {machines === null && <Spinner />}
      {machines && filtered.length === 0 && (
        <EmptyState icon="⚙️" title="Belum ada mesin" description="Tambahkan lewat form di atas, atau klik 'Impor Daftar Mesin Lama' kalau baru pertama kali setup." />
      )}
      {machines && filtered.length > 0 && (
        <div className="kelolamesin__list">
          {filtered.map((m) => (
            <Card key={m.id} className={`kelolamesin__row ${!m.active ? "kelolamesin__row--inactive" : ""}`}>
              <div className="kelolamesin__rowName">{m.name}</div>
              {!m.active && <Badge tone="neutral">Nonaktif</Badge>}
              <Button variant={m.active ? "danger" : "ghost"} onClick={() => handleToggleActive(m.id, !m.active)}>
                {m.active ? "Nonaktifkan" : "Aktifkan"}
              </Button>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
