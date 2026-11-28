// ============================================================================
// SISTEM PELAPORAN PENGADUAN JALAN - DINAS PU BINA MARGA JAWA TIMUR
// Berkas: static/js/app.js
// ============================================================================

const $ = id => document.getElementById(id);
const esc = s => String(s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const wib = (d = new Date()) => d.toLocaleString('id-ID', {
  timeZone: 'Asia/Jakarta',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false
}).replace(/\./g, ':') + ' WIB';

// Notifikasi Toast
function toast(m) {
  const t = $('toast');
  if (!t) return;
  t.innerText = m;
  t.classList.remove('hidden');
  clearTimeout(toast.h);
  toast.h = setTimeout(() => t.classList.add('hidden'), 3500);
}

// Generator Nomor Tiket Otomatis
function newNumber() {
  const d = new Date();
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const dt = String(d.getDate()).padStart(2, '0');
  const rnd = String(Math.floor(Math.random() * 90000) + 10000);
  return `#JT-${yr}${mo}${dt}-${rnd}`;
}

// Cache Tiket Lokal
let ticketCache = [];
const loadT = () => ticketCache;
function saveT(a) { ticketCache = a; }

// State Utama Aplikasi Pelapor
const S = {
  method: 'presisi',
  lat: null,
  lng: null,
  acc: null,
  road: '',
  city: '',
  state: '',
  status: 'idle',
  photo: null,
  photoSource: 'kamera',
  number: newNumber(),
  step: 1,
  stream: null,
  rating: 0,
  rev: 0,
  ml: null,
  submitting: false
};

let map, marker, circle;

// ============================================================================
// TAB NAVIGATION & STEPPER
// ============================================================================

function showTab(t) {
  ['lapor', 'cek', 'evaluasi'].forEach(k => {
    const pane = $('pane-' + k);
    const tabBtn = $('tab-' + k);
    if (pane) pane.classList.toggle('hidden', k !== t);
    if (tabBtn) {
      tabBtn.className = 'flex-1 py-3.5 px-1 ' + (k === t
        ? 'text-blue-600 border-b-2 border-blue-600 bg-blue-50/50 font-bold'
        : 'hover:text-blue-600');
    }
  });

  if (t === 'lapor' && map) {
    setTimeout(() => map.invalidateSize(), 150);
  }
  if (t !== 'lapor') {
    stopCam();
  }
}

function renderStepper() {
  const stepper = $('stepper');
  if (!stepper) return;
  const labels = ['Lokasi', 'Data', 'Foto', 'Konfirmasi'];
  stepper.innerHTML = labels.map((l, i) => {
    const n = i + 1;
    const on = S.step >= n;
    return `
      <li class="flex-1 flex items-center gap-2 ${on ? 'text-blue-600' : ''}">
        <span class="w-6 h-6 shrink-0 rounded-full flex items-center justify-center text-[11px] ${on ? 'bg-blue-600 text-white' : 'bg-slate-200 text-slate-500'}">
          ${S.step > n ? '<i class="fa-solid fa-check"></i>' : n}
        </span>
        <span class="hidden sm:inline">${l}</span>
        <span class="flex-1 h-0.5 ${S.step > n ? 'bg-blue-600' : 'bg-slate-200'} ${n === 4 ? 'hidden' : ''}"></span>
      </li>
    `;
  }).join('');
  stepper.classList.toggle('hidden', S.step === 5);
}

function go(n) {
  if (n === 2 && S.status !== 'ok' && S.status !== 'approx') return;
  S.step = n;

  for (let i = 1; i <= 5; i++) {
    const stepEl = $('step-' + i);
    if (stepEl) stepEl.classList.toggle('hidden', i !== n);
  }
  renderStepper();
  stopCam();

  if (n === 1 && map) {
    setTimeout(() => map.invalidateSize(), 100);
  }

  if (n === 2) {
    if ($('f-number')) $('f-number').value = S.number;
    if ($('f-lokasi') && !$('f-lokasi').dataset.edited) {
      $('f-lokasi').value = locLabel();
    }
  }

  if (n === 3) {
    updateStamp();
    startCam();
  }

  if (n === 4) {
    // 1. Data Form & Foto
    if ($('c-photo')) $('c-photo').src = S.photo;
    if ($('c-number')) $('c-number').innerText = S.number;
    if ($('c-nama')) $('c-nama').innerText = $('f-nama') ? $('f-nama').value.trim() : '-';
    if ($('c-lokasi')) $('c-lokasi').innerText = $('f-lokasi') ? $('f-lokasi').value.trim() : '-';
    if ($('c-coord')) $('c-coord').innerText = (S.lat && S.lng) ? `${S.lat.toFixed(6)}, ${S.lng.toFixed(6)}` : '-';
    if ($('c-ket')) $('c-ket').innerText = $('f-ket') ? $('f-ket').value.trim() : '-';

    // 2. Render Seluruh Objek Kerusakan dari AI
    const listEl = $('c-ai-list');
    const badgeEl = $('c-ai-badge');
    const detections = (S.ml && S.ml.detections) ? S.ml.detections : [];

    if (badgeEl) {
      const sev = S.ml ? (S.ml.overall_severity || 'Sedang') : 'Sedang';
      badgeEl.innerText = `Kategori ${sev}`;
      badgeEl.className = 'text-[10.5px] font-bold px-2.5 py-0.5 rounded-full ' +
        (sev === 'Berat' ? 'bg-rose-600 text-white' : 'bg-blue-600 text-white');
    }

    if (listEl) {
      if (detections.length > 0) {
        listEl.innerHTML = detections.map((d, i) => `
          <div class="flex items-center justify-between p-2 rounded-xl bg-white border border-blue-100 text-xs shadow-xs">
            <span class="font-bold text-slate-800 flex items-center gap-2">
              <span class="w-5 h-5 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-[10px] font-black shrink-0">${i + 1}</span>
              <span class="truncate">${esc(d.label || d.cls)}</span>
            </span>
            <span class="font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md text-[11px] shrink-0 ml-2">
              ${d.confidence}%
            </span>
          </div>
        `).join('');
      } else {
        listEl.innerHTML = `
          <p class="text-xs text-slate-500 py-1 flex items-center gap-1.5">
            <i class="fa-solid fa-circle-info text-blue-500"></i>
            <span>Tidak ditemukan kerusakan struktural yang signifikan pada citra ini.</span>
          </p>
        `;
      }
    }
  }

  const laporEl = $('lapor');
  if (laporEl) {
    window.scrollTo({ top: laporEl.offsetTop - 70, behavior: 'smooth' });
  }
}

// ============================================================================
// PETA & GEOLOKASI (LEAFLET)
// ============================================================================

const mkIcon = c => L.divIcon({
  className: '',
  html: `<div class="pulse ${c}"></div>`,
  iconSize: [18, 18],
  iconAnchor: [9, 9]
});

function initMap() {
  if (!$('map')) return;
  map = L.map('map').setView([-7.2575, 112.7521], 12);
  const base = makeBaseLayers();
  base.def.addTo(map);
  L.control.layers(base.layers, null, { position: 'topright', collapsed: true }).addTo(map);

  map.on('click', e => {
    if (S.method === 'perkiraan') {
      setPos(e.latlng.lat, e.latlng.lng, null);
    }
  });

  setMethod('presisi');
}

function setMethod(m) {
  S.method = m;
  ['presisi', 'perkiraan'].forEach(k => {
    const on = k === m;
    const c = $('card-' + k);
    if (c) {
      c.className = 'cursor-pointer rounded-2xl p-4 border-2 flex items-center gap-3 transition ' +
        (on ? 'border-blue-600 bg-blue-50/40' : 'border-slate-200 bg-white hover:border-slate-300');
      const dot = c.querySelector('.dot');
      if (dot) {
        dot.className = 'dot w-5 h-5 rounded-full border-2 flex items-center justify-center ' +
          (on ? 'border-blue-600' : 'border-slate-300');
        const span = dot.querySelector('span');
        if (span) span.classList.toggle('hidden', !on);
      }
    }
  });

  if ($('box-presisi')) $('box-presisi').classList.toggle('hidden', m !== 'presisi');
  if ($('box-perkiraan')) $('box-perkiraan').classList.toggle('hidden', m !== 'perkiraan');

  if (marker && marker.dragging) {
    marker.dragging[m === 'perkiraan' ? 'enable' : 'disable']();
  }

  if (S.lat !== null) {
    if (m === 'presisi' && S.acc === null) {
      S.lat = null;
      clearMarker();
      S.status = 'idle';
    } else {
      evaluate();
    }
  }

  if (S.lat === null) S.status = 'idle';
  render();
}

function clearMarker() {
  if (marker && map) { map.removeLayer(marker); marker = null; }
  if (circle && map) { map.removeLayer(circle); circle = null; }
}

function locate() {
  if (!navigator.geolocation) {
    toast('Browser tidak mendukung sensor GPS. Gunakan metode Perkiraan.');
    return;
  }
  if ($('btn-locate-txt')) $('btn-locate-txt').innerText = 'Mendeteksi lokasi…';
  S.status = 'loading';
  render();

  navigator.geolocation.getCurrentPosition(
    p => {
      if ($('btn-locate-txt')) $('btn-locate-txt').innerText = 'Perbarui Lokasi';
      setPos(p.coords.latitude, p.coords.longitude, Math.round(p.coords.accuracy));
    },
    err => {
      if ($('btn-locate-txt')) $('btn-locate-txt').innerText = 'Deteksi Lokasi Saya';
      S.status = 'idle';
      render();
      toast(err.code === 1
        ? 'Izin GPS ditolak. Aktifkan izin lokasi atau gunakan metode Perkiraan.'
        : 'Gagal mendeteksi lokasi GPS. Coba lagi atau gunakan Perkiraan.');
    },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
  );
}

function setPos(lat, lng, acc, keepZoom) {
  S.lat = lat;
  S.lng = lng;
  S.acc = acc;
  S.road = '';
  S.city = '';
  S.state = '';
  S.status = 'loading';

  if (!marker && map) {
    marker = L.marker([lat, lng], {
      icon: mkIcon('blue'),
      draggable: S.method === 'perkiraan'
    }).addTo(map);

    marker.on('dragend', () => {
      const p = marker.getLatLng();
      setPos(p.lat, p.lng, null, true);
    });
  } else if (marker) {
    marker.setLatLng([lat, lng]);
  }

  if (circle && map) { map.removeLayer(circle); circle = null; }
  if (acc && map) {
    circle = L.circle([lat, lng], {
      radius: acc,
      color: '#3b82f6',
      fillColor: '#60a5fa',
      fillOpacity: 0.25,
      weight: 1.5
    }).addTo(map);
  }

  if (!keepZoom && map) {
    map.setView([lat, lng], acc && acc > 300 ? 14 : 17);
  }
  render();

  const currentRev = ++S.rev;
  revGeo(lat, lng).then(g => {
    if (currentRev !== S.rev) return;
    S.road = g.road;
    S.city = g.city;
    S.state = g.state;
    evaluate();
  });
}

async function revGeo(lat, lng) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&accept-language=id&lat=${lat}&lon=${lng}`);
    if (!r.ok) throw 0;
    const a = (await r.json()).address || {};
    return {
      road: a.road || a.neighbourhood || a.suburb || a.village || '',
      city: a.city || a.town || a.county || a.city_district || a.municipality || '',
      state: a.state || a.region || ''
    };
  } catch (e) {}

  try {
    const r = await fetch(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}`);
    const p = (((await r.json()).features || [])[0] || {}).properties || {};
    return {
      road: p.street || p.name || '',
      city: p.city || p.county || p.district || '',
      state: p.state || ''
    };
  } catch (e) {}

  return { road: '', city: '', state: '' };
}

