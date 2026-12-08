import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { BRAND } from "../config/brand";

const ROWS_PER_PAGE = 25;

const MONTHS_ID = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

function formatDateID(isoString) {
  const d = new Date(isoString);
  return `${d.getDate()} ${MONTHS_ID[d.getMonth()]} ${d.getFullYear()}`;
}

function findApproval(rows) {
  let best = null;
  for (const r of rows) {
    if (!r.approvalDate) continue;
    if (!best || r.approvalDate > best.approvalDate) best = r;
  }
  if (!best) return null;
  return { date: best.approvalDate, signature: best.approvalSignature, name: best.approvedBy };
}

const BLACK = [0, 0, 0];
const BLUE = [44, 95, 224];
const DARK_BLUE = [27, 63, 168];
const TEAL_FILL = [220, 239, 238];

const PEMAKAIAN_COLUMNS = [
  { key: "no", width: 8 },
  { key: "produk", width: 26 },
  { key: "batch", width: 16 },
  { key: "klkp1", width: 13 },
  { key: "visual1", width: 11 },
  { key: "bau", width: 9 },
  { key: "sisa1", width: 15 },
  { key: "tglMulai", width: 14 },
  { key: "jamMulai", width: 11 },
  { key: "tglSelesai", width: 14 },
  { key: "jamSelesai", width: 11 },
  { key: "klkp2", width: 13 },
  { key: "visual2", width: 11 },
  { key: "namaDilakukan", width: 17 },
  { key: "parafDilakukan", width: 15, isParaf: true },
  { key: "namaVerifikasi", width: 17 },
  { key: "parafVerifikasi", width: 15, isParaf: true },
  { key: "keterangan", width: 18 },
];

// Mirrors writeHeaderBlock's "pemakaian" 3-tier header exactly (same
// group titles, same wording) so the PDF and Excel read identically.
const PEMAKAIAN_HEAD = [
  [
    { content: "NO.", rowSpan: 3 },
    { content: "NAMA PRODUK", rowSpan: 3 },
    { content: "NO. BATCH", rowSpan: 3 },
    { content: "PEMERIKSAAN SEBELUM PEMAKAIAN", colSpan: 4 },
    { content: "PEMAKAIAN", colSpan: 4 },
    { content: "PEMERIKSAAN SETELAH PEMAKAIAN", colSpan: 2 },
    { content: "DILAKUKAN OLEH", colSpan: 2 },
    { content: "VERIFIKASI OLEH LEADER / SPV", colSpan: 2 },
    { content: "KETERANGAN", rowSpan: 3 },
  ],
  [
    { content: "KELENGKAPAN PART", rowSpan: 2 },
    { content: "VISUAL", rowSpan: 2 },
    { content: "BAU", rowSpan: 2 },
    { content: "TIDAK ADA SISA PRODUK", rowSpan: 2 },
    { content: "MULAI", colSpan: 2 },
    { content: "SELESAI", colSpan: 2 },
    { content: "KELENGKAPAN PART", rowSpan: 2 },
    { content: "VISUAL", rowSpan: 2 },
    { content: "NAMA", rowSpan: 2 },
    { content: "PARAF", rowSpan: 2 },
    { content: "NAMA", rowSpan: 2 },
    { content: "PARAF", rowSpan: 2 },
  ],
  [
    { content: "TGL" }, { content: "JAM" }, { content: "TGL" }, { content: "JAM" },
  ],
];

const PEMBERSIHAN_COLUMNS = [
  { key: "no", width: 8 },
  { key: "produk", width: 28 },
  { key: "batch", width: 18 },
  { key: "tgl", width: 16 },
  { key: "jamMulai", width: 12 },
  { key: "jamSelesai", width: 12 },
  { key: "namaDilakukan", width: 20 },
  { key: "parafDilakukan", width: 18, isParaf: true },
  { key: "visual", width: 13 },
  { key: "bau", width: 11 },
  { key: "sisa", width: 15 },
  { key: "namaVerifikasi", width: 20 },
  { key: "parafVerifikasi", width: 18, isParaf: true },
  { key: "keterangan", width: 24 },
];

// Mirrors writeHeaderBlock's "pembersihan" 3-tier header exactly.
const PEMBERSIHAN_HEAD = [
  [
    { content: "NO", rowSpan: 3 },
    { content: "NAMA PRODUK", rowSpan: 3 },
    { content: "NO. BATCH", rowSpan: 3 },
    { content: "PEMBERSIHAN", colSpan: 5 },
    { content: "PEMERIKSAAN", colSpan: 3 },
    { content: "VERIFIKASI OLEH LEADER/ SUPERVISOR", colSpan: 2 },
    { content: "KETERANGAN", rowSpan: 3 },
  ],
  [
    { content: "TGL", rowSpan: 2 },
    { content: "JAM", colSpan: 2 },
    { content: "DILAKUKAN OLEH", colSpan: 2 },
    { content: "VISUAL", rowSpan: 2 },
    { content: "BAU", rowSpan: 2 },
    { content: "TIDAK ADA SISA PRODUK", rowSpan: 2 },
    { content: "NAMA", rowSpan: 2 },
    { content: "PARAF", rowSpan: 2 },
  ],
  [
    { content: "MULAI" }, { content: "SELESAI" }, { content: "NAMA" }, { content: "PARAF" },
  ],
];

