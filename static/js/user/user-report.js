// ============================================================================
// PENGIRIMAN LAPORAN, CEK TIKET & EVALUASI - PORTAL WARGA DPUBM JATIM
// ============================================================================

function hasDetectedDamage() {
  return !!(S.ml && Array.isArray(S.ml.detections) && S.ml.detections.length > 0);
}

function updateStep4Buttons(canSubmit) {
  const btnSubmit = $('btn-submit-report');
  const btnRetake = $('btn-retake-4');

  if (btnSubmit) {
    btnSubmit.disabled = !canSubmit;
    btnSubmit.className = canSubmit
      ? 'flex-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-extrabold text-sm py-3 rounded-xl shadow transition'
      : 'flex-1 bg-slate-200 text-slate-500 font-extrabold text-sm py-3 rounded-xl cursor-not-allowed transition';
    btnSubmit.innerHTML = '<i class="fa-solid fa-paper-plane mr-1.5"></i> Kirim Laporan';
  }

  if (btnRetake) {
    btnRetake.disabled = false;
    btnRetake.className = canSubmit
      ? 'px-5 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed font-bold text-sm transition'
      : 'px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-40 disabled:cursor-not-allowed font-bold text-sm shadow transition';
  }
}

function setSubmitLoading(active, stage) {
  S.submitting = active;
  const btnSubmit = $('btn-submit-report');
  const btnRetake = $('btn-retake-4');
  const modal = $('submit-loading-modal');
  const title = $('submit-loading-title');
  const bar = $('submit-loading-progress');
  const icon = $('submit-loading-icon');

  if (active) {
    if (btnSubmit) {
      btnSubmit.disabled = true;
      btnSubmit.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1.5"></i> Sedang Proses...';
    }
    if (btnRetake) btnRetake.disabled = true;
  } else {
    updateStep4Buttons(hasDetectedDamage());
  }

  if (modal) {
    modal.classList.toggle('hidden', !active);
    if (active && stage) {
      if (title) title.innerText = stage.title || 'Sedang Proses...';
      if (bar) bar.style.width = stage.width || '40%';
      if (icon) {
        icon.className = stage.done
          ? 'fa-solid fa-circle-check text-lg'
          : 'fa-solid fa-paper-plane text-lg';
      }
    } else if (!active) {
      if (title) title.innerText = 'Sedang Proses...';
      if (bar) bar.style.width = '40%';
      if (icon) icon.className = 'fa-solid fa-paper-plane text-lg';
    }
  }
}

function submitReport() {
  if (S.submitting) return;

  if (!hasDetectedDamage()) {
    toast('⚠️ Tidak ditemukan kerusakan jalan. Silakan foto ulang terlebih dahulu.');
    return;
  }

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

  setSubmitLoading(true, { title: 'Sedang Proses...', width: '40%' });

  const stageTimer = setTimeout(() => {
    if (S.submitting) {
      setSubmitLoading(true, { title: 'Sedang Proses...', width: '80%' });
    }
  }, 1000);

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
    if ($('ok-number')) $('ok-number').innerText = finalNumber;
    setSubmitLoading(true, { title: 'Selesai!', width: '100%', done: true });
    await new Promise(r => setTimeout(r, 400));
    go(5);
  })
  .catch(err => {
    toast('⚠️ ' + err.message);
  })
  .finally(() => {
    clearTimeout(stageTimer);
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

async function openPublicStats() {
  const modal = $('modal-public-stats');
  if (!modal) return;
  modal.classList.remove('hidden');

  ['ps-total', 'ps-selesai', 'ps-diproses', 'ps-diterima', 'ps-berat', 'ps-rating'].forEach(id => {
    if ($(id)) $(id).innerText = '...';
  });

  try {
    const r = await fetch('/api/public-stats', { cache: 'no-store' });
    if (!r.ok) throw new Error('Gagal memuat statistik');
    const d = await r.json();
    if ($('ps-total')) $('ps-total').innerText = d.total ?? 0;
    if ($('ps-selesai')) $('ps-selesai').innerText = d.selesai ?? 0;
    if ($('ps-diproses')) $('ps-diproses').innerText = d.diproses ?? 0;
    if ($('ps-diterima')) $('ps-diterima').innerText = d.diterima ?? 0;
    if ($('ps-berat')) $('ps-berat').innerText = `${d.berat ?? 0} titik`;

    const rate = d.completion_rate ?? 0;
    if ($('ps-rate')) $('ps-rate').innerText = `${rate}%`;
    if ($('ps-rate-bar')) $('ps-rate-bar').style.width = `${rate}%`;

    if ($('ps-rating')) {
      $('ps-rating').innerText = d.avg_rating !== null && d.avg_rating !== undefined
        ? `${d.avg_rating} / 5.0 (${d.feedback_count})`
        : 'Belum ada ulasan';
    }
  } catch (e) {
    toast('⚠️ Gagal memuat statistik publik.');
  }
}

function closePublicStats() {
  if ($('modal-public-stats')) $('modal-public-stats').classList.add('hidden');
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closePublicStats();
});

document.addEventListener('DOMContentLoaded', () => {
  initMap();
  renderStepper();
  showTab('lapor');
  drawStars();
});