function evaluate() {
  const inJT = S.lat > -8.85 && S.lat < -6.7 && S.lng > 110.85 && S.lng < 114.7;
  const stOk = !S.state || /jawa timur|east java/i.test(S.state);

  if (!inJT || !stOk) {
    S.status = 'out';
  } else if (S.method === 'presisi' && S.acc > 500) {
    S.status = 'inaccurate';
  } else {
    S.status = S.method === 'presisi' ? 'ok' : 'approx';
  }
  render();
}

function locLabel() {
  const r = S.road
    ? (/^jl\.?|jalan/i.test(S.road) ? S.road : 'Jl. ' + S.road)
    : `Ruas jalan (${S.lat.toFixed(5)}, ${S.lng.toFixed(5)})`;
  return S.city ? `${r}, ${S.city}` : r;
}

const BN = {
  idle:       ['bg-slate-50 border-slate-200 text-slate-600', 'fa-circle-info text-slate-400', 'Belum ada lokasi', 'Pilih metode lokasi, lalu tentukan titik kerusakan di peta.'],
  loading:    ['bg-blue-50 border-blue-200 text-blue-800', 'fa-spinner fa-spin text-blue-500', 'Mendeteksi lokasi…', 'Mohon tunggu, sedang membaca posisi dan nama jalan.'],
  ok:         ['bg-emerald-50 border-emerald-200 text-emerald-800', 'fa-circle-check text-emerald-500', 'GPS Aktif dan Akurat', 'Lokasi Anda terdeteksi dengan tepat.'],
  approx:     ['bg-sky-50 border-sky-200 text-sky-800', 'fa-map-pin text-sky-500', 'Lokasi Dipilih di Peta', 'Geser pin atau klik peta untuk menyesuaikan titik kerusakan.'],
  inaccurate: ['bg-amber-50 border-amber-200 text-amber-800', 'fa-triangle-exclamation text-amber-500', 'GPS Tidak Akurat', 'Akurasi terlalu rendah. Coba deteksi ulang atau gunakan metode Perkiraan.'],
  out:        ['bg-rose-50 border-rose-200 text-rose-800', 'fa-circle-xmark text-rose-500', 'Bukan Kewenangan PU', 'Posisi tidak cocok dengan data jalan kewenangan Pemerintah Kota Surabaya.']
};

