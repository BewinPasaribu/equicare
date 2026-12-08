import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useApp } from "../AppContext";
import { useAuth } from "../AuthContext";
import { departmentLabel } from "../data/constants";
import { validateBatch, categoryLabel, categoryTone } from "../utils/batch";
import { findOrCreateSession, addRow, getProductsByDepartment } from "../services/dataService";
import { getUsersByRole } from "../services/authService";
import SearchSelect from "../components/SearchSelect";
import { TextField, TextAreaField, MsTmsField } from "../components/Fields";
import { DateField, TimeField } from "../components/DateTimeField";
import SignaturePad from "../components/SignaturePad";
import { PageHeader, Card, Button, Badge } from "../components/UI";
import "./FormPage.css";
import { BRAND } from "../config/brand";

const initialRow = {
  productName: "",
  noBatch: "",
  kelengkapanPartSebelum: "",
  visualSebelum: "",
  bau: "",
  tidakAdaSisaProdukSebelum: "",
  mulaiTgl: "",
  mulaiJam: "",
  selesaiTgl: "",
  selesaiJam: "",
  kelengkapanPartSetelah: "",
  visualSetelah: "",
  dilakukanParaf: "",
  leaderName: "",
  keterangan: "",
};

export default function PemakaianForm() {
  const { department, machine } = useApp();
  const { profile, ready } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(initialRow);
  const [batchInfo, setBatchInfo] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(null); // { sessionId, productName }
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
      navigate(`/login?role=operator&department=${department}&redirect=${encodeURIComponent("/pemakaian")}`);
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

  useEffect(() => {
    if (!form.noBatch) { setBatchInfo(null); return; }
    setBatchInfo(validateBatch(form.noBatch));
  }, [form.noBatch]);

  const set = (key) => (val) => setForm((f) => ({ ...f, [key]: val }));

  const leaderOptions = leaders.map((l) => (department === "ipc" ? `${l.name} (${departmentLabel(l.department)})` : l.name));
  const selectedLeader = leaders.find((l) => (department === "ipc" ? `${l.name} (${departmentLabel(l.department)})` : l.name) === form.leaderName);

  const canSubmit =
    form.productName &&
    batchInfo?.valid &&
    form.mulaiTgl && form.mulaiJam &&
    form.dilakukanParaf &&
    !!selectedLeader;

  const missing = [];
  if (!form.productName) missing.push("Nama Produk");
  if (!form.noBatch) missing.push("No. Batch");
  else if (!batchInfo?.valid) missing.push(`No. Batch (${batchInfo?.error})`);
  if (!form.mulaiTgl) missing.push("Tanggal Mulai");
  if (!form.mulaiJam) missing.push("Jam Mulai");
  if (!form.dilakukanParaf) missing.push("Paraf (tanda tangan)");
  if (!selectedLeader) missing.push("Verifikasi Leader/SPV — Nama");

  async function handleSubmit(e) {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      const sessionId = await findOrCreateSession({
        department, machineName: machine,
        productName: form.productName,
        monthCode: batchInfo.monthCode,
      });
      await addRow(sessionId, "pemakaian", {
        noBatch: form.noBatch.trim(),
        batchCategory: batchInfo.category,
        monthCode: batchInfo.monthCode,
        kelengkapanPartSebelum: form.kelengkapanPartSebelum,
        visualSebelum: form.visualSebelum,
        bau: form.bau,
        tidakAdaSisaProdukSebelum: form.tidakAdaSisaProdukSebelum,
        mulaiTgl: form.mulaiTgl,
        mulaiJam: form.mulaiJam,
        selesaiTgl: form.selesaiTgl,
        selesaiJam: form.selesaiJam,
        kelengkapanPartSetelah: form.kelengkapanPartSetelah,
        visualSetelah: form.visualSetelah,
        dilakukanNama: profile.name,
        dilakukanUid: profile.uid,
        dilakukanParaf: form.dilakukanParaf,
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
          <h2>Baris Pemakaian tersimpan</h2>
          <p>Produk <strong>{done.productName}</strong> di mesin <strong>{machine}</strong> berhasil dicatat.</p>
          <div className="successcard__actions">
            <Button onClick={() => navigate("/pembersihan", { state: { sessionId: done.sessionId, productName: done.productName } })}>
              Isi Pembersihan Sekarang
            </Button>
            <Button variant="ghost" onClick={() => { setForm(initialRow); setDone(null); }}>
              Isi Pemakaian Lagi (Batch Lain)
            </Button>
            <Button variant="subtle" onClick={() => navigate("/mesin")}>
              Kembali ke Dashboard Mesin
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="formpage">
      <PageHeader
        eyebrow={`${departmentLabel(department)} · ${machine}`}
        title="Catatan Pemakaian Alat"
        description={`Sesuai formulir ${BRAND.forms.pemakaian.code} — masuk sebagai ${profile.name}. Kolom bertanda * wajib diisi.`}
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
          <div className="formgrid formgrid--2">
            <TextField
              label="No. Batch" required uppercase
              value={form.noBatch} onChange={set("noBatch")}
              placeholder="Contoh: A26001 atau A26.001"
              error={form.noBatch && !batchInfo?.valid ? batchInfo?.error : null}
              hint=""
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
        </Card>

        <Card className="formsection">
          <div className="formsection__title">Pemeriksaan Sebelum Pemakaian</div>
          <div className="formgrid formgrid--4 formgrid--divided">
            <MsTmsField label="Kelengkapan Part" value={form.kelengkapanPartSebelum} onChange={set("kelengkapanPartSebelum")} />
            <MsTmsField label="Visual" value={form.visualSebelum} onChange={set("visualSebelum")} />
            <MsTmsField label="Bau" value={form.bau} onChange={set("bau")} />
            <MsTmsField label="Tidak Ada Sisa Produk" value={form.tidakAdaSisaProdukSebelum} onChange={set("tidakAdaSisaProdukSebelum")} />
          </div>
        </Card>

        <Card className="formsection">
          <div className="formsection__title">Pemakaian</div>
          <div className="formgrid formgrid--4">
            <DateField label="Tanggal Mulai" required value={form.mulaiTgl} onChange={set("mulaiTgl")} />
            <TimeField label="Jam Mulai" required value={form.mulaiJam} onChange={set("mulaiJam")} />
            <DateField label="Tanggal Selesai" value={form.selesaiTgl} onChange={set("selesaiTgl")} />
            <TimeField label="Jam Selesai" value={form.selesaiJam} onChange={set("selesaiJam")} />
          </div>
        </Card>

        <Card className="formsection">
          <div className="formsection__title">Pemeriksaan Setelah Pemakaian</div>
          <div className="formgrid formgrid--2 formgrid--divided">
            <MsTmsField label="Kelengkapan Part" value={form.kelengkapanPartSetelah} onChange={set("kelengkapanPartSetelah")} />
            <MsTmsField label="Visual" value={form.visualSetelah} onChange={set("visualSetelah")} />
          </div>
        </Card>

        <Card className="formsection">
          <div className="formsection__title">Dilakukan Oleh &amp; Verifikasi</div>
          <div className="formgrid formgrid--2">
            <TextField label="Dilakukan Oleh — Nama" value={profile.name} onChange={() => {}} />
            <SignaturePad label="Dilakukan Oleh — Paraf" value={form.dilakukanParaf} onChange={set("dilakukanParaf")} />
          </div>
          <div className="formgrid formgrid--2">
            <SearchSelect
              label="Verifikasi Leader/SPV — Nama" required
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
            {submitting ? "Menyimpan..." : "Simpan Baris Pemakaian"}
          </Button>
        </div>
      </form>
    </div>
  );
}
