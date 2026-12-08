import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { DEPARTMENTS, departmentLabel } from "../data/constants";
import { getRowsForMonth, approveRowsBatch, rejectBatch } from "../services/dataService";
import { useAuth } from "../AuthContext";
import { TextField } from "../components/Fields";
import SignaturePad from "../components/SignaturePad";
import ApprovalDetailModal from "../components/ApprovalDetailModal";
import { PageHeader, Card, Button, Badge, Spinner, EmptyState } from "../components/UI";
import "./Approval.css";

const MONTH_OPTIONS = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

// Persetujuan is only ever done at Pharma Non Pharma or Kosmetik level —
// IPC has no Dept. Head of its own. Batches physically done on IPC
// machines route into whichever department the assigned Leader belongs
// to (handled server-side in getRowsForMonth), so they surface here
// automatically without IPC ever needing to be a selectable option.
const APPROVAL_DEPARTMENTS = DEPARTMENTS.filter((d) => d.key !== "ipc");

function formatArchivedDate(ts) {
  if (!ts) return null;
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
}

export default function Approval() {
  const [searchParams] = useSearchParams();
  const { profile, ready } = useAuth();
  const navigate = useNavigate();

  const now = new Date();
  const [department, setDepartment] = useState(searchParams.get("dept") || "pharma");
  const [year, setYear] = useState(Number(searchParams.get("year")) || now.getFullYear());
  const [month, setMonth] = useState(Number(searchParams.get("month")) || now.getMonth() + 1);

  const [allRows, setAllRows] = useState(null);
  const [signature, setSignature] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [detailRow, setDetailRow] = useState(null);
  const [showApproved, setShowApproved] = useState(false);
  const [rejecting, setRejecting] = useState(null);

  // Production Dept. Head must be logged in — this is what makes the
  // approval signature a real, verified identity instead of free text
  // anyone could type in.
  useEffect(() => {
    if (!ready) return;
    if (!profile || profile.role !== "depthead") {
      navigate(`/login?role=depthead&redirect=${encodeURIComponent("/persetujuan")}`);
      return;
    }
    // A Dept. Head scoped to one specific department can only approve
    // that department — force it and don't let them switch.
    if (profile.department) {
      setDepartment(profile.department);
    }
  }, [ready, profile, navigate]);

  useEffect(() => {
    if (!ready || !profile) return;
    load();
    // eslint-disable-next-line
  }, [department, year, month, ready, profile]);

  async function load() {
    setAllRows(null);
    setDone(false);
    const data = await getRowsForMonth({ department, year, month });
    setAllRows(data);
  }

  const rows = allRows ? allRows.filter((r) => r.archived) : [];
  const pending = rows.filter((r) => !r.approvalDate);
  const alreadyApproved = rows.filter((r) => r.approvalDate);
  const canApprove = signature && pending.length > 0;

  async function handleApprove() {
    if (!canApprove) return;
    setSubmitting(true);
    try {
      await approveRowsBatch(pending, { approverName: profile.name, signature, performedByRole: profile.role });
      setDone(true);
      await load();
      setSignature("");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReject(row) {
    const batchKey = `${row.session.id}__${row.noBatch}`;
    const reason = prompt(`Kembalikan Catatan Pemakaian & Pembersihan (Batch ${row.noBatch}) ke Operator & Leader untuk diperbaiki ulang?\n\nWajib isi alasan (untuk jejak audit):`);
    if (reason === null) return; // person cancelled the prompt
    if (!reason.trim()) {
      alert("Alasan pembatalan wajib diisi.");
      return;
    }
    setRejecting(batchKey);
    try {
      await rejectBatch(row.session.id, row.noBatch, {
        reason: reason.trim(),
        performedByName: profile.name,
        performedByUid: profile.uid,
        performedByRole: profile.role,
      });
      setDetailRow(null);
      await load();
    } finally {
      setRejecting(null);
    }
  }

  function renderApprovalRows(list, variant) {
    const sorted = [...list].sort((a, b) => {
      const ka = `${a.session.productName}__${a.noBatch}`;
      const kb = `${b.session.productName}__${b.noBatch}`;
      return ka.localeCompare(kb);
    });
    let prevKey = null;
    return sorted.map((r, i) => {
      const groupKey = `${r.session.productName}__${r.noBatch}`;
      const isNewGroup = groupKey !== prevKey;
      prevKey = groupKey;
      const batchKey = `${r.session.id}__${r.noBatch}`;
      const selesaiTanggal = formatArchivedDate(r.archivedAt);
      return (
        <div key={`${r.kind}-${r.id}`}>
          {isNewGroup && i > 0 && <div className="approval__divider" />}
          <Card className={`approval__row approval__row--${variant}`}>
            <Badge tone={r.kind === "pemakaian" ? "teal" : "amber"}>{r.kind === "pemakaian" ? "Pemakaian" : "Pembersihan"}</Badge>
            <div className="approval__rowMain">
              <div className="approval__rowTitle">{r.session.productName} · {r.session.machineName}</div>
              <div className="approval__rowMeta">
                No. Batch {r.noBatch}
                {r.session.department === "ipc" && <> · <Badge tone="info">dari IPC</Badge></>}
                {selesaiTanggal && <> · Diselesaikan <strong>{selesaiTanggal}</strong></>}
                {" "}· oleh {r.dilakukanNama}
              </div>
            </div>
            <Button variant="subtle" onClick={() => setDetailRow(r)}>👁 Lihat Detail</Button>
            {variant === "pending" && (
              <Button variant="danger" disabled={rejecting === batchKey} onClick={() => handleReject(r)}>
                {rejecting === batchKey ? "Memproses..." : "↩ Batalkan"}
              </Button>
            )}
            {variant === "pending" ? (
              <Badge tone="neutral">Menunggu</Badge>
            ) : (
              <Badge tone="success">✓ Disetujui {new Date(r.approvalDate).toLocaleDateString("id-ID")}</Badge>
            )}
          </Card>
        </div>
      );
    });
  }

  if (!ready || !profile) return <Spinner />;

  return (
    <div>
      <PageHeader
        eyebrow="Approval Bulanan"
        title={`Persetujuan Production Dept. Head — ${profile.name}`}
        description="Hanya batch yang sudah ditandatangani Leader/SPV yang muncul di sini untuk persetujuan akhir."
      />

      <Card className="approval__filterCard">
        <div className="approval__filterGrid">
          <div className="field">
            <label className="field__label">Departemen</label>
            {profile.department ? (
              <div className="approval__chiprow">
                <span className="approval__chip approval__chip--active">{departmentLabel(profile.department)}</span>
              </div>
            ) : (
              <div className="approval__chiprow">
                {APPROVAL_DEPARTMENTS.map((d) => (
                  <button key={d.key} className={`approval__chip ${department === d.key ? "approval__chip--active" : ""}`} onClick={() => setDepartment(d.key)}>
                    {d.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="field">
            <label className="field__label">Bulan</label>
            <select className="field__input" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
              {MONTH_OPTIONS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
          </div>
          <div className="field">
            <label className="field__label">Tahun</label>
            <input className="field__input" type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} />
          </div>
        </div>
      </Card>

      {allRows === null && <Spinner />}

      {allRows && allRows.length === 0 && (
        <EmptyState icon="📭" title="Belum ada data" description="Tidak ada Catatan Pemakaian/Pembersihan pada periode ini." />
      )}

      {allRows && allRows.length > 0 && rows.length === 0 && (
        <EmptyState
          icon="⏳"
          title="Belum ada batch yang siap ditandatangani"
          description="Belum ada batch yang selesai ditandatangani Leader/SPV bulan ini."
        />
      )}

      {rows.length > 0 && (
        <>
          <div className="approval__summary">
            <Badge tone={pending.length > 0 ? "warn" : "success"}>
              {pending.length > 0 ? `${pending.length} baris menunggu persetujuan` : "🎉 Semua baris sudah disetujui"}
            </Badge>
          </div>

          {pending.length > 0 ? (
            <div className="approval__rowlist">{renderApprovalRows(pending, "pending")}</div>
          ) : (
            <EmptyState icon="✅" title="Tidak ada yang perlu ditandatangani" description="Semua batch yang sudah selesai bulan ini sudah disetujui Production Dept. Head." />
          )}

          {alreadyApproved.length > 0 && (
            <div className="approval__approvedSection">
              <button className="approval__toggle" onClick={() => setShowApproved((v) => !v)}>
                {showApproved ? "▲ Sembunyikan" : "▼ Lihat"} {alreadyApproved.length} baris yang sudah disetujui sebelumnya
              </button>
              {showApproved && (
                <div className="approval__rowlist approval__rowlist--muted">{renderApprovalRows(alreadyApproved, "approved")}</div>
              )}
            </div>
          )}

          {pending.length > 0 && (
            <Card className="approval__signCard">
              <h2 className="approval__signTitle">Tanda Tangan Persetujuan ({departmentLabel(department)} — {MONTH_OPTIONS[month - 1]} {year})</h2>
              <p className="approval__signDesc">
                Menyetujui <strong>{pending.length}</strong> baris yang belum disetujui. Tanggal &amp; waktu akan otomatis tercatat saat Anda menyimpan tanda tangan.
              </p>
              <div className="approval__signGrid">
                <TextField label="Nama Production Dept. Head" value={profile.name} onChange={() => {}} />
                <SignaturePad label="Tanda Tangan Persetujuan" value={signature} onChange={setSignature} penColor="#2C5FE0" />
              </div>
              <Button disabled={!canApprove || submitting} onClick={handleApprove}>
                {submitting ? "Menyimpan..." : `✓ Setujui Semua (${pending.length} baris)`}
              </Button>
              {done && <div className="approval__done">✅ Berhasil disetujui, tercatat {new Date().toLocaleString("id-ID")}</div>}
            </Card>
          )}
        </>
      )}

      {detailRow && (
        <ApprovalDetailModal
          row={detailRow}
          onClose={() => setDetailRow(null)}
          onReject={detailRow.approvalDate ? null : () => handleReject(detailRow)}
          rejecting={rejecting === `${detailRow.session.id}__${detailRow.noBatch}`}
        />
      )}
    </div>
  );
}
