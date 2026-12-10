from flask import Flask, render_template, request, jsonify, redirect, url_for, session, Response, abort
from werkzeug.security import check_password_hash
import pymysql
import certifi
import json, os, base64, re, uuid, secrets, threading
from datetime import datetime
from functools import wraps

# Impor model AI detector dari folder model/predictor.py
from model.predictor import detector

BASE_DIR = os.path.dirname(os.path.abspath(__file__))


def _load_dotenv_file():
    """Muat variabel dari file .env lokal jika ada (tanpa menimpa env yang sudah diset)."""
    env_path = os.path.join(BASE_DIR, '.env')
    if not os.path.isfile(env_path):
        return
    try:
        with open(env_path, 'r', encoding='utf-8') as f:
            for raw in f:
                line = raw.strip()
                if not line or line.startswith('#') or '=' not in line:
                    continue
                k, v = line.split('=', 1)
                k = k.strip()
                v = v.strip().strip('"').strip("'")
                if k and k not in os.environ:
                    os.environ[k] = v
    except Exception as e:
        print(f"[Dotenv Warn] {e}")


_load_dotenv_file()

UPLOAD_DIR = os.path.join(BASE_DIR, 'static', 'uploads')
try:
    os.makedirs(UPLOAD_DIR, exist_ok=True)
except OSError:
    UPLOAD_DIR = '/tmp/uploads'
    os.makedirs(UPLOAD_DIR, exist_ok=True)

app = Flask(__name__)
app.config['SECRET_KEY'] = os.environ.get('SECRET_KEY') or secrets.token_hex(32)
app.config['MAX_CONTENT_LENGTH'] = 15 * 1024 * 1024

# Mode deployment: default hanya Portal Warga ('false'). Set ENABLE_ADMIN=true untuk mengaktifkan panel admin.
ENABLE_ADMIN = os.environ.get('ENABLE_ADMIN', 'false').strip().lower() in ('1', 'true', 'yes')

# Konfigurasi Database MySQL / TiDB Cloud dari Environment Variables
DB_HOST = os.environ.get('DB_HOST', 'localhost')
DB_PORT = int(os.environ.get('DB_PORT', '3306'))
DB_USER = os.environ.get('DB_USER', 'root')
DB_PASSWORD = os.environ.get('DB_PASSWORD', '')
DB_NAME = os.environ.get('DB_NAME', 'dpubm_db')
DB_SSL = os.environ.get('DB_SSL', '').strip().lower() in ('1', 'true', 'yes')
DB_SSL_CA = os.environ.get('DB_SSL_CA', '').strip()

_schema_lock = threading.Lock()
_schema_ready = False


def _resolve_ssl_config():
    """Aktifkan SSL otomatis untuk TiDB Cloud atau saat DB_SSL=true."""
    use_ssl = DB_SSL or bool(DB_SSL_CA) or ('tidbcloud.com' in DB_HOST.lower()) or (DB_PORT == 4000)
    if not use_ssl:
        return None
    ca_path = DB_SSL_CA
    if not ca_path:
        linux_ca = '/etc/ssl/certs/ca-certificates.crt'
        ca_path = linux_ca if os.path.exists(linux_ca) else certifi.where()
    return {'ca': ca_path}


def _open_connection(use_db=True):
    kwargs = {
        'host': DB_HOST,
        'port': DB_PORT,
        'user': DB_USER,
        'password': DB_PASSWORD,
        'cursorclass': pymysql.cursors.DictCursor,
        'autocommit': True,
        'connect_timeout': 10,
    }
    if use_db:
        kwargs['database'] = DB_NAME
    ssl_cfg = _resolve_ssl_config()
    if ssl_cfg:
        kwargs['ssl'] = ssl_cfg
    return pymysql.connect(**kwargs)