function render() {
  const b = BN[S.status] || BN.idle;
  if ($('banner')) {
    $('banner').className = 'rounded-2xl p-3 flex items-start gap-3 border ' + b[0];
    $('banner').innerHTML = `<i class="fa-solid ${b[1]} text-xl mt-0.5"></i><div><b class="block text-sm">${b[2]}</b><span class="text-xs">${b[3]}</span></div>`;
  }

  const has = S.lat !== null;
  if ($('info-box')) $('info-box').classList.toggle('hidden', !has);

  if (has) {
    if ($('i-road')) $('i-road').innerText = S.status === 'loading' ? 'Mencari…' : (S.road ? locLabel() : 'Tidak terdeteksi');
    if ($('i-coord')) $('i-coord').innerText = `${S.lat.toFixed(6)}, ${S.lng.toFixed(6)}`;
    if ($('i-acc')) $('i-acc').innerText = S.acc ? `${S.acc} m ${S.acc > 500 ? '(kurang akurat)' : ''}` : 'Titik manual';
  }

  if ($('out-note')) $('out-note').classList.toggle('hidden', S.status !== 'out');
  if (marker) {
    marker.setIcon(mkIcon(S.status === 'out' || S.status === 'inaccurate' ? 'red' : 'blue'));
  }
  if ($('btn-next-1')) {
    $('btn-next-1').disabled = !(S.status === 'ok' || S.status === 'approx');
  }
}

