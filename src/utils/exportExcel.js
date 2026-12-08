import ExcelJS from "exceljs";
import { saveAs } from "file-saver";
import { BRAND } from "../config/brand";

const THIN = { style: "thin", color: { argb: "FF444444" } };
const BORDER_ALL = { top: THIN, left: THIN, bottom: THIN, right: THIN };
const HEADER_FILL = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDCEFE9" } };

const BLACK = { argb: "FF000000" };
const BLUE = { argb: "FF2C5FE0" };
const DARK_BLUE = { argb: "FF1B3FA8" };

const ROWS_PER_PAGE = 25;

const MONTHS_ID = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

function formatDateID(isoString) {
  const d = new Date(isoString);
  return `${d.getDate()} ${MONTHS_ID[d.getMonth()]} ${d.getFullYear()}`;
}

/**
 * Finds the most recent Production Dept. Head approval among a set of
 * exported rows (rows are stamped in bulk via the "Persetujuan" page,
 * so within one export they should normally share the same approval).
 */
function findApproval(rows) {
  let best = null;
  for (const r of rows) {
    if (!r.approvalDate) continue;
    if (!best || r.approvalDate > best.approvalDate) best = r;
  }
  if (!best) return null;
  return { date: best.approvalDate, signature: best.approvalSignature, name: best.approvedBy };
}

/**
 * Builds a collision-safe Excel sheet name (max 31 chars). Always keeps
 * the "(Normal)"/"(NC)" suffix intact — truncates the machine name
 * portion instead — and disambiguates with a counter if two different
 * machine names still collide after truncation.
 */
