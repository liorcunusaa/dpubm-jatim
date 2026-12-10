// ============================================================================
// PENGIRIMAN LAPORAN, CEK TIKET & EVALUASI - PORTAL WARGA DPUBM JATIM
// ============================================================================

// 1. VALIDASI & KONTROL TOMBOL STEP 4
function hasDetectedDamage() {
  return !!(S.ml && Array.isArray(S.ml.detections) && S.ml.detections.length > 0);
}

function updateStep4Buttons(canSubmit) {
  const btnSubmit = $('btn-submit-report');
  const btnRetake = $('btn-retake-4');

  if (btnSubmit) {
    btnSubmit.disabled = !canSubmit;
    btnSubmit.className = canSubmit
      ? 'flex-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-extrabold text-sm py-3 px-6 rounded-full shadow transition'
      : 'flex-1 bg-slate-200 text-slate-500 font-extrabold text-sm py-3 px-6 rounded-full cursor-not-allowed transition';
    btnSubmit.innerHTML = '<i class="fa-solid fa-paper-plane mr-1.5"></i> Kirim Laporan';
  }

  if (btnRetake) {
    btnRetake.disabled = false;
    btnRetake.className = canSubmit
      ? 'px-6 py-3 rounded-full bg-slate-100 hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed font-bold text-sm transition'
      : 'px-6 py-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-40 disabled:cursor-not-allowed font-bold text-sm shadow transition';
  }
}

// 2. OVERLAY LOADING LAYAR PENUH (KIRIM LAPORAN)
const SUBMIT_LOADING_STAGES = {
  SENDING: {
    title: 'Mengirim Laporan Anda...',
    desc: 'Mohon tunggu sebentar, laporan Anda sedang diproses oleh sistem.',
    done: false
  },
  SAVING: {
    title: 'Mengirim Laporan Anda...',
    desc: 'Mohon tunggu sebentar, laporan Anda sedang disimpan ke sistem.',
    done: false
  },
  DONE: {
    title: 'Laporan Berhasil Dikirim!',
    desc: 'Menyiapkan nomor tiket laporan Anda...',
    done: true
  }
};

function setSubmitLoading(active, stage = SUBMIT_LOADING_STAGES.SENDING) {
  S.submitting = !!active;
  const btnSubmit = $('btn-submit-report');
  const btnRetake = $('btn-retake-4');
  const modal = $('submit-loading-modal');
  const title = $('submit-loading-title');
  const desc = $('submit-loading-desc');
  const spinner = $('submit-loading-spinner');
  const doneIcon = $('submit-loading-done');

  if (active) {
    if (btnSubmit) {
      btnSubmit.disabled = true;
      btnSubmit.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1.5"></i> Mengirim...';
    }
    if (btnRetake) btnRetake.disabled = true;
  } else {
    updateStep4Buttons(hasDetectedDamage());
  }

  document.body.classList.toggle('overflow-hidden', !!active);

  if (!modal) return;
  modal.classList.toggle('hidden', !active);
  modal.classList.toggle('flex', !!active);

  const currentStage = (active && stage) ? stage : SUBMIT_LOADING_STAGES.SENDING;
  const isDone = !!(active && currentStage.done);

  if (spinner) spinner.classList.toggle('hidden', isDone);
  if (doneIcon) {
    doneIcon.classList.toggle('hidden', !isDone);
    doneIcon.classList.toggle('flex', isDone);
  }
  if (title) title.innerText = currentStage.title;
  if (desc) desc.innerText = currentStage.desc;
}