async function searchPlace(e) {
  if (e && e.preventDefault) e.preventDefault();
  const qEl = $('q-place');
  const q = qEl ? qEl.value.trim() : '';
  if (!q) return;

  let pt = null;
  try {
    const r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=id&accept-language=id&q=' + encodeURIComponent(q + ' Jawa Timur'));
    if (!r.ok) throw 0;
    const d = await r.json();
    if (d.length) pt = [parseFloat(d[0].lat), parseFloat(d[0].lon)];
  } catch (err) {
    try {
      const r = await fetch('https://photon.komoot.io/api/?limit=1&lat=-7.5&lon=112.4&q=' + encodeURIComponent(q + ' Jawa Timur'));
      const f = ((await r.json()).features || [])[0];
      if (f) pt = [f.geometry.coordinates[1], f.geometry.coordinates[0]];
    } catch (e2) {
      toast('Pencarian gagal. Periksa koneksi internet Anda.');
      return;
    }
  }

  if (!pt) {
    toast('Lokasi tidak ditemukan. Coba kata kunci lain atau pilih langsung di peta.');
    return;
  }
  setPos(pt[0], pt[1], null);
}

// ============================================================================
// FORM HANDLING
// ============================================================================

function submitForm(e) {
  if (e && e.preventDefault) e.preventDefault();
  go(3);
}

// ============================================================================
// KAMERA & WATERMARK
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
    return camFail('Browser tidak mendukung akses kamera langsung. Buka lewat HTTPS/localhost atau unggah gambar dari galeri.');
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

function stampPhoto(src, w, h, uploaded) {
  const k = Math.min(1, 1024 / w);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const ctx = c.getContext('2d');

  ctx.drawImage(src, 0, 0, c.width, c.height);

  const fs = Math.max(12, Math.round(c.width / 50));
  const coordTxt = (S.lat && S.lng) ? `LAT: ${S.lat.toFixed(6)} | LONG: ${S.lng.toFixed(6)}` : 'LOKASI: MANUAL MAP';
  const ln = [coordTxt, wib(), S.number];
  if (uploaded) ln.unshift('DOKUMEN FOTO UNGGAHAN');

  const bh = fs * (ln.length * 1.4 + 1.2);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.fillRect(0, c.height - bh, c.width, bh);

  ctx.font = `700 ${fs}px monospace`;
  ln.forEach((t, i) => {
    ctx.fillStyle = (uploaded && i === 0) ? '#f59e0b' : '#ffffff';
    ctx.fillText(t, fs, c.height - bh + (fs * 1.4 * (i + 1)) - (fs * 0.3));
  });

  return c.toDataURL('image/jpeg', 0.85);
}

