# Simulator Panel 3D & Firmware VSD ABB ACS580 (ACS-AP-S — Frame R10)

Proyek simulator interaktif berbasis web untuk **Assistant Control Panel ABB ACS-AP-S** pada unit **VSD ABB ACS580-04-657A-4 (Frame R10 — EP060–0003, 355 kW / 616 A)** yang digunakan pada unit **High Pressure Booster Pump HH200EM** (HR/PPD — PT Saptaindra Sejati, Jobsite ADMO).

---

## 1. Maksud & Tujuan Proyek

### Maksud
Menghadirkan media praktik digital yang **identik secara tampilan fisik (3D) maupun algoritma firmware** dengan Control Panel ABB ACS-AP-S aktual, sehingga proses pelatihan mekanik dan elektrikal dapat dilaksanakan di ruang kelas maupun secara mandiri tanpa harus membuka atau mengoperasikan kabinet VSD bertegangan tinggi secara langsung.

### Tujuan Utama (Milestone Sementara)
1. **Visual Panel 3D Interaktif (Depan–Belakang):**
   - Menyajikan panel ABB ACS-AP-S yang dapat diputar 3D untuk mengenal tata letak fisik sisi depan (layar LCD monokrom 240×160, tombol *softkey*, D-Pad, Help `?`, `Stop`, `Loc/Rem`, `Start`, LED status, port Mini-B USB) maupun sisi belakang (kompartemen baterai **CR2032**, port **RJ45**, klip pengunci, dan *nameplate*).
2. **Memuat Seluruh Parameter & Setting Unit R10 Aktual:**
   - Memuat **47 grup / 1.058 parameter lengkap** hasil ekstraksi langsung dari file backup aktual unit `EP060 – 0003 .dcparamsbak` (termasuk nilai aktual, nilai default, batas min/max, satuan, enumerasi/pointer, dan *bitfield*).
3. **Kesamaan Algoritma Semua Menu & Logika Firmware:**
   - Menyamakan perilaku setiap menu dan algoritma internal sesuai **ABB ACS580 Standard Control Program Firmware Manual (3AXD50000016097 Rev F)** dan **ACS-AP-S User's Manual (3AUA0000085685)**, meliputi:
     - **ID Run & Motor Model** (`99.13`/`99.14`, validasi pre-check `FF61` aux `0001/0002/0003/0005`, update model motor Grup 98, kalkulasi `99.15` & `01.30`).
     - **Mode Scalar (`Hz`) vs Vector (`rpm` / `Torque %`)**, kurva U/F (`97.20`), IR Compensation (`97.13`), Energy Optimizer (`45.11`), dan kunci *read-only while running*.
     - **Start/Stop, Local/Remote, EXT1/EXT2 (`19.11`), Remote Panel Reference (`[18]` saved / `[19]` copied + ikon header `◊` & `▲▼`)**, tipe *Edge/Level* (`20.02`), interlock `20.12`/`20.19`/`20.22`, STO X4, dan `06.18 Start inhibit status word`.
     - **Ramps (Linear & S-Curve)**, limit bipolar/unipolar (`30.11–30.14` + `20.21`), *Critical speed/freq skip*, proteksi Overvoltage (`30.30`), Undervoltage ride-through (`30.31`), Stall (`31.24`), dan thermal $I^2t$ (`35.01`/`35.05`).
     - **Fault, Warning, Snapshot (`05.80–05.88`), Event Log & Autoreset (`31.12–31.16`)**.
     - **Parameter Lock (`96.02` toggle kode `00000358` + animasi roda gigi & kunci + `96.03` bit 14)**, Backups (2 manual + 1 auto), User Sets (`96.11`), Selective Restore (`96.06`), dan Checksum (`96.68`/`96.69`).
4. **Kesiapan Integrasi Pembelajaran:**
   - Mendukung pemakaian offline di kelas (buka `index.html` langsung tanpa server) sekaligus modular dan bersih untuk dikembangkan di Antigravity IDE serta diintegrasikan ke ekosistem pelatihan HH200EM.

---

## 2. Struktur Folder Modular

```text
acs580-panel-simulator/
├── index.html                  # Struktur utama HMI + panggung 3D + panel bantu
├── README.md                   # Dokumentasi maksud, tujuan & panduan proyek
├── HANDOFF_ANTIGRAVITY.md      # Panduan teknis & aturan ketat untuk AI Agent di IDE
├── .antigravityignore          # Pengecualian file besar agar kuota IDE tetap hemat
├── css/
│   ├── panel-physical.css      # Fisik panel ACS-AP-S, tombol, LED, & stage 3D depan-belakang
│   ├── lcd-screen.css          # Tampilan LCD monokrom, editor, animasi roda gigi/kunci
│   └── sim-workbench.css       # Panel bantu simulasi (KPI, slider, DI/AI/RO, STO, Fault)
├── data/
│   └── params-r10.js           # 47 grup / 1.058 parameter backup R10 EP060–0003 (~114 KB)
├── js/
│   ├── db-catalog.js           # Katalog menu, fault/warning, hidrasi PARAM_MAP, formatter
│   ├── state.js                # State global, checksum, motor derived, header permissions
│   ├── firmware-engine.js      # Engine 100ms: ID Run, Scalar/Vector, Interlock, Proteksi
│   ├── storage-macros.js       # Backups, User Sets 96.11, Selective Restore 96.06, Macros
│   ├── lcd-renderer.js         # Renderer semua view LCD, grafik tren, QR code
│   ├── menu-navigation.js      # Struktur 9 root menu, editor, passcode 96.02, keypad
│   ├── panel-3d.js             # Kontrol sudut pandang 3D (Depan / Tilt / Belakang + CR2032)
│   └── main.js                 # Event binding, keyboard shortcut & loop utama
└── assets/
    └── README_ASSETS.md        # Panduan menyimpan foto referensi fisik sisi belakang panel
```

---

## 3. Cara Menjalankan

1. **Langsung di Browser (Offline):** Klik ganda `index.html`. Tidak memerlukan Node.js, bundler, atau koneksi internet.
2. **Di Antigravity IDE:** Buka folder `acs580-panel-simulator/` sebagai workspace, lalu jalankan Live Preview / browser preview.
3. **Pintasan Keyboard:**
   - `↑` `↓` `←` `→` : Navigasi menu & ubah digit editor
   - `Esc` / `F1` : Softkey Kiri (`Options` / `Back` / `Cancel`)
   - `Enter` / `F2` : Softkey Kanan (`Menu` / `Select` / `Save`)
   - `R` = Start | `S` = Stop | `L` = Loc/Rem | `?` / `H` = Help | `D` = Default (di editor angka)
