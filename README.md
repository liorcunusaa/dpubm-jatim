# DPUBM — Sistem Pengaduan Jalan (Portal Warga)

Aplikasi pelaporan kerusakan jalan dan jembatan Dinas PU Bina Marga Provinsi Jawa Timur berbasis Flask, Leaflet, dan deteksi kerusakan AI (`best.onnx` via `onnxruntime` / OpenCV DNN).

## Deploy Gratis ke Render / Koyeb (Docker 512 MB) + TiDB Cloud

Proyek ini sudah dioptimasi menggunakan **ONNX Runtime** (tanpa `torch`/`ultralytics` di server produksi) sehingga muat pada paket gratis **512 MB RAM** tanpa kartu kredit di **Render** atau **Koyeb**, dengan foto tersimpan di database **TiDB Cloud**.

1. **Siapkan Database di TiDB Cloud (`tidbcloud.com`)**
   - Buat cluster **Serverless / Starter** (gratis).
   - Buka **SQL Editor** dan buat database:
     ```sql
     CREATE DATABASE IF NOT EXISTS dpubm_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
     ```
     *(Tabel otomatis dibuat saat aplikasi pertama kali diakses, atau Anda dapat menjalankan isi `database/dpubm.sql`).*
   - Klik **Connect** untuk melihat `Host`, `Port` (`4000`), `Username`, dan `Password`.

2. **Upload Proyek ke GitHub**
   - Buat repository GitHub (bisa Public/Private), lalu unggah file proyek ini (pastikan `Dockerfile`, `requirements.docker.txt`, `app.py`, `model/predictor.py`, `model/weights/best.onnx`, `templates/index.html`, `static/logo.png`, `static/css/style.css`, `static/js/app.js`, dan `database/dpubm.sql` ikut terunggah).

3. **Deploy di Render (`render.com`) atau Koyeb (`koyeb.com`)**
   - Pilih **New Web Service** → hubungkan ke repository GitHub Anda.
   - Pilih **Runtime / Builder**: **Docker** (menggunakan `Dockerfile`).
   - Pilih paket **Free (512 MB RAM)** — tanpa kartu kredit.
   - Tambahkan **Environment Variables** sesuai `.env.example`:
     - `DB_HOST` = host TiDB Cloud Anda
     - `DB_PORT` = `4000`
     - `DB_USER` = username TiDB Cloud Anda
     - `DB_PASSWORD` = password TiDB Cloud Anda
     - `DB_NAME` = `dpubm_db`
     - `DB_SSL` = `true`
     - `SECRET_KEY` = string acak rahasia
     - `ENABLE_ADMIN` = `false`
   - Pada **Health Check Path** (jika ditanyakan), isi `/healthz`.

4. **Akses Aplikasi**
   - Buka URL HTTPS dari Render/Koyeb (mis. `https://nama-app.onrender.com`).
   - Karena sudah HTTPS, fitur **GPS** dan **Kamera** pada browser HP langsung berjalan normal.

---

## Menjalankan Secara Lokal (Windows)
1. Install Python 3.10+ (centang **Add Python to PATH**).
2. Buka Command Prompt pada folder proyek ini, lalu jalankan:
   ```bat
   python -m venv .venv
   .venv\Scripts\activate
   pip install -r requirements.txt
   set ENABLE_ADMIN=true
   python app.py
   ```
3. Buka `http://127.0.0.1:5000/` untuk portal warga.