// ============================================================================
// MODAL SCAN & PREDIKSI SISTEM AI
// ============================================================================

async function analyzePhotoWithAI(photoDataUrl) {
  const modal = $('ai-scan-modal');
  const title = $('ai-scan-title');
  const desc = $('ai-scan-desc');
  const bar = $('ai-scan-progress');

  // Tahap 1: Gambar Dimuat
  if (modal) {
    modal.classList.remove('hidden');
    if (title) title.innerText = "Gambar Dimuat...";
    if (desc) desc.innerText = "Menyiapkan citra untuk pemindaian sistem AI.";
    if (bar) bar.style.width = "35%";
  }

  await new Promise(r => setTimeout(r, 450));

  // Tahap 2: Diprediksi oleh AI
  if (title) title.innerText = "Diprediksi oleh AI...";
  if (desc) desc.innerText = "Sistem AI sedang mendeteksi kerusakan jalan.";
  if (bar) bar.style.width = "75%";

  try {
    const res = await fetch('/api/predict-damage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ photo: photoDataUrl })
    });
    const data = await res.json();

    if (bar) bar.style.width = "100%";

    if (data.ok && data.ml) {
      S.ml = data.ml;
      if (data.ml.annotated_photo) {
        S.photo = data.ml.annotated_photo;
      }
    } else {
      S.ml = { status: 'done', verified: false, overall_severity: 'Sedang', detections: [] };
    }
  } catch (e) {
    console.error("Gagal koneksi analisis AI:", e);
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

  // 1. Ambil foto dan tempel watermark stempel
  S.photo = stampPhoto(v, v.videoWidth, v.videoHeight, false);
  S.photoSource = 'kamera';

  // 2. Jalankan interaksi scanning & inferensi AI
  await analyzePhotoWithAI(S.photo);

  // 3. Masuk ke step konfirmasi
  go(4);
}

function uploadPhoto(input) {
  const f = input.files && input.files[0];
  input.value = '';
  if (!f) return;

  if (!/^image\/(jpeg|png|webp)$/i.test(f.type)) {
    toast('⚠️ Format berkas tidak didukung. Gunakan JPG, PNG, atau WebP.');
    return;
  }
  if (f.size > 10 * 1024 * 1024) {
    toast('⚠️ Ukuran foto maksimal 10 MB.');
    return;
  }

  const img = new Image();
  const url = URL.createObjectURL(f);

  img.onload = async () => {
    // 1. Watermark foto
    S.photo = stampPhoto(img, img.naturalWidth, img.naturalHeight, true);
    S.photoSource = 'unggah';
    URL.revokeObjectURL(url);

    // 2. Jalankan interaksi scanning & inferensi AI
    await analyzePhotoWithAI(S.photo);

    // 3. Masuk ke step konfirmasi
    go(4);
  };

  img.onerror = () => {
    URL.revokeObjectURL(url);
    toast('⚠️ Berkas gambar tidak dapat dibaca.');
  };
  img.src = url;
}

// ============================================================================
// PENGIRIMAN DATA LAPORAN
// ============================================================================