function makeSheetName(machineName, suffix, usedNames) {
  const cleanBase = machineName.replace(/[\\/*?:[\]]/g, " ").trim();
  let counter = 1;
  while (true) {
    const suffixText = counter === 1 ? ` (${suffix})` : ` (${suffix} ${counter})`;
    const maxBaseLen = Math.max(1, 31 - suffixText.length);
    const name = `${cleanBase.slice(0, maxBaseLen).trim()}${suffixText}`;
    if (!usedNames.has(name)) {
      usedNames.add(name);
      return name;
    }
    counter += 1;
  }
}

function styleTitle(ws, rowIdx, lastCol, text, size = 14) {
  ws.mergeCells(rowIdx, 1, rowIdx, lastCol);
  const cell = ws.getCell(rowIdx, 1);
  cell.value = text;
  cell.font = { bold: true, size };
  cell.alignment = { horizontal: "center", vertical: "middle" };
}

function labelValueRow(ws, rowIdx, pairs, lastCol) {
  let col = 1;
  for (const p of pairs) {
    const span = p.span || Math.floor(lastCol / pairs.length);
    ws.mergeCells(rowIdx, col, rowIdx, col + span - 1);
    const cell = ws.getCell(rowIdx, col);
    cell.value = { richText: [
      { text: `${p.label} `, font: { bold: true, size: 10 } },
      { text: p.value || "", font: { size: 10 } },
    ]};
    cell.alignment = { horizontal: "left", vertical: "middle" };
    col += span;
  }
}

function headerCell(ws, r1, c1, r2, c2, text) {
  if (r1 !== r2 || c1 !== c2) ws.mergeCells(r1, c1, r2, c2);
  const cell = ws.getCell(r1, c1);
  cell.value = text;
  cell.font = { bold: true, size: 9.5 };
  cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  cell.fill = HEADER_FILL;
}

function borderRange(ws, r1, c1, r2, c2) {
  for (let r = r1; r <= r2; r++) {
    for (let c = c1; c <= c2; c++) ws.getCell(r, c).border = BORDER_ALL;
  }
}

function embedSignature(workbook, ws, base64, rowIdx, colIdx) {
  if (!base64) return;
  try {
    const imageId = workbook.addImage({ base64, extension: "png" });
    ws.addImage(imageId, {
      tl: { col: colIdx - 1 + 0.1, row: rowIdx - 1 + 0.1 },
      ext: { width: 70, height: 28 },
    });
  } catch (e) {
    // ignore malformed images so export never fails just because of a signature
  }
}

function embedApprovalSignature(workbook, ws, base64, rowIdx, colIdx) {
  if (!base64) return;
  try {
    const imageId = workbook.addImage({ base64, extension: "png" });
    ws.addImage(imageId, {
      // Sits in the single blank row directly above the printed name —
      // sized to fit within one default-height row so it never dips
      // down and overlaps the name text below it.
      tl: { col: colIdx - 1 + 0.1, row: rowIdx - 2 + 0.08 },
      ext: { width: 78, height: 20 },
    });
  } catch (e) {
    // ignore malformed images
  }
}

// ===================================================================
// Shared header block — title / company / nama alat / 3-tier table header.
// Returns the row index where data rows should begin.
// ===================================================================
function writeHeaderBlock(ws, startRow, { title, namaAlat, secondLabel, secondValue, lastCol, kind }) {
  styleTitle(ws, startRow, lastCol, title, 15);
  labelValueRow(ws, startRow + 1, [{ label: BRAND.organizationName, value: "", span: lastCol }], lastCol);
  ws.getCell(startRow + 1, 1).font = { bold: true, size: 10 };
  labelValueRow(ws, startRow + 2, [
    { label: "NAMA ALAT :", value: namaAlat, span: Math.round(lastCol / 2) },
    { label: `${secondLabel} :`, value: secondValue || "", span: lastCol - Math.round(lastCol / 2) },
  ], lastCol);

  const h0 = startRow + 3, h1 = startRow + 4, h2 = startRow + 5;

  if (kind === "pemakaian") {
    headerCell(ws, h0, 1, h2, 1, "NO.");
    headerCell(ws, h0, 2, h2, 2, "NAMA PRODUK");
    headerCell(ws, h0, 3, h2, 3, "NO. BATCH");
    headerCell(ws, h0, 18, h2, 18, "KETERANGAN");

    headerCell(ws, h0, 4, h0, 7, "PEMERIKSAAN SEBELUM PEMAKAIAN");
    headerCell(ws, h1, 4, h2, 4, "KELENGKAPAN PART");
    headerCell(ws, h1, 5, h2, 5, "VISUAL");
    headerCell(ws, h1, 6, h2, 6, "BAU");
    headerCell(ws, h1, 7, h2, 7, "TIDAK ADA SISA PRODUK");

    headerCell(ws, h0, 8, h0, 11, "PEMAKAIAN");
    headerCell(ws, h1, 8, h1, 9, "MULAI");
    headerCell(ws, h1, 10, h1, 11, "SELESAI");
    headerCell(ws, h2, 8, h2, 8, "TGL");
    headerCell(ws, h2, 9, h2, 9, "JAM");
    headerCell(ws, h2, 10, h2, 10, "TGL");
    headerCell(ws, h2, 11, h2, 11, "JAM");

    headerCell(ws, h0, 12, h0, 13, "PEMERIKSAAN SETELAH PEMAKAIAN");
    headerCell(ws, h1, 12, h2, 12, "KELENGKAPAN PART");
    headerCell(ws, h1, 13, h2, 13, "VISUAL");

    headerCell(ws, h0, 14, h0, 15, "DILAKUKAN OLEH");
    headerCell(ws, h1, 14, h2, 14, "NAMA");
    headerCell(ws, h1, 15, h2, 15, "PARAF");

    headerCell(ws, h0, 16, h0, 17, "VERIFIKASI OLEH LEADER / SPV");
    headerCell(ws, h1, 16, h2, 16, "NAMA");
    headerCell(ws, h1, 17, h2, 17, "PARAF");
  } else {
    headerCell(ws, h0, 1, h2, 1, "NO");
    headerCell(ws, h0, 2, h2, 2, "NAMA PRODUK");
    headerCell(ws, h0, 3, h2, 3, "NO. BATCH");
    headerCell(ws, h0, 14, h2, 14, "KETERANGAN");

    headerCell(ws, h0, 4, h0, 8, "PEMBERSIHAN");
    headerCell(ws, h1, 4, h2, 4, "TGL");
    headerCell(ws, h1, 5, h1, 6, "JAM");
    headerCell(ws, h2, 5, h2, 5, "MULAI");
    headerCell(ws, h2, 6, h2, 6, "SELESAI");
    headerCell(ws, h1, 7, h1, 8, "DILAKUKAN OLEH");
    headerCell(ws, h2, 7, h2, 7, "NAMA");
    headerCell(ws, h2, 8, h2, 8, "PARAF");

    headerCell(ws, h0, 9, h0, 11, "PEMERIKSAAN");
    headerCell(ws, h1, 9, h2, 9, "VISUAL");
    headerCell(ws, h1, 10, h2, 10, "BAU");
    headerCell(ws, h1, 11, h2, 11, "TIDAK ADA SISA PRODUK");

    headerCell(ws, h0, 12, h0, 13, "VERIFIKASI OLEH LEADER/ SUPERVISOR");
    headerCell(ws, h1, 12, h2, 12, "NAMA");
    headerCell(ws, h1, 13, h2, 13, "PARAF");
  }

  borderRange(ws, h0, 1, h2, lastCol);
  return h2 + 1;
}

// ===================================================================
// Shared footer block — keterangan notes, city/date (mixed colors),
// approval signature + name + `(${BRAND.approverTitle})`, form code, and
// "Halaman N dari M". Returns the next free row index.
// ===================================================================
function writeFooterBlock(workbook, ws, startRow, { lastCol, approval, formCode, tanggalBerlaku, pageNum, totalPages, extraNotes }) {
  let f = startRow;

  ws.getCell(f, 1).value = "KETERANGAN :";
  ws.getCell(f, 1).font = { bold: true, size: 9.5, color: BLACK };
  f += 1;

  ws.mergeCells(f, 1, f, lastCol);
  ws.getCell(f, 1).value = "Pada kolom PEMERIKSAAN isi kolom MS jika memenuhi syarat dan TMS jika tidak memenuhi syarat";
  ws.getCell(f, 1).font = { size: 9.5, color: BLACK };
  f += 1;

  if (extraNotes) {
    for (const note of extraNotes) {
      ws.mergeCells(f, 1, f, lastCol);
      ws.getCell(f, 1).value = note;
      ws.getCell(f, 1).font = { size: 9.5, color: BLACK };
      f += 1;
    }
  }

  f += 1;
  // City stays black, the date itself stays blue — two font runs in one cell.
  ws.getCell(f, 1).value = {
    richText: [
      { text: `${BRAND.city}, `, font: { size: 9.5, color: BLACK } },
      { text: approval ? formatDateID(approval.date) : "……………………", font: { size: 9.5, bold: !!approval, color: BLUE } },
    ],
  };
  f += 2; // one blank row reserved for the signature image, kept snug so it sits right above the printed name

  if (approval?.signature) {
    embedApprovalSignature(workbook, ws, approval.signature, f, 1);
  }

  if (approval) {
    ws.mergeCells(f, 1, f, 4);
    ws.getCell(f, 1).value = approval.name;
    ws.getCell(f, 1).font = { size: 9.5, bold: true, color: BLUE };
    ws.getCell(f, 1).alignment = { horizontal: "left", vertical: "middle" };
    f += 1;
  }

  ws.mergeCells(f, 1, f, 4);
  ws.getCell(f, 1).value = `(${BRAND.approverTitle})`;
  ws.getCell(f, 1).font = { size: 9.5, color: BLACK };
  ws.getCell(f, 1).alignment = { horizontal: "left", vertical: "middle" };

  ws.getCell(f, lastCol - 2).value = `Halaman ${pageNum} dari ${totalPages}`;
  ws.getCell(f, lastCol - 2).font = { size: 9.5, color: BLACK };
  f += 2;

  ws.getCell(f, 1).value = {
    richText: [
      { text: `${formCode} / Tanggal Berlaku : `, font: { size: 8.5, italic: true, color: BLACK } },
      { text: tanggalBerlaku, font: { size: 8.5, italic: true, bold: true, color: DARK_BLUE } },
    ],
  };
  f += 1;

  return f;
}

function buildDataRow(ws, workbook, rIdx, values, dilakukanParafCol, verifikasiParafCol, dilakukanParaf, verifikasiParaf, lastCol, colLeftAligned) {
  values.forEach((v, ci) => {
    const cell = ws.getCell(rIdx, ci + 1);
    cell.value = v ?? "";
    cell.border = BORDER_ALL;
    cell.font = { size: 9.5 };
    cell.alignment = { horizontal: colLeftAligned.includes(ci) ? "left" : "center", vertical: "middle", wrapText: true };
  });
  ws.getRow(rIdx).height = 30;
  embedSignature(workbook, ws, dilakukanParaf, rIdx, dilakukanParafCol);
  embedSignature(workbook, ws, verifikasiParaf, rIdx, verifikasiParafCol);
}

// ===================================================================
// CATATAN PEMAKAIAN ALAT  
// ===================================================================
export function buildPemakaianSheet(workbook, { namaAlat, typeMerk, rows, sheetName }) {
  const ws = workbook.addWorksheet(sheetName);
  const LAST_COL = 18; // A..R

  ws.columns = [
    { width: 5 }, { width: 20 }, { width: 12 },
    { width: 11 }, { width: 9 }, { width: 8 }, { width: 12 },
    { width: 10 }, { width: 7 }, { width: 10 }, { width: 7 },
    { width: 11 }, { width: 9 },
    { width: 13 }, { width: 10 },
    { width: 13 }, { width: 10 },
    { width: 22 },
  ];

  const approval = findApproval(rows);
  const pages = [];
  for (let i = 0; i < rows.length; i += ROWS_PER_PAGE) pages.push(rows.slice(i, i + ROWS_PER_PAGE));
  const totalPages = Math.max(1, pages.length);

  let cursor = 1;
  (pages.length ? pages : [[]]).forEach((pageRows, pageIdx) => {
    const dataStart = writeHeaderBlock(ws, cursor, {
      title: "CATATAN PEMAKAIAN ALAT", namaAlat, secondLabel: "TYPE / MERK", secondValue: typeMerk,
      lastCol: LAST_COL, kind: "pemakaian",
    });

    let rIdx = dataStart;
    pageRows.forEach((row, i) => {
      const globalIndex = pageIdx * ROWS_PER_PAGE + i + 1;
      const values = [
        globalIndex, row.session.productName, row.noBatch,
        row.kelengkapanPartSebelum, row.visualSebelum, row.bau, row.tidakAdaSisaProdukSebelum,
        row.mulaiTgl, row.mulaiJam, row.selesaiTgl, row.selesaiJam,
        row.kelengkapanPartSetelah, row.visualSetelah,
        row.dilakukanNama, "",
        row.leaderName, "",
        row.keterangan,
      ];
      buildDataRow(ws, workbook, rIdx, values, 15, 17, row.dilakukanParaf, row.leaderSignature, LAST_COL, [1, 17]);
      rIdx += 1;
    });

    const footerEnd = writeFooterBlock(workbook, ws, rIdx + 1, {
      lastCol: LAST_COL, approval, formCode: BRAND.forms.pemakaian.code, tanggalBerlaku: BRAND.forms.pemakaian.effectiveDate,
      pageNum: pageIdx + 1, totalPages,
    });

    if (pageIdx < pages.length - 1) {
      ws.getRow(footerEnd).addPageBreak();
      cursor = footerEnd + 2;
    }
  });

  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };

  return ws;
}

// ===================================================================
// CATATAN PEMBERSIHAN ALAT  
// ===================================================================
export function buildPembersihanSheet(workbook, { namaAlat, ruangan, rows, sheetName }) {
  const ws = workbook.addWorksheet(sheetName);
  const LAST_COL = 14; // A..N

  ws.columns = [
    { width: 5 }, { width: 20 }, { width: 12 },
    { width: 10 }, { width: 8 }, { width: 8 },
    { width: 13 }, { width: 10 },
    { width: 8 }, { width: 8 }, { width: 12 },
    { width: 13 }, { width: 10 },
    { width: 22 },
  ];

  const approval = findApproval(rows);
  const pages = [];
  for (let i = 0; i < rows.length; i += ROWS_PER_PAGE) pages.push(rows.slice(i, i + ROWS_PER_PAGE));
  const totalPages = Math.max(1, pages.length);

  const extraNotes = [
    "- Visual : Tidak berdebu, tidak ada warna selain warna permukaan bahan mesin/ alat, dengan diusap oleh lap GMP, tidak ada warna lain selain warna lap GMP",
    "- Bau : Tidak berbau",
  ];

  let cursor = 1;
  (pages.length ? pages : [[]]).forEach((pageRows, pageIdx) => {
    const dataStart = writeHeaderBlock(ws, cursor, {
      title: "CATATAN PEMBERSIHAN ALAT", namaAlat, secondLabel: "RUANGAN", secondValue: ruangan,
      lastCol: LAST_COL, kind: "pembersihan",
    });

    let rIdx = dataStart;
    pageRows.forEach((row, i) => {
      const globalIndex = pageIdx * ROWS_PER_PAGE + i + 1;
      const values = [
        globalIndex, row.session.productName, row.noBatch,
        row.tanggal, row.jamMulai, row.jamSelesai, row.dilakukanNama, "",
        row.visual, row.bau, row.tidakAdaSisaProduk,
        row.leaderName, "",
        row.keterangan,
      ];
      buildDataRow(ws, workbook, rIdx, values, 8, 13, row.dilakukanParaf, row.leaderSignature, LAST_COL, [1, 13]);
      rIdx += 1;
    });

    const footerEnd = writeFooterBlock(workbook, ws, rIdx + 1, {
      lastCol: LAST_COL, approval, formCode: BRAND.forms.pembersihan.code, tanggalBerlaku: BRAND.forms.pembersihan.effectiveDate,
      pageNum: pageIdx + 1, totalPages, extraNotes,
    });

    if (pageIdx < pages.length - 1) {
      ws.getRow(footerEnd).addPageBreak();
      cursor = footerEnd + 2;
    }
  });

  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };

  return ws;
}

// ===================================================================
// Orchestrator: group rows by machine × NAMA PRODUK × category,
// build workbook, save. Each sheet now contains only ONE product —
// different products on the same machine (even same category) get
// their own separate sheet.
// ===================================================================
export async function exportToExcel({ formType, groups, department, typeMerkByMachine, ruanganByMachine }) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Sistem Pemakaian & Pembersihan Alat";
  workbook.created = new Date();

  const usedNames = new Set();
  const CATEGORY_SUFFIX = { normal: "Normal", nc: "NC", spasi: "Spasi", koma: "Koma" };

  for (const g of groups) {
    if (!g.rows || g.rows.length === 0) continue;
    const suffix = CATEGORY_SUFFIX[g.category] || "Normal";
    const sheetBase = g.productName ? `${g.productName} - ${g.machineName}` : g.machineName;
    const sheetName = makeSheetName(sheetBase, suffix, usedNames);
    let ws;
    if (formType === "pemakaian") {
      ws = buildPemakaianSheet(workbook, {
        namaAlat: g.machineName,
        typeMerk: (typeMerkByMachine && typeMerkByMachine[g.machineName]) || "",
        rows: g.rows, sheetName,
      });
    } else {
      ws = buildPembersihanSheet(workbook, {
        namaAlat: g.machineName,
        ruangan: (ruanganByMachine && ruanganByMachine[g.machineName]) || "",
        rows: g.rows, sheetName,
      });
    }
    // Sheets for anomali batches (NC / Spasi / Koma) stay in the workbook
    // but hidden by default — reviewers can right-click any tab and choose
    // "Unhide" in Excel to reveal them when needed.
    if (g.category !== "normal" && ws) {
      ws.state = "hidden";
    }
  }

  // Excel requires at least one visible sheet — if every group in this
  // export happened to be an anomali category, force the first sheet
  // back to visible so the file can still be opened normally.
  if (workbook.worksheets.length > 0 && workbook.worksheets.every((s) => s.state === "hidden")) {
    workbook.worksheets[0].state = "visible";
  }

  if (workbook.worksheets.length === 0) {
    return false;
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: "application/octet-stream" });
  const label = formType === "pemakaian" ? "Pemakaian" : "Pembersihan";
  saveAs(blob, `Catatan_${label}_Alat_${department}_${Date.now()}.xlsx`);
  return true;
}
