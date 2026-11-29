@echo off
cd /d "%~dp0"
if not exist .env (
  echo [INFO] File .env belum ditemukan.
  echo Salin .env.example menjadi .env lalu isi kredensial TiDB Cloud Anda.
  copy .env.example .env >nul
  echo File .env baru telah dibuat dari .env.example. Silakan edit .env lalu jalankan ulang file ini.
  pause
  exit /b 1
)
set ENABLE_ADMIN=true
echo Menjalankan DPUBM Admin + Portal Warga lokal (terhubung ke TiDB Cloud)...
echo Buka: http://127.0.0.1:5000/admin
python app.py
pause
