# HANDOFF GUIDE — ANTIGRAVITY IDE AGENT

Dokumen ini adalah kontrak teknis agar setiap pengembangan lanjutan di **Antigravity IDE** (termasuk saat memakai *Starter Quota* / model `Gemini Helium` atau `Hydrogen`) berlangsung **hemat token, presisi, dan tidak merusak logika firmware ABB ACS580 yang sudah terverifikasi**.

---

## 1. Aturan Hemat Kuota (Wajib Diikuti Agent)

1. **JANGAN PERNAH membaca atau mengedit `data/params-r10.js` (~114 KB)** kecuali pengguna secara eksplisit meminta mengganti file backup parameter. File ini hanya berisi `const R10_BACKUP_RAW = {...}` (47 grup / 1.058 parameter).
2. Jika ingin tahu nama/kode parameter tertentu, cukup cari dengan grep/search satu baris atau baca `js/db-catalog.js` dan `js/state.js`.
3. Saat mengerjakan tampilan 3D, **hanya buka & edit**:
   - `js/panel-3d.js`
   - `css/panel-physical.css`
   - bagian `.panel-wrapper` di `index.html`
   **Jangan menyentuh `js/firmware-engine.js` atau `js/menu-navigation.js`.**
4. Proyek ini sengaja memakai urutan `<script src="...">` klasik (bukan ES Module `import/export`) agar **tetap bisa dibuka offline lewat `file://` di kelas tanpa error CORS**. Pertahankan pola ini kecuali pengguna meminta migrasi ke Vite/bundler.

---

## 2. Ringkasan Arsitektur & Kontrak Global

Seluruh modul berbagi namespace global berikut (dimuat berurutan di `index.html`):

| Urutan | File | Tanggung Jawab | Simbol Penting |
| :---: | :--- | :--- | :--- |
| 1 | `data/params-r10.js` | Data mentah 1.058 parameter R10 | `R10_BACKUP_RAW` |
| 2 | `js/db-catalog.js` | Hidrasi DB, katalog fault/warning, formatter | `ACS580_DB`, `PARAM_MAP`, `getParam()`, `formatParamVal()` |
| 3 | `js/state.js` | State aplikasi, checksum, izin header | `state`, `getPanelPermissions()`, `recalcChecksums()`, `recalcMotorDerived()` |
| 4 | `js/firmware-engine.js` | Simulasi 100ms, ID Run, Proteksi, Fault/Reset | `simTick()`, `startIDRun()`, `triggerFault()`, `resetFaults()` |
| 5 | `js/storage-macros.js` | Backup localStorage, User Sets, Restore, Macro | `createBackupNow()`, `executeRestore()`, `applyMacro()` |
| 6 | `js/lcd-renderer.js` | Render DOM LCD, SVG animasi, trend canvas, QR | `renderLCD()`, `pushView()`, `popView()`, `goHome()` |
| 7 | `js/menu-navigation.js` | 9 Root Menu, editor angka/enum/bit/passcode | `openRootMenuItem()`, `handleSoftLeft()`, `handleSoftRight()`, `handleArrow()`, `handleStart()`, `handleStop()`, `handleLocRem()` |
| 8 | `js/panel-3d.js` | Rotasi 3D panel depan–belakang & baterai CR2032 | `panel3D`, `setPanel3DMode()`, `toggleBatteryLid()` |
| 9 | `js/main.js` | Binding tombol fisik, panel bantu & keyboard | `updateIndicators()`, `syncSliders()`, `setInterval(simTick, 100)` |

---

## 3. Invarian Firmware yang Tidak Boleh Rusak

* **Parameter Lock (`96.02` & `96.03` bit 14):**
  - Nilai `00000358` pada `96.02` bekerja sebagai **TOGGLE** (Locked → Open, Open → Locked) dengan animasi 2 tahap (`Changing other parameters` roda gigi berputar → `Access: End user` / `Access: Parameter lock` animasi kunci). Setelah selesai, `96.02` kembali ke `00000000` dan `96.03` bit 14 diperbarui.
* **Header Permissions (FW Manual Hal. 43–44):**
  - `Local ◊ ▲▼`, `Remote`, `Remote ◊`, `Remote ▲▼` (`28.11/28.15/22.11/22.18` = `[18]` ref saved / `[19]` ref copied), `Remote ◊ ▲▼`, dan `(kosong)` saat USB aktif.
* **ID Run (`99.13`/`99.14` & `FF61`):**
  - Pre-check wajib memvalidasi `30.17 > 99.06` (`0001`), batas kecepatan/min speed (`0002`), `30.20 > 100%` (`0003`), dan koneksi motor (`0005`). Pilihan `[8] Adaptive` tidak berlaku untuk frame R10.
* **Read-Only While Running:**
  - `96.04`, `96.06`, `96.11`, `99.03`, `99.04`, `99.13` tidak boleh bisa diedit saat `state.running === true`.
* **Preset Foto Aktual:**
  - Tombol `Preset Remote ▲▼` mereplikasi kondisi foto aktual (`Remote ▲▼ 48.6 Hz`, Home View `01.01`, `01.07`, `05.03`).

---

## 4. Roadmap Pengembangan Berikutnya di IDE

### Prioritas 1 — Upgrade Visual Panel 3D (`js/panel-3d.js` & `css/panel-physical.css`)
- [ ] Tambahkan interaksi **drag-to-rotate** (putar 3D bebas dengan klik-geser mouse/touch di area bezel panel, tanpa mengganggu klik tombol keypad & LCD).
- [ ] Tambahkan **ketebalan bodi 3D (extruded side edges)** pada sisi kiri, kanan, atas, bawah agar saat diputar tidak terlihat tipis seperti kartu.
- [ ] Sempurnakan sisi belakang mengacu pada foto fisik panel ABB ACS-AP-S di folder `assets/` (stiker label presisi, pengait bawah, konektor RJ45, dan simulasi **lepas baterai CR2032** yang membuat jam real-time LCD reset saat power cycle).
- [ ] Opsional: Integrasi **Three.js + CSS3DRenderer** bila ingin pencahayaan PBR realistis dengan layar LCD DOM tetap interaktif 100%.

### Prioritas 2 — Kesempurnaan Algoritma Menu Panel
- [ ] Tambah editor **Date & Time** interaktif (tahun/bulan/hari/jam/menit) di `Primary settings -> Clock, region, display` agar selaras dengan pengaruh baterai CR2032.
- [ ] Tambah fitur **Parameter Search / Jump by Group** cepat untuk mempermudah navigasi 47 grup saat mengajar di kelas.
- [ ] Tambah simulasi **Panel Bus Multi-Drive** (`Options -> Select drive`, ikon Panel Bus pada header LCD).

### Prioritas 3 — Integrasi Ekosistem HH200EM
- [ ] Mode skenario latihan (*Guided Lab*) yang terhubung dengan **Worksheet 10 & Worksheet 11** (interlock eksternal `HMI KTP700 → PLC Q1.1 → RSS → RO.1 → K3 → DI.1 CCU` & lampu fault `RO.3`).
