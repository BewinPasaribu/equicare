import { useEffect, useState, useRef } from "react";
import { NavLink, useNavigate, useLocation } from "react-router-dom";
import { useApp } from "../AppContext";
import { useAuth } from "../AuthContext";
import { departmentLabel, DEPARTMENTS } from "../data/constants";
import { getPendingApprovalDepartments } from "../services/dataService";
import IdleWarningModal from "./IdleWarningModal";
import { BRAND } from "../config/brand";
import DemoBanner from "./DemoBanner";
import LanguageToggle from "../i18n/LanguageToggle";
import "./Layout.css";

function pageLabelFor(pathname) {
  if (pathname === "/") return null; // Beranda — no extra breadcrumb needed
  if (pathname === "/pilih-mesin") return "Pilih Mesin";
  if (pathname === "/mesin") return "Dashboard Mesin";
  if (pathname === "/pemakaian") return "Catatan Pemakaian Alat";
  if (pathname === "/pembersihan") return "Catatan Pembersihan Alat";
  if (pathname.startsWith("/sesi/")) return "Detail Sesi";
  if (pathname === "/sesi-aktif") return "Sesi Aktif";
  if (pathname === "/riwayat") return "Riwayat";
  if (pathname === "/export") return "Export";
  if (pathname === "/persetujuan") return "Persetujuan";
  if (pathname === "/verifikasi-leader") return "Verifikasi Leader";
  if (pathname === "/kelola-pengguna") return "Panel Admin";
  if (pathname === "/riwayat-perubahan") return "Riwayat Perubahan";
  if (pathname === "/kelola-mesin") return "Kelola Mesin";
  if (pathname === "/kelola-produk") return "Kelola Produk";
  if (pathname === "/login") return "Login";
  return null;
}

