# EquiCare — Equipment Cleaning And Responsible Use

Aplikasi web untuk mengganti formulir kertas **Catatan Pemakaian Alat** dan **Catatan Pembersihan Alat** di area produksi farmasi & kosmetik menjadi catatan digital yang tertelusur, ditandatangani secara elektronik, dan siap diaudit.

Dirancang mengikuti prinsip integritas data **ALCOA+** dan praktik **CPOB / GMP**: setiap entri tercatat siapa, kapan, dan apa yang diubah; tidak ada data yang dihapus permanen; persetujuan berjenjang dari Operator → Leader/SPV → Dept. Head.

**🔗 Demo langsung: [bewinpasaribu.github.io/equicare](https://bewinpasaribu.github.io/equicare/)**
Password semua akun demo: `demo123` (daftar akun ada di tombol **Lihat akun** pada banner demo).

> Data mesin & produk di repo ini adalah **data contoh**, bukan data operasional sebenarnya.

---

## Latar belakang masalah

| Formulir kertas | EquiCare |
|---|---|
| Tulisan tangan sulit dibaca, kolom sering terlewat | Validasi kolom wajib & format No. Batch otomatis |
| Jam pemakaian alat bisa bertabrakan tanpa ketahuan | Validasi bentrok waktu sampai tingkat menit |
| Koreksi dengan coretan, sulit ditelusuri | Setiap perubahan tercatat di Riwayat Perubahan (audit trail) |
| Tanda tangan & persetujuan menumpuk di akhir bulan | Verifikasi Leader & Persetujuan Dept. Head langsung di aplikasi |
| Rekap bulanan disalin ulang manual | Export ke Excel & PDF dengan tata letak formulir asli |

---

## Fitur utama

- **Pencatatan per sesi mesin**: satu sesi untuk satu mesin dan satu produk, berisi baris Pemakaian dan Pembersihan per No. Batch.
- **Pembersihan tanpa pemakaian**: alur untuk pembersihan rutin/terjadwal yang tidak didahului pemakaian.
- **Pengingat batch belum dibersihkan**: batch yang sudah dipakai tapi belum ada catatan pembersihannya ditandai jelas.
- **Validasi bentrok waktu**: jam dan menit yang sudah terpakai di mesin yang sama dinonaktifkan di pemilih waktu.
- **Sinkronisasi No. Batch**: koreksi No. Batch di Pemakaian bisa ikut diterapkan ke Pembersihan pasangannya, dengan memperhatikan pemilik baris.
- **Tanda tangan elektronik**: kanvas tanda tangan untuk Operator, Leader/SPV, dan Dept. Head.
- **Alur persetujuan berjenjang**: Verifikasi Leader (bisa massal), lalu Persetujuan Dept. Head bulanan, dengan opsi tolak dan kembalikan.
- **Audit trail**: halaman Riwayat Perubahan untuk aksi `create`, `update`, `cancel`, `sign`, `approve`.
- **Pembatalan tanpa hapus** (soft-delete): baris dibatalkan dengan alasan, data asli tetap tersimpan.
- **Kelola Pengguna, Mesin, Produk**: panel admin untuk master data, dengan impor data awal.
- **Export Excel & PDF**: mereplikasi formulir asli lengkap dengan kop, keterangan, tanda tangan, dan nomor halaman.
- **Responsif**: tampilan desktop dan tab bar bawah untuk ponsel/tablet di lantai produksi.
- **Auto-logout saat idle** dengan peringatan sebelum keluar.
- **Dua bahasa (Indonesia / English)**: pemilih bahasa di header menerjemahkan seluruh tampilan, termasuk pesan dialog, tanpa mengubah data. File export tetap mengikuti bahasa formulir resmi.

---

## Teknologi

| Lapisan | Teknologi |
|---|---|
| Frontend | React 19, Vite, React Router |
| Database | Cloud Firestore |
| Autentikasi | Firebase Authentication |
| Hosting | Firebase Hosting (dengan security headers: CSP, HSTS, X-Frame-Options) |
| Export | ExcelJS, jsPDF + jspdf-autotable |
| Tanda tangan | react-signature-canvas |
| Lint | oxlint |

---

## Arsitektur singkat

```
Browser (React SPA)
   │
   ├── Firebase Auth ──── login per peran (Operator / Leader / Dept. Head / Admin)
   │
   └── Cloud Firestore
         ├── sessions/{id}
         │     ├── pemakaian/{rowId}
         │     └── pembersihan/{rowId}
         ├── machines, products      (master data)
         ├── users                   (profil & peran)
         └── auditLog                (append-only)
```

**Keamanan ditegakkan di server, bukan di browser.** Semua aturan ada di `firestore.rules`:

- Daftar kolom yang boleh diubah per peran (`changed().hasOnly([...])`), sehingga Operator tidak bisa mengisi kolom persetujuan lewat DevTools.
- `performedByUid == request.auth.uid` dan `timestamp == request.time`, sehingga identitas dan waktu tidak bisa dipalsukan.
- Audit log hanya boleh ditambah, tidak bisa diubah atau dihapus.
- Tidak ada hard delete pada data catatan.

Skrip `verify_rules.py` memeriksa secara statis bahwa setiap jalur penulisan di `dataService.js` punya tempat di daftar kolom yang diizinkan rules, supaya aplikasi tidak rusak setelah rules diperketat.

---

## Struktur folder

```
src/
├── config/brand.js      ← nama aplikasi, nama organisasi, kode formulir (ubah di sini)
├── data/                ← daftar departemen + data contoh mesin & produk
├── i18n/                ← pemilih bahasa + kamus Indonesia → Inggris
├── services/            ← akses Firestore & Auth (dataService, authService)
├── utils/               ← validasi batch, bentrok waktu, export Excel/PDF
├── components/          ← komponen UI (form, modal, tanda tangan, pemilih waktu)
└── pages/               ← halaman aplikasi
firestore.rules          ← aturan keamanan
firestore.indexes.json   ← indeks Firestore
firebase.json            ← konfigurasi hosting & security headers
```

---

## Menjalankan secara lokal

Prasyarat: Node.js 20+ dan sebuah project Firebase (Firestore + Authentication Email/Password aktif).

```bash
npm install
cp .env.example .env      # isi dengan konfigurasi Firebase Anda
npm run dev
```

Deploy:

```bash
npm run build
firebase use --add        # pilih project Firebase Anda
firebase deploy --only hosting,firestore:rules,firestore:indexes
```

Saat pertama kali dibuka, aplikasi meminta pembuatan akun **Admin**. Admin lalu membuat akun Operator, Leader/SPV, dan Dept. Head, kemudian mengimpor data awal dari menu **Kelola Mesin** dan **Kelola Produk**.

---

## Mode demo

Versi demo di GitHub Pages berjalan **tanpa server**. Saat dibangun dengan `npm run build:demo`, modul Firebase diganti lapisan penyimpanan lokal (`src/demo/`) yang meniru API Firestore & Auth yang dipakai aplikasi, sehingga seluruh kode halaman dan layanan tetap sama dengan versi produksi. Data contoh dibuat otomatis lewat fungsi layanan aplikasi sendiri dan disimpan di browser pengunjung. Tombol **Reset data** mengembalikannya ke kondisi awal.

Karena tidak ada server, aturan keamanan Firestore tidak berlaku di mode demo. Versi produksi tetap memakai Firebase dan `firestore.rules`.

```bash
npm run dev:demo      # jalankan demo di lokal
npm run build:demo    # build untuk GitHub Pages
```

Deploy ke GitHub Pages berjalan otomatis lewat GitHub Actions (`.github/workflows/deploy-pages.yml`) setiap ada push ke `main`.

---

## Penyesuaian

Nama aplikasi, nama organisasi di kop laporan, kota pada tanda tangan, jabatan penyetuju, dan kode formulir ada di satu file: `src/config/brand.js`.

---

## Pengembang

**Bewin Pasaribu**: analisis kebutuhan, perancangan alur kerja & aturan keamanan, pengembangan, dan implementasi di lapangan.