// 3. PENGIRIMAN LAPORAN & RESET LAPORAN BARU
function buildReportPayload(namaVal, lokasiVal, ketVal) {
  const uptCity = (S.city || '').replace(/^(Kota|Kabupaten)\s+/i, '').trim();
  const uptTarget = uptCity ? `UPT PJJ ${uptCity}` : 'UPT PJJ Surabaya';

  return {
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

  const payload = buildReportPayload(namaVal, lokasiVal, ketVal);

  setSubmitLoading(true, SUBMIT_LOADING_STAGES.SENDING);

  const stageTimer = setTimeout(() => {
    if (S.submitting) {
      setSubmitLoading(true, SUBMIT_LOADING_STAGES.SAVING);
    }
  }, 1200);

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
    setSubmitLoading(true, SUBMIT_LOADING_STAGES.DONE);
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
  setSubmitLoading(false);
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

function openRepairEvidenceModal(src, title) {
  if ($('repair-img')) $('repair-img').src = src;
  const modalTitle = document.querySelector('#modal-repair b');
  if (modalTitle) modalTitle.innerText = title || 'Bukti Foto Perbaikan';
  if ($('modal-repair')) $('modal-repair').classList.remove('hidden');
}

function showTicket(t) {
  const resultContainer = $('ticket-result');
  if (!resultContainer) return;

  const st = String(t.status || 'menunggu').trim().toLowerCase();
  const badgeMap = {
    menunggu: { label: 'Menunggu', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
    diterima: { label: 'Diterima', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
    diproses: { label: 'Diproses UPT', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
    selesai: { label: 'Selesai', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    ditolak: { label: 'Ditolak', cls: 'bg-rose-50 text-rose-700 border-rose-200' }
  };
  const badge = badgeMap[st] || badgeMap.menunggu;

  let timelineHtml = '';
  let statusNoticeHtml = '';

  if (st === 'ditolak') {
    const reason = (t.reject_reason || '').trim() || 'Laporan tidak memenuhi kriteria verifikasi petugas.';
    statusNoticeHtml = `
      <div class="bg-rose-50 border border-rose-200 rounded-xl p-3 space-y-1">
        <div class="font-bold text-rose-800 text-xs flex items-center gap-1.5">
          <i class="fa-solid fa-ban"></i>
          <span>Catatan Alasan Penolakan Laporan</span>
        </div>
        <p class="text-[11.5px] text-rose-700 leading-relaxed">${esc(reason)}</p>
        ${t.rejected_at ? `<p class="text-[10px] text-rose-500 font-mono">Ditolak pada: ${esc(t.rejected_at)}</p>` : ''}
      </div>
    `;
    timelineHtml = `
      <div class="flex items-start gap-2.5">
        <div class="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0 text-[11px] font-bold mt-0.5">
          <i class="fa-solid fa-check"></i>
        </div>
        <div>
          <p class="font-bold text-xs text-slate-800">Laporan Terkirim ke Sistem</p>
          <p class="text-[11px] text-slate-500">Nomor tiket pengaduan: ${esc(t.number)}</p>
        </div>
      </div>
      <div class="flex items-start gap-2.5">
        <div class="w-6 h-6 rounded-full bg-rose-600 text-white flex items-center justify-center shrink-0 text-[11px] font-bold mt-0.5">
          <i class="fa-solid fa-xmark"></i>
        </div>
        <div>
          <p class="font-bold text-xs text-rose-700">Laporan Ditolak Petugas</p>
          <p class="text-[11px] text-rose-600">Pengaduan dinyatakan tidak valid saat verifikasi.</p>
        </div>
      </div>
    `;
  } else if (st === 'menunggu') {
    statusNoticeHtml = `
      <div class="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl p-2.5 text-[11px] flex items-start gap-2 leading-relaxed">
        <i class="fa-solid fa-clock text-amber-600 mt-0.5 shrink-0"></i>
        <span>Laporan Anda telah masuk dan sedang menunggu verifikasi serta pembaruan status penanganan oleh petugas.</span>
      </div>
    `;
    const waitSteps = [
      ['Menunggu Verifikasi Petugas', `Nomor tiket ${t.number} sedang dalam antrean pemeriksaan`],
      ['Laporan Diterima', 'Menunggu konfirmasi penerimaan oleh petugas'],
      ['Sedang Diproses UPT', `Petugas ${t.upt || 'UPT Terkait'} menangani lokasi`],
      ['Selesai Dikerjakan', 'Penanganan jalan telah tuntas diperbaiki']
    ];
    timelineHtml = waitSteps.map((s, i) => `
      <div class="flex items-start gap-2.5 ${i === 0 ? '' : 'opacity-40'}">
        <div class="w-6 h-6 rounded-full ${i === 0 ? 'bg-amber-500 text-white' : 'bg-slate-200 text-slate-500'} flex items-center justify-center shrink-0 text-[11px] font-bold mt-0.5">
          ${i === 0 ? '<i class="fa-solid fa-clock"></i>' : i + 1}
        </div>
        <div>
          <p class="font-bold text-xs text-slate-800">${s[0]}</p>
          <p class="text-[11px] text-slate-500">${esc(s[1])}</p>
        </div>
      </div>
    `).join('');
  } else {
    const order = ['diterima', 'diproses', 'selesai'];
    const idx = order.indexOf(st);
    const steps = [
      ['Laporan Diterima', `Laporan telah diverifikasi petugas (${t.number})`],
      ['Sedang Diproses UPT', `Petugas ${t.upt || 'UPT Terkait'} menangani lokasi`],
      ['Selesai Dikerjakan', 'Penanganan jalan telah tuntas diperbaiki']
    ];
    timelineHtml = steps.map((s, i) => `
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
  }

  let evidenceBtn = '';
  if (st === 'selesai' && t.evidence && t.evidence.selesai && t.evidence.selesai.img) {
    evidenceBtn = `
      <button onclick="openRepairEvidenceModal(this.dataset.src, 'Bukti Foto Selesai Perbaikan')" 
              data-src="${esc(t.evidence.selesai.img)}" 
              class="w-full bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold text-xs py-2.5 px-4 rounded-full border border-emerald-200 transition flex items-center justify-center gap-2">
        <i class="fa-solid fa-camera"></i>
        <span>Lihat Bukti Foto Selesai Perbaikan</span>
      </button>
    `;
  } else if (st === 'diproses' && t.evidence && t.evidence.diproses && t.evidence.diproses.img) {
    evidenceBtn = `
      <button onclick="openRepairEvidenceModal(this.dataset.src, 'Bukti Foto Penanganan UPT')" 
              data-src="${esc(t.evidence.diproses.img)}" 
              class="w-full bg-sky-50 hover:bg-sky-100 text-sky-700 font-bold text-xs py-2.5 px-4 rounded-full border border-sky-200 transition flex items-center justify-center gap-2">
        <i class="fa-solid fa-camera"></i>
        <span>Lihat Bukti Foto Penanganan UPT</span>
      </button>
    `;
  }

  resultContainer.innerHTML = `
    <div class="bg-white border border-slate-200 rounded-2xl p-4 space-y-3.5 shadow-sm text-xs">
      <div class="flex items-center justify-between border-b border-slate-100 pb-2.5">
        <b class="text-xs font-mono text-slate-900">${esc(t.number)}</b>
        <span class="${badge.cls} border text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider">
          ${esc(badge.label)}
        </span>
      </div>

      ${t.photo ? `<div class="aspect-[4/3] rounded-2xl overflow-hidden border border-slate-200 bg-black"><img src="${t.photo}" class="w-full h-full object-contain" alt="Foto kerusakan"></div>` : ''}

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

      ${statusNoticeHtml}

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

document.addEventListener('DOMContentLoaded', () => {
  initMap();
  renderStepper();
  showTab('lapor');
  drawStars();
});