export default function Layout({ children }) {
  const { department, machine } = useApp();
  const { profile, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [pendingDepts, setPendingDepts] = useState([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    getPendingApprovalDepartments(DEPARTMENTS.map((d) => d.key))
      .then(setPendingDepts)
      .catch(() => {});
  }, []);

  useEffect(() => {
    function onClickOutside(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  const pageLabel = pageLabelFor(location.pathname);

  // Keep the browser tab title in sync with the page being viewed, e.g.
  // "Riwayat · EquiCare". Helps when several tabs of the app are open at
  // once, and makes browser history entries meaningful. Beranda has no
  // page label, so it falls back to the full product name.
  useEffect(() => {
    document.title = pageLabel
      ? `${pageLabel} · ${BRAND.appName}`
      : `${BRAND.appName} — ${BRAND.appTagline}`;
  }, [pageLabel]);

  async function handleLogout() {
    await logout();
    navigate("/");
  }

  return (
    <div className="layout">
      {import.meta.env.VITE_DEMO === "true" && <DemoBanner />}
      <header className="layout__header">
        <div className="layout__headerTop">
          <div className="layout__brandRow" onClick={() => navigate("/")}>
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="layout__mark" />
            <div className="layout__wordmark">
              <div className="layout__wordmarkSide">
                <span className="layout__care">{BRAND.appName}</span>
                <div className="layout__tagline">{BRAND.appTagline}</div>
              </div>
            </div>
          </div>

          <nav className="layout__nav layout__nav--desktop">
            <NavLink to="/" end className="layout__navlink">
              <span className="layout__navicon">🏠</span><span className="layout__navtext">Beranda</span>
            </NavLink>
            <NavLink to="/sesi-aktif" className="layout__navlink">
              <span className="layout__navicon">🗂️</span><span className="layout__navtext">Sesi Aktif</span>
            </NavLink>
            <NavLink to="/riwayat" className="layout__navlink">
              <span className="layout__navicon">🕘</span><span className="layout__navtext">Riwayat</span>
            </NavLink>
            <NavLink to="/export" className="layout__navlink">
              <span className="layout__navicon">📤</span><span className="layout__navtext">Export</span>
            </NavLink>
            <NavLink to="/verifikasi-leader" className="layout__navlink">
              <span className="layout__navicon">🖊️</span><span className="layout__navtext">Verifikasi Leader</span>
            </NavLink>
            <NavLink to="/persetujuan" className="layout__navlink layout__navlink--approval">
              <span className="layout__navicon">✅</span><span className="layout__navtext">Persetujuan</span>
              {pendingDepts.length > 0 && <span className="layout__navbadge">{pendingDepts.length}</span>}
            </NavLink>
          </nav>

          <LanguageToggle />
          <div className="layout__menuWrap" ref={menuRef}>
            <button className="layout__menuBtn" onClick={() => setMenuOpen((o) => !o)} aria-label="Menu lainnya">⋮</button>
            {menuOpen && (
              <div className="layout__menuDropdown">
                <NavLink to="/kelola-pengguna" className="layout__menuItem" onClick={() => setMenuOpen(false)}>
                  ⚙️ Panel Admin
                </NavLink>
                <NavLink to="/riwayat-perubahan" className="layout__menuItem" onClick={() => setMenuOpen(false)}>
                  📜 Riwayat Perubahan
                </NavLink>
                <NavLink to="/kelola-mesin" className="layout__menuItem" onClick={() => setMenuOpen(false)}>
                  ⚙️ Kelola Mesin
                </NavLink>
                <NavLink to="/kelola-produk" className="layout__menuItem" onClick={() => setMenuOpen(false)}>
                  🧴 Kelola Produk
                </NavLink>
              </div>
            )}
          </div>
        </div>

        {(department || pageLabel || profile) && (
          <div className="layout__context">
            {department && <span className="layout__chip">{departmentLabel(department)}</span>}
            {machine && <span className="layout__chip layout__chip--machine" data-i18n-skip>{machine}</span>}
            {pageLabel && (
              <>
                <span className="layout__crumbSep">›</span>
                <span className="layout__chip layout__chip--page">{pageLabel}</span>
              </>
            )}
            {profile && (
              <span className="layout__userChip">
                👤 {profile.name}
                <button className="layout__userLogout" onClick={handleLogout}>Logout</button>
              </span>
            )}
          </div>
        )}
      </header>

      <main className="layout__main">{children}</main>

      <footer className="layout__footer">
        {BRAND.appName} — Sistem Catatan Pemakaian &amp; Pembersihan Alat
      </footer>

      {/* Mobile-only bottom tab bar — replaces the header nav on small screens */}
      <nav className="layout__nav layout__nav--mobile">
        <NavLink to="/" end className="layout__tab">
          <span className="layout__tabicon">🏠</span><span className="layout__tablabel">Beranda</span>
        </NavLink>
        <NavLink to="/sesi-aktif" className="layout__tab">
          <span className="layout__tabicon">🗂️</span><span className="layout__tablabel">Sesi</span>
        </NavLink>
        <NavLink to="/riwayat" className="layout__tab">
          <span className="layout__tabicon">🕘</span><span className="layout__tablabel">Riwayat</span>
        </NavLink>
        <NavLink to="/export" className="layout__tab">
          <span className="layout__tabicon">📤</span><span className="layout__tablabel">Export</span>
        </NavLink>
        <NavLink to="/verifikasi-leader" className="layout__tab">
          <span className="layout__tabicon">🖊️</span><span className="layout__tablabel">Leader</span>
        </NavLink>
        <NavLink to="/persetujuan" className="layout__tab layout__tab--approval">
          <span className="layout__tabicon">
            ✅
            {pendingDepts.length > 0 && <span className="layout__tabbadge">{pendingDepts.length}</span>}
          </span>
          <span className="layout__tablabel">Approve</span>
        </NavLink>
      </nav>

      <IdleWarningModal />
    </div>
  );
}
