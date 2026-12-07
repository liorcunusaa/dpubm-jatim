// ============================================================================
// KAMERA REAL-TIME, WATERMARK & DETEKSI AI - PORTAL WARGA DPUBM JATIM
// ============================================================================

function updateStamp() {
  if ($('st-coord') && S.lat && S.lng) {
    $('st-coord').innerText = `LAT: ${S.lat.toFixed(6)} | LONG: ${S.lng.toFixed(6)}`;
  }
  if ($('st-time')) $('st-time').innerText = wib();
  if ($('st-number')) $('st-number').innerText = S.number;
}

setInterval(() => {
  if (S.step === 3) updateStamp();
}, 1000);

async function startCam() {
  if ($('cam-err')) $('cam-err').classList.add('hidden');
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return camFail('Browser tidak mendukung akses kamera langsung. Pastikan membuka lewat HTTPS/localhost dan izinkan akses kamera.');
  }

  try {
    stopCam();
    S.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
    if ($('cam')) $('cam').srcObject = S.stream;
  } catch (err) {
    camFail(err.name === 'NotAllowedError'
      ? 'Izin kamera ditolak. Berikan izin akses kamera pada browser Anda.'
      : 'Kamera tidak dapat diakses (' + (err.name || 'error') + ').');
  }
}

function camFail(m) {
  if ($('cam-err-msg')) $('cam-err-msg').innerText = m;
  if ($('cam-err')) $('cam-err').classList.remove('hidden');
}

function stopCam() {
  if (S.stream) {
    S.stream.getTracks().forEach(t => t.stop());
  }
  S.stream = null;
  const v = $('cam');
  if (v) v.srcObject = null;
}

function stampPhoto(src, w, h) {
  const targetRatio = 4 / 3;
  const srcRatio = w / h;
  let sx = 0, sy = 0, sw = w, sh = h;
  if (srcRatio > targetRatio) {
    sw = Math.round(h * targetRatio);
    sx = Math.round((w - sw) / 2);
  } else if (srcRatio < targetRatio) {
    sh = Math.round(w / targetRatio);
    sy = Math.round((h - sh) / 2);
  }

  const k = Math.min(1, 1024 / sw);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(sw * k));
  c.height = Math.max(1, Math.round(sh * k));
  const ctx = c.getContext('2d');

  ctx.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);

  const fs = Math.max(12, Math.round(c.width / 50));
  const coordTxt = (S.lat && S.lng) ? `LAT: ${S.lat.toFixed(6)} | LONG: ${S.lng.toFixed(6)}` : 'LOKASI: MANUAL MAP';
  const ln = [coordTxt, wib(), S.number];

  const bh = fs * (ln.length * 1.4 + 1.2);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.fillRect(0, c.height - bh, c.width, bh);

  ctx.font = `700 ${fs}px monospace`;
  ctx.fillStyle = '#ffffff';
  ln.forEach((t, i) => {
    ctx.fillText(t, fs, c.height - bh + (fs * 1.4 * (i + 1)) - (fs * 0.3));
  });

  return c.toDataURL('image/jpeg', 0.85);
}

async function analyzePhotoWithAI(photoDataUrl) {
  const modal = $('ai-scan-modal');
  const title = $('ai-scan-title');
  const desc = $('ai-scan-desc');
  const bar = $('ai-scan-progress');

  if (modal) {
    modal.classList.remove('hidden');
    if (title) title.innerText = 'Gambar Dimuat...';
    if (desc) desc.innerText = 'Menyiapkan citra untuk pemindaian sistem AI.';
    if (bar) bar.style.width = '35%';
  }

  await new Promise(r => setTimeout(r, 450));

  if (title) title.innerText = 'Diprediksi oleh AI...';
  if (desc) desc.innerText = 'Sistem AI sedang mendeteksi kerusakan jalan.';
  if (bar) bar.style.width = '75%';

  try {
    const res = await fetch('/api/predict-damage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ photo: photoDataUrl })
    });
    const data = await res.json();

    if (bar) bar.style.width = '100%';

    if (data.ok && data.ml) {
      S.ml = data.ml;
      if (data.ml.annotated_photo) {
        S.photo = data.ml.annotated_photo;
      }
    } else {
      S.ml = { status: 'done', verified: false, overall_severity: 'Sedang', detections: [] };
    }
  } catch (e) {
    console.error('Gagal koneksi analisis AI:', e);
    S.ml = { status: 'done', verified: false, overall_severity: 'Sedang', detections: [] };
  } finally {
    await new Promise(r => setTimeout(r, 350));
    if (modal) modal.classList.add('hidden');
  }
}

async function capture() {
  const v = $('cam');
  if (!S.stream || !v || !v.videoWidth) {
    toast('Kamera belum siap.');
    return;
  }

  S.photo = stampPhoto(v, v.videoWidth, v.videoHeight);
  S.photoSource = 'kamera';

  await analyzePhotoWithAI(S.photo);
  go(4);
}
