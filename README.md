# DPUBM — Sistem Pengaduan Jalan (Portal Warga)

Aplikasi pelaporan kerusakan jalan dan jembatan Dinas PU Bina Marga Provinsi Jawa Timur berbasis Flask, Leaflet, dan deteksi kerusakan AI (`best.onnx` via `onnxruntime` / OpenCV DNN).

---

## Opsi A: Deploy Gratis di Vercel + TiDB Cloud

1. **Siapkan Database di TiDB Cloud (`tidbcloud.com`)**
   - Buat cluster **Serverless / Starter** (gratis) dan buat database `dpubm_db`.
   - Klik **Connect** untuk melihat `Host`, `Port` (`4000`), `Username`, dan `Password`.

2. **Import Project di Vercel (`vercel.com`)**
   - Login ke Vercel dengan GitHub → **Add New → Project** → pilih repository `dpubm-jatim`.
   - Vercel otomatis mendeteksi **Flask / Python** dari `app.py` dan `requirements.txt` (biarkan Build & Output Settings default).
   - Buka **Environment Variables** dan masukkan:
     - `DB_HOST` = host TiDB Cloud Anda
     - `DB_PORT` = `4000`
     - `DB_USER` = username TiDB Cloud Anda
     - `DB_PASSWORD` = password TiDB Cloud Anda
     - `DB_NAME` = `dpubm_db`
     - `DB_SSL` = `true`
     - `SECRET_KEY` = string acak panjang
     - `ENABLE_ADMIN` = `false`
   - *(Jika saat build muncul error ukuran function > 500 MB, aktifkan Fluid Compute di Settings lalu tambahkan `VERCEL_SUPPORT_LARGE_FUNCTIONS=1` dan Redeploy).*
   - Klik **Deploy**.

---

## Opsi B: Deploy Gratis di Leapcell (Docker) + TiDB Cloud

1. Login ke [leapcell.io](https://leapcell.io) memakai GitHub → buat service baru dari repository `dpubm-jatim`.
2. Pilih runtime **Docker** (memakai `Dockerfile`), **Port** `10000`, RAM `512 MB` atau `1024 MB`.
3. Masukkan 8 **Environment Variables** yang sama (`DB_HOST`, `DB_PORT=4000`, `DB_USER`, `DB_PASSWORD`, `DB_NAME=dpubm_db`, `DB_SSL=true`, `SECRET_KEY`, `ENABLE_ADMIN=false`), lalu **Deploy**.

---

## Menjalankan Secara Lokal (Windows)
1. Install Python 3.10+ (centang **Add Python to PATH**).
2. Buka Command Prompt / PowerShell pada folder proyek ini, lalu jalankan:
   ```bat
   pip install -r requirements.txt
   set ENABLE_ADMIN=true
   python app.py
   ```
3. Buka `http://127.0.0.1:5000/` untuk portal warga.
