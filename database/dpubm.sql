-- Skema MySQL untuk app.py (database: dpubm_db)
-- Cara pakai: HeidiSQL -> File -> Run SQL file... -> pilih file ini
CREATE DATABASE IF NOT EXISTS dpubm_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE dpubm_db;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(64) NOT NULL UNIQUE,
  password VARCHAR(255) NOT NULL,
  name VARCHAR(128) NOT NULL,
  role VARCHAR(64) NOT NULL DEFAULT 'Petugas',
  unit VARCHAR(128) NOT NULL DEFAULT 'UPT PJJ Surabaya'
);

CREATE TABLE IF NOT EXISTS tickets (
  number VARCHAR(64) PRIMARY KEY,
  nama VARCHAR(128),
  lokasi VARCHAR(255),
  keterangan TEXT,
  upt VARCHAR(128) DEFAULT 'UPT PJJ Surabaya',
  lat DECIMAL(10,6) NULL,
  lng DECIMAL(10,6) NULL,
  acc VARCHAR(32) NULL,
  method VARCHAR(32) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'diterima',
  severity VARCHAR(32) DEFAULT 'Sedang',
  manual_severity VARCHAR(32) NULL,
  photo VARCHAR(255) NULL,
  photo_source VARCHAR(32) DEFAULT 'kamera',
  ml_detections LONGTEXT NULL,
  ml_verified TINYINT(1) NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL,
  completed_at VARCHAR(64) NULL,
  INDEX idx_created (created_at)
);

CREATE TABLE IF NOT EXISTS evidences (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ticket_number VARCHAR(64) NOT NULL,
  phase VARCHAR(32) NOT NULL,
  img_url VARCHAR(255) NULL,
  taken_at BIGINT NULL,
  by_officer VARCHAR(128) NULL,
  gps VARCHAR(128) NULL,
  INDEX idx_ticket (ticket_number)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  action VARCHAR(128),
  actor VARCHAR(128),
  ticket_number VARCHAR(64),
  details TEXT,
  badge_type VARCHAR(16) DEFAULT 'blue',
  timestamp VARCHAR(64),
  created_at BIGINT
);

CREATE TABLE IF NOT EXISTS feedback (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ticket_number VARCHAR(64) NULL,
  rating INT NULL,
  comment TEXT NULL,
  created_at BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS media (
  id VARCHAR(96) PRIMARY KEY,
  mime_type VARCHAR(64) NOT NULL DEFAULT 'image/jpeg',
  data LONGBLOB NOT NULL,
  created_at BIGINT NOT NULL
);

-- Akun admin awal: username admin, password admin123 (segera ganti)
INSERT INTO users (username, password, name, role, unit)
VALUES ('admin',
 'scrypt:32768:8:1$6W4vcaCHEo0g0ePe$d212698ee3e15bac317924af1cc0088d32b75faefeebf52122048473db3d9532f97efb9afcbe7a7ed4403c55ef0a1f8e973450c036817b78e5d5ab197f471099',
 'Administrator', 'Admin', 'UPT PJJ Surabaya')
ON DUPLICATE KEY UPDATE username = username;

-- ===== DATA dari dpubm.db (SQLite lama) =====
INSERT INTO tickets (number,nama,lokasi,keterangan,upt,lat,lng,status,severity,photo,photo_source,ml_detections,ml_verified,created_at) VALUES ('#JT-20261122-00584','Sari Wulandari','Jl. Dr. Soetomo, Kota Surabaya','Permukaan jalan retak-retak seperti jaring dan bergelombang.','UPT PJJ Surabaya',-7.286305,112.731063,'diterima','Berat',NULL,'kamera','[{"box": {"h": 15, "left": 35, "top": 25, "w": 23}, "cls": "D20", "confidence": 78}]',0,1795327473569) ON DUPLICATE KEY UPDATE number=number;
INSERT INTO tickets (number,nama,lokasi,keterangan,upt,lat,lng,status,severity,photo,photo_source,ml_detections,ml_verified,created_at) VALUES ('#JT-20261122-00816','Fitri Handayani','Jl. Kertajaya, Kota Surabaya','Retak memanjang di sisi kiri jalan menuju kawasan permukiman.','UPT PJJ Surabaya',-7.274843,112.751511,'diterima','Sedang',NULL,'kamera','[{"box": {"h": 25, "left": 10, "top": 22, "w": 29}, "cls": "D00", "confidence": 82}]',0,1795327462832) ON DUPLICATE KEY UPDATE number=number;
INSERT INTO audit_logs (id,action,actor,ticket_number,details,badge_type,timestamp,created_at) VALUES (1,'Laporan Warga Masuk','Sistem (Portal Warga)','#JT-20261122-00816','Laporan baru dari Fitri Handayani di Jl. Kertajaya, Kota Surabaya. Terdeteksi D00 (Retak Memanjang 82%).','amber','2026-11-22 13:04:22 WIB',1795327462000) ON DUPLICATE KEY UPDATE id=id;
INSERT INTO audit_logs (id,action,actor,ticket_number,details,badge_type,timestamp,created_at) VALUES (2,'Laporan Warga Masuk','Sistem (Portal Warga)','#JT-20261122-00584','Laporan baru dari Sari Wulandari di Jl. Dr. Soetomo, Kota Surabaya. Terdeteksi D20 (Retak Buaya 78%).','rose','2026-11-22 13:04:33 WIB',1795327473000) ON DUPLICATE KEY UPDATE id=id;