def ensure_schema():
    """Pastikan tabel yang dibutuhkan tersedia (berguna saat deploy pertama kali ke TiDB Cloud)."""
    global _schema_ready
    if _schema_ready:
        return
    with _schema_lock:
        if _schema_ready:
            return
        conn = _open_connection(use_db=True)
        try:
            with conn.cursor() as cursor:
                cursor.execute('''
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
                      reject_reason TEXT NULL,
                      photo VARCHAR(255) NULL,
                      photo_source VARCHAR(32) DEFAULT 'kamera',
                      ml_detections LONGTEXT NULL,
                      ml_verified TINYINT(1) NOT NULL DEFAULT 0,
                      created_at BIGINT NOT NULL,
                      completed_at VARCHAR(64) NULL,
                      INDEX idx_created (created_at)
                    )
                ''')
                for col_name, col_def in (
                    ('manual_severity', 'VARCHAR(32) NULL'),
                    ('reject_reason', 'TEXT NULL'),
                ):
                    cursor.execute('''
                        SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS
                        WHERE TABLE_SCHEMA = %s AND TABLE_NAME = 'tickets' AND COLUMN_NAME = %s
                    ''', (DB_NAME, col_name))
                    col_check = cursor.fetchone()
                    if not col_check or col_check.get('cnt', 0) == 0:
                        cursor.execute(f'ALTER TABLE tickets ADD COLUMN {col_name} {col_def}')
                try:
                    cursor.execute("ALTER TABLE tickets MODIFY COLUMN status VARCHAR(32) NOT NULL DEFAULT 'diterima'")
                except Exception:
                    pass
                try:
                    cursor.execute("UPDATE tickets SET status = 'ditolak' WHERE (status = '' OR status IS NULL) AND reject_reason IS NOT NULL AND reject_reason <> ''")
                except Exception:
                    pass
                cursor.execute('''
                    CREATE TABLE IF NOT EXISTS evidences (
                      id INT AUTO_INCREMENT PRIMARY KEY,
                      ticket_number VARCHAR(64) NOT NULL,
                      phase VARCHAR(32) NOT NULL,
                      img_url VARCHAR(255) NULL,
                      taken_at BIGINT NULL,
                      by_officer VARCHAR(128) NULL,
                      gps VARCHAR(128) NULL,
                      INDEX idx_ticket (ticket_number)
                    )
                ''')
                cursor.execute('''
                    CREATE TABLE IF NOT EXISTS audit_logs (
                      id INT AUTO_INCREMENT PRIMARY KEY,
                      action VARCHAR(128),
                      actor VARCHAR(128),
                      ticket_number VARCHAR(64),
                      details TEXT,
                      badge_type VARCHAR(16) DEFAULT 'blue',
                      timestamp VARCHAR(64),
                      created_at BIGINT
                    )
                ''')
                cursor.execute('''
                    CREATE TABLE IF NOT EXISTS feedback (
                      id INT AUTO_INCREMENT PRIMARY KEY,
                      ticket_number VARCHAR(64) NULL,
                      rating INT NULL,
                      comment TEXT NULL,
                      created_at BIGINT NOT NULL DEFAULT 0
                    )
                ''')
                cursor.execute('''
                    CREATE TABLE IF NOT EXISTS media (
                      id VARCHAR(96) PRIMARY KEY,
                      mime_type VARCHAR(64) NOT NULL DEFAULT 'image/jpeg',
                      data LONGBLOB NOT NULL,
                      created_at BIGINT NOT NULL
                    )
                ''')
                if ENABLE_ADMIN:
                    cursor.execute('''
                        CREATE TABLE IF NOT EXISTS users (
                          id INT AUTO_INCREMENT PRIMARY KEY,
                          username VARCHAR(64) NOT NULL UNIQUE,
                          password VARCHAR(255) NOT NULL,
                          name VARCHAR(128) NOT NULL,
                          role VARCHAR(64) NOT NULL DEFAULT 'Petugas',
                          unit VARCHAR(128) NOT NULL DEFAULT 'UPT PJJ Surabaya'
                        )
                    ''')
            _schema_ready = True
        finally:
            conn.close()


def get_db():
    ensure_schema()
    return _open_connection(use_db=True)


# --- DEKORATOR PROTEKSI HALAMAN ADMIN ---
def admin_enabled_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if not ENABLE_ADMIN:
            abort(404)
        return f(*args, **kwargs)
    return decorated_function


def login_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if not ENABLE_ADMIN:
            abort(404)
        if 'user_id' not in session:
            return redirect(url_for('admin_login'))
        return f(*args, **kwargs)
    return decorated_function


