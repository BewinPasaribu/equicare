import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import ExcelJS from "exceljs";
import { saveAs } from "file-saver";
import { useAuth } from "../AuthContext";
import {
  getAllUsers, getUsersByRole, createPersonAccount, bootstrapFirstAdmin, setUserActive, updateUserProfile, migrateLegacyUserDocs,
} from "../services/authService";
import { DEPARTMENTS, departmentLabel } from "../data/constants";
import { TextField } from "../components/Fields";
import { PageHeader, Card, Button, Badge, Spinner, EmptyState } from "../components/UI";
import "./KelolaPengguna.css";

const ROLE_LABEL = { operator: "Operator", leader: "Leader / SPV", depthead: "Production Dept. Head", admin: "Admin" };

function BootstrapAdminForm({ onDone }) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleCreate(e) {
    e.preventDefault();
    if (!name.trim() || password.length < 6) return;
    setBusy(true);
    setError("");
    try {
      await bootstrapFirstAdmin({ name: name.trim(), password });
      onDone();
    } catch (err) {
      setError(err.message || "Gagal membuat akun admin.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="kelola__bootstrap">
      <Card className="kelola__bootstrapCard">
        <PageHeader
          eyebrow="Setup Pertama Kali"
          title="Buat Akun Admin"
          description="Belum ada akun Admin di sistem ini. Buat satu sekarang — akun ini yang akan mengelola semua akun Operator, Leader/SPV, dan Production Dept. Head ke depannya."
        />
        <form onSubmit={handleCreate} className="kelola__form">
          <TextField label="Nama Admin" required value={name} onChange={setName} placeholder="Nama Anda" />
          <div className="field">
            <label className="field__label">Password Admin <span className="field__req">*</span></label>
            <input type="password" className="field__input" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Minimal 6 karakter" autoComplete="new-password" />
            <span className="field__hint">Simpan baik-baik — password ini kunci untuk mengelola semua akun di sistem.</span>
          </div>
          {error && <div className="kelola__error">⚠ {error}</div>}
          <Button type="submit" full disabled={busy || !name.trim() || password.length < 6}>
            {busy ? "Membuat..." : "Buat Akun Admin"}
          </Button>
        </form>
      </Card>
    </div>
  );
}

function AddPersonForm({ onAdded }) {
  const { profile } = useAuth();
  const [role, setRole] = useState("operator");
  const [department, setDepartment] = useState("pharma");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleAdd(e) {
    e.preventDefault();
    if (!name.trim() || password.length < 6) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await createPersonAccount({
        name: name.trim(), password, role,
        department: role === "depthead" ? (department || null) : department,
      }, {
        performedByName: profile?.name, performedByUid: profile?.uid, performedByRole: profile?.role,
      });
      setSuccess(`${name.trim()} berhasil ditambahkan sebagai ${ROLE_LABEL[role]}.`);
      setName("");
      setPassword("");
      onAdded();
    } catch (err) {
      setError(err.message || "Gagal menambahkan akun.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="kelola__addCard">
      <h2 className="kelola__sectionTitle">Tambah Orang Baru</h2>
      <form onSubmit={handleAdd} className="kelola__form">
        <div className="field">
          <label className="field__label">Role</label>
          <div className="kelola__chiprow">
            {Object.entries(ROLE_LABEL).filter(([k]) => k !== "admin").map(([k, label]) => (
              <button type="button" key={k} className={`kelola__chip ${role === k ? "kelola__chip--active" : ""}`} onClick={() => setRole(k)}>
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label className="field__label">Departemen {role === "depthead" && <span className="kelola__optionalHint">(opsional — kosongkan jika mengurus semua departemen)</span>}</label>
          <div className="kelola__chiprow">
            {DEPARTMENTS.map((d) => (
              <button type="button" key={d.key} className={`kelola__chip ${department === d.key ? "kelola__chip--active" : ""}`} onClick={() => setDepartment(d.key)}>
                {d.label}
              </button>
            ))}
            {role === "depthead" && (
              <button type="button" className={`kelola__chip ${department === "" ? "kelola__chip--active" : ""}`} onClick={() => setDepartment("")}>
                Semua Departemen
              </button>
            )}
          </div>
        </div>

        <div className="kelola__grid2">
          <TextField label="Nama" required value={name} onChange={setName} placeholder="Nama lengkap" />
          <div className="field">
            <label className="field__label">Password <span className="field__req">*</span></label>
            <input type="password" className="field__input" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Minimal 6 karakter" autoComplete="new-password" />
          </div>
        </div>

        {error && <div className="kelola__error">⚠ {error}</div>}
        {success && <div className="kelola__success">✅ {success}</div>}

        <Button type="submit" disabled={busy || !name.trim() || password.length < 6}>
          {busy ? "Menambahkan..." : "+ Tambah Orang Ini"}
        </Button>
      </form>
    </Card>
  );
}

function UserRow({ user, onToggleActive, onRename }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user.name);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!name.trim()) return;
    setBusy(true);
    await onRename(user.id, name.trim());
    setBusy(false);
    setEditing(false);
  }

  return (
    <Card className={`kelola__row ${!user.active ? "kelola__row--inactive" : ""}`}>
      <Badge tone={user.role === "operator" ? "teal" : user.role === "leader" ? "amber" : "info"}>{ROLE_LABEL[user.role]}</Badge>
      {editing ? (
        <input className="field__input kelola__renameInput" value={name} onChange={(e) => setName(e.target.value)} />
      ) : (
        <div className="kelola__rowName">{user.name}</div>
      )}
      <div className="kelola__rowDept">{user.department ? departmentLabel(user.department) : "Semua Departemen"}</div>
      {!user.active && <Badge tone="neutral">Nonaktif</Badge>}
      <div className="kelola__rowActions">
        {editing ? (
          <>
            <Button variant="subtle" onClick={() => { setEditing(false); setName(user.name); }}>Batal</Button>
            <Button disabled={busy} onClick={save}>{busy ? "..." : "Simpan"}</Button>
          </>
        ) : (
          <>
            <Button variant="subtle" onClick={() => setEditing(true)}>Edit Nama</Button>
            <Button variant={user.active ? "danger" : "ghost"} onClick={() => onToggleActive(user.id, !user.active)}>
              {user.active ? "Nonaktifkan" : "Aktifkan"}
            </Button>
          </>
        )}
      </div>
    </Card>
  );
}

export default function KelolaPengguna() {
  const { profile, ready } = useAuth();
  const navigate = useNavigate();
  const [needsBootstrap, setNeedsBootstrap] = useState(null); // null = checking
  const [users, setUsers] = useState(null);
  const [filterDept, setFilterDept] = useState("all");
  const [filterRole, setFilterRole] = useState("all");
  const [exporting, setExporting] = useState(false);
  const [migrating, setMigrating] = useState(false);

  useEffect(() => {
    checkBootstrap();
  }, []);

  useEffect(() => {
    if (ready && profile?.role === "admin") {
      loadUsers();
    }
  }, [ready, profile]);

  async function checkBootstrap() {
    const admins = await getUsersByRole("admin");
    setNeedsBootstrap(admins.length === 0);
  }

  async function loadUsers() {
    setUsers(await getAllUsers());
  }

  async function handleToggleActive(userId, active) {
    await setUserActive(userId, active, {
      performedByName: profile.name, performedByUid: profile.uid, performedByRole: profile.role,
    });
    loadUsers();
  }

  async function handleRename(userId, name) {
    await updateUserProfile(userId, { name }, {
      performedByName: profile.name, performedByUid: profile.uid, performedByRole: profile.role,
    });
    loadUsers();
  }

  /**
   * One-time cleanup for accounts created before Firestore Security
   * Rules were introduced — moves each old-format `users` doc to live
   * under its own Firebase Auth UID as the document ID, which the new
   * rules require to look up "my own" role cheaply. Safe to click more
   * than once; already-migrated accounts are skipped automatically.
   */
  async function handleMigrate() {
    if (!confirm("Migrasi akun lama supaya sesuai aturan keamanan Firestore yang baru? Ini aman dijalankan berkali-kali.")) return;
    setMigrating(true);
    try {
      const count = await migrateLegacyUserDocs();
      alert(count > 0 ? `${count} akun berhasil dimigrasi.` : "Tidak ada akun lama yang perlu dimigrasi — semuanya sudah sesuai skema baru.");
      loadUsers();
    } catch (e) {
      alert("Gagal migrasi: " + (e.message || "Terjadi kesalahan."));
    } finally {
      setMigrating(false);
    }
  }

  /**
   * Exports Nama + Role + Departemen + Status per person — useful as
   * documentation for BPOM/QA audits proving individually-attributed
   * accounts exist. Passwords are never included: Firebase Authentication
   * hashes them one-way, so there is no plaintext value anywhere in the
   * system to export in the first place.
   */
  async function handleExportUsers() {
    setExporting(true);
    try {
      const all = users || (await getAllUsers());
      const workbook = new ExcelJS.Workbook();
      workbook.creator = "Sistem Pemakaian & Pembersihan Alat";
      const ws = workbook.addWorksheet("Daftar Akun");
      ws.columns = [
        { header: "Nama", key: "name", width: 28 },
        { header: "Role", key: "role", width: 22 },
        { header: "Departemen", key: "department", width: 22 },
        { header: "Status", key: "status", width: 14 },
      ];
      ws.getRow(1).font = { bold: true };
      ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDCEFE9" } };

      for (const dept of DEPARTMENTS) {
        const rows = all.filter((u) => u.role !== "admin" && u.department === dept.key);
        for (const r of rows) {
          ws.addRow({
            name: r.name,
            role: ROLE_LABEL[r.role] || r.role,
            department: dept.label,
            status: r.active ? "Aktif" : "Nonaktif",
          });
        }
      }
      // Dept Head tanpa departemen spesifik ("Semua Departemen")
      for (const r of all.filter((u) => u.role === "depthead" && !u.department)) {
        ws.addRow({ name: r.name, role: ROLE_LABEL[r.role], department: "Semua Departemen", status: r.active ? "Aktif" : "Nonaktif" });
      }

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: "application/octet-stream" });
      saveAs(blob, `Daftar_Akun_Pengguna_${Date.now()}.xlsx`);
    } finally {
      setExporting(false);
    }
  }

  if (needsBootstrap === null) return <Spinner />;
  if (needsBootstrap) return <BootstrapAdminForm onDone={() => window.location.reload()} />;

  if (!ready) return <Spinner />;
  if (!profile || profile.role !== "admin") {
    navigate(`/login?role=admin&redirect=${encodeURIComponent("/kelola-pengguna")}`);
    return <Spinner />;
  }

  const filtered = (users || []).filter((u) => {
    if (u.role === "admin") return false;
    if (filterDept !== "all" && u.department !== filterDept) return false;
    if (filterRole !== "all" && u.role !== filterRole) return false;
    return true;
  });

  return (
    <div>
      <PageHeader
        eyebrow="Admin"
        title="Kelola Pengguna"
        description="Tambah, edit, atau nonaktifkan akun Operator, Leader/SPV, dan Production Dept. Head."
        actions={
          <>
            <Button variant="subtle" disabled={migrating} onClick={handleMigrate}>
              {migrating ? "Memigrasi..." : "🔄 Migrasi Akun Lama"}
            </Button>
            <Button variant="subtle" disabled={exporting} onClick={handleExportUsers}>
              {exporting ? "Mengekspor..." : "📊 Export Daftar Akun"}
            </Button>
          </>
        }
      />

      <AddPersonForm onAdded={loadUsers} />

      <h2 className="kelola__sectionTitle" style={{ marginTop: 32 }}>Daftar Akun</h2>
      <div className="kelola__filterRow">
        <select className="field__input kelola__filterSelect" value={filterDept} onChange={(e) => setFilterDept(e.target.value)}>
          <option value="all">Semua Departemen</option>
          {DEPARTMENTS.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
        </select>
        <select className="field__input kelola__filterSelect" value={filterRole} onChange={(e) => setFilterRole(e.target.value)}>
          <option value="all">Semua Role</option>
          <option value="operator">Operator</option>
          <option value="leader">Leader / SPV</option>
          <option value="depthead">Production Dept. Head</option>
        </select>
      </div>

      {users === null && <Spinner />}
      {users && filtered.length === 0 && <EmptyState icon="👤" title="Belum ada akun" description="Tambahkan Operator/Leader/Dept Head pertama lewat form di atas." />}
      {users && filtered.length > 0 && (
        <div className="kelola__rowlist">
          {filtered.map((u) => (
            <UserRow key={u.id} user={u} onToggleActive={handleToggleActive} onRename={handleRename} />
          ))}
        </div>
      )}
    </div>
  );
}
