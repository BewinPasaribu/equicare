import { useEffect, useState } from "react";
import { validateBatch, categoryLabel, categoryTone } from "../utils/batch";
import { updateRow, syncBatchNumberToCounterpart, checkBatchSyncTargets } from "../services/dataService";
import { getUsersByRole } from "../services/authService";
import { useApp } from "../AppContext";
import { useAuth } from "../AuthContext";
import { departmentLabel } from "../data/constants";
import { TextField, TextAreaField, MsTmsField } from "./Fields";
import { DateField, TimeField } from "./DateTimeField";
import SignaturePad from "./SignaturePad";
import SearchSelect from "./SearchSelect";
import { Button, Badge } from "./UI";
import "./RowEditModal.css";

export default function EditPemakaianModal({ sessionId, row, onClose, onSaved }) {
  const { department } = useApp();
  const { profile } = useAuth();
  const [form, setForm] = useState({ ...row });
  const [saving, setSaving] = useState(false);
  const [leaders, setLeaders] = useState([]);
  const batchInfo = form.noBatch ? validateBatch(form.noBatch) : null;
  const set = (key) => (val) => setForm((f) => ({ ...f, [key]: val }));

  // Leader is only editable before it's been signed — once a Leader has
  // actually verified it, changing this would misattribute their signature.
  const leaderLocked = !!row.leaderApprovalDate;

  useEffect(() => {
    async function loadLeaders() {
      if (leaderLocked) return;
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
    loadLeaders();
    // eslint-disable-next-line
  }, [department, leaderLocked]);

  const leaderOptions = leaders.map((l) => (department === "ipc" ? `${l.name} (${departmentLabel(l.department)})` : l.name));
  const selectedLeaderLabel = leaders.find((l) => l.name === form.leaderName)
    ? (department === "ipc" ? `${form.leaderName} (${departmentLabel(leaders.find((l) => l.name === form.leaderName).department)})` : form.leaderName)
    : "";

  const canSave = batchInfo?.valid && form.mulaiTgl && form.mulaiJam && form.dilakukanNama && form.dilakukanParaf;

  async function handleSave() {
    if (!canSave) return;

    // A batch number links this row to its Pembersihan counterpart, so a
    // rename here has to carry over — otherwise the pair silently splits
    // and the batch never reaches the Leader queue. Confirmed explicitly
    // rather than done behind the operator's back, since it touches a
    // second record.
    const newBatch = form.noBatch.trim();
    const batchChanged = newBatch !== row.noBatch;
    const metaCek = {
      performedByName: profile?.name || "Tidak diketahui",
      performedByUid: profile?.uid || null,
      performedByRole: profile?.role || null,
    };

    if (batchChanged) {
      // Diperiksa SEBELUM menulis apapun. Kalau baris pasangan ternyata milik
      // operator lain, Security Rules akan menolaknya — lebih baik operator
      // tahu sejak awal daripada baris ini terlanjur berubah lalu pasangannya
      // gagal diubah tanpa disadari.
      let cek;
      try {
        cek = await checkBatchSyncTargets(sessionId, "pemakaian", row.noBatch, metaCek);
      } catch (err) {
        console.error(err);
        alert("Gagal memeriksa Catatan Pembersihan pasangannya. Coba lagi.");
        return;
      }

      const peringatan = [];
      if (cek.milikOperatorLain.length > 0) {
        const nama = cek.namaOperatorLain.join(", ") || "operator lain";
        peringatan.push(
          `\u26A0 ${cek.milikOperatorLain.length} Catatan Pembersihan dengan No. Batch ` +
          `"${row.noBatch}" diisi oleh ${nama}, sehingga TIDAK bisa Anda ubah.`
        );
      }
      if (cek.terkunci.length > 0) {
        peringatan.push(
          `\u26A0 ${cek.terkunci.length} Catatan Pembersihan sudah ditandatangani Leader, ` +
          `sehingga TIDAK ikut diubah.`
        );
      }

      if (peringatan.length > 0) {
        const ok = confirm(
          `No. Batch akan diubah dari "${row.noBatch}" menjadi "${newBatch}".\n\n` +
          `${peringatan.join("\n\n")}\n\n` +
          `Bila dilanjutkan, pasangan batch menjadi TIDAK cocok dan batch tidak akan ` +
          `lanjut ke Persetujuan sampai catatan tersebut ikut diperbaiki.\n\n` +
          `Sebaiknya minta Leader/Dept. Head atau operator yang bersangkutan untuk ` +
          `mengubahnya.\n\nTetap lanjutkan?`
        );
        if (!ok) return;
      } else if (cek.bisaDiubah.length > 0) {
        const ok = confirm(
          `No. Batch diubah dari "${row.noBatch}" menjadi "${newBatch}".\n\n` +
          `${cek.bisaDiubah.length} Catatan Pembersihan dengan No. Batch "${row.noBatch}" ` +
          `akan ikut diubah agar tetap berpasangan.\n\nLanjutkan?`
        );
        if (!ok) return;
      }
    }

    setSaving(true);
    const meta = {
      performedByName: profile?.name || "Tidak diketahui",
      performedByUid: profile?.uid || null,
      performedByRole: profile?.role || null,
    };
    try {
      await updateRow(sessionId, "pemakaian", row.id, {
        noBatch: newBatch,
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
        dilakukanNama: row.dilakukanNama,
        dilakukanParaf: form.dilakukanParaf,
        leaderName: form.leaderName,
        keterangan: form.keterangan,
      }, meta);

      if (batchChanged) {
        await syncBatchNumberToCounterpart(sessionId, "pemakaian", row.noBatch, newBatch, meta);
      }
      onSaved();
    } catch (err) {
      // Penyimpanan bisa ditolak Security Rules (mis. mencoba mengubah baris
      // milik operator lain). Ditampilkan apa adanya — jangan sampai modal
      // menggantung tanpa penjelasan.
      console.error(err);
      alert(
        "Gagal menyimpan perubahan.\n\n" +
        "Kemungkinan catatan ini sudah ditandatangani Leader, atau Anda tidak " +
        "berwenang mengubahnya. Coba muat ulang halaman, lalu hubungi " +
        "Leader/Dept. Head bila perlu."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rowmodal__overlay" onClick={onClose}>
      <div className="rowmodal" onClick={(e) => e.stopPropagation()}>
        <div className="rowmodal__header">
          <h3>Edit Baris Pemakaian</h3>
          <button className="rowmodal__close" onClick={onClose}>✕</button>
        </div>
        <div className="rowmodal__body">
          <div className="rowmodal__grid2">
            <TextField label="No. Batch" uppercase value={form.noBatch} onChange={set("noBatch")}
              error={form.noBatch && !batchInfo?.valid ? batchInfo?.error : null} />
            <div className="rowmodal__badgewrap">
              {batchInfo?.valid && (
                <>
                  <Badge tone={categoryTone(batchInfo.category)}>{categoryLabel(batchInfo.category)}</Badge>
                  <Badge tone="teal">Kode {batchInfo.monthCode}</Badge>
                </>
              )}
            </div>
          </div>

          <div className="rowmodal__sectiontitle">Sebelum Pemakaian</div>
          <div className="rowmodal__grid4 formgrid--divided">
            <MsTmsField label="Kelengkapan Part" value={form.kelengkapanPartSebelum} onChange={set("kelengkapanPartSebelum")} />
            <MsTmsField label="Visual" value={form.visualSebelum} onChange={set("visualSebelum")} />
            <MsTmsField label="Bau" value={form.bau} onChange={set("bau")} />
            <MsTmsField label="Tidak Ada Sisa Produk" value={form.tidakAdaSisaProdukSebelum} onChange={set("tidakAdaSisaProdukSebelum")} />
          </div>

          <div className="rowmodal__sectiontitle">Pemakaian</div>
          <div className="rowmodal__grid4">
            <DateField label="Tgl Mulai" value={form.mulaiTgl} onChange={set("mulaiTgl")} />
            <TimeField label="Jam Mulai" value={form.mulaiJam} onChange={set("mulaiJam")} />
            <DateField label="Tgl Selesai" value={form.selesaiTgl} onChange={set("selesaiTgl")} />
            <TimeField label="Jam Selesai" value={form.selesaiJam} onChange={set("selesaiJam")} />
          </div>

          <div className="rowmodal__sectiontitle">Setelah Pemakaian</div>
          <div className="rowmodal__grid2 formgrid--divided">
            <MsTmsField label="Kelengkapan Part" value={form.kelengkapanPartSetelah} onChange={set("kelengkapanPartSetelah")} />
            <MsTmsField label="Visual" value={form.visualSetelah} onChange={set("visualSetelah")} />
          </div>

          <div className="rowmodal__sectiontitle">Dilakukan Oleh</div>
          <div className="rowmodal__grid2">
            <TextField label="Dilakukan Oleh — Nama" value={form.dilakukanNama} onChange={() => {}} />
            <SignaturePad label="Dilakukan Oleh — Paraf" value={form.dilakukanParaf} onChange={set("dilakukanParaf")} />
          </div>

          <div className="rowmodal__sectiontitle">Verifikasi Leader/SPV</div>
          {leaderLocked ? (
            <>
              <div className="rowmodal__leaderInfo">
                <div className="rowmodal__leaderName">👤 {row.leaderName || "Belum ditentukan"}</div>
                <Badge tone="success">✓ Sudah ditandatangani {new Date(row.leaderApprovalDate).toLocaleDateString("id-ID")}</Badge>
              </div>
              <p className="rowmodal__leaderHint">Sudah ditandatangani Leader/SPV — tidak bisa diubah lagi dari sini.</p>
            </>
          ) : (
            <>
              <SearchSelect
                label="Nama Leader/SPV"
                options={leaderOptions}
                value={selectedLeaderLabel}
                onChange={(label) => {
                  const match = leaders.find((l) => (department === "ipc" ? `${l.name} (${departmentLabel(l.department)})` : l.name) === label);
                  set("leaderName")(match ? match.name : "");
                }}
                placeholder={leaderOptions.length ? "Pilih Leader/SPV..." : "Belum ada Leader/SPV terdaftar"}
                disabled={leaderOptions.length === 0}
              />
              <p className="rowmodal__leaderHint">Belum ditandatangani — boleh diganti kalau salah pilih Leader/SPV.</p>
            </>
          )}

          <TextAreaField label="Keterangan" value={form.keterangan} onChange={set("keterangan")} />
        </div>
        <div className="rowmodal__footer">
          <Button variant="ghost" onClick={onClose}>Batal</Button>
          <Button disabled={!canSave || saving} onClick={handleSave}>{saving ? "Menyimpan..." : "Simpan Perubahan"}</Button>
        </div>
      </div>
    </div>
  );
}
