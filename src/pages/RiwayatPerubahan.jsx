import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";
import { getAuditLog } from "../services/dataService";
import { PageHeader, Card, Badge, Spinner, EmptyState } from "../components/UI";
import "./RiwayatPerubahan.css";

const ACTION_META = {
  create: { label: "Dibuat", icon: "🆕", tone: "success" },
  update: { label: "Diubah", icon: "✏️", tone: "info" },
  sign: { label: "Diverifikasi Leader", icon: "🖊️", tone: "teal" },
  approve: { label: "Disetujui Dept. Head", icon: "✅", tone: "success" },
  cancel: { label: "Dibatalkan", icon: "🚫", tone: "danger" },
};

const FIELD_LABEL = {
  noBatch: "No. Batch", batchCategory: "Kategori", mulaiTgl: "Tgl Mulai", mulaiJam: "Jam Mulai",
  selesaiTgl: "Tgl Selesai", selesaiJam: "Jam Selesai", tanggal: "Tanggal", jamMulai: "Jam Mulai",
  jamSelesai: "Jam Selesai", kelengkapanPartSebelum: "Kelengkapan Part (Sblm)", visualSebelum: "Visual (Sblm)",
  bau: "Bau", tidakAdaSisaProdukSebelum: "Sisa Produk (Sblm)", kelengkapanPartSetelah: "Kelengkapan Part (Stlh)",
  visualSetelah: "Visual (Stlh)", visual: "Visual", tidakAdaSisaProduk: "Sisa Produk",
  leaderName: "Leader/SPV", keterangan: "Keterangan", dilakukanParaf: "Paraf",
};