function setSubmitLoading(active, stage) {
  S.submitting = active;
  const btnSubmit = $('btn-submit-report');
  const btnRetake = $('btn-retake-4');
  const modal = $('submit-loading-modal');
  const title = $('submit-loading-title');
  const desc = $('submit-loading-desc');
  const bar = $('submit-loading-progress');
  const pct = $('submit-loading-pct');
  const icon = $('submit-loading-icon');

  if (btnSubmit) {
    btnSubmit.disabled = active;
    btnSubmit.innerHTML = active
      ? '<i class="fa-solid fa-spinner fa-spin mr-1.5"></i> Mengirim...'
      : '<i class="fa-solid fa-paper-plane mr-1.5"></i> Kirim Laporan';
  }
  if (btnRetake) btnRetake.disabled = active;

  const setStep = (idx, state) => {
    const row = $('sub-step-' + idx);
    if (!row) return;
    const badge = row.querySelector('span');
    if (state === 'done') {
      row.className = 'flex items-center gap-2.5 text-emerald-700 font-semibold transition-all';
      if (badge) {
        badge.className = 'w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0 text-[10px]';
        badge.innerHTML = '<i class="fa-solid fa-check"></i>';
      }
    } else if (state === 'active') {
      row.className = 'flex items-center gap-2.5 text-slate-800 font-semibold transition-all';
      if (badge) {
        badge.className = 'w-5 h-5 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0 text-[10px]';
        badge.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
      }
    } else {
      row.className = 'flex items-center gap-2.5 text-slate-400 transition-all';
      if (badge) {
        badge.className = 'w-5 h-5 rounded-full bg-slate-200/80 text-slate-400 flex items-center justify-center shrink-0 text-[10px]';
        badge.innerHTML = '<i class="fa-regular fa-circle"></i>';
      }
    }
  };

  if (modal) {
    modal.classList.toggle('hidden', !active);
    if (active && stage) {
      const stepNum = stage.step || 1;
      if (title) title.innerText = stage.title || 'Mengirim Laporan...';
      if (desc) desc.innerText = stage.desc || 'Mohon tunggu, sedang memproses pengaduan Anda.';
      if (bar) bar.style.width = stage.width || '40%';
      if (pct) pct.innerText = stage.width || '40%';
      if (icon) {
        icon.className = stepNum >= 4
          ? 'fa-solid fa-circle-check text-lg'
          : 'fa-solid fa-paper-plane text-lg';
      }
      setStep(1, stepNum > 1 ? 'done' : 'active');
      setStep(2, stepNum > 2 ? 'done' : (stepNum === 2 ? 'active' : 'pending'));
      setStep(3, stepNum > 3 ? 'done' : (stepNum === 3 ? 'active' : 'pending'));
    } else if (!active) {
      if (bar) bar.style.width = '40%';
      if (pct) pct.innerText = '40%';
      if (icon) icon.className = 'fa-solid fa-paper-plane text-lg';
      setStep(1, 'active');
      setStep(2, 'pending');
      setStep(3, 'pending');
    }
  }
}

function submitReport() {
  if (S.submitting) return;

  const namaVal = $('f-nama') ? $('f-nama').value.trim() : '';
  const lokasiVal = $('f-lokasi') ? $('f-lokasi').value.trim() : '';
  const ketVal = $('f-ket') ? $('f-ket').value.trim() : '';

  if (!namaVal || !lokasiVal || !ketVal) {
    toast('⚠️ Lengkapi seluruh formulir pengaduan Anda.');
    return;
  }

  const uptCity = (S.city || '').replace(/^(Kota|Kabupaten)\s+/i, '').trim();
  const uptTarget = uptCity ? `UPT PJJ ${uptCity}` : 'UPT PJJ Surabaya';

  const payload = {
    number: S.number,
    nama: namaVal,
    lokasi: lokasiVal,
    keterangan: ketVal,
    lat: S.lat,
    lng: S.lng,
    acc: S.acc,
    method: S.method,
    upt: uptTarget,
    status: 'diterima',
    createdAt: Date.now(),
    photo: S.photo,
    photoSource: S.photoSource || 'kamera',
    ml: S.ml || { status: 'done', verified: false, overall_severity: 'Sedang', detections: [] }
  };

  setSubmitLoading(true, {
    step: 1,
    title: 'Mengirim Laporan...',
    desc: 'Mengunggah foto kerusakan dan titik koordinat.',
    width: '40%'
  });

  const stageTimer1 = setTimeout(() => {
    if (S.submitting) {
      setSubmitLoading(true, {
        step: 2,
        title: 'Menyimpan ke Database...',
        desc: 'Sedang mengamankan data laporan Anda.',
        width: '72%'
      });
    }
  }, 900);

  const stageTimer2 = setTimeout(() => {
    if (S.submitting) {
      setSubmitLoading(true, {
        step: 3,
        title: 'Menerbitkan Nomor Tiket...',
        desc: 'Hampir selesai, menyiapkan ringkasan tiket.',
        width: '90%'
      });
    }
  }, 2200);

  fetch('/api/tickets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  })
  .then(async r => {
    if (!r.ok) {
      const err = await r.json().catch(() => ({}));
      throw new Error(err.error || 'Gagal menyimpan laporan.');
    }
    return r.json();
  })
  .then(async res => {
    const finalNumber = (res && res.number) ? res.number : payload.number;
    payload.number = finalNumber;
    S.number = finalNumber;
    ticketCache.unshift(payload);
    if ($('ok-number')) $('ok-number').innerText = finalNumber;
    setSubmitLoading(true, {
      step: 4,
      title: 'Laporan Terkirim!',
      desc: 'Nomor laporan Anda berhasil diterbitkan.',
      width: '100%'
    });
    await new Promise(r => setTimeout(r, 450));
    go(5);
  })
  .catch(err => {
    toast('⚠️ ' + err.message);
  })
  .finally(() => {
    clearTimeout(stageTimer1);
    clearTimeout(stageTimer2);
    setSubmitLoading(false);
  });
}

function newReport() {
  S.number = newNumber();
  S.photo = null;
  S.lat = null;
  S.lng = null;
  S.acc = null;
  S.status = 'idle';
  S.ml = null;

  clearMarker();
  if ($('f-nama')) $('f-nama').value = '';
  if ($('f-ket')) $('f-ket').value = '';
  if ($('cnt')) $('cnt').innerText = '0/500';
  if ($('f-lokasi')) {
    delete $('f-lokasi').dataset.edited;
    $('f-lokasi').value = '';
  }

  setMethod('presisi');
  go(1);
}

function viewStatus() {
  showTab('cek');
  const okNum = $('ok-number');
  if (okNum && $('q-number')) {
    $('q-number').value = okNum.innerText;
    lookup();
  }
}

function copyNumber() {
  const okNum = $('ok-number');
  if (!okNum) return;
  const txt = okNum.innerText;
  const btn = $('btn-copy-number');

  const done = () => {
    if (btn) btn.innerHTML = '<i class="fa-solid fa-check"></i>';
    toast('✓ Nomor laporan disalin: ' + txt);
    setTimeout(() => {
      if (btn) btn.innerHTML = '<i class="fa-regular fa-copy"></i>';
    }, 2000);
  };

  const fallback = () => {
    const ta = document.createElement('textarea');
    ta.value = txt;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      done();
    } catch (e) {
      toast('Gagal menyalin otomatis. Nomor: ' + txt);
    }
    ta.remove();
  };

  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(txt).then(done, fallback);
  } else {
    fallback();
  }
}