# --- HELPER AUDIT & PENYIMPANAN GAMBAR ---
def record_audit(action, actor, ticket_number, details, badge_type='blue'):
    try:
        conn = get_db()
        with conn.cursor() as cursor:
            wib_str = datetime.now().strftime('%Y-%m-%d %H:%M:%S WIB')
            now_ms = int(datetime.now().timestamp() * 1000)
            cursor.execute('''
                INSERT INTO audit_logs (action, actor, ticket_number, details, badge_type, timestamp, created_at)
                VALUES (%s, %s, %s, %s, %s, %s, %s)
            ''', (action, actor, ticket_number, details, badge_type, wib_str, now_ms))
        conn.close()
    except Exception as e:
        print(f"[Audit Error] {e}")


def image_store(value, prefix):
    """Simpan gambar base64 ke tabel media di database agar persisten saat container restart."""
    if not value or not isinstance(value, str) or not value.startswith('data:image/'):
        return value
    match = re.match(r'^data:image/(png|jpeg|jpg|webp);base64,(.*)$', value, re.I | re.S)
    if not match:
        return None
    raw_ext = match.group(1).lower()
    ext = 'jpg' if raw_ext in ('jpeg', 'jpg') else raw_ext
    mime_type = f'image/{"jpeg" if ext == "jpg" else ext}'
    try:
        img_bytes = base64.b64decode(match.group(2))
    except Exception:
        return None

    media_id = f'{prefix}_{datetime.now().strftime("%Y%m%d%H%M%S%f")}_{uuid.uuid4().hex[:6]}.{ext}'
    now_ms = int(datetime.now().timestamp() * 1000)
    try:
        conn = get_db()
        with conn.cursor() as cursor:
            cursor.execute(
                'INSERT INTO media (id, mime_type, data, created_at) VALUES (%s, %s, %s, %s)',
                (media_id, mime_type, img_bytes, now_ms)
            )
        conn.close()
        return f'/api/media/{media_id}'
    except Exception as e:
        print(f"[Media Store DB Error] {e}")
        return None


def _generate_unique_ticket_number(cursor, candidate):
    """Pastikan nomor tiket unik di database agar laporan baru tidak menimpa laporan lama."""
    number = (candidate or '').strip()
    if number:
        cursor.execute('SELECT 1 FROM tickets WHERE number = %s', (number,))
        if not cursor.fetchone():
            return number
    date_part = datetime.now().strftime('%Y%m%d')
    for _ in range(10):
        new_num = f'#JT-{date_part}-{secrets.randbelow(90000) + 10000}'
        cursor.execute('SELECT 1 FROM tickets WHERE number = %s', (new_num,))
        if not cursor.fetchone():
            return new_num
    return f'#JT-{date_part}-{uuid.uuid4().hex[:6].upper()}'


# =====================================================================
# ======================== ROUTING HALAMAN ============================
# =====================================================================

@app.get('/healthz')
def healthz():
    return jsonify({'ok': True, 'admin_enabled': ENABLE_ADMIN})


# 1. Halaman Pengaduan Warga (otomatis ke /admin jika ENABLE_ADMIN=true)
@app.get('/')
def home():
    if ENABLE_ADMIN:
        return redirect(url_for('admin'))
    return render_template('index.html')


# 2. Halaman Login Petugas Admin (hanya aktif jika ENABLE_ADMIN=true)
@app.route('/admin/login', methods=['GET', 'POST'])
@admin_enabled_required
def admin_login():
    if request.method == 'POST':
        username = request.form.get('username')
        password = request.form.get('password')

        conn = get_db()
        with conn.cursor() as cursor:
            cursor.execute('SELECT * FROM users WHERE username = %s', (username,))
            user = cursor.fetchone()
        conn.close()

        if user and check_password_hash(user['password'], password):
            session['user_id'] = user['id']
            session['username'] = user['username']
            session['name'] = user['name']
            session['role'] = user['role']
            session['unit'] = user['unit']

            record_audit('Login Admin', user['name'], '-', 'Petugas berhasil login ke sistem.', 'emerald')
            return redirect(url_for('admin'))
        else:
            return render_template('login.html', error='Username atau Password salah!')

    if 'user_id' in session:
        return redirect(url_for('admin'))
    return render_template('login.html')


