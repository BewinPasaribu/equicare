import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { getUsersByRole, getUserByNameAndRole, loginWithNamePassword } from "../services/authService";
import { useAuth } from "../AuthContext";
import { DEPARTMENTS } from "../data/constants";
import SearchSelect from "../components/SearchSelect";
import { TextField } from "../components/Fields";
import { PageHeader, Card, Button } from "../components/UI";
import "./LoginPage.css";

const ROLE_LABEL = { operator: "Operator", leader: "Leader / SPV", depthead: "Production Dept. Head", admin: "Admin" };
const NO_DEPARTMENT_ROLES = ["depthead", "admin"];

export default function LoginPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { profile } = useAuth();

  const presetRole = searchParams.get("role") || "";
  const presetDept = searchParams.get("department") || "";
  const redirect = searchParams.get("redirect") || "/";

  // Pages tied to one specific job (isi form, Verifikasi Leader,
  // Persetujuan, Panel Admin) always pass ?role=... explicitly. Shared
  // pages anyone can use (Export, Riwayat, Sesi Aktif, Detail Sesi) don't
  // — for those, ask which role is logging in first, instead of silently
  // defaulting to Operator and hiding every other role's own name from
  // the list.
  const [selectedRole, setSelectedRole] = useState(presetRole);
  const role = selectedRole || presetRole;
  const isAdmin = role === "admin";

  const [department, setDepartment] = useState(presetDept);
  const [users, setUsers] = useState([]);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (profile && profile.role === role && (!department || profile.department === department)) {
      navigate(redirect, { replace: true });
    }
    // eslint-disable-next-line
  }, [profile]);

  // Admin accounts are never listed publicly — the name has to be typed
  // in directly, and is only looked up (without exposing anyone else's
  // name) at the moment of login. Every other role still benefits from a
  // searchable "pick your name" list, which is normal operational
  // transparency for shared devices on the shop floor.
  useEffect(() => {
    async function load() {
      setName("");
      if (!role || isAdmin) { setUsers([]); return; }
      if (department || NO_DEPARTMENT_ROLES.includes(role)) {
        setUsers(await getUsersByRole(role, department || undefined));
      } else {
        setUsers([]);
      }
    }
    load();
    // eslint-disable-next-line
  }, [role, department]);

  const selectedUser = users.find((u) => u.name === name);

  async function handleLogin(e) {
    e.preventDefault();
    setError("");
    if (!name.trim() || !password) return;
    setBusy(true);
    try {
      let userDoc = selectedUser;
      if (isAdmin) {
        userDoc = await getUserByNameAndRole(name.trim(), "admin");
        if (!userDoc) {
          setError("Nama atau password salah. Coba lagi.");
          setBusy(false);
          return;
        }
      }
      if (!userDoc) { setBusy(false); return; }
      await loginWithNamePassword({ userDoc, password });
      navigate(redirect, { replace: true });
    } catch (err) {
      setError("Nama atau password salah. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  const nameOptions = users.map((u) => u.name);
  const canSubmit = isAdmin ? (name.trim() && password) : (!!selectedUser && !!password);

  if (!role) {
    return (
      <div className="loginpage">
        <Card className="loginpage__card">
          <PageHeader eyebrow="Login" title="Masuk sebagai Siapa?" description="Pilih peran Anda untuk melanjutkan." />
          <div className="loginpage__roleGrid">
            {Object.entries(ROLE_LABEL).map(([key, label]) => (
              <button key={key} type="button" className="loginpage__roleBtn" onClick={() => setSelectedRole(key)}>
                {label}
              </button>
            ))}
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="loginpage">
      <Card className="loginpage__card">
        <PageHeader eyebrow="Login" title={`Masuk sebagai ${ROLE_LABEL[role] || "Pengguna"}`} description={isAdmin ? "Masukkan nama & password Admin Anda." : "Pilih nama Anda dari daftar terdaftar, lalu masukkan password."} />

        {!presetRole && (
          <button type="button" className="loginpage__backLink" onClick={() => { setSelectedRole(""); setName(""); setPassword(""); setError(""); }}>
            ← Ganti peran
          </button>
        )}

        <form onSubmit={handleLogin} className="loginpage__form" autoComplete="off">
          {!presetDept && !NO_DEPARTMENT_ROLES.includes(role) && (
            <div className="field">
              <label className="field__label">Departemen</label>
              <div className="loginpage__chiprow">
                {DEPARTMENTS.filter((d) => !(role === "leader" && d.key === "ipc")).map((d) => (
                  <button type="button" key={d.key} className={`loginpage__chip ${department === d.key ? "loginpage__chip--active" : ""}`} onClick={() => setDepartment(d.key)}>
                    {d.label}
                  </button>
                ))}
              </div>
              {role === "leader" && <span className="field__hint">Leader/SPV selalu terdaftar di Pharma Non Pharma atau Kosmetik (IPC tidak punya Leader sendiri).</span>}
            </div>
          )}

          {isAdmin ? (
            <TextField label="Nama Admin" required value={name} onChange={setName} placeholder="Ketik nama Admin Anda" />
          ) : (
            <SearchSelect
              label="Nama"
              required
              options={nameOptions}
              value={name}
              onChange={setName}
              placeholder={users.length ? "Pilih nama Anda..." : "Pilih departemen dulu / belum ada akun terdaftar"}
              disabled={users.length === 0}
            />
          )}

          <div className="field">
            <label className="field__label">Password</label>
            <input
              type="password"
              className="field__input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Masukkan password Anda"
              autoComplete="new-password"
            />
          </div>

          {error && <div className="loginpage__error">⚠ {error}</div>}

          <Button type="submit" full disabled={!canSubmit || busy}>
            {busy ? "Memproses..." : "Masuk"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