function pemakaianRowToValues(row, i) {
  return [
    String(i + 1), row.session.productName, row.noBatch,
    row.kelengkapanPartSebelum, row.visualSebelum, row.bau, row.tidakAdaSisaProdukSebelum,
    row.mulaiTgl, row.mulaiJam, row.selesaiTgl, row.selesaiJam,
    row.kelengkapanPartSetelah, row.visualSetelah,
    row.dilakukanNama, "",
    row.leaderName, "",
    row.keterangan || "",
  ];
}

function pembersihanRowToValues(row, i) {
  return [
    String(i + 1), row.session.productName, row.noBatch,
    row.tanggal, row.jamMulai, row.jamSelesai,
    row.dilakukanNama, "",
    row.visual, row.bau, row.tidakAdaSisaProduk,
    row.leaderName, "",
    row.keterangan || "",
  ];
}

function drawGroupHeader(doc, { title, namaAlat, secondLabel, secondValue, pageWidth }) {
  const margin = 10;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.setTextColor(...BLACK);
  doc.text(title, pageWidth / 2, 14, { align: "center" });

  doc.setFontSize(9.5);
  doc.text(BRAND.organizationName, margin, 21);

  doc.setFontSize(9);
  doc.setFont("helvetica", "bold");
  doc.text("NAMA ALAT :", margin, 27);
  doc.setFont("helvetica", "normal");
  doc.text(String(namaAlat || ""), margin + 22, 27);

  doc.setFont("helvetica", "bold");
  doc.text(`${secondLabel} :`, pageWidth / 2, 27);
  doc.setFont("helvetica", "normal");
  doc.text(String(secondValue || ""), pageWidth / 2 + 22, 27);

  return 31; // y position where the table should start
}

function drawGroupFooter(doc, { pageWidth, startY, approval, formCode, tanggalBerlaku, pageNum, totalPages, extraNotes }) {
  const margin = 10;
  let y = startY + 6;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...BLACK);
  doc.text("KETERANGAN :", margin, y);
  y += 4.5;

  doc.setFont("helvetica", "normal");
  doc.text("Pada kolom PEMERIKSAAN isi kolom MS jika memenuhi syarat dan TMS jika tidak memenuhi syarat", margin, y);
  y += 4.5;

  if (extraNotes) {
    for (const note of extraNotes) {
      doc.text(note, margin, y, { maxWidth: pageWidth - margin * 2 });
      y += 4.5;
    }
  }

  y += 4;
  doc.setTextColor(...BLACK);
  doc.text(`${BRAND.city}, `, margin, y);
  const cityWidth = doc.getTextWidth(`${BRAND.city}, `);
  doc.setTextColor(...BLUE);
  doc.setFont("helvetica", approval ? "bold" : "normal");
  doc.text(approval ? formatDateID(approval.date) : "……………………", margin + cityWidth, y);
  doc.setFont("helvetica", "normal");

  const sigY = y + 3;
  if (approval?.signature) {
    try {
      doc.addImage(approval.signature, "PNG", margin, sigY, 26, 11);
    } catch (e) {
      // ignore malformed signature image
    }
  }

  let nameLineY = sigY + 13;
  if (approval) {
    doc.setTextColor(...BLUE);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text(approval.name, margin, nameLineY);
    nameLineY += 4.5;
  }

  doc.setTextColor(...BLACK);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(`(${BRAND.approverTitle})`, margin, nameLineY);

  doc.text(`Halaman ${pageNum} dari ${totalPages}`, pageWidth - margin - 30, nameLineY);

  const codeY = nameLineY + 6;
  doc.setFontSize(7.5);
  doc.setFont("helvetica", "italic");
  doc.setTextColor(...BLACK);
  doc.text(`${formCode} / Tanggal Berlaku : `, margin, codeY);
  const codeWidth = doc.getTextWidth(`${formCode} / Tanggal Berlaku : `);
  doc.setTextColor(...DARK_BLUE);
  doc.setFont("helvetica", "bolditalic");
  doc.text(tanggalBerlaku, margin + codeWidth, codeY);
}

