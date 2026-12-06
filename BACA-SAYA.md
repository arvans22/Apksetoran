# Rekap Setoran 3 Shift — versi Android / Tablet

Tampilan dan fungsi sama dengan `aplikasi_setoran_v6.py` (Shift 1–3, Rekap Global, Data Tersimpan,
Ambil dari Aplikasi Setoran, Export CSV). Layout utama landscape tablet (sidebar kiri), tetap bisa dipakai portrait.

## Cara membuat APK (pilih salah satu)

### A. Tanpa install apa pun — lewat GitHub (paling mudah)
1. Buat akun GitHub (gratis) → **New repository** (boleh Private).
2. Upload **seluruh isi folder ini** (termasuk folder `.github` dan `android`) ke repository tersebut.
3. Buka tab **Actions** → workflow **Build APK** jalan otomatis (±5–8 menit). Kalau tidak jalan: **Run workflow**.
4. Setelah hijau, buka run-nya → bagian **Artifacts** → unduh **RekapSetoran-APK** → ekstrak → `app-debug.apk`.
5. Kirim ke tablet, buka, izinkan “Install dari sumber tidak dikenal”.

### B. Lewat Android Studio
1. Install Node.js 20+ dan Android Studio.
2. Di folder ini: `npm install` lalu `npx cap sync android`.
3. `npx cap open android` → menu **Build > Build APK(s)**.

### C. Coba dulu tanpa APK
Jalankan `python -m http.server --directory www` lalu buka `http://localhost:8000` di browser.

## Database & penyimpanan
* Semua data disimpan di database **IndexedDB** milik aplikasi (di dalam tablet) — tetap ada setelah aplikasi ditutup/tablet dimatikan.
* **Autosave** otomatis (±1 detik setelah mengetik); saat dibuka lagi isian terakhir dipulihkan.
* **Simpan Data** = simpan per tanggal (muncul di “Data Tersimpan”). Data hilang bila aplikasi di-uninstall / “Hapus data”,
  jadi rutin pakai **Data Tersimpan → Backup Semua Data** (file `.json`, kirim ke WhatsApp/Drive).
* **Pulihkan Backup** juga bisa membaca file `setoran_YYYY-MM-DD.json` dari aplikasi desktop lama.

## Ambil dari Aplikasi Setoran (setoran.db)
Salin file `setoran.db` dari PC (`%APPDATA%\AplikasiSetoran\setoran.db`) ke tablet, lalu di aplikasi:
**Ambil Data Setoran → Ganti Database… → pilih setoran.db**. File disimpan di aplikasi, jadi cukup pilih lagi
bila `setoran.db` di PC sudah diperbarui.

## Struktur
* `www/` — aplikasi (index.html, app.js, logic.js = port `logic.py`)
* `android/` — proyek Android (Capacitor 6), ikon & pengaturan sudah siap
* `.github/workflows/build-apk.yml` — build APK otomatis