# 3. Logout Petugas Admin
@app.get('/admin/logout')
@admin_enabled_required
def admin_logout():
    user_name = session.get('name', 'Petugas')
    record_audit('Logout Admin', user_name, '-', 'Petugas keluar dari sistem.', 'amber')
    session.clear()
    return redirect(url_for('admin_login'))


# 4. Halaman Dashboard Admin (Wajib Login, aktif hanya jika ENABLE_ADMIN=true)
@app.get('/admin')
@login_required
def admin():
    return render_template('admin.html', user=session)


# =====================================================================
# ======================== REST API AI, MEDIA & TICKETS ===============
# =====================================================================

@app.get('/api/media/<media_id>')
def serve_media(media_id):
    safe_id = os.path.basename(media_id)
    try:
        conn = get_db()
        with conn.cursor() as cursor:
            cursor.execute('SELECT mime_type, data FROM media WHERE id = %s', (safe_id,))
            row = cursor.fetchone()
        conn.close()
        if row and row.get('data') is not None:
            return Response(
                bytes(row['data']),
                mimetype=row.get('mime_type') or 'image/jpeg',
                headers={'Cache-Control': 'public, max-age=31536000, immutable'}
            )
    except Exception as e:
        print(f"[Media Read Error] {e}")

    local_path = os.path.join(UPLOAD_DIR, safe_id)
    if os.path.isfile(local_path):
        ext = os.path.splitext(safe_id)[1].lower().lstrip('.')
        mime = f'image/{"jpeg" if ext in ("jpg", "jpeg") else (ext or "jpeg")}'
        with open(local_path, 'rb') as f:
            return Response(f.read(), mimetype=mime)

    abort(404)


# Endpoint Inferensi Model AI (YOLO best.pt)
@app.post('/api/predict-damage')
def api_predict_damage():
    data = request.get_json(force=True)
    photo_b64 = data.get('photo')
    if not photo_b64:
        return jsonify({'error': 'Foto tidak ditemukan'}), 400

    try:
        ml_result = detector.predict_from_base64(photo_b64)
        return jsonify({'ok': True, 'ml': ml_result})
    except Exception as e:
        print(f"[Error Inferensi AI] {e}")
        return jsonify({'ok': False, 'error': str(e)}), 500


@app.get('/api/tickets')
@login_required
def get_tickets():
    conn = get_db()
    with conn.cursor() as cursor:
        cursor.execute('SELECT * FROM tickets ORDER BY created_at DESC')
        rows = cursor.fetchall()
    conn.close()

    result = []
    for r in rows:
        t = dict(r)
        t['createdAt'] = normalize_timestamp_ms(r.get('created_at'))
        t['ml'] = {
            'status': 'done',
            'verified': bool(t['ml_verified']),
            'detections': json.loads(t['ml_detections']) if t['ml_detections'] else []
        }
        result.append(t)
    return jsonify(result)


@app.post('/api/tickets')
def create_ticket():
    t = request.get_json(force=True)
    if not t.get('nama') or not t.get('keterangan'):
        return jsonify({'error': 'Data laporan belum lengkap'}), 400

    photo_path = image_store(t.get('photo'), 'report')
    created_at = int(t.get('createdAt') or datetime.now().timestamp() * 1000)

    # Ambil data hasil analisis AI dari frontend
    ml_data = t.get('ml') or {}
    detections = ml_data.get('detections', [])
    severity = ml_data.get('overall_severity', 'Sedang')
    ml_json = json.dumps(detections)

    conn = get_db()
    with conn.cursor() as cursor:
        ticket_number = _generate_unique_ticket_number(cursor, t.get('number'))
        cursor.execute('''
            INSERT INTO tickets 
            (number, nama, lokasi, keterangan, upt, lat, lng, acc, method, status, severity, photo, photo_source, ml_detections, created_at)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        ''', (
            ticket_number, t.get('nama'), t.get('lokasi'), t.get('keterangan'),
            t.get('upt', 'UPT PJJ Surabaya'), t.get('lat'), t.get('lng'),
            t.get('acc'), t.get('method'), 'diterima', severity, photo_path,
            t.get('photoSource', 'kamera'), ml_json, created_at
        ))
    conn.close()

    record_audit(
        'Laporan Warga Masuk',
        'Sistem (Portal Warga)',
        ticket_number,
        f"Laporan baru dari {t.get('nama')} di {t.get('lokasi')} - Terdeteksi {severity} ({len(detections)} objek)",
        'amber'
    )
    return jsonify({'ok': True, 'number': ticket_number}), 201


