import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { getAllProducts, addProduct, setProductActive, migrateProductsFromStaticData } from "../services/dataService";
import { PRODUCTS } from "../data/products";
import { DEPARTMENTS, departmentLabel } from "../data/constants";
import { TextField } from "../components/Fields";
import { PageHeader, Card, Button, Badge, Spinner, EmptyState } from "../components/UI";
import "./KelolaMesin.css";

export default function KelolaProduk() {
  const { profile, ready } = useAuth();
  const navigate = useNavigate();
  const [products, setProducts] = useState(null);
  const [department, setDepartment] = useState("pharma");
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [error, setError] = useState("");
  const [filterDept, setFilterDept] = useState("pharma");

  useEffect(() => {
    if (!ready) return;
    if (!profile || profile.role !== "admin") {
      navigate(`/login?role=admin&redirect=${encodeURIComponent("/kelola-produk")}`);
      return;
    }
    load();
    // eslint-disable-next-line
  }, [ready, profile]);

  async function load() {
    setProducts(await getAllProducts());
  }

  async function handleAdd(e) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError("");
    try {
      await addProduct({ name: name.trim(), department }, {
        performedByName: profile.name, performedByUid: profile.uid, performedByRole: profile.role,
      });
      setName("");
      await load();
    } catch (e2) {
      setError("Gagal menambahkan produk. Coba lagi.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(id, active) {
    await setProductActive(id, active, {
      performedByName: profile.name, performedByUid: profile.uid, performedByRole: profile.role,
    });
    load();
  }

  async function handleMigrate() {
    if (!confirm(`Impor daftar produk awal (${PRODUCTS.pharma.length} Pharma + ${PRODUCTS.kosmetik.length} Kosmetik + ${PRODUCTS.ipc.length} IPC) ke sistem ini? Produk yang sudah ada tidak akan diduplikasi — aman dijalankan berkali-kali.`)) return;
    setMigrating(true);
    try {
      const count = await migrateProductsFromStaticData(PRODUCTS, {
        performedByName: profile.name, performedByUid: profile.uid, performedByRole: profile.role,
      });
      alert(count > 0 ? `${count} produk berhasil diimpor.` : "Tidak ada produk baru yang perlu diimpor — semuanya sudah ada.");
      await load();
    } catch (e) {
      alert("Gagal impor: " + (e.message || "Terjadi kesalahan."));
    } finally {
      setMigrating(false);
    }
  }

  if (!ready || !profile) return <Spinner />;

  const filtered = (products || []).filter((p) => p.department === filterDept);

  return (
    <div>
      <PageHeader
        eyebrow="Admin"
        title="Kelola Produk"
        description="Tambah nama produk baru per departemen, atau nonaktifkan produk yang sudah tidak dipakai."
        actions={
          <Button variant="subtle" disabled={migrating} onClick={handleMigrate}>
            {migrating ? "Mengimpor..." : "📥 Impor Daftar Produk Lama"}
          </Button>
        }
      />

      <Card className="kelolamesin__addCard">
        <h2 className="kelolamesin__sectionTitle">Tambah Produk Baru</h2>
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
          <TextField label="Nama Produk" required value={name} onChange={setName} placeholder="Contoh: PRODUK CONTOH LOTION 60 ML" />
          {error && <div className="kelolamesin__error">⚠ {error}</div>}
          <Button type="submit" disabled={saving || !name.trim()}>{saving ? "Menambahkan..." : "+ Tambah Produk Ini"}</Button>
        </form>
      </Card>

      <h2 className="kelolamesin__sectionTitle" style={{ marginTop: 32 }}>Daftar Produk</h2>
      <div className="kelolamesin__chiprow" style={{ marginBottom: 16 }}>
        {DEPARTMENTS.map((d) => (
          <button key={d.key} className={`kelolamesin__chip ${filterDept === d.key ? "kelolamesin__chip--active" : ""}`} onClick={() => setFilterDept(d.key)}>
            {d.label}
          </button>
        ))}
      </div>

      {products === null && <Spinner />}
      {products && filtered.length === 0 && (
        <EmptyState icon="🧴" title="Belum ada produk" description="Tambahkan lewat form di atas, atau klik 'Impor Daftar Produk Lama' kalau baru pertama kali setup." />
      )}
      {products && filtered.length > 0 && (
        <div className="kelolamesin__list">
          {filtered.map((p) => (
            <Card key={p.id} className={`kelolamesin__row ${!p.active ? "kelolamesin__row--inactive" : ""}`}>
              <div className="kelolamesin__rowName">{p.name}</div>
              {!p.active && <Badge tone="neutral">Nonaktif</Badge>}
              <Button variant={p.active ? "danger" : "ghost"} onClick={() => handleToggleActive(p.id, !p.active)}>
                {p.active ? "Nonaktifkan" : "Aktifkan"}
              </Button>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
