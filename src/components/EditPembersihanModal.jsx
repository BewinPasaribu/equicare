import { useEffect, useState } from "react";
import { validateBatch, categoryLabel, categoryTone } from "../utils/batch";
import { updateRow, syncBatchNumberToCounterpart, checkBatchSyncTargets, getRows } from "../services/dataService";
import { getBlockedHours, getBlockedMinutes, toTwoDigitStrings, findTimeConflict, getUsageEndNote } from "../utils/timeConflict";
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

export default function EditPembersihanModal({ sessionId, row, onClose, onSaved }) {
  const { department } = useApp();
  const { profile } = useAuth();
  const [form, setForm] = useState({ ...row });
  const [saving, setSaving] = useState(false);
  const [leaders, setLeaders] = useState([]);
  const batchInfo = form.noBatch ? validateBatch(form.noBatch) : null;
  const set = (key) => (val) => setForm((f) => ({ ...f, [key]: val }));

  const leaderLocked = !!row.leaderApprovalDate;

  // Catatan Pemakaian untuk No. Batch ini — dipakai agar jam pembersihan
  // tidak bisa diubah menjadi jam saat alat masih dipakai.
  const [pemakaianBatchRows, setPemakaianBatchRows] = useState([]);
  useEffect(() => {
    let dibatalkan = false;
    getRows(sessionId, "pemakaian")
      .then((rows) => {
        if (!dibatalkan) setPemakaianBatchRows(rows.filter((r) => r.noBatch === row.noBatch));
      })
      .catch((e) => console.error("Gagal memuat Catatan Pemakaian untuk cek jam:", e));
    return () => { dibatalkan = true; };
  }, [sessionId, row.noBatch]);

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

  const canSave = batchInfo?.valid && form.tanggal && form.jamMulai && form.dilakukanNama && form.dilakukanParaf;

  const blockedHours = toTwoDigitStrings(getBlockedHours(pemakaianBatchRows, form.tanggal));
  const blockedMinutesMulai = toTwoDigitStrings(getBlockedMinutes(pemakaianBatchRows, form.tanggal, form.jamMulai));
  const blockedMinutesSelesai = toTwoDigitStrings(getBlockedMinutes(pemakaianBatchRows, form.tanggal, form.jamSelesai));
  const blockedNote = (blockedHours.size > 0 || blockedMinutesMulai.size > 0)
    ? getUsageEndNote(pemakaianBatchRows, row.noBatch)
    : "";

  async function handleSave() {
    if (!canSave) return;

    // Pengaman terakhir, sama seperti pada form Pembersihan.
    const bentrok = findTimeConflict({
      pemakaianRows: pemakaianBatchRows,
      tanggal: form.tanggal,
      jamMulai: form.jamMulai,
      jamSelesai: form.jamSelesai,
      noBatch: row.noBatch,
    });
    if (bentrok) {
      alert(bentrok);
      return;
    }

    // Mirrors EditPemakaianModal — see the note there. A batch number is
    // the link between the two halves of one process, so renaming one
    // side has to carry over to the other.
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
        cek = await checkBatchSyncTargets(sessionId, "pembersihan", row.noBatch, metaCek);
      } catch (err) {
        console.error(err);
        alert("Gagal memeriksa Catatan Pemakaian pasangannya. Coba lagi.");
        return;
      }

      const peringatan = [];
      if (cek.milikOperatorLain.length > 0) {
        const nama = cek.namaOperatorLain.join(", ") || "operator lain";
        peringatan.push(
          `\u26A0 ${cek.milikOperatorLain.length} Catatan Pemakaian dengan No. Batch ` +
          `"${row.noBatch}" diisi oleh ${nama}, sehingga TIDAK bisa Anda ubah.`
        );
      }
      if (cek.terkunci.length > 0) {
        peringatan.push(
          `\u26A0 ${cek.terkunci.length} Catatan Pemakaian sudah ditandatangani Leader, ` +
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
          `${cek.bisaDiubah.length} Catatan Pemakaian dengan No. Batch "${row.noBatch}" ` +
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
      await updateRow(sessionId, "pembersihan", row.id, {
        noBatch: newBatch,
        batchCategory: batchInfo.category,
        monthCode: batchInfo.monthCode,
        tanggal: form.tanggal,
        jamMulai: form.jamMulai,
        jamSelesai: form.jamSelesai,
        dilakukanNama: row.dilakukanNama,
        dilakukanParaf: form.dilakukanParaf,
        visual: form.visual,
        bau: form.bau,
        tidakAdaSisaProduk: form.tidakAdaSisaProduk,
        leaderName: form.leaderName,
        keterangan: form.keterangan,
      }, meta);

      if (batchChanged) {
        await syncBatchNumberToCounterpart(sessionId, "pembersihan", row.noBatch, newBatch, meta);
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
          <h3>Edit Baris Pembersihan</h3>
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

          <div className="rowmodal__sectiontitle">Pembersihan</div>
          <div className="rowmodal__grid3">
            <DateField label="Tanggal" value={form.tanggal} onChange={set("tanggal")} />
            <TimeField label="Jam Mulai" value={form.jamMulai} onChange={set("jamMulai")}
              disabledHours={blockedHours} disabledMinutes={blockedMinutesMulai} disabledNote={blockedNote} />
            <TimeField label="Jam Selesai" value={form.jamSelesai} onChange={set("jamSelesai")}
              disabledHours={blockedHours} disabledMinutes={blockedMinutesSelesai} />
          </div>
          <div className="rowmodal__grid2">
            <TextField label="Dilakukan Oleh — Nama" value={form.dilakukanNama} onChange={() => {}} />
            <SignaturePad label="Dilakukan Oleh — Paraf" value={form.dilakukanParaf} onChange={set("dilakukanParaf")} />
          </div>

          <div className="rowmodal__sectiontitle">Pemeriksaan</div>
          <div className="rowmodal__grid3 formgrid--divided">
            <MsTmsField label="Visual" value={form.visual} onChange={set("visual")} />
            <MsTmsField label="Bau" value={form.bau} onChange={set("bau")} />
            <MsTmsField label="Tidak Ada Sisa Produk" value={form.tidakAdaSisaProduk} onChange={set("tidakAdaSisaProduk")} />
          </div>

          <div className="rowmodal__sectiontitle">Verifikasi Leader/Supervisor</div>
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
