// ============================================================================
// CORE HELPERS, STATE & NAVIGATION - PORTAL WARGA DPUBM JATIM
// ============================================================================

const $ = id => document.getElementById(id);
const esc = s => String(s || '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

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

function toast(m) {
  const t = $('toast');
  if (!t) return;
  t.innerText = m;
  t.classList.remove('hidden');
  clearTimeout(toast.h);
  toast.h = setTimeout(() => t.classList.add('hidden'), 3500);
}

function newNumber() {
  const d = new Date();
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const dt = String(d.getDate()).padStart(2, '0');
  const rnd = String(Math.floor(Math.random() * 90000) + 10000);
  return `#JT-${yr}${mo}${dt}-${rnd}`;
}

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

function renderStep4Results() {
  if ($('c-photo')) $('c-photo').src = S.photo;
  if ($('c-number')) $('c-number').innerText = S.number;
  if ($('c-nama')) $('c-nama').innerText = $('f-nama') ? $('f-nama').value.trim() : '-';
  if ($('c-lokasi')) $('c-lokasi').innerText = $('f-lokasi') ? $('f-lokasi').value.trim() : '-';
  if ($('c-coord')) $('c-coord').innerText = (S.lat && S.lng) ? `${S.lat.toFixed(6)}, ${S.lng.toFixed(6)}` : '-';
  if ($('c-ket')) $('c-ket').innerText = $('f-ket') ? $('f-ket').value.trim() : '-';

  const listEl = $('c-ai-list');
  const badgeEl = $('c-ai-badge');
  const detections = (S.ml && S.ml.detections) ? S.ml.detections : [];
  const hasDamage = detections.length > 0;

  if (badgeEl) {
    const sev = S.ml ? (S.ml.overall_severity || 'Sedang') : 'Sedang';
    badgeEl.innerText = hasDamage ? `Kategori ${sev}` : 'Tidak Terdeteksi';
    badgeEl.className = 'text-[10.5px] font-bold px-2.5 py-0.5 rounded-full ' +
      (!hasDamage
        ? 'bg-slate-200 text-slate-700'
        : (sev === 'Berat' ? 'bg-rose-600 text-white' : 'bg-blue-600 text-white'));
  }

  if (listEl) {
    if (hasDamage) {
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
        <p class="text-xs text-slate-600 py-1 flex items-start gap-1.5 leading-relaxed">
          <i class="fa-solid fa-circle-info text-amber-500 mt-0.5 shrink-0"></i>
          <span>Tidak ditemukan kerusakan jalan yang signifikan pada foto ini. Silakan lakukan <b>Foto Ulang</b> dengan jarak dan pencahayaan yang jelas agar laporan dapat dikirim.</span>
        </p>
      `;
    }
  }

  updateStep4Buttons(hasDamage);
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
    renderStep4Results();
  }

  const laporEl = $('lapor');
  if (laporEl) {
    window.scrollTo({ top: laporEl.offsetTop - 70, behavior: 'smooth' });
  }
}

function submitForm(e) {
  if (e && e.preventDefault) e.preventDefault();
  go(3);
}

function updateHeaderBg() {
  const header = $('site-header');
  if (header) header.classList.toggle('scrolled', window.scrollY > 10);
}
window.addEventListener('scroll', updateHeaderBg, { passive: true });
document.addEventListener('DOMContentLoaded', updateHeaderBg);

let heroSlideIdx = 0;
let heroSlideTotal = 0;
let heroSlideTimer = null;
let heroResetFallback = null;

function setHeroTrackPosition(idx, animate) {
  const track = $('hero-slider-track');
  if (!track) return;
  if (!animate) {
    track.style.transition = 'none';
    track.style.transform = `translateX(-${idx * 100}%)`;
    void track.offsetWidth;
    track.style.transition = '';
  } else {
    track.style.transition = '';
    track.style.transform = `translateX(-${idx * 100}%)`;
  }
}

function snapHeroLoopIfNeeded() {
  if (heroSlideTotal > 1 && heroSlideIdx >= heroSlideTotal) {
    heroSlideIdx = 0;
    setHeroTrackPosition(0, false);
  }
}

function advanceHeroSlide() {
  if (!heroSlideTotal) return;
  if (heroSlideIdx >= heroSlideTotal) {
    heroSlideIdx = 0;
    setHeroTrackPosition(0, false);
  }
  heroSlideIdx += 1;
  setHeroTrackPosition(heroSlideIdx, true);
  clearTimeout(heroResetFallback);
  if (heroSlideIdx >= heroSlideTotal) {
    heroResetFallback = setTimeout(snapHeroLoopIfNeeded, 560);
  }
}

function startHeroAutoSlide() {
  stopHeroAutoSlide();
  heroSlideTimer = setInterval(advanceHeroSlide, 3500);
}

function stopHeroAutoSlide() {
  if (heroSlideTimer) {
    clearInterval(heroSlideTimer);
    heroSlideTimer = null;
  }
}

function initHeroSlider() {
  const slider = $('hero-slider');
  const track = $('hero-slider-track');
  if (!slider || !track) return;
  heroSlideTotal = track.children.length;
  if (heroSlideTotal > 1 && !track.dataset.loopCloned) {
    track.appendChild(track.firstElementChild.cloneNode(true));
    track.dataset.loopCloned = '1';
  }
  heroSlideIdx = 0;
  setHeroTrackPosition(0, false);
  track.addEventListener('transitionend', e => {
    if (e.target === track && e.propertyName === 'transform') snapHeroLoopIfNeeded();
  });
  startHeroAutoSlide();
  slider.addEventListener('mouseenter', stopHeroAutoSlide);
  slider.addEventListener('mouseleave', startHeroAutoSlide);
  let touchStartX = 0;
  slider.addEventListener('touchstart', e => {
    touchStartX = e.touches[0].clientX;
    stopHeroAutoSlide();
  }, { passive: true });
  slider.addEventListener('touchend', e => {
    const dx = e.changedTouches[0].clientX - touchStartX;
    if (dx < -40) advanceHeroSlide();
    startHeroAutoSlide();
  }, { passive: true });
}

document.addEventListener('DOMContentLoaded', initHeroSlider);