// ============================================================================
// PELACAKAN STATUS TIKET OLEH WARGA
// ============================================================================

function lookup(e) {
  if (e && e.preventDefault) e.preventDefault();
  const qEl = $('q-number');
  const q = qEl ? qEl.value.trim() : '';
  if (!q) return;

  const resultContainer = $('ticket-result');
  if (resultContainer) {
    resultContainer.innerHTML = '<div class="p-4 text-center text-xs text-slate-500"><i class="fa-solid fa-spinner fa-spin mr-2"></i>Mencari status tiket...</div>';
  }

  fetch('/api/ticket-lookup?number=' + encodeURIComponent(q))
    .then(async r => {
      if (!r.ok) {
        const msg = r.status === 404
          ? 'Nomor laporan tidak ditemukan. Pastikan nomor tiket yang Anda masukkan sudah sesuai.'
          : 'Terjadi gangguan pada server saat mencari tiket. Silakan coba lagi.';
        throw new Error(msg);
      }
      return r.json();
    })
    .then(showTicket)
    .catch(err => {
      if (resultContainer) {
        resultContainer.innerHTML = `
          <div class="bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl p-3 flex items-center gap-2">
            <i class="fa-solid fa-circle-xmark text-sm shrink-0"></i>
            <span>${esc(err && err.message ? err.message : 'Nomor laporan tidak ditemukan. Pastikan nomor tiket yang Anda masukkan sudah sesuai.')}</span>
          </div>
        `;
      }
    });
}

