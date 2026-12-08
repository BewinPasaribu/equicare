import { categoryLabel, categoryTone } from "../utils/batch";
import { Badge, Button } from "./UI";
import "./RowEditModal.css";
import "./ApprovalDetailModal.css";

function DetailItem({ label, value }) {
  return (
    <div className="detailitem">
      <div className="detailitem__label">{label}</div>
      <div className="detailitem__value">{value || <span className="detailitem__empty">—</span>}</div>
    </div>
  );
}

function SignaturePreview({ label, src }) {
  return (
    <div className="detailitem">
      <div className="detailitem__label">{label}</div>
      {src ? (
        <img src={src} alt={label} className="detailitem__sig" />
      ) : (
        <div className="detailitem__empty">Belum ada tanda tangan</div>
      )}
    </div>
  );
}

export default function ApprovalDetailModal({ row, onClose, onReject, rejecting }) {
  const isPemakaian = row.kind === "pemakaian";

  return (
    <div className="rowmodal__overlay" onClick={onClose}>
      <div className="rowmodal" onClick={(e) => e.stopPropagation()}>
        <div className="rowmodal__header">
          <h3>Detail {isPemakaian ? "Catatan Pemakaian Alat" : "Catatan Pembersihan Alat"}</h3>
          <button className="rowmodal__close" onClick={onClose}>✕</button>
        </div>
        <div className="rowmodal__body">
          <div className="detailhead">
            <Badge tone={isPemakaian ? "teal" : "amber"}>{isPemakaian ? "Pemakaian" : "Pembersihan"}</Badge>
            <Badge tone={categoryTone(row.batchCategory)}>{categoryLabel(row.batchCategory)}</Badge>
            {row.approvalDate && <Badge tone="info">✓ Sudah disetujui</Badge>}
          </div>

          <div className="rowmodal__sectiontitle">Identitas</div>
          <div className="rowmodal__grid2">
            <DetailItem label="Nama Alat" value={row.session?.machineName} />
            <DetailItem label="Nama Produk" value={row.session?.productName} />
          </div>
          <div className="rowmodal__grid2">
            <DetailItem label="No. Batch" value={row.noBatch} />
            <DetailItem label="Kode Bulan" value={row.monthCode} />
          </div>

          {isPemakaian ? (
            <>
              <div className="rowmodal__sectiontitle">Pemeriksaan Sebelum Pemakaian</div>
              <div className="rowmodal__grid4">
                <DetailItem label="Kelengkapan Part" value={row.kelengkapanPartSebelum} />
                <DetailItem label="Visual" value={row.visualSebelum} />
                <DetailItem label="Bau" value={row.bau} />
                <DetailItem label="Tidak Ada Sisa Produk" value={row.tidakAdaSisaProdukSebelum} />
              </div>

              <div className="rowmodal__sectiontitle">Pemakaian</div>
              <div className="rowmodal__grid4">
                <DetailItem label="Tgl Mulai" value={row.mulaiTgl} />
                <DetailItem label="Jam Mulai" value={row.mulaiJam} />
                <DetailItem label="Tgl Selesai" value={row.selesaiTgl} />
                <DetailItem label="Jam Selesai" value={row.selesaiJam} />
              </div>

              <div className="rowmodal__sectiontitle">Pemeriksaan Setelah Pemakaian</div>
              <div className="rowmodal__grid2">
                <DetailItem label="Kelengkapan Part" value={row.kelengkapanPartSetelah} />
                <DetailItem label="Visual" value={row.visualSetelah} />
              </div>

              <div className="rowmodal__sectiontitle">Dilakukan &amp; Verifikasi</div>
              <div className="rowmodal__grid2">
                <DetailItem label="Dilakukan Oleh — Nama" value={row.dilakukanNama} />
                <SignaturePreview label="Dilakukan Oleh — Paraf" src={row.dilakukanParaf} />
              </div>
              <div className="rowmodal__grid2">
                <DetailItem label="Verifikasi Leader/SPV — Nama" value={row.leaderName} />
                <SignaturePreview label="Verifikasi — Paraf" src={row.leaderSignature} />
              </div>
            </>
          ) : (
            <>
              <div className="rowmodal__sectiontitle">Pembersihan</div>
              <div className="rowmodal__grid3">
                <DetailItem label="Tanggal" value={row.tanggal} />
                <DetailItem label="Jam Mulai" value={row.jamMulai} />
                <DetailItem label="Jam Selesai" value={row.jamSelesai} />
              </div>
              <div className="rowmodal__grid2">
                <DetailItem label="Dilakukan Oleh — Nama" value={row.dilakukanNama} />
                <SignaturePreview label="Dilakukan Oleh — Paraf" src={row.dilakukanParaf} />
              </div>

              <div className="rowmodal__sectiontitle">Pemeriksaan</div>
              <div className="rowmodal__grid3">
                <DetailItem label="Visual" value={row.visual} />
                <DetailItem label="Bau" value={row.bau} />
                <DetailItem label="Tidak Ada Sisa Produk" value={row.tidakAdaSisaProduk} />
              </div>

              <div className="rowmodal__sectiontitle">Verifikasi Leader/Supervisor</div>
              <div className="rowmodal__grid2">
                <DetailItem label="Nama" value={row.leaderName} />
                <SignaturePreview label="Paraf" src={row.leaderSignature} />
              </div>
            </>
          )}

          <div className="rowmodal__sectiontitle">Keterangan</div>
          <DetailItem label="Keterangan" value={row.keterangan} />

          {row.approvalDate && (
            <>
              <div className="rowmodal__sectiontitle">Persetujuan Production Dept. Head</div>
              <div className="rowmodal__grid2">
                <DetailItem label="Disetujui Oleh" value={row.approvedBy} />
                <DetailItem label="Tanggal &amp; Waktu" value={new Date(row.approvalDate).toLocaleString("id-ID")} />
              </div>
              <SignaturePreview label="Tanda Tangan Persetujuan" src={row.approvalSignature} />
            </>
          )}
        </div>
        <div className="rowmodal__footer">
          <button className="btn btn--ghost" onClick={onClose}>Tutup</button>
          {onReject && (
            <Button variant="danger" disabled={rejecting} onClick={onReject}>
              {rejecting ? "Memproses..." : "↩ Batalkan & Kembalikan ke Operator"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