def _lookup_ticket_response(raw_number):
    q = (raw_number or '').strip().upper()
    if not q:
        return jsonify({'error': 'Nomor tiket wajib diisi'}), 400

    candidates = (q, q[1:]) if q.startswith('#') else (f'#{q}', q)

    conn = get_db()
    with conn.cursor() as cursor:
        cursor.execute(
            'SELECT * FROM tickets WHERE number = %s OR number = %s LIMIT 1',
            candidates
        )
        ticket = cursor.fetchone()
        if not ticket:
            conn.close()
            return jsonify({'error': 'Tiket tidak ditemukan'}), 404

        cursor.execute('SELECT * FROM evidences WHERE ticket_number = %s', (ticket['number'],))
        ev_rows = cursor.fetchall()
        cursor.execute('''
            SELECT details, timestamp FROM audit_logs
            WHERE (ticket_number = %s OR ticket_number = %s) AND action = 'Penolakan Laporan'
            ORDER BY id DESC LIMIT 1
        ''', candidates)
        reject_row = cursor.fetchone()
    conn.close()

    t = dict(ticket)
    t['lat'] = float(t['lat']) if t.get('lat') is not None else None
    t['lng'] = float(t['lng']) if t.get('lng') is not None else None
    t['createdAt'] = normalize_timestamp_ms(t.get('created_at'))
    t['evidence'] = {}
    for ev in ev_rows:
        t['evidence'][ev['phase']] = {'img': ev['img_url'], 'at': ev['taken_at'], 'by': ev['by_officer'], 'gps': ev['gps']}
    db_reason = (ticket.get('reject_reason') or '').strip()
    audit_reason = (reject_row['details'] if reject_row else '').strip()
    t['reject_reason'] = db_reason or audit_reason
    t['rejected_at'] = reject_row['timestamp'] if reject_row else ''
    if not t.get('status'):
        t['status'] = 'ditolak' if t['reject_reason'] else 'diterima'
    return jsonify(t)


@app.get('/api/ticket-lookup')
def ticket_lookup_query():
    return _lookup_ticket_response(request.args.get('number', ''))


@app.get('/api/tickets/<number>')
def ticket_lookup(number):
    return _lookup_ticket_response(number)


@app.post('/api/feedback')
def create_feedback():
    data = request.get_json(force=True)
    try:
        rating = int(data.get('rating', 0))
    except (TypeError, ValueError):
        rating = 0
    if rating < 1 or rating > 5:
        return jsonify({'error': 'Rating harus antara 1 sampai 5'}), 400

    comment = (data.get('text') or data.get('comment') or '').strip()
    ticket_number = (data.get('ticket_number') or '').strip() or None
    created_at = int(data.get('at') or datetime.now().timestamp() * 1000)

    conn = get_db()
    with conn.cursor() as cursor:
        cursor.execute(
            'INSERT INTO feedback (ticket_number, rating, comment, created_at) VALUES (%s, %s, %s, %s)',
            (ticket_number, rating, comment, created_at)
        )
    conn.close()
    return jsonify({'ok': True}), 201


@app.get('/api/feedback')
@login_required
def get_feedback():
    try:
        conn = get_db()
        with conn.cursor() as cursor:
            cursor.execute('SELECT id, ticket_number, rating, comment, comment AS text, created_at FROM feedback ORDER BY created_at DESC')
            rows = cursor.fetchall()
        conn.close()
        return jsonify(rows)
    except Exception as e:
        print(f"[Error Feedback] {e}")
        return jsonify([]), 500


# =====================================================================
# ==================== REST API STATE PANEL ADMIN =====================
# =====================================================================

def normalize_timestamp_ms(val):
    if val is None:
        return None
    if isinstance(val, datetime):
        return int(val.timestamp() * 1000)
    if isinstance(val, (int, float)):
        return int(val * 1000) if val < 10_000_000_000 else int(val)
    if isinstance(val, str):
        s = val.strip()
        if s.isdigit():
            num = int(s)
            return num * 1000 if num < 10_000_000_000 else num
        try:
            return int(datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp() * 1000)
        except Exception:
            return s
    return None