function showTicket(t) {
  const resultContainer = $('ticket-result');
  if (!resultContainer) return;

  const order = ['diterima', 'diproses', 'selesai'];
  const idx = order.indexOf(t.status);

  const steps = [
    ['Laporan Diterima Sistem', `Nomor tiket pengaduan: ${t.number}`],
    ['Sedang Diproses UPT', `Petugas ${t.upt || 'UPT Terkait'} menangani lokasi`],
    ['Selesai Dikerjakan', 'Penanganan jalan telah tuntas diperbaiki']
  ];

  const timelineHtml = steps.map((s, i) => `
    <div class="flex items-start gap-2.5 ${i <= idx ? '' : 'opacity-40'}">
      <div class="w-6 h-6 rounded-full ${i <= idx ? 'bg-blue-600 text-white' : 'bg-slate-200 text-slate-500'} flex items-center justify-center shrink-0 text-[11px] font-bold mt-0.5">
        ${i <= idx ? '<i class="fa-solid fa-check"></i>' : i + 1}
      </div>
      <div>
        <p class="font-bold text-xs text-slate-800">${s[0]}</p>
        <p class="text-[11px] text-slate-500">${esc(s[1])}</p>
      </div>
    </div>
  `).join('');

  const evidenceBtn = (t.status === 'selesai' && t.evidence && t.evidence.selesai)
    ? `
      <button onclick="$('repair-img').src=this.dataset.src; $('modal-repair').classList.remove('hidden');" 
              data-src="${t.evidence.selesai.img}" 
              class="w-full bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold text-xs py-2.5 rounded-xl border border-emerald-200 transition flex items-center justify-center gap-2">
        <i class="fa-solid fa-camera"></i>
        <span>Lihat Bukti Foto Selesai Perbaikan</span>
      </button>
    `
    : '';

  resultContainer.innerHTML = `
    <div class="bg-white border border-slate-200 rounded-2xl p-4 space-y-3.5 shadow-sm text-xs">
      <div class="flex items-center justify-between border-b border-slate-100 pb-2.5">
        <b class="text-xs font-mono text-slate-900">${esc(t.number)}</b>
        <span class="bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider">
          ${esc(t.status)}
        </span>
      </div>

      ${t.photo ? `<div class="rounded-xl overflow-hidden border border-slate-200"><img src="${t.photo}" class="w-full object-cover max-h-56" alt="Foto kerusakan"></div>` : ''}

      <div class="space-y-1 text-slate-600 leading-relaxed text-[11.5px]">
        <div><span class="text-slate-400">Pelapor:</span> <b class="text-slate-800">${esc(t.nama)}</b></div>
        <div><span class="text-slate-400">Lokasi:</span> <b class="text-slate-800">${esc(t.lokasi)}</b></div>
        <div><span class="text-slate-400">Pelaksana:</span> <b class="text-blue-700">${esc(t.upt || '-')}</b></div>
        <div><span class="text-slate-400">Tanggal:</span> <b class="text-slate-700">${wib(new Date(t.createdAt))}</b></div>
        ${t.lat && t.lng ? `
          <a class="text-blue-600 font-semibold inline-flex items-center gap-1 mt-1 hover:underline" target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=${t.lat}&mlon=${t.lng}#map=18/${t.lat}/${t.lng}">
            <i class="fa-solid fa-map-location-dot"></i> Buka Titik di Peta Eksternal
          </a>
        ` : ''}
      </div>

      <div class="space-y-3 pt-2 border-t border-slate-100">
        ${timelineHtml}
      </div>

      ${evidenceBtn}
    </div>
  `;
}

// ============================================================================
// EVALUASI MASYARAKAT
// ============================================================================

function drawStars() {
  const container = $('stars');
  if (!container) return;
  container.innerHTML = [1, 2, 3, 4, 5].map(i => `
    <i onclick="S.rating=${i}; drawStars();" class="fa-solid fa-star text-lg cursor-pointer transition ${i <= S.rating ? 'text-amber-400' : 'text-slate-200'}"></i>
  `).join('');
}

function sendFeedback(e) {
  if (e && e.preventDefault) e.preventDefault();
  if (!S.rating) {
    toast('Pilih tingkat kepuasan (bintang) terlebih dahulu.');
    return;
  }

  const fbTxt = $('fb-text') ? $('fb-text').value.trim() : '';

  fetch('/api/feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rating: S.rating, text: fbTxt, at: Date.now() })
  })
  .then(async r => {
    if (!r.ok) {
      const err = await r.json().catch(() => ({}));
      throw new Error(err.error || 'Evaluasi gagal disimpan.');
    }
    return r.json();
  })
  .then(() => {
    S.rating = 0;
    drawStars();
    if ($('fb-text')) $('fb-text').value = '';
    toast('✓ Terima kasih! Penilaian Anda berhasil dikirim.');
  })
  .catch(err => {
    toast('⚠️ ' + (err.message || 'Evaluasi gagal disimpan. Periksa koneksi Anda.'));
  });
}

// ============================================================================
// BASE LAYER PETA LEAFLET
// ============================================================================

function makeBaseLayers() {
  const isWeb = location.protocol === 'http:' || location.protocol === 'https:';
  const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '© OpenStreetMap contributors'
  });
  const esri = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19,
    attribution: 'Tiles © Esri'
  });
  const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19,
    attribution: 'Tiles © Esri'
  });

  return {
    def: isWeb ? osm : esri,
    layers: {
      'Peta Jalan (OSM)': osm,
      'Peta Jalan (Esri)': esri,
      'Citra Satelit (Esri)': sat
    }
  };
}

// ============================================================================
// INISIALISASI
// ============================================================================

document.addEventListener('DOMContentLoaded', () => {
  initMap();
  renderStepper();
  showTab('lapor');
  drawStars();
});