function formatTimestamp(ts) {
  if (!ts) return "-";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleString("id-ID", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function diffFields(before, after) {
  if (!before || !after) return [];
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const skip = new Set(["updatedAt", "createdAt", "dilakukanUid", "leaderDepartment", "batchCategory", "monthCode"]);
  const changed = [];
  for (const k of keys) {
    if (skip.has(k)) continue;
    if (k.toLowerCase().includes("paraf") || k.toLowerCase().includes("signature")) {
      if (before[k] !== after[k]) changed.push({ field: k, from: before[k] ? "(ada tanda tangan)" : "(kosong)", to: after[k] ? "(ada tanda tangan)" : "(kosong)" });
      continue;
    }
    if (before[k] !== after[k]) {
      changed.push({ field: k, from: before[k] ?? "(kosong)", to: after[k] ?? "(kosong)" });
    }
  }
  return changed;
}

export default function RiwayatPerubahan() {
  const { profile, ready } = useAuth();
  const navigate = useNavigate();
  const [logs, setLogs] = useState(null);
  const [filterAction, setFilterAction] = useState("all");
  const [expanded, setExpanded] = useState(null);

  useEffect(() => {
    if (!ready) return;
    if (!profile || (profile.role !== "admin" && profile.role !== "depthead")) {
      navigate(`/login?redirect=${encodeURIComponent("/riwayat-perubahan")}`);
      return;
    }
    load();
    // eslint-disable-next-line
  }, [ready, profile]);

  async function load() {
    setLogs(null);
    setLogs(await getAuditLog());
  }

  if (!ready || !profile) return <Spinner />;

  // Batch kategori NC / Spasi / Koma dianggap proses anomali dan sengaja
  // tidak ditampilkan di Riwayat Perubahan — hanya batch Normal yang
  // relevan di sini.
  const normalOnly = (logs || []).filter((l) => {
    const category = l.after?.batchCategory || l.before?.batchCategory;
    return !category || category === "normal";
  });
  const filtered = normalOnly.filter((l) => filterAction === "all" || l.action === filterAction);

  return (
    <div>
      <PageHeader
        eyebrow="Audit Trail"
        title="Riwayat Perubahan"
        description="Jejak setiap catatan yang dibuat, diubah, atau dibatalkan — untuk kebutuhan telusur & audit (ALCOA+)."
      />

      <Card className="riwayatp__filterCard">
        <div className="riwayatp__chiprow">
          <button className={`riwayatp__chip ${filterAction === "all" ? "riwayatp__chip--active" : ""}`} onClick={() => setFilterAction("all")}>Semua</button>
          {Object.entries(ACTION_META).map(([key, meta]) => (
            <button key={key} className={`riwayatp__chip ${filterAction === key ? "riwayatp__chip--active" : ""}`} onClick={() => setFilterAction(key)}>
              {meta.icon} {meta.label}
            </button>
          ))}
        </div>
      </Card>

      {logs === null && <Spinner />}
      {logs && filtered.length === 0 && <EmptyState icon="📭" title="Belum ada riwayat" description="Belum ada aktivitas tercatat untuk filter ini." />}

      {logs && filtered.length > 0 && (
        <div className="riwayatp__list">
          {filtered.map((l) => {
            const meta = ACTION_META[l.action] || { label: l.action, icon: "•", tone: "neutral" };
            const isMachine = l.kind === "machine";
            const isUser = l.kind === "user";
            const isProduct = l.kind === "product";
            const noBatch = l.after?.noBatch || l.before?.noBatch || "-";
            const machineName = l.after?.name || l.before?.name || "-";
            const kindLabel = l.kind === "pemakaian" ? "Pemakaian" : l.kind === "pembersihan" ? "Pembersihan" : isMachine ? "Mesin" : isUser ? "Akun Pengguna" : isProduct ? "Produk" : l.kind || "-";
            const changed = l.action === "update" ? diffFields(l.before, l.after) : [];
            const isOpen = expanded === l.id;
            return (
              <Card key={l.id} className="riwayatp__row">
                <div className="riwayatp__rowHeader" onClick={() => setExpanded(isOpen ? null : l.id)}>
                  <Badge tone={meta.tone}>{meta.icon} {meta.label}</Badge>
                  <div className="riwayatp__rowMain">
                    <div className="riwayatp__rowTitle">{kindLabel} · {isMachine || isUser || isProduct ? machineName : `No. Batch ${noBatch}`}</div>
                    <div className="riwayatp__rowMeta">{formatTimestamp(l.timestamp)} · oleh {l.performedByName || "Tidak diketahui"}{l.performedByRole ? ` (${l.performedByRole})` : ""}</div>
                  </div>
                  <span className="riwayatp__expandIcon">{isOpen ? "▲" : "▼"}</span>
                </div>

                {isOpen && (
                  <div className="riwayatp__detail">
                    {l.reason && (
                      <div className="riwayatp__reason"><strong>Alasan:</strong> {l.reason}</div>
                    )}
                    {l.action === "create" && (
                      <div className="riwayatp__note">Baris baru dibuat oleh {l.performedByName || "operator"}.</div>
                    )}
                    {l.action === "sign" && (
                      <div className="riwayatp__note">
                        Diverifikasi &amp; ditandatangani secara digital oleh Leader/SPV <strong>{l.performedByName || "-"}</strong>.
                      </div>
                    )}
                    {l.action === "approve" && (
                      <div className="riwayatp__note">
                        Disetujui secara final oleh Production Dept. Head <strong>{l.performedByName || "-"}</strong> — catatan siap di-export sebagai laporan resmi.
                      </div>
                    )}
                    {l.action === "update" && (
                      changed.length > 0 ? (
                        <table className="riwayatp__diffTable">
                          <thead><tr><th>Kolom</th><th>Sebelum</th><th>Sesudah</th></tr></thead>
                          <tbody>
                            {changed.map((c) => (
                              <tr key={c.field}>
                                <td>{FIELD_LABEL[c.field] || c.field}</td>
                                <td className="riwayatp__diffFrom">{String(c.from)}</td>
                                <td className="riwayatp__diffTo">{String(c.to)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : (
                        <div className="riwayatp__note">Tidak ada perubahan nilai yang terdeteksi.</div>
                      )
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