def _parse_epoch_ms(val):
    if val is None or val == '':
        return int(datetime.now().timestamp() * 1000)
    if isinstance(val, (int, float)):
        return int(val)
    s = str(val).strip()
    if s.isdigit():
        return int(s)
    try:
        dt = datetime.fromisoformat(s.replace('Z', '+00:00'))
        return int(dt.timestamp() * 1000)
    except Exception:
        return int(datetime.now().timestamp() * 1000)


def _format_gps(val):
    if isinstance(val, dict):
        lat = val.get('lat')
        lng = val.get('lng')
        if lat is not None and lng is not None:
            return f'{lat}, {lng}'
        return ''
    return str(val or '')


@app.get('/api/admin/state')
@login_required
def admin_state_get():
    conn = get_db()
    with conn.cursor() as cursor:
        cursor.execute('SELECT * FROM tickets ORDER BY created_at DESC')
        ticket_rows = cursor.fetchall()
        cursor.execute('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100')
        audit_rows = cursor.fetchall()
        cursor.execute('SELECT * FROM evidences')
        ev_rows = cursor.fetchall()
    conn.close()

    ev_map = {}
    for ev in ev_rows:
        ev_map.setdefault(ev['ticket_number'], {})[ev['phase']] = {
            'img': ev['img_url'], 'at': ev['taken_at'], 'by': ev['by_officer'], 'gps': ev['gps']
        }

    tickets = []
    for r in ticket_rows:
        t = {
            'number': r['number'],
            'nama': r['nama'],
            'kabupaten': r['lokasi'],
            'keterangan': r['keterangan'],
            'upt': r['upt'],
            'coords': {'lat': float(r['lat']) if r['lat'] is not None else None, 'lng': float(r['lng']) if r['lng'] is not None else None},
            'acc': r['acc'],
            'status': r['status'] or 'diterima',
            'rejectNotes': r.get('reject_reason') or '',
            'manualSeverity': r.get('manual_severity'),
            'photo': r['photo'],
            'photoSource': r['photo_source'],
            'createdAt': normalize_timestamp_ms(r.get('created_at')),
            'completedDate': r['completed_at'],
            'ml': {
                'status': 'done',
                'verified': bool(r['ml_verified']),
                'overall_severity': r['severity'] or 'Sedang',
                'detections': json.loads(r['ml_detections']) if r['ml_detections'] else []
            },
            'evidence': ev_map.get(r['number'], {})
        }
        tickets.append(t)

    audits = [{
        'id': f"LOG-{a['id']:03d}",
        'action': a['action'],
        'actor': a['actor'],
        'ticket': a['ticket_number'],
        'details': a['details'],
        'type': a['badge_type'],
        'timestamp': a['timestamp']
    } for a in audit_rows]

    return jsonify({'tickets': tickets, 'auditLogs': audits, 'adminNotifications': []})


