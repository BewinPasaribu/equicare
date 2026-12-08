import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { DEPARTMENTS, departmentLabel } from "../data/constants";
import { getRowsForExport } from "../services/dataService";
import { exportToExcel } from "../utils/exportExcel";
import { exportToPDF } from "../utils/exportPdf";
import { useApp } from "../AppContext";
import { useAuth } from "../AuthContext";
import { PageHeader, Card, Button, Badge, Spinner } from "../components/UI";
import { DateField } from "../components/DateTimeField";
import "./ExportPage.css";

const MONTH_OPTIONS = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

function pad(n) { return String(n).padStart(2, "0"); }
function daysInMonth(year, monthIdx) { return new Date(year, monthIdx + 1, 0).getDate(); }

export default function ExportPage() {
  const { department: contextDept } = useApp();
  const { profile, ready } = useAuth();
  const navigate = useNavigate();
  const [department, setDepartment] = useState(contextDept || "pharma");
  const [formType, setFormType] = useState("pemakaian");
  const [mode, setMode] = useState("range"); // 'range' | 'month'
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [year, setYear] = useState(new Date().getFullYear());
  const [monthIdx, setMonthIdx] = useState(new Date().getMonth());
  const [status, setStatus] = useState(null); // 'loading-excel' | 'loading-pdf' | 'done' | 'empty' | 'error'
  const [skippedCount, setSkippedCount] = useState(0);
  const [exportedCount, setExportedCount] = useState(0);

  useEffect(() => {
    if (!ready) return;
    if (!profile) navigate(`/login?redirect=${encodeURIComponent("/export")}`);
  }, [ready, profile, navigate]);

  async function buildExportGroups() {
    let sDate = startDate, eDate = endDate;
    if (mode === "month") {
      sDate = `${year}-${pad(monthIdx + 1)}-01`;
      eDate = `${year}-${pad(monthIdx + 1)}-${pad(daysInMonth(year, monthIdx))}`;
    }
    if (!sDate || !eDate) return null;

    const allRows = await getRowsForExport({ department, kind: formType, startDate: sDate, endDate: eDate });

    // Only rows the Production Dept. Head has actually signed off on
    // (via halaman Persetujuan) get exported. Rows still active /
    // not yet approved are simply skipped, not a blocker.
    const rows = allRows.filter((r) => r.approvalDate);
    setSkippedCount(allRows.length - rows.length);
    setExportedCount(rows.length);
    if (rows.length === 0) return [];

    // Grouping rule (per arahan atasan saat go-live):
    // - Kategori NORMAL digabung per Nama Alat saja — produk berbeda pada
    //   mesin yang sama tetap masuk 1 sheet/section yang sama, seperti
    //   perilaku awal sistem.
    // - Kategori NC / Spasi / Koma (batch "anomali") tetap dipisah per
    //   Nama Alat + Nama Produk, supaya penyimpangan tetap mudah ditelusuri
    //   per produk.
    const groupsMap = {};
    for (const r of rows) {
      const isNormal = r.batchCategory === "normal";
      const key = isNormal
        ? `${r.session.machineName}__normal`
        : `${r.session.machineName}__${r.session.productName}__${r.batchCategory}`;
      if (!groupsMap[key]) {
        groupsMap[key] = {
          machineName: r.session.machineName,
          productName: isNormal ? null : r.session.productName,
          category: r.batchCategory,
          rows: [],
        };
      }
      groupsMap[key].rows.push(r);
    }
    return Object.values(groupsMap);
  }

  async function handleExportExcel() {
    setStatus("loading-excel");
    try {
      const groups = await buildExportGroups();
      if (groups === null) { setStatus(null); return; }
      if (groups.length === 0) { setStatus("empty"); return; }
      const ok = await exportToExcel({ formType, groups, department });
      setStatus(ok ? "done" : "empty");
    } catch (e) {
      console.error(e);
      setStatus("error");
    }
  }

  async function handleExportPDF() {
    setStatus("loading-pdf");
    try {
      const groups = await buildExportGroups();
      if (groups === null) { setStatus(null); return; }
      // PDF hanya menyertakan batch kategori Normal — batch anomali
      // (NC / Spasi / Koma) tidak ikut ter-export ke PDF sama sekali.
      const normalGroups = groups.filter((g) => g.category === "normal");
      if (normalGroups.length === 0) { setStatus("empty"); return; }
      const ok = exportToPDF({ formType, groups: normalGroups, department });
      setStatus(ok ? "done" : "empty");
    } catch (e) {
      console.error(e);
      setStatus("error");
    }
  }

  if (!ready || !profile) return <Spinner />;

  return (
    <div>
      <PageHeader
        eyebrow="Export"
        title="Export"
        description="Format hasil export mereplikasi formulir asli, dipisah per mesin dan Nama Produk. Hanya baris yang sudah ditandatangani Production Dept. Head yang disertakan — baris yang masih aktif/belum ditandatangani otomatis dilewati."
      />

      <Card className="exportcard">
        <div className="exportcard__section">
          <div className="field__label" style={{ marginBottom: 8 }}>1. Departemen</div>
          <div className="exportcard__chiprow">
            {DEPARTMENTS.map((d) => (
              <button key={d.key} className={`exportcard__chip ${department === d.key ? "exportcard__chip--active" : ""}`} onClick={() => setDepartment(d.key)}>
                {d.label}
              </button>
            ))}
          </div>
        </div>

        <div className="exportcard__section">
          <div className="field__label" style={{ marginBottom: 8 }}>2. Jenis Formulir</div>
          <div className="exportcard__chiprow">
            <button className={`exportcard__chip ${formType === "pemakaian" ? "exportcard__chip--active" : ""}`} onClick={() => setFormType("pemakaian")}>
              Catatan Pemakaian Alat
            </button>
            <button className={`exportcard__chip ${formType === "pembersihan" ? "exportcard__chip--active" : ""}`} onClick={() => setFormType("pembersihan")}>
              Catatan Pembersihan Alat
            </button>
          </div>
        </div>

        <div className="exportcard__section">
          <div className="field__label" style={{ marginBottom: 8 }}>3. Periode</div>
          <div className="exportcard__chiprow" style={{ marginBottom: 12 }}>
            <button className={`exportcard__chip ${mode === "range" ? "exportcard__chip--active" : ""}`} onClick={() => setMode("range")}>Rentang Tanggal</button>
            <button className={`exportcard__chip ${mode === "month" ? "exportcard__chip--active" : ""}`} onClick={() => setMode("month")}>Satu Bulan Penuh</button>
          </div>

          {mode === "range" ? (
            <div className="exportcard__grid2">
              <DateField label="Dari Tanggal" value={startDate} onChange={setStartDate} />
              <DateField label="Sampai Tanggal" value={endDate} onChange={setEndDate} />
            </div>
          ) : (
            <div className="exportcard__grid2">
              <div className="field">
                <label className="field__label">Bulan</label>
                <select className="field__input" value={monthIdx} onChange={(e) => setMonthIdx(Number(e.target.value))}>
                  {MONTH_OPTIONS.map((m, i) => <option key={m} value={i}>{m}</option>)}
                </select>
              </div>
              <div className="field">
                <label className="field__label">Tahun</label>
                <input className="field__input" type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} />
              </div>
            </div>
          )}
        </div>

        <div className="exportcard__section">
          <div className="field__label" style={{ marginBottom: 8 }}>4. Format File</div>
          <div className="exportcard__formatRow">
            <Button full onClick={handleExportExcel} disabled={status === "loading-excel" || status === "loading-pdf"}>
              {status === "loading-excel" ? "Memproses..." : "📊 Export Excel"}
            </Button>
            <Button full variant="accent" onClick={handleExportPDF} disabled={status === "loading-excel" || status === "loading-pdf"}>
              {status === "loading-pdf" ? "Memproses..." : "📄 Export PDF"}
            </Button>
          </div>
        </div>

        {status === "empty" && (
          <div className="exportcard__note exportcard__note--warn">
            🔒 Tidak ada data yang bisa di-export — belum ada baris pada periode &amp; departemen ini yang <strong>sudah ditandatangani</strong> Production Dept. Head.
            {" "}
            <Link to={`/persetujuan?dept=${department}`} className="exportcard__link">Buka halaman Persetujuan</Link> untuk menyetujui dulu.
          </div>
        )}
        {status === "error" && <div className="exportcard__note exportcard__note--danger">Terjadi kesalahan saat membuat file. Coba lagi.</div>}
        {status === "done" && (
          <div className="exportcard__note exportcard__note--success">
            ✅ {exportedCount} baris yang sudah ditandatangani berhasil di-export.
            {skippedCount > 0 && ` ${skippedCount} baris lain masih aktif/belum ditandatangani dan dilewati (tidak disertakan).`}
          </div>
        )}
      </Card>
    </div>
  );
}
