// ============================================================================
// PETA LEAFLET, GEOLOKASI & GEOCODING - PORTAL WARGA DPUBM JATIM
// ============================================================================

let map, marker, circle;

const mkIcon = c => L.divIcon({
  className: '',
  html: `<div class="pulse ${c}"></div>`,
  iconSize: [18, 18],
  iconAnchor: [9, 9]
});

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