@app.post('/api/admin/state')
@login_required
def admin_state_save():
    state = request.get_json(force=True)
    conn = get_db()
    with conn.cursor() as cursor:
        for t in state.get('tickets', []):
            photo = image_store(t.get('photo'), 'report')
            ml_verified = 1 if t.get('ml', {}).get('verified') else 0
            manual_sev = t.get('manualSeverity') or None
            effective_sev = manual_sev or (t.get('ml') or {}).get('overall_severity') or None
            st = (t.get('status') or 'diterima').strip().lower()
            reject_val = (t.get('rejectNotes') or t.get('reject_reason') or '').strip() if st == 'ditolak' else None

            completed_val = t.get('completedDate')
            if completed_val:
                if isinstance(completed_val, (int, float)):
                    completed_val = datetime.fromtimestamp(completed_val / 1000).strftime('%Y-%m-%d %H:%M:%S')
                elif isinstance(completed_val, str):
                    try:
                        completed_val = datetime.fromisoformat(completed_val.replace('Z', '+00:00')).strftime('%Y-%m-%d %H:%M:%S')
                    except Exception:
                        pass
            elif st == 'selesai':
                completed_val = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
            else:
                completed_val = None

            cursor.execute('''
                UPDATE tickets SET 
                status = %s,
                manual_severity = %s,
                severity = COALESCE(%s, severity),
                ml_verified = %s, 
                photo = COALESCE(%s, photo),
                completed_at = %s,
                reject_reason = %s
                WHERE number = %s
            ''', (st, manual_sev, effective_sev, ml_verified, photo, completed_val, reject_val, t.get('number')))

            for phase, ev in (t.get('evidence') or {}).items():
                if isinstance(ev, dict) and ev.get('img'):
                    img_path = image_store(ev['img'], 'evidence') or ev['img']
                    cursor.execute('SELECT id FROM evidences WHERE ticket_number = %s AND phase = %s', (t['number'], phase))
                    exists = cursor.fetchone()
                    taken_at = _parse_epoch_ms(ev.get('at'))
                    officer = ev.get('by') or session.get('name', 'Petugas')
                    gps_val = _format_gps(ev.get('gps'))
                    if exists:
                        cursor.execute('''
                            UPDATE evidences SET img_url = %s, taken_at = %s, by_officer = %s, gps = %s
                            WHERE id = %s
                        ''', (img_path, taken_at, officer, gps_val, exists['id']))
                    else:
                        cursor.execute('''
                            INSERT INTO evidences (ticket_number, phase, img_url, taken_at, by_officer, gps)
                            VALUES (%s, %s, %s, %s, %s, %s)
                        ''', (t['number'], phase, img_path, taken_at, officer, gps_val))

        for a in state.get('auditLogs', []):
            if isinstance(a, dict) and a.get('action'):
                cursor.execute(
                    'SELECT id FROM audit_logs WHERE ticket_number = %s AND action = %s AND details = %s',
                    (a.get('ticket', '-'), a.get('action'), a.get('details', ''))
                )
                if not cursor.fetchone():
                    wib_str = a.get('timestamp') or datetime.now().strftime('%Y-%m-%d %H:%M:%S WIB')
                    now_ms = int(datetime.now().timestamp() * 1000)
                    cursor.execute('''
                        INSERT INTO audit_logs (action, actor, ticket_number, details, badge_type, timestamp, created_at)
                        VALUES (%s, %s, %s, %s, %s, %s, %s)
                    ''', (a.get('action'), a.get('actor', session.get('name', 'Petugas')), a.get('ticket', '-'), a.get('details', ''), a.get('type', 'blue'), wib_str, now_ms))
    conn.close()
    return jsonify({'ok': True})


@app.post('/api/admin/audit')
@login_required
def admin_audit_create():
    data = request.get_json(force=True)
    record_audit(
        data.get('action') or 'Aktivitas Admin',
        data.get('actor') or session.get('name', 'Petugas'),
        data.get('ticket') or '-',
        data.get('details') or '-',
        data.get('type') or 'blue'
    )
    return jsonify({'ok': True}), 201


@app.post('/api/admin/ticket-delete')
@login_required
def admin_ticket_delete():
    data = request.get_json(force=True)
    number = (data.get('number') or '').strip()
    if not number:
        return jsonify({'error': 'Nomor tiket wajib diisi'}), 400

    conn = get_db()
    with conn.cursor() as cursor:
        cursor.execute('SELECT number, nama, lokasi, status FROM tickets WHERE number = %s', (number,))
        ticket = cursor.fetchone()
        if not ticket:
            conn.close()
            return jsonify({'error': 'Tiket tidak ditemukan'}), 404
        if ticket.get('status') != 'selesai':
            conn.close()
            return jsonify({'error': 'Hanya laporan berstatus selesai yang dapat dihapus'}), 400

        cursor.execute('DELETE FROM evidences WHERE ticket_number = %s', (number,))
        cursor.execute('DELETE FROM tickets WHERE number = %s', (number,))
    conn.close()

    record_audit(
        'Hapus Laporan',
        session.get('name', 'Administrator'),
        number,
        f"Laporan selesai dari {ticket.get('nama')} di {ticket.get('lokasi')} dihapus dari database",
        'rose'
    )
    return jsonify({'ok': True})


if __name__ == '__main__':
    port = int(os.environ.get('PORT', '5000'))
    debug = os.environ.get('FLASK_DEBUG', 'false').strip().lower() in ('1', 'true', 'yes')
    app.run(host='0.0.0.0', port=port, debug=debug)
