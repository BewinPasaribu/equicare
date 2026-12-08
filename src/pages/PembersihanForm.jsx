import { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useApp } from "../AppContext";
import { useAuth } from "../AuthContext";
import { departmentLabel } from "../data/constants";
import { validateBatch, categoryLabel, categoryTone } from "../utils/batch";
import { findOrCreateSession, addRow, getActiveSessions, getRows, getProductsByDepartment } from "../services/dataService";
import { getUsersByRole } from "../services/authService";
import SearchSelect from "../components/SearchSelect";
import { TextField, TextAreaField, MsTmsField } from "../components/Fields";
import { DateField, TimeField } from "../components/DateTimeField";
import { getBlockedHours, getBlockedMinutes, toTwoDigitStrings, findTimeConflict, getUsageEndNote } from "../utils/timeConflict";
import SignaturePad from "../components/SignaturePad";
import { PageHeader, Card, Button, Badge } from "../components/UI";
import "./FormPage.css";
import { BRAND } from "../config/brand";

const initialRow = {
  productName: "",
  noBatch: "",
  tanggal: "",
  jamMulai: "",
  jamSelesai: "",
  dilakukanParaf: "",
  visual: "",
  bau: "",
  tidakAdaSisaProduk: "",
  leaderName: "",
  keterangan: "",
};