function renderGroupSection(doc, {
  title, namaAlat, secondLabel, secondValue, columns, head, rows, rowToValues,
  formCode, tanggalBerlaku, extraNotes, isFirstSectionOnDoc,
}) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const approval = findApproval(rows);

  const pages = [];
  for (let i = 0; i < rows.length; i += ROWS_PER_PAGE) pages.push(rows.slice(i, i + ROWS_PER_PAGE));
  const totalPages = Math.max(1, pages.length);
  const parafColIndexes = columns.map((c, i) => (c.isParaf ? i : -1)).filter((i) => i >= 0);

  (pages.length ? pages : [[]]).forEach((pageRows, pageIdx) => {
    if (!isFirstSectionOnDoc || pageIdx > 0) doc.addPage("a4", "landscape");

    const tableStartY = drawGroupHeader(doc, { title, namaAlat, secondLabel, secondValue, pageWidth });

    const body = pageRows.map((row, i) => rowToValues(row, pageIdx * ROWS_PER_PAGE + i));

    autoTable(doc, {
      startY: tableStartY,
      margin: { left: 10, right: 10 },
      head,
      body,
      styles: { fontSize: 6.3, cellPadding: 1.3, valign: "middle", halign: "center", lineColor: [68, 68, 68], lineWidth: 0.15 },
      headStyles: { fillColor: TEAL_FILL, textColor: BLACK, fontStyle: "bold", halign: "center", valign: "middle" },
      columnStyles: columns.reduce((acc, c, i) => {
        acc[i] = { cellWidth: c.width, halign: (c.key === "produk" || c.key === "keterangan") ? "left" : "center" };
        return acc;
      }, {}),
      didDrawCell: (data) => {
        if (data.section !== "body") return;
        if (!parafColIndexes.includes(data.column.index)) return;
        const rowObj = pageRows[data.row.index];
        const isFirstParaf = data.column.index === parafColIndexes[0];
        const base64 = isFirstParaf ? rowObj?.dilakukanParaf : rowObj?.leaderSignature;
        if (base64) {
          try {
            const w = Math.min(data.cell.width - 2, 14);
            const h = Math.min(data.cell.height - 2, 6);
            doc.addImage(base64, "PNG", data.cell.x + 1, data.cell.y + (data.cell.height - h) / 2, w, h);
          } catch (e) {
            // ignore malformed images
          }
        }
      },
    });

    const finalY = doc.lastAutoTable.finalY;
    drawGroupFooter(doc, {
      pageWidth, startY: finalY, approval, formCode, tanggalBerlaku,
      pageNum: pageIdx + 1, totalPages, extraNotes,
    });
  });
}

/**
 * Builds one continuous PDF (multiple pages) covering every group —
 * mirrors exportToExcel's sheet-per-group split, except PDF pages flow
 * sequentially in a single document instead of separate Excel tabs.
 */
export function exportToPDF({ formType, groups, department, typeMerkByMachine, ruanganByMachine }) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });

  const validGroups = groups.filter((g) => g.rows && g.rows.length > 0);
  if (validGroups.length === 0) return false;

  validGroups.forEach((g, idx) => {
    if (formType === "pemakaian") {
      renderGroupSection(doc, {
        title: "CATATAN PEMAKAIAN ALAT",
        namaAlat: g.machineName,
        secondLabel: "TYPE / MERK",
        secondValue: (typeMerkByMachine && typeMerkByMachine[g.machineName]) || "",
        columns: PEMAKAIAN_COLUMNS,
        head: PEMAKAIAN_HEAD,
        rows: g.rows,
        rowToValues: pemakaianRowToValues,
        formCode: BRAND.forms.pemakaian.code,
        tanggalBerlaku: BRAND.forms.pemakaian.effectiveDate,
        isFirstSectionOnDoc: idx === 0,
      });
    } else {
      renderGroupSection(doc, {
        title: "CATATAN PEMBERSIHAN ALAT",
        namaAlat: g.machineName,
        secondLabel: "RUANGAN",
        secondValue: (ruanganByMachine && ruanganByMachine[g.machineName]) || "",
        columns: PEMBERSIHAN_COLUMNS,
        head: PEMBERSIHAN_HEAD,
        rows: g.rows,
        rowToValues: pembersihanRowToValues,
        formCode: BRAND.forms.pembersihan.code,
        tanggalBerlaku: BRAND.forms.pembersihan.effectiveDate,
        extraNotes: [
          "- Visual : Tidak berdebu, tidak ada warna selain warna permukaan bahan mesin/ alat, dengan diusap oleh lap GMP, tidak ada warna lain selain warna lap GMP",
          "- Bau : Tidak berbau",
        ],
        isFirstSectionOnDoc: idx === 0,
      });
    }
  });

  const label = formType === "pemakaian" ? "Pemakaian" : "Pembersihan";
  doc.save(`Catatan_${label}_Alat_${department}_${Date.now()}.pdf`);
  return true;
}