export default function PembersihanForm() {
  const { department, machine } = useApp();
  const { profile, ready } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const prefill = location.state || {};

  const [form, setForm] = useState({ ...initialRow, productName: prefill.productName || "" });
  const [batchInfo, setBatchInfo] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(null);
  const [pemakaianLoaded, setPemakaianLoaded] = useState(false);
  const [batchAutoFilled, setBatchAutoFilled] = useState(false);
  // Seluruh baris sesi ini (Pemakaian + Pembersihan), dimuat sekali.
  const [sessionRows, setSessionRows] = useState({ pemakaian: [], pembersihan: [] });
  const [leaders, setLeaders] = useState([]);
  const [products, setProducts] = useState([]);

  useEffect(() => {
    if (!department || !ready || !profile) return;
    getProductsByDepartment(department).then(setProducts).catch(() => setProducts([]));
  }, [department, ready, profile]);

  useEffect(() => {
    if (!department || !machine) navigate("/");
  }, [department, machine, navigate]);

  // Operator must be logged in — this is what makes "Dilakukan Oleh" a
  // real, verified identity instead of free text anyone could type.
  useEffect(() => {
    if (!ready) return;
    if (!profile || profile.role !== "operator" || (profile.department && profile.department !== department)) {
      navigate(`/login?role=operator&department=${department}&redirect=${encodeURIComponent("/pembersihan")}`);
    }
  }, [ready, profile, department, navigate]);

  // IPC has no Leaders of its own — operators there pick from the
  // combined Pharma + Kosmetik leader list instead.
  useEffect(() => {
    async function loadLeaders() {
      if (department === "ipc") {
        const [pharma, kosmetik] = await Promise.all([
          getUsersByRole("leader", "pharma"),
          getUsersByRole("leader", "kosmetik"),
        ]);
        setLeaders([...pharma, ...kosmetik]);
      } else {
        setLeaders(await getUsersByRole("leader", department));
      }
    }
    if (department) loadLeaders();
  }, [department]);

  // Auto-fill No. Batch from the most recent Pemakaian row in the linked session,
  // so the operator doesn't have to retype it.
  useEffect(() => {
    async function loadLastBatch() {
      if (!prefill.sessionId) return;
      const pemakaianRows = await getRows(prefill.sessionId, "pemakaian");
      if (pemakaianRows.length === 0) return;
      const last = pemakaianRows[pemakaianRows.length - 1];
      if (last?.noBatch) {
        setForm((f) => ({ ...f, noBatch: last.noBatch, leaderName: f.leaderName || last.leaderName || "" }));
        setBatchAutoFilled(true);
      }
    }
    loadLastBatch();
  }, [prefill.sessionId]);

  // If entering without a linked session (e.g. straight from Machine Hub),
  // try to auto-fill the batch once the operator picks a product manually.
  useEffect(() => {
    async function autoFillFromProduct() {
      if (prefill.sessionId) return; // already handled by loadLastBatch above
      if (!form.productName || form.noBatch) return;
      const activeSessions = await getActiveSessions({ department, machineName: machine });
      const match = activeSessions.find((s) => s.productName === form.productName);
      if (!match) return;
      const pemakaianRows = await getRows(match.id, "pemakaian");
      const last = pemakaianRows[pemakaianRows.length - 1];
      if (last?.noBatch) {
        setForm((f) => ({ ...f, noBatch: last.noBatch, leaderName: f.leaderName || last.leaderName || "" }));
        setBatchAutoFilled(true);
      }
    }
    autoFillFromProduct();
  }, [form.productName, prefill.sessionId, department, machine]);

  useEffect(() => {
    if (!form.noBatch) { setBatchInfo(null); return; }
    setBatchInfo(validateBatch(form.noBatch));  }, [form.noBatch]);

  // Memuat SELURUH baris sesi ini sekali saja (bukan per No. Batch), karena
  // datanya dipakai untuk dua hal sekaligus:
  //   1. Daftar batch yang sudah dipakai tapi belum dibersihkan
  //   2. Pengecekan agar jam pembersihan setelah pemakaian selesai
  // Sekali muat juga lebih hemat kuota baca Firestore.
  useEffect(() => {
    let dibatalkan = false;
    async function loadSessionRows() {
      if (!form.productName) {
        setSessionRows({ pemakaian: [], pembersihan: [] });
        setPemakaianLoaded(false);
        return;
      }
      try {
        let sessionId = prefill.sessionId;
        if (!sessionId) {
          const sessions = await getActiveSessions({ department, machineName: machine });
          const match = sessions.find((s) => s.productName === form.productName);
          sessionId = match?.id;
        }
        if (!sessionId) {
          if (!dibatalkan) { setSessionRows({ pemakaian: [], pembersihan: [] }); setPemakaianLoaded(true); }
          return;
        }
        const [pemakaian, pembersihan] = await Promise.all([
          getRows(sessionId, "pemakaian"),
          getRows(sessionId, "pembersihan"),
        ]);
        if (!dibatalkan) { setSessionRows({ pemakaian, pembersihan }); setPemakaianLoaded(true); }
      } catch (e) {
        // Gagal memuat tidak boleh menghalangi pengisian form — pengecekan
        // bentrok tetap dijalankan lagi saat submit.
        console.error("Gagal memuat data sesi:", e);
        if (!dibatalkan) { setSessionRows({ pemakaian: [], pembersihan: [] }); setPemakaianLoaded(true); }
      }
    }
    loadSessionRows();
    return () => { dibatalkan = true; };
  }, [form.productName, prefill.sessionId, department, machine]);

  useEffect(() => {
  }, [form.productName, form.noBatch]);

  const set = (key) => (val) => setForm((f) => ({ ...f, [key]: val }));

  // Baris Pemakaian untuk No. Batch yang sedang diisi — dipakai memastikan
  // pembersihan dicatat setelah pemakaian alat selesai.
  const pemakaianBatchRows = sessionRows.pemakaian.filter((r) => r.noBatch === form.noBatch);

  // Batch yang sudah dipakai tapi BELUM ada Catatan Pembersihan-nya. Inilah
  // yang perlu dikerjakan operator pembersihan — termasuk bila pemakaiannya
  // diisi oleh operator lain, sehingga tidak perlu saling bertanya.
  const sudahDibersihkan = new Set(sessionRows.pembersihan.map((r) => r.noBatch));
  const batchBelumDibersihkan = [];
  const sudahTerdaftar = new Set();
  for (const r of sessionRows.pemakaian) {
    if (!r.noBatch || sudahDibersihkan.has(r.noBatch) || sudahTerdaftar.has(r.noBatch)) continue;
    sudahTerdaftar.add(r.noBatch);
    batchBelumDibersihkan.push({
      noBatch: r.noBatch,
      olehNama: r.dilakukanNama,
      selesai: r.selesaiTgl && r.selesaiJam ? `${r.selesaiTgl} ${r.selesaiJam}` : null,
      leaderName: r.leaderName,
    });
  }

  // Jam yang sudah diduduki Catatan Pemakaian pada tanggal pembersihan ini.
  // Jam diblokir penuh hanya bila SELURUH menitnya sebelum pemakaian selesai.
  // Jam tempat pemakaian berakhir tetap bisa dipilih — yang dinonaktifkan
  // hanya menit-menit awalnya, sehingga mis. 08:01 tetap boleh walaupun
  // pemakaian baru selesai 08:00.
  const blockedHours = toTwoDigitStrings(getBlockedHours(pemakaianBatchRows, form.tanggal));
  const blockedMinutesMulai = toTwoDigitStrings(getBlockedMinutes(pemakaianBatchRows, form.tanggal, form.jamMulai));
  const blockedMinutesSelesai = toTwoDigitStrings(getBlockedMinutes(pemakaianBatchRows, form.tanggal, form.jamSelesai));
  // Pembersihan tanpa Pemakaian adalah kondisi yang SAH (mis. pembersihan
  // rutin), jadi ditampilkan sebagai keterangan — bukan peringatan.
  const pembersihanTanpaPemakaian =
    pemakaianLoaded && !!form.noBatch && pemakaianBatchRows.length === 0;

  const blockedNote = (blockedHours.size > 0 || blockedMinutesMulai.size > 0)
    ? getUsageEndNote(pemakaianBatchRows, form.noBatch)
    : "";
  const leaderOptions = leaders.map((l) => (department === "ipc" ? `${l.name} (${departmentLabel(l.department)})` : l.name));
  const selectedLeader = leaders.find((l) => (department === "ipc" ? `${l.name} (${departmentLabel(l.department)})` : l.name) === form.leaderName);

  const canSubmit =
    form.productName &&
    batchInfo?.valid &&
    form.tanggal && form.jamMulai &&
    form.dilakukanParaf &&
    !!selectedLeader;

  const missing = [];
  if (!form.productName) missing.push("Nama Produk");
  if (!form.noBatch) missing.push("No. Batch");
  else if (!batchInfo?.valid) missing.push(`No. Batch (${batchInfo?.error})`);
  if (!form.tanggal) missing.push("Tanggal");
  if (!form.jamMulai) missing.push("Jam Mulai");
  if (!form.dilakukanParaf) missing.push("Paraf (tanda tangan)");
  if (!selectedLeader) missing.push("Verifikasi Leader/SPV — Nama");

  async function handleSubmit(e) {
    e.preventDefault();
    if (!canSubmit) return;

    // Pengaman terakhir: data Catatan Pemakaian bisa saja baru selesai dimuat
    // setelah operator terlanjur memilih jam, sehingga pilihan yang sekarang
    // dinonaktifkan belum tentu dinonaktifkan saat tadi dipilih.
    const bentrok = findTimeConflict({
      pemakaianRows: pemakaianBatchRows,
      tanggal: form.tanggal,
      jamMulai: form.jamMulai,
      jamSelesai: form.jamSelesai,
      noBatch: form.noBatch,
    });
    if (bentrok) {
      alert(bentrok);
      return;
    }

    setSubmitting(true);
    try {
      let sessionId = prefill.sessionId;
      // Validate prefilled session still matches product typed; otherwise look up / create.
      if (sessionId) {
        const sessions = await getActiveSessions({ department, machineName: machine });
        const match = sessions.find((s) => s.id === sessionId && s.productName === form.productName && s.monthCode === batchInfo.monthCode);
        if (!match) sessionId = null;
      }
      if (!sessionId) {
        sessionId = await findOrCreateSession({
          department, machineName: machine,
          productName: form.productName,
          monthCode: batchInfo.monthCode,
        });
      }
      await addRow(sessionId, "pembersihan", {
        noBatch: form.noBatch.trim(),
        batchCategory: batchInfo.category,
        monthCode: batchInfo.monthCode,
        tanggal: form.tanggal,
        jamMulai: form.jamMulai,
        jamSelesai: form.jamSelesai,
        dilakukanNama: profile.name,
        dilakukanUid: profile.uid,
        dilakukanParaf: form.dilakukanParaf,
        visual: form.visual,
        bau: form.bau,
        tidakAdaSisaProduk: form.tidakAdaSisaProduk,
        leaderName: selectedLeader.name,
        leaderDepartment: selectedLeader.department,
        verifikasiNama: "",
        verifikasiParaf: "",
        keterangan: form.keterangan,
      });
      setDone({ sessionId, productName: form.productName });
    } finally {
      setSubmitting(false);
    }
  }

  if (!ready || !profile) return null;

  if (done) {
    return (
      <div className="formpage">
        <Card className="successcard">
          <div className="successcard__icon">✅</div>
          <h2>Baris Pembersihan tersimpan</h2>
          <p>Produk <strong>{done.productName}</strong> di mesin <strong>{machine}</strong> berhasil dicatat.</p>
          <div className="successcard__actions">
            <Button onClick={() => { setForm({ ...initialRow, productName: done.productName }); setDone(null); }}>
              Isi Pembersihan Lagi (Hari Lain)
            </Button>
            <Button variant="subtle" onClick={() => navigate("/mesin")}>Kembali ke Dashboard Mesin</Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="formpage">
      <PageHeader
        eyebrow={`${departmentLabel(department)} · ${machine}`}
        title="Catatan Pembersihan Alat"
        description={`Sesuai formulir ${BRAND.forms.pembersihan.code} — masuk sebagai ${profile.name}. Boleh diisi kapan saja untuk sesi yang sedang berjalan.`}
      />

      <form onSubmit={handleSubmit}>
        <Card className="formsection">
          <div className="formsection__title">Identitas</div>
          <div className="formgrid formgrid--2">
            <TextField label="Nama Alat" value={machine} onChange={() => {}} />
            <SearchSelect
              label="Nama Produk" required
              options={products} value={form.productName}
              onChange={set("productName")}
              placeholder={products.length ? "Pilih produk..." : "Belum ada data produk"}
              disabled={products.length === 0}
            />
          </div>

          {batchBelumDibersihkan.length > 0 && (
            <div className="pendingbatch">
              <div className="pendingbatch__title">
                Sudah dipakai, belum dibersihkan ({batchBelumDibersihkan.length}) — klik untuk mengisi:
              </div>
              <div className="pendingbatch__list">
                {batchBelumDibersihkan.map((b) => (
                  <button
                    key={b.noBatch}
                    type="button"
                    className={`pendingbatch__item ${form.noBatch === b.noBatch ? "pendingbatch__item--active" : ""}`}
                    onClick={() => {
                      setBatchAutoFilled(false);
                      setForm((f) => ({
                        ...f,
                        noBatch: b.noBatch,
                        // Leader dari Catatan Pemakaian dijadikan usulan awal saja;
                        // operator tetap bisa menggantinya bila Leader-nya berbeda.
                        leaderName: f.leaderName || b.leaderName || "",
                      }));
                    }}
                  >
                    <span className="pendingbatch__batch">{b.noBatch}</span>
                    {b.olehNama && <span className="pendingbatch__meta">dipakai oleh {b.olehNama}</span>}
                    {b.selesai && <span className="pendingbatch__meta">selesai {b.selesai}</span>}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="formgrid formgrid--2">
            <TextField
              label="No. Batch" required uppercase
              value={form.noBatch} onChange={(v) => { setBatchAutoFilled(false); set("noBatch")(v); }}
              placeholder="Contoh: A26001 atau A26.001"
              error={form.noBatch && !batchInfo?.valid ? batchInfo?.error : null}
              hint={batchAutoFilled ? "✓ Otomatis terisi dari No. Batch terakhir pada sesi ini — ubah kalau perlu." : ""}
            />
            <div className="formgrid__badgewrap">
              {batchInfo?.valid && (
                <>
                  <Badge tone={categoryTone(batchInfo.category)}>
                    {categoryLabel(batchInfo.category)}
                  </Badge>
                  {batchInfo.monthCode ? (
                    <Badge tone="teal">Kode Bulan {batchInfo.monthCode} · {batchInfo.monthName}</Badge>
                  ) : (
                    <Badge tone="neutral">Tanpa Kode Bulan</Badge>
                  )}
                </>
              )}
            </div>
          </div>
          {pembersihanTanpaPemakaian && (
            <div className="formsection__info">
              Belum ada Catatan Pemakaian untuk No. Batch <strong>{form.noBatch}</strong> di sesi ini.
              Tidak masalah — Catatan Pembersihan tetap bisa disimpan dan diproses seperti biasa,
              misalnya untuk pembersihan rutin atau pembersihan sebelum ganti produk.
            </div>
          )}
        </Card>

        <Card className="formsection">
          <div className="formsection__title">Pembersihan</div>
          <div className="formgrid formgrid--3">
            <DateField label="Tanggal" required value={form.tanggal} onChange={set("tanggal")} />
            <TimeField label="Jam Mulai" required value={form.jamMulai} onChange={set("jamMulai")}
              disabledHours={blockedHours} disabledMinutes={blockedMinutesMulai} disabledNote={blockedNote} />
            <TimeField label="Jam Selesai" value={form.jamSelesai} onChange={set("jamSelesai")}
              disabledHours={blockedHours} disabledMinutes={blockedMinutesSelesai} />
          </div>
          <div className="formgrid formgrid--2">
            <TextField label="Dilakukan Oleh — Nama" value={profile.name} onChange={() => {}} />
            <SignaturePad label="Dilakukan Oleh — Paraf" value={form.dilakukanParaf} onChange={set("dilakukanParaf")} />
          </div>
        </Card>

        <Card className="formsection">
          <div className="formsection__title">Pemeriksaan</div>
          <div className="formgrid formgrid--3 formgrid--divided">
            <MsTmsField label="Visual" value={form.visual} onChange={set("visual")} />
            <MsTmsField label="Bau" value={form.bau} onChange={set("bau")} />
            <MsTmsField label="Tidak Ada Sisa Produk" value={form.tidakAdaSisaProduk} onChange={set("tidakAdaSisaProduk")} />
          </div>
        </Card>

        <Card className="formsection">
          <div className="formsection__title">Verifikasi Leader/Supervisor</div>
          <div className="formgrid formgrid--2">
            <SearchSelect
              label="Nama" required
              options={leaderOptions} value={form.leaderName}
              onChange={set("leaderName")}
              placeholder={leaderOptions.length ? "Pilih Leader/SPV..." : "Belum ada Leader/SPV terdaftar"}
              disabled={leaderOptions.length === 0}
            />
            <div className="field">
              <label className="field__label">Tanda Tangan Leader/SPV</label>
              <div className="formpage__leaderNote">✍️ Leader/SPV akan tanda tangan sendiri lewat halaman Verifikasi Leader setelah batch ini lengkap.</div>
            </div>
          </div>
        </Card>

        <Card className="formsection">
          <div className="formsection__title">Keterangan</div>
          <TextAreaField label="Keterangan" value={form.keterangan} onChange={set("keterangan")} placeholder="Opsional" />
        </Card>

        {!canSubmit && missing.length > 0 && (
          <div className="formpage__missing">
            ⚠ Lengkapi dulu kolom berikut sebelum bisa disimpan: {missing.join(", ")}
          </div>
        )}
        <div className="formpage__submitbar">
          <Button variant="ghost" onClick={() => navigate("/mesin")}>Batal</Button>
          <Button type="submit" disabled={!canSubmit || submitting}>
            {submitting ? "Menyimpan..." : "Simpan Baris Pembersihan"}
          </Button>
        </div>
      </form>
    </div>
  );
}
