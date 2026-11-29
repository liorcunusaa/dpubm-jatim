// ===== Pagination (15 data per halaman) =====
const PAGE_SIZE = 15;
let adminPage = 1, auditPage = 1, adminListSig = '', auditListSig = '';

function paginate(items, page, size = PAGE_SIZE) {
    const total = items.length;
    const totalPages = Math.max(1, Math.ceil(total / size));
    const cur = Math.min(Math.max(1, page), totalPages);
    const start = (cur - 1) * size;
    return { items: items.slice(start, start + size), page: cur, totalPages, total, from: total ? start + 1 : 0, to: Math.min(total, start + size) };
}

function renderPagination(elId, pg, fnName, label) {
    const el = document.getElementById(elId);
    if (!el) return;
    if (!pg.total) { el.innerHTML = ''; return; }
    const nums = [];
    for (let i = 1; i <= pg.totalPages; i++) {
        if (i === 1 || i === pg.totalPages || Math.abs(i - pg.page) <= 1) nums.push(i);
        else if (nums[nums.length - 1] !== '…') nums.push('…');
    }
    const btn = 'min-w-[30px] h-8 px-2 rounded-lg text-xs font-bold border transition ';
    const pages = nums.map(n => n === '…'
        ? '<span class="px-1 text-slate-400 text-xs">…</span>'
        : `<button onclick="${fnName}(${n})" class="${btn}${n === pg.page ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'}">${n}</button>`).join('');
    const nav = pg.totalPages > 1 ? `
        <div class="flex items-center gap-1 flex-wrap justify-center">
            <button onclick="${fnName}(${pg.page - 1})" ${pg.page === 1 ? 'disabled' : ''} class="${btn}bg-white border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed" title="Sebelumnya"><i class="fa-solid fa-chevron-left text-[10px]"></i></button>
            ${pages}
            <button onclick="${fnName}(${pg.page + 1})" ${pg.page === pg.totalPages ? 'disabled' : ''} class="${btn}bg-white border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed" title="Berikutnya"><i class="fa-solid fa-chevron-right text-[10px]"></i></button>
        </div>` : '';
    el.innerHTML = `<div class="flex flex-col sm:flex-row items-center justify-between gap-2">
        <span class="text-[11px] text-slate-500 font-semibold">Menampilkan <b class="text-slate-800">${pg.from}–${pg.to}</b> dari <b class="text-slate-800">${pg.total}</b> ${label}</span>${nav}</div>`;
}

function goAdminPage(n) {
    adminPage = n; renderAdminList();
    const c = document.getElementById('admin-list-cards'); if (c) c.scrollTop = 0;
}
function goAuditPage(n) {
    auditPage = n; renderAuditLogList();
    const c = document.getElementById('audit-log-container'); if (c) c.scrollTop = 0;
}

// Global Data Structures
let allTickets = [];
let auditLogs = [];
let adminNotifications = [];
let currentAdminTicketId = null;
let adminActiveTab = 'stats'; // Default awal dibuka: Statistik & KPI
let currentDashboardView = 'list';

const ML_CLASSES = {
    D00: { label: 'Retak Memanjang', en: 'Longitudinal Crack', severity: 'Sedang', color: '#22c55e' },
    D10: { label: 'Retak Melintang',  en: 'Transverse Crack',   severity: 'Sedang', color: '#eab308' },
    D20: { label: 'Retak Buaya',      en: 'Alligator Crack',    severity: 'Berat',  color: '#f97316' },
    D40: { label: 'Lubang Jalan',     en: 'Pothole',            severity: 'Berat',  color: '#ef4444' }
};

const SEVERITY_RANK = { 'Ringan': 1, 'Sedang': 2, 'Berat': 3 };

let lastTicketsCount = 0;

function saveStorage() {
    try { lastTicketsCount = allTickets.length; } catch(e) {}
    return fetch('/api/admin/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tickets: allTickets })
    }).catch(e => console.warn('API save failed', e));
}

async function loadStorage() {
    try {
        const r = await fetch('/api/admin/state'); 
        if (!r.ok) return false;
        const state = await r.json();
        allTickets = state.tickets || []; 
        auditLogs = state.auditLogs || []; 
        adminNotifications = state.adminNotifications || [];
        allTickets.forEach(t => {
            if (t.createdAt && typeof t.createdAt === 'string') t.createdAt = new Date(t.createdAt); 
            if (t.completedDate && typeof t.completedDate === 'string') t.completedDate = new Date(t.completedDate);
        });

        // Selaraskan ke variabel modul lain jika tersedia
        window.adminTickets = allTickets;

        // PENTING: Perbarui grafik statistik dan data feedback warga setiap kali data ditarik
        if (typeof renderStatsAndKPI === 'function') {
            renderStatsAndKPI(allTickets);
        }
        loadFeedbackData();

        lastTicketsCount = allTickets.length; 
        return true;
    } catch(e) {
        console.warn('API load failed', e);
        return false;
    }
}

function setupStorageSync() {
    lastTicketsCount = allTickets.length;
    setInterval(async () => {
        if (currentAdminTicketId) return;
        const prev = allTickets.length;
        if (await loadStorage()) {
            renderAdminList(); 
            if (typeof renderAdminMapMarkers === 'function') renderAdminMapMarkers(); 
            updateAdminNotifBadge();
            renderAdminNotifications();
            if (allTickets.length > prev && allTickets[0]) {
                playEmergencyAlertSound();
                showRealtimeEmergencyAlert(allTickets[0]);
                showToast('📢 Laporan baru masuk: ' + allTickets[0].number);
            }
        }
    }, 10000);
}

// Inisialisasi Aplikasi Saat Halaman Selesai Dimuat
window.onload = async function() {
    await loadStorage();
    switchAdminTab('stats'); // Default buka layar Statistik & KPI
    renderAdminList(); 
    updateAdminNotifBadge(); 
    renderAdminNotifications(); 
    setupStorageSync();
};

function formatQueueDateTime(d) {
    const dt = d ? new Date(d) : null;
    if (!dt || isNaN(dt)) return { date: '-', time: '-' };
    const date = dt.toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric' });
    const time = dt.toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false }).replace('.', ':');
    return { date, time: time + ' WIB' };
}

function formatFullTimestamp(d) {
    const pad = (n) => String(n).padStart(2, '0');
    const now = d || new Date();
    return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + ' ' + 
           pad(now.getHours()) + ':' + pad(now.getMinutes()) + ':' + pad(now.getSeconds()) + ' WIB';
}

function ticketOverallSeverity(ticket) {
    if (ticket.manualSeverity) return ticket.manualSeverity;
    if (ticket.ml && ticket.ml.overall_severity) return ticket.ml.overall_severity;
    if (!ticket.ml || ticket.ml.status !== 'done' || !ticket.ml.detections || !ticket.ml.detections.length) return 'Ringan';
    let top = 'Ringan';
    ticket.ml.detections.forEach(d => {
        const sev = ML_CLASSES[d.cls] ? ML_CLASSES[d.cls].severity : 'Ringan';
        if (SEVERITY_RANK[sev] > SEVERITY_RANK[top]) top = sev;
    });
    return top;
}

function ticketAvgConfidence(ticket) {
    if (!ticket.ml || ticket.ml.status !== 'done' || !ticket.ml.detections || !ticket.ml.detections.length) return 0;
    const sum = ticket.ml.detections.reduce((a, d) => a + d.confidence, 0);
    return Math.round(sum / ticket.ml.detections.length);
}

// ============================================================================
// SISTEM NAVIGASI LAYAR / TAB SIDEBAR DENGAN URUTAN BARU
// ============================================================================

// Ganti blok switchAdminTab bagian 'map' menjadi seperti ini:
function switchAdminTab(tabKey, defaultViewMode) {
    if (tabKey !== 'dashboard' && document.body.classList.contains('queue-wide')) setQueueWide(false);
    adminActiveTab = tabKey;
    const screens = {
        stats: document.getElementById('admin-screen-stats'),
        dashboard: document.getElementById('admin-screen-dashboard'),
        map: document.getElementById('admin-screen-map'),
        feedback: document.getElementById('admin-screen-feedback'),
        audit: document.getElementById('admin-screen-audit'),
        detail: document.getElementById('admin-screen-detail')
    };

    // Sembunyikan semua layar
    Object.keys(screens).forEach(k => {
        if (screens[k]) {
            screens[k].classList.add('hidden');
            screens[k].classList.remove('flex');
        }
    });

    // Buka Layar Peta Sebaran Tersendiri
    if (tabKey === 'map') {
        if (screens.map) {
            screens.map.classList.remove('hidden');
            screens.map.classList.add('flex');
        }

        // Jalankan inisialisasi & invalidateSize setelah container tampil
        setTimeout(() => {
            initStandaloneAdminMap();
        }, 150);
    } else if (screens[tabKey]) {
        screens[tabKey].classList.remove('hidden');
        screens[tabKey].classList.add('flex');
        if (screens[tabKey].scrollTop) screens[tabKey].scrollTop = 0;

        if (tabKey === 'dashboard') {
            if (defaultViewMode) setDashboardViewMode(defaultViewMode);
            renderAdminList();
        } else if (tabKey === 'stats') {
            if (typeof renderStatsAndKPI === 'function') renderStatsAndKPI(allTickets);
        } else if (tabKey === 'feedback') {
            loadFeedbackData();
        } else if (tabKey === 'audit') {
            renderAuditLogList();
        }
    }

    updateAdminNavHighlight();
}
// Inisialisasi Peta Mandiri untuk Layar Peta Sebaran
let standaloneMapInstance = null;
let standaloneMarkersLayer = null;

function initStandaloneAdminMap() {
    const container = document.getElementById('admin-fullscreen-map');
    if (!container) return;

    if (!standaloneMapInstance) {
        standaloneMapInstance = L.map('admin-fullscreen-map').setView([-7.2575, 112.7521], 12);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '© OpenStreetMap contributors'
        }).addTo(standaloneMapInstance);

        standaloneMarkersLayer = L.layerGroup().addTo(standaloneMapInstance);
    }

    // Refresh ukuran viewport peta
    standaloneMapInstance.invalidateSize();

    // Render pin titik laporan
    if (standaloneMarkersLayer) {
        standaloneMarkersLayer.clearLayers();
        let markerCount = 0;

        allTickets.forEach(t => {
            if (t.coords && t.coords.lat && t.coords.lng) {
                const sev = ticketOverallSeverity(t);
                const isSelesai = t.status === 'selesai';

                let pinColor = '#f59e0b'; // Sedang
                if (isSelesai) pinColor = '#10b981'; // Selesai
                else if (sev === 'Berat') pinColor = '#ef4444'; // Berat

                const customIcon = L.divIcon({
                    className: '',
                    html: `<div style="background-color: ${pinColor}; width: 14px; height: 14px; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 0 6px rgba(0,0,0,0.4);"></div>`,
                    iconSize: [14, 14],
                    iconAnchor: [7, 7]
                });

                const marker = L.marker([t.coords.lat, t.coords.lng], { icon: customIcon });
                marker.bindPopup(`
                    <div style="font-size: 12px; font-family: sans-serif; line-height: 1.4;">
                        <b style="color: #1e3a8a;">${t.number}</b><br>
                        <b>${t.nama}</b><br>
                        <span style="color: #64748b;">${t.kabupaten}</span><br>
                        <span style="color: ${pinColor}; font-weight: bold;">Kerusakan ${sev} (${t.status})</span><br>
                        <button onclick="openAdminDetail('${t.number}')" style="margin-top: 6px; background: #2563eb; color: #fff; border: none; padding: 4px 8px; border-radius: 6px; font-size: 10.5px; cursor: pointer;">
                            Buka Detail
                        </button>
                    </div>
                `);

                standaloneMarkersLayer.addLayer(marker);
                markerCount++;
            }
        });

        const label = document.getElementById('map-marker-count-label');
        if (label) label.innerText = `Menampilkan ${markerCount} Titik`;
    }
}

function resetMapView() {
    if (standaloneMapInstance) {
        standaloneMapInstance.setView([-7.2575, 112.7521], 12);
    }
}

function updateAdminNavHighlight() {
    const navIds = ['stats', 'dashboard', 'map', 'feedback', 'audit'];
    navIds.forEach(id => {
        const sideBtn = document.getElementById('sidebar-nav-' + id);
        const isMatch = (id === adminActiveTab);
        if (sideBtn) {
            sideBtn.className = isMatch 
                ? "w-full text-left px-3 py-2.5 rounded-xl bg-blue-600 text-white font-bold text-xs flex items-center gap-2.5 transition shadow-sm whitespace-nowrap"
                : "w-full text-left px-3 py-2.5 rounded-xl hover:bg-slate-800 text-slate-300 hover:text-white font-semibold text-xs flex items-center gap-2.5 transition whitespace-nowrap";
        }
    });
}

function setDashboardViewMode(mode) {
    currentDashboardView = mode;
    const queueContainer = document.getElementById('dashboard-queue-container');
    const mapContainer = document.getElementById('dashboard-map-container');
    const btnList = document.getElementById('view-mode-btn-list');
    const btnMap = document.getElementById('view-mode-btn-map');

    if (!queueContainer || !mapContainer) return;

    if (mode === 'map') {
        queueContainer.classList.add('hidden');
        queueContainer.classList.remove('flex');
        mapContainer.classList.remove('hidden');
        mapContainer.classList.add('flex', 'flex-col', 'flex-1');
        
        if (btnMap) btnMap.className = "px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 bg-white text-emerald-700 shadow-sm border border-slate-200/80";
        if (btnList) btnList.className = "px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 text-slate-600 hover:text-slate-900";
        
        adminActiveTab = 'map';
        initAdminDistributionMap();
    } else {
        queueContainer.classList.remove('hidden');
        queueContainer.classList.add('flex', 'flex-col', 'flex-1');
        mapContainer.classList.add('hidden');
        mapContainer.classList.remove('flex');

        if (btnList) btnList.className = "px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 bg-white text-blue-700 shadow-sm border border-slate-200/80";
        if (btnMap) btnMap.className = "px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 text-slate-600 hover:text-slate-900";

        adminActiveTab = 'dashboard';
    }

    updateAdminNavHighlight();
}

// ============================================================================
// PEMUATAN DATA SARAN & MASUKAN MASYARAKAT
// ============================================================================

function loadFeedbackData() {
    const container = document.getElementById('feedback-list-container');
    const pill = document.getElementById('feedback-summary-pill');
    const kpiRating = document.getElementById('kpi-avg-rating');
    if (!container) return;

    fetch('/api/feedback')
        .then(r => r.json())
        .then(feedbacks => {
            if (!Array.isArray(feedbacks)) feedbacks = [];

            if (pill) pill.innerText = `${feedbacks.length} Masukan Masuk`;

            // Rata-rata bintang untuk kartu KPI
            if (feedbacks.length > 0 && kpiRating) {
                const sum = feedbacks.reduce((acc, cur) => acc + (Number(cur.rating) || 0), 0);
                const avg = (sum / feedbacks.length).toFixed(1);
                kpiRating.innerText = `${avg} / 5.0`;
            }

            if (feedbacks.length === 0) {
                container.innerHTML = `
                    <div class="p-8 text-center text-xs text-slate-400 bg-white rounded-2xl border border-slate-200">
                        <i class="fa-regular fa-comment-dots text-3xl mb-2 text-slate-300 block"></i>
                        Belum ada saran atau ulasan kepuasan dari masyarakat yang masuk.
                    </div>
                `;
                return;
            }

            container.innerHTML = feedbacks.map(f => {
                const rating = Number(f.rating) || 5;
                const stars = '★'.repeat(rating) + '☆'.repeat(Math.max(0, 5 - rating));
                const rawDate = f.created_at || f.createdAt;
                const dateStr = rawDate
                    ? new Date(Number(rawDate) || rawDate).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) + ' WIB'
                    : '-';

                return `
                    <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-2 text-xs">
                        <div class="flex items-center justify-between">
                            <span class="text-amber-500 font-black text-sm tracking-widest">${stars}</span>
                            <span class="text-[10.5px] text-slate-400 font-mono">${dateStr}</span>
                        </div>
                        <p class="text-slate-800 leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-100 font-medium">
                            "${f.text ? f.text : 'Tanpa ulasan tertulis.'}"
                        </p>
                    </div>
                `;
            }).join('');
        })
        .catch(err => {
            console.warn('[Feedback Load Error]', err);
            container.innerHTML = '<div class="text-rose-500 text-xs p-4">Gagal memuat masukan masyarakat.</div>';
        });
}

// ============================================================================
// DAFTAR ANTRIAN & FILTER
// ============================================================================

function renderAdminList() {
    const container = document.getElementById('admin-list-cards');
    if (!container) return;

    const total = allTickets.length;
    const pending = allTickets.filter(t => t.ml && !t.ml.verified).length;
    const berat = allTickets.filter(t => ticketOverallSeverity(t) === 'Berat').length;
    const selesai = allTickets.filter(t => t.status === 'selesai').length;

    if (document.getElementById('stat-total')) document.getElementById('stat-total').innerText = total;
    if (document.getElementById('stat-pending')) document.getElementById('stat-pending').innerText = pending;
    if (document.getElementById('stat-berat')) document.getElementById('stat-berat').innerText = berat;
    if (document.getElementById('stat-selesai')) document.getElementById('stat-selesai').innerText = selesai;

    const badgePending = document.getElementById('sidebar-badge-pending');
    if (badgePending) badgePending.innerText = pending;

    const beratOpen = allTickets.filter(t => ticketOverallSeverity(t) === 'Berat' && t.status === 'diterima').length;
    const urgentBanner = document.getElementById('admin-urgent-banner');
    if (urgentBanner) {
        urgentBanner.classList.toggle('hidden', beratOpen === 0);
        const bt = document.getElementById('urgent-banner-text');
        if (bt) bt.innerText = `${beratOpen} laporan kerusakan berat (lubang dalam / retak buaya) belum ditangani dan perlu segera ditindaklanjuti untuk pencegahan kecelakaan. Gunakan tombol Fokuskan Antrian untuk menyaringnya.`;
    }

    const search = (document.getElementById('admin-filter-search')?.value || '').trim().toLowerCase();
    const sortMode = document.getElementById('admin-filter-sort')?.value || 'newest';

    updateMsLabels();

    let list = [...allTickets];

    list = list.filter(t => {
        const c = wibYMD(t.createdAt);
        return (!msSel.status.size || msSel.status.has(t.status))
            && (!msSel.severity.size || msSel.severity.has(ticketOverallSeverity(t)))
            && (!msSel.day.size || msSel.day.has(c.d))
            && (!msSel.month.size || msSel.month.has(c.m))
            && (!msSel.year.size || msSel.year.has(c.y));
    });
    if (search) {
        list = list.filter(t => {
            const text = (t.number + ' ' + t.nama + ' ' + t.kabupaten + ' ' + t.keterangan + ' ' + (t.upt || '')).toLowerCase();
            return text.includes(search);
        });
    }

    if (sortMode === 'priority') {
        list.sort((a, b) => {
            const sevA = SEVERITY_RANK[ticketOverallSeverity(a)] || 0;
            const sevB = SEVERITY_RANK[ticketOverallSeverity(b)] || 0;
            if (sevB !== sevA) return sevB - sevA;
            return new Date(b.createdAt) - new Date(a.createdAt);
        });
    } else if (sortMode === 'oldest') {
        list.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    } else if (sortMode === 'newest') {
        list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    } else if (sortMode === 'status') {
        const statusOrder = { 'diterima': 1, 'diproses': 2, 'selesai': 3 };
        list.sort((a, b) => (statusOrder[a.status] || 99) - (statusOrder[b.status] || 99));
    }

    const groupCounts = {};
    list.forEach(t => { const k = groupInfo(t.createdAt).key; groupCounts[k] = (groupCounts[k] || 0) + 1; });
    let prevGroup = null;
    const grpHeader = (t) => {
        if (!showGroupHeaders) return '';
        const g = groupInfo(t.createdAt);
        if (g.key === prevGroup) return '';
        prevGroup = g.key;
        const pill = g.today
            ? '<span class="bg-emerald-600 text-white text-[11px] font-black px-3 py-1 rounded-full flex items-center gap-1.5 shadow-sm"><i class="fa-solid fa-sun"></i> Hari Ini</span>'
            : `<span class="bg-slate-700 text-white text-[11px] font-black px-3 py-1 rounded-full flex items-center gap-1.5 shadow-sm"><i class="fa-regular fa-calendar"></i> ${g.label}</span>`;
        return `<div class="col-span-full flex items-center gap-2 pt-1">${pill}<span class="text-[10.5px] text-slate-500 font-semibold whitespace-nowrap">${groupCounts[g.key]} laporan${g.today ? ' · ' + g.full : ''}</span><span class="flex-1 h-px bg-slate-200"></span></div>`;
    };

    const listSig = [search, sortMode, msSig()].join('|');
    if (listSig !== adminListSig) { adminListSig = listSig; adminPage = 1; }
    const pgList = paginate(list, adminPage);
    adminPage = pgList.page;
    list = pgList.items;
    renderPagination('admin-pagination', pgList, 'goAdminPage', 'laporan');

    if (list.length === 0) {
        container.innerHTML = `
            <div class="col-span-full bg-white p-12 rounded-3xl border border-slate-200 text-center space-y-2">
                <i class="fa-solid fa-folder-open text-slate-300 text-3xl"></i>
                <p class="text-xs font-bold text-slate-700">Tidak ada pengaduan yang cocok dengan filter.</p>
                <p class="text-[11px] text-slate-400">Silakan sesuaikan kata kunci pencarian atau reset filter.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = list.map(t => {
        const overallSev = ticketOverallSeverity(t);
        const avgConf = ticketAvgConfidence(t);
        const isBerat = overallSev === 'Berat';

        let sevBadge = '';
        if (overallSev === 'Berat') {
            sevBadge = `<span class="bg-rose-100 text-rose-800 border border-rose-300 text-[10px] font-black px-2 py-0.5 rounded-full flex items-center gap-1 shadow-xs"><i class="fa-solid fa-bolt text-rose-600"></i> Berat</span>`;
        } else if (overallSev === 'Sedang') {
            sevBadge = `<span class="bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-bold px-2 py-0.5 rounded-full">Sedang</span>`;
        } else {
            sevBadge = `<span class="bg-emerald-100 text-emerald-800 border border-emerald-300 text-[10px] font-bold px-2 py-0.5 rounded-full">Ringan</span>`;
        }

        let statusBadge = '';
        if (t.status === 'selesai') {
            statusBadge = `<span class="bg-emerald-50 text-emerald-700 font-bold text-[10px] px-2 py-0.5 rounded-md border border-emerald-200"><i class="fa-solid fa-circle-check text-emerald-500 mr-1"></i>Selesai</span>`;
        } else if (t.status === 'diproses') {
            statusBadge = `<span class="bg-sky-50 text-sky-700 font-bold text-[10px] px-2 py-0.5 rounded-md border border-sky-200"><i class="fa-solid fa-screwdriver-wrench text-sky-500 mr-1"></i>Diproses</span>`;
        } else {
            statusBadge = `<span class="bg-amber-50 text-amber-700 font-bold text-[10px] px-2 py-0.5 rounded-md border border-amber-200"><i class="fa-regular fa-clock text-amber-500 mr-1"></i>Diterima</span>`;
        }

        const cardBorder = isBerat ? 'border-rose-300 ring-2 ring-rose-500/10 hover:border-rose-500' : 'border-slate-200 hover:border-blue-400';

        return `${grpHeader(t)}
            <div class="bg-white rounded-2xl p-4 border ${cardBorder} shadow-sm hover:shadow-md transition space-y-3 flex flex-col justify-between">
                <div class="space-y-2.5">
                    <div class="flex items-center justify-between">
                        <span class="font-mono font-black text-xs text-slate-800">${t.number}</span>
                        <div class="flex items-center gap-1.5">
                            ${sevBadge}
                            ${statusBadge}
                        </div>
                    </div>

                    <div class="flex items-center flex-wrap gap-x-3 gap-y-0.5 text-[10.5px] text-slate-500 font-semibold">
                        <span class="flex items-center gap-1"><i class="fa-regular fa-calendar text-slate-400"></i>${formatQueueDateTime(t.createdAt).date}</span>
                        <span class="flex items-center gap-1"><i class="fa-regular fa-clock text-slate-400"></i>${formatQueueDateTime(t.createdAt).time}</span>
                    </div>

                    <div class="flex gap-3">
                        <div class="w-16 h-16 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 shrink-0 relative">
                            <img src="${t.photo}" class="w-full h-full object-cover" alt="Foto kerusakan">
                            <span class="absolute bottom-0 inset-x-0 bg-black/60 text-white text-[8px] font-mono text-center py-0.2">AI ${avgConf}%</span>
                        </div>
                        <div class="min-w-0 flex-1 space-y-0.5">
                            <h4 class="text-xs font-black text-slate-900 truncate">${t.kabupaten}</h4>
                            <p class="text-[11px] text-slate-600 font-medium truncate"><i class="fa-solid fa-user text-slate-400 text-[10px] mr-1"></i>${t.nama}</p>
                            <p class="text-[10px] text-blue-700 font-bold flex items-center gap-1">
                                <i class="fa-solid fa-location-crosshairs text-[9px]"></i> ${t.upt || 'UPT PJJ Surabaya'}
                            </p>
                        </div>
                    </div>

                    <p class="text-[11px] text-slate-500 line-clamp-2 leading-relaxed bg-slate-50 p-2 rounded-xl border border-slate-100">
                        "${t.keterangan}"
                    </p>
                </div>

                <div class="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button onclick="highlightTicketOnMap('${t.number}')" class="text-emerald-700 hover:text-emerald-900 text-[11px] font-bold flex items-center gap-1 px-2.5 py-1.5 rounded-lg hover:bg-emerald-50 transition">
                        <i class="fa-solid fa-map-pin"></i> Peta
                    </button>
                    ${t.status === 'selesai' ? `<button onclick="openDeleteTicket('${t.number}')" class="text-rose-600 hover:text-rose-800 text-[11px] font-bold flex items-center gap-1 px-2.5 py-1.5 rounded-lg hover:bg-rose-50 transition" title="Hapus laporan yang sudah selesai ditangani"><i class="fa-solid fa-trash-can"></i> Hapus</button>` : ''}
                    <button onclick="openAdminDetail('${t.number}')" class="bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-extrabold px-3 py-1.5 rounded-xl transition shadow-xs flex items-center gap-1.5">
                        <i class="fa-solid fa-microchip"></i>
                        <span>Verifikasi ML</span>
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

const NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

function wibYMD(d) {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d)).split('-');
    return { y: +p[0], m: +p[1], d: +p[2] };
}

function groupInfo(d) {
    const c = wibYMD(d), t = wibYMD(new Date());
    if (c.y === t.y && c.m === t.m && c.d === t.d) return { key: 'today', today: true, label: 'Hari Ini', full: `${t.d} ${NAMA_BULAN[t.m - 1]} ${t.y}` };
    return { key: `${c.y}-${c.m}`, today: false, label: `${NAMA_BULAN[c.m - 1]} ${c.y}` };
}

const msSel = { status: new Set(), severity: new Set(), day: new Set(), month: new Set(), year: new Set() };
const MS_CFG = {
    status:   { title: 'Status', all: 'Semua Status', num: false, cols: 1, w: 208, opts: () => [['diterima', 'Diterima'], ['diproses', 'Diproses'], ['selesai', 'Selesai']] },
    severity: { title: 'Keparahan', all: 'Semua Keparahan', num: false, cols: 1, w: 208, opts: () => [['Ringan', 'Ringan'], ['Sedang', 'Sedang'], ['Berat', 'Berat']] },
    day:      { title: 'Tanggal', all: 'Semua Tanggal', num: true, cols: 7, w: 276, opts: () => Array.from({ length: 31 }, (_, i) => [i + 1, String(i + 1)]) },
    month:    { title: 'Bulan', all: 'Semua Bulan', num: true, cols: 2, w: 288, opts: () => NAMA_BULAN.map((n, i) => [i + 1, n]) },
    year:     { title: 'Tahun', all: 'Semua Tahun', num: true, cols: 3, w: 240, opts: () => { const ys = new Set([wibYMD(new Date()).y]); allTickets.forEach(t => ys.add(wibYMD(t.createdAt).y)); return [...ys].sort((a, b) => b - a).map(y => [y, String(y)]); } }
};
let msOpen = null;

function msSig() { return Object.keys(msSel).map(k => [...msSel[k]].sort().join(',')).join('|'); }

function updateMsLabels() {
    let active = 0;
    Object.keys(MS_CFG).forEach(k => {
        const c = MS_CFG[k], set = msSel[k], lbl = document.getElementById('ms-label-' + k), btn = document.getElementById('ms-btn-' + k);
        if (!lbl) return;
        const names = c.opts().filter(o => set.has(o[0])).map(o => o[1]);
        lbl.innerText = !names.length ? c.all : (names.join(', ').length <= 16 ? names.join(', ') : names.length + ' dipilih');
        if (set.size) active++;
        if (btn) {
            btn.classList.toggle('border-blue-400', set.size > 0);
            btn.classList.toggle('bg-blue-50', set.size > 0);
        }
    });
    const badge = document.getElementById('filter-badge');
    if (badge) { badge.innerText = active; badge.classList.toggle('hidden', !active); badge.classList.toggle('inline-flex', !!active); }
    const rb = document.getElementById('btn-reset-filters');
    if (rb) rb.classList.toggle('hidden', !active);
}

function renderMsPopover() {
    const pop = document.getElementById('ms-popover');
    if (!pop || !msOpen) return;
    const c = MS_CFG[msOpen], set = msSel[msOpen];
    const items = c.opts().map(([v, label]) => {
        const on = set.has(v), arg = c.num ? v : `'${v}'`;
        if (c.cols > 1 && msOpen === 'day') return `<button onclick="msToggle('${msOpen}', ${arg})" class="h-8 rounded-lg text-xs font-semibold transition ${on ? 'bg-blue-600 text-white' : 'text-slate-700 hover:bg-slate-100'}">${label}</button>`;
        return `<button onclick="msToggle('${msOpen}', ${arg})" class="flex items-center gap-2 w-full px-2 py-1.5 rounded-lg hover:bg-slate-100 text-xs font-semibold text-slate-700 text-left"><span class="w-4 h-4 shrink-0 rounded border flex items-center justify-center ${on ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-300 bg-white'}">${on ? '<i class="fa-solid fa-check text-[9px]"></i>' : ''}</span>${label}</button>`;
    }).join('');
    pop.innerHTML = `<div class="flex items-center justify-between mb-1.5 px-1"><span class="text-[11px] font-black text-slate-500 uppercase tracking-wide">${c.title}</span><button onclick="msClear('${msOpen}')" class="text-[11px] font-bold text-rose-600 hover:text-rose-800">Hapus pilihan</button></div>
        <div class="grid gap-1" style="grid-template-columns:repeat(${c.cols},minmax(0,1fr))">${items}</div>
        <p class="text-[10px] text-slate-400 mt-2 px-1">Bisa memilih lebih dari satu.</p>`;
}

function toggleMs(key, ev) {
    if (ev) ev.stopPropagation();
    const pop = document.getElementById('ms-popover'), btn = document.getElementById('ms-btn-' + key);
    if (msOpen === key) { closeMs(); return; }
    msOpen = key;
    renderMsPopover();
    pop.style.width = Math.min(MS_CFG[key].w, window.innerWidth - 16) + 'px';
    pop.classList.remove('hidden');
    const r = btn.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - pop.offsetWidth - 8)) + 'px';
    pop.style.top = (r.bottom + 6) + 'px';
    pop.style.maxHeight = Math.max(160, window.innerHeight - r.bottom - 14) + 'px';
}
function closeMs() { msOpen = null; const p = document.getElementById('ms-popover'); if (p) p.classList.add('hidden'); }
function msToggle(key, v) { const set = msSel[key]; set.has(v) ? set.delete(v) : set.add(v); renderMsPopover(); renderAdminList(); }
function msClear(key) { msSel[key].clear(); renderMsPopover(); renderAdminList(); }
function resetAllFilters(silent) { Object.keys(msSel).forEach(k => msSel[k].clear()); closeMs(); updateMsLabels(); if (!silent) renderAdminList(); }

let showGroupHeaders = true;
function toggleGroupHeaders() {
    showGroupHeaders = !showGroupHeaders;
    const btn = document.getElementById('btn-group-toggle'), eye = document.getElementById('group-toggle-eye');
    if (btn) {
        btn.classList.toggle('bg-blue-50', showGroupHeaders); btn.classList.toggle('border-blue-300', showGroupHeaders); btn.classList.toggle('text-blue-800', showGroupHeaders);
        btn.classList.toggle('bg-white', !showGroupHeaders); btn.classList.toggle('border-slate-200', !showGroupHeaders); btn.classList.toggle('text-slate-500', !showGroupHeaders);
        btn.title = showGroupHeaders ? 'Sembunyikan kategori waktu (Hari Ini, bulan, tahun)' : 'Tampilkan kategori waktu (Hari Ini, bulan, tahun)';
    }
    if (eye) eye.className = 'fa-solid text-[11px] ' + (showGroupHeaders ? 'fa-eye' : 'fa-eye-slash');
    renderAdminList();
    showToast(showGroupHeaders ? 'Kategori waktu ditampilkan' : 'Kategori waktu disembunyikan');
}

function toggleFilterPanel() {
    const panel = document.getElementById('filter-panel');
    const show = panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !show);
    document.getElementById('filter-chevron').classList.toggle('rotate-180', show);
    document.getElementById('btn-filter-toggle').classList.toggle('bg-blue-50', show);
    if (!show) closeMs();
}

function setQueueWide(on) {
    document.body.classList.toggle('queue-wide', on);
    const icon = document.getElementById('wide-icon'), lbl = document.getElementById('wide-label'), btn = document.getElementById('btn-queue-wide');
    if (icon) icon.className = 'fa-solid text-blue-600 ' + (on ? 'fa-compress' : 'fa-expand');
    if (lbl) lbl.innerText = on ? 'Kembalikan' : 'Perlebar';
    if (btn) { btn.title = on ? 'Kembalikan tampilan semula' : 'Perlebar tampilan daftar antrian'; btn.classList.toggle('bg-blue-50', on); }
    closeMs();
    setTimeout(() => { if (typeof adminMapInstance !== 'undefined' && adminMapInstance) adminMapInstance.invalidateSize(); }, 200);
}
function toggleQueueWide() { setQueueWide(!document.body.classList.contains('queue-wide')); }

function focusUrgentQueue() {
    resetAllFilters(true);
    msSel.severity.add('Berat'); msSel.status.add('diterima');
    const set = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
    set('admin-filter-search', ''); set('admin-filter-sort', 'newest');
    updateMsLabels();
    renderAdminList();
    showToast('Antrian difokuskan: kerusakan BERAT yang belum ditangani');
}

function filterOnlySevere() {
    resetAllFilters(true);
    msSel.severity.add('Berat');
    renderAdminList();
    showToast('Antrian difokuskan: Menampilkan hanya Kerusakan BERAT');
}

function openAdminDetail(ticketNumber) {
    currentAdminTicketId = ticketNumber;
    const ticket = allTickets.find(t => t.number === ticketNumber);
    if (!ticket) return;

    hideAllScreens();
    const detailScreen = document.getElementById('admin-screen-detail');
    detailScreen.classList.remove('hidden');
    detailScreen.classList.add('flex');
    detailScreen.scrollTop = 0;

    renderAdminDetail(ticket);
}

function closeAdminDetail() {
    currentAdminTicketId = null;
    switchAdminTab('dashboard');
}

function renderAdminDetail(ticket) {
    document.getElementById('admin-detail-ticket-number').innerText = ticket.number;
    document.getElementById('admin-detail-photo').src = ticket.photo;
    document.getElementById('admin-detail-nama').innerText = ticket.nama;
    document.getElementById('admin-detail-kabupaten').innerText = ticket.kabupaten;
    document.getElementById('admin-detail-upt').innerText = ticket.upt || 'UPT PJJ Surabaya';
    document.getElementById('admin-detail-coords').innerText = ticket.coords ? `${ticket.coords.lat}, ${ticket.coords.lng}` : '-';
    document.getElementById('admin-detail-keterangan').innerText = ticket.keterangan;

    const overallSev = ticketOverallSeverity(ticket);
    const priorityBadge = document.getElementById('admin-detail-priority-badge');
    if (overallSev === 'Berat') {
        priorityBadge.innerHTML = `<span class="bg-rose-600 text-white font-black text-[10.5px] px-3 py-1 rounded-full shadow-sm flex items-center gap-1"><i class="fa-solid fa-bolt text-amber-300"></i> PRIORITAS BERAT</span>`;
    } else if (overallSev === 'Sedang') {
        priorityBadge.innerHTML = `<span class="bg-amber-500 text-white font-bold text-[10.5px] px-3 py-1 rounded-full shadow-sm">TINGKAT SEDANG</span>`;
    } else {
        priorityBadge.innerHTML = `<span class="bg-emerald-600 text-white font-bold text-[10.5px] px-3 py-1 rounded-full shadow-sm">TINGKAT RINGAN</span>`;
    }

    const overlay = document.getElementById('admin-bbox-overlay');
    overlay.innerHTML = '';

    const detectionsContainer = document.getElementById('admin-ml-detections');
    detectionsContainer.innerHTML = '';

    if (ticket.ml && ticket.ml.detections) {
        ticket.ml.detections.forEach((det) => {
            const info = ML_CLASSES[det.cls] || { label: det.cls, en: det.cls, color: '#3b82f6', severity: 'Sedang' };
            
            const box = document.createElement('div');
            box.className = 'bbox-box';
            box.style.borderColor = info.color;
            box.style.top = det.box.top + '%';
            box.style.left = det.box.left + '%';
            box.style.width = det.box.w + '%';
            box.style.height = det.box.h + '%';

            const label = document.createElement('div');
            label.className = 'bbox-label';
            label.style.backgroundColor = info.color;
            label.innerText = `${det.cls}: ${info.label} (${det.confidence}%)`;
            box.appendChild(label);

            overlay.appendChild(box);

            const card = document.createElement('div');
            card.className = "bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-center justify-between text-xs";
            card.innerHTML = `
                <div class="flex items-center gap-2.5">
                    <span class="w-3.5 h-3.5 rounded-md" style="background-color: ${info.color}"></span>
                    <div>
                        <strong class="text-slate-900 block font-bold">${det.cls} &middot; ${info.label}</strong>
                        <span class="text-slate-400 text-[10.5px]">${info.en} &middot; Kategori: <strong>${info.severity}</strong></span>
                    </div>
                </div>
                <div class="text-right">
                    <span class="text-slate-400 text-[10px] block">Confidence:</span>
                    <strong class="font-mono text-xs font-black" style="color: ${info.color}">${det.confidence}%</strong>
                </div>
            `;
            detectionsContainer.appendChild(card);
        });

        document.getElementById('admin-ml-summary-body').innerHTML = `
            Model YOLO/RDD mendeteksi <strong>${ticket.ml.detections.length} objek kerusakan</strong> pada foto jalan ini dengan rata-rata tingkat keyakinan (confidence) <strong>${ticketAvgConfidence(ticket)}%</strong>.
        `;
    }

    updateWorkflowState(ticket);
    if (typeof renderEvidenceGallery === 'function') renderEvidenceGallery(ticket);
    renderTicketMiniAudit(ticket.number);
}

let isBboxVisible = true;
function toggleBboxOverlay() {
    const overlay = document.getElementById('admin-bbox-overlay');
    const btn = document.getElementById('btn-toggle-bbox');
    isBboxVisible = !isBboxVisible;
    if (isBboxVisible) {
        overlay.style.display = 'block';
        btn.innerHTML = `<i class="fa-solid fa-vector-square text-purple-600"></i> <span>Sembunyikan Bounding Box</span>`;
    } else {
        overlay.style.display = 'none';
        btn.innerHTML = `<i class="fa-regular fa-eye text-purple-600"></i> <span>Tampilkan Bounding Box</span>`;
    }
}

function updateWorkflowState(ticket) {
    const delBtn = document.getElementById('btn-delete-ticket');
    if (delBtn) { delBtn.classList.toggle('hidden', ticket.status !== 'selesai'); delBtn.classList.toggle('flex', ticket.status === 'selesai'); }
    if (!ticket) return;

    const stepPill = document.getElementById('workflow-step-pill');
    const col1 = document.getElementById('step-col-1');
    const col2 = document.getElementById('step-col-2');
    const col3 = document.getElementById('step-col-3');

    const icon1 = document.getElementById('step-icon-container-1');
    const icon2 = document.getElementById('step-icon-container-2');
    const icon3 = document.getElementById('step-icon-container-3');

    const sub1 = document.getElementById('step-sub-1');
    const sub2 = document.getElementById('step-sub-2');
    const sub3 = document.getElementById('step-sub-3');

    const hintBox = document.getElementById('workflow-hint-box');
    const hintIcon = document.getElementById('workflow-hint-icon');
    const hintText = document.getElementById('workflow-hint-text');

    const btnAssign = document.getElementById('btn-action-assign');
    const btnAssignText = document.getElementById('btn-action-assign-text');

    const btnComplete = document.getElementById('btn-action-complete');
    const btnCompleteText = document.getElementById('btn-action-complete-text');

    const choiceRow = document.getElementById('admin-verify-choice-row');
    const verifyBadge = document.getElementById('admin-verify-result-badge');
    const verifyResultText = document.getElementById('admin-verify-result-text');
    const manualBox = document.getElementById('admin-manual-severity-box');

    const isMlVerified = !!(ticket.ml && ticket.ml.verified === true);
    const isAssigned = ticket.status === 'diproses';
    const isCompleted = ticket.status === 'selesai';

    if (ticket.manualSeverity) {
        if (verifyResultText) {
            verifyResultText.innerHTML = `<i class="fa-solid fa-pen-to-square text-amber-600"></i> <span>Diverifikasi Manual: Tingkat <strong>${ticket.manualSeverity}</strong></span>`;
        }
        if (verifyBadge) {
            verifyBadge.className = "text-xs font-bold px-3 py-2.5 rounded-xl border bg-amber-50 text-amber-900 border-amber-300 flex items-center justify-between gap-2";
            verifyBadge.classList.remove('hidden');
        }
        if (choiceRow) choiceRow.classList.add('hidden');
        if (manualBox) manualBox.classList.add('hidden');
    } else if (isMlVerified) {
        if (verifyResultText) {
            verifyResultText.innerHTML = `<i class="fa-solid fa-circle-check text-emerald-600"></i> <span>Hasil Deteksi ML Diverifikasi <strong>Sesuai</strong></span>`;
        }
        if (verifyBadge) {
            verifyBadge.className = "text-xs font-bold px-3 py-2.5 rounded-xl border bg-emerald-50 text-emerald-900 border-emerald-300 flex items-center justify-between gap-2";
            verifyBadge.classList.remove('hidden');
        }
        if (choiceRow) choiceRow.classList.add('hidden');
        if (manualBox) manualBox.classList.add('hidden');
    } else {
        if (verifyBadge) verifyBadge.classList.add('hidden');
        if (choiceRow) choiceRow.classList.remove('hidden');
    }

    if (isCompleted) {
        if (stepPill) {
            stepPill.innerText = "Selesai (3/3)";
            stepPill.className = "text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300";
        }
        if (col1) col1.className = "p-2 rounded-lg border bg-emerald-50 border-emerald-300 flex flex-col items-center";
        if (icon1) {
            icon1.className = "w-6 h-6 rounded-full bg-emerald-600 text-white flex items-center justify-center text-xs font-black mb-1";
            icon1.innerHTML = `<i class="fa-solid fa-check"></i>`;
        }
        if (sub1) {
            sub1.innerText = "Diverifikasi";
            sub1.className = "text-[9.5px] text-emerald-700 font-bold mt-0.5";
        }
        if (col2) col2.className = "p-2 rounded-lg border bg-emerald-50 border-emerald-300 flex flex-col items-center";
        if (icon2) {
            icon2.className = "w-6 h-6 rounded-full bg-emerald-600 text-white flex items-center justify-center text-xs font-black mb-1";
            icon2.innerHTML = `<i class="fa-solid fa-check"></i>`;
        }
        if (sub2) {
            sub2.innerText = "Sudah UPT";
            sub2.className = "text-[9.5px] text-emerald-700 font-bold mt-0.5";
        }
        if (col3) col3.className = "p-2 rounded-lg border bg-emerald-50 border-emerald-300 flex flex-col items-center";
        if (icon3) {
            icon3.className = "w-6 h-6 rounded-full bg-emerald-600 text-white flex items-center justify-center text-xs font-black mb-1";
            icon3.innerHTML = `<i class="fa-solid fa-check"></i>`;
        }
        if (sub3) {
            sub3.innerText = "Rampung";
            sub3.className = "text-[9.5px] text-emerald-700 font-bold mt-0.5";
        }
        if (hintBox) hintBox.className = "mt-2 text-[11px] p-2.5 rounded-lg flex items-start gap-2 bg-emerald-50 text-emerald-900 border border-emerald-200";
        if (hintIcon) hintIcon.className = "fa-solid fa-circle-check text-emerald-600 mt-0.5 shrink-0 text-xs";
        if (hintText) hintText.innerHTML = `<strong>Pekerjaan Rampung:</strong> Perbaikan jalan telah selesai ditangani oleh UPT dan laporan resmi telah ditutup.`;

        if (btnAssign) {
            btnAssign.disabled = true;
            btnAssign.className = "flex-1 font-bold text-xs py-2.5 rounded-xl border transition flex items-center justify-center gap-1.5 bg-slate-100 text-slate-500 border-slate-200 cursor-default pointer-events-none";
            if (btnAssignText) btnAssignText.innerText = "✓ Sudah Ditugaskan ke UPT";
        }
        if (btnComplete) {
            btnComplete.disabled = true;
            btnComplete.className = "flex-1 font-black text-xs py-2.5 rounded-xl border transition flex items-center justify-center gap-1.5 bg-emerald-100 text-emerald-800 border-emerald-300 cursor-default pointer-events-none";
            if (btnCompleteText) btnCompleteText.innerText = "✓ Pekerjaan Selesai";
        }
    } else if (isAssigned) {
        if (stepPill) {
            stepPill.innerText = "Langkah 3 / 3";
            stepPill.className = "text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-sky-100 text-sky-800 border border-sky-300";
        }
        if (col1) col1.className = "p-2 rounded-lg border bg-emerald-50 border-emerald-300 flex flex-col items-center";
        if (icon1) {
            icon1.className = "w-6 h-6 rounded-full bg-emerald-600 text-white flex items-center justify-center text-xs font-black mb-1";
            icon1.innerHTML = `<i class="fa-solid fa-check"></i>`;
        }
        if (sub1) {
            sub1.innerText = "Diverifikasi";
            sub1.className = "text-[9.5px] text-emerald-700 font-bold mt-0.5";
        }
        if (col2) col2.className = "p-2 rounded-lg border bg-sky-50 border-sky-300 flex flex-col items-center";
        if (icon2) {
            icon2.className = "w-6 h-6 rounded-full bg-sky-600 text-white flex items-center justify-center text-xs font-black mb-1";
            icon2.innerHTML = `<i class="fa-solid fa-check"></i>`;
        }
        if (sub2) {
            sub2.innerText = "Dalam Proses";
            sub2.className = "text-[9.5px] text-sky-700 font-bold mt-0.5";
        }
        if (col3) col3.className = "p-2 rounded-lg border bg-white border-emerald-500 shadow-xs flex flex-col items-center ring-2 ring-emerald-200";
        if (icon3) {
            icon3.className = "w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-xs font-black mb-1";
            icon3.innerHTML = `3`;
        }
        if (sub3) {
            sub3.innerText = "Siap Ditandai";
            sub3.className = "text-[9.5px] text-emerald-600 font-black mt-0.5";
        }
        if (hintBox) hintBox.className = "mt-2 text-[11px] p-2.5 rounded-lg flex items-start gap-2 bg-sky-50 text-sky-900 border border-sky-200";
        if (hintIcon) hintIcon.className = "fa-solid fa-screwdriver-wrench text-sky-600 mt-0.5 shrink-0 text-xs";
        if (hintText) hintText.innerHTML = `<strong>Langkah 3:</strong> Perbaikan sedang dikerjakan oleh <strong>${ticket.upt || 'UPT PJJ Surabaya'}</strong>. Jika pekerjaan lapangan telah rampung, klik tombol <strong>Tandai Selesai Dikerjakan</strong>.`;

        if (btnAssign) {
            btnAssign.disabled = true;
            btnAssign.className = "flex-1 font-bold text-xs py-2.5 rounded-xl border transition flex items-center justify-center gap-1.5 bg-sky-50 text-sky-700 border-sky-300 cursor-default pointer-events-none";
            if (btnAssignText) btnAssignText.innerText = "✓ Sudah Ditugaskan ke UPT";
        }
        if (btnComplete) {
            btnComplete.disabled = false;
            btnComplete.className = "flex-1 font-black text-xs py-2.5 rounded-xl border transition flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white shadow-md ring-2 ring-emerald-300 ring-offset-1 cursor-pointer";
            if (btnCompleteText) btnCompleteText.innerText = "Tandai Selesai Dikerjakan";
        }
    } else if (isMlVerified) {
        if (stepPill) {
            stepPill.innerText = "Langkah 2 / 3";
            stepPill.className = "text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-blue-100 text-blue-800 border border-blue-300";
        }
        if (col1) col1.className = "p-2 rounded-lg border bg-emerald-50 border-emerald-300 flex flex-col items-center";
        if (icon1) {
            icon1.className = "w-6 h-6 rounded-full bg-emerald-600 text-white flex items-center justify-center text-xs font-black mb-1";
            icon1.innerHTML = `<i class="fa-solid fa-check"></i>`;
        }
        if (sub1) {
            sub1.innerText = "Diverifikasi";
            sub1.className = "text-[9.5px] text-emerald-700 font-bold mt-0.5";
        }
        if (col2) col2.className = "p-2 rounded-lg border bg-white border-blue-500 shadow-xs flex flex-col items-center ring-2 ring-blue-200";
        if (icon2) {
            icon2.className = "w-6 h-6 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-xs font-black mb-1";
            icon2.innerHTML = `2`;
        }
        if (sub2) {
            sub2.innerText = "Siap Ditugaskan";
            sub2.className = "text-[9.5px] text-blue-600 font-black mt-0.5";
        }
        if (col3) col3.className = "p-2 rounded-lg border bg-slate-100 border-slate-200 opacity-50 flex flex-col items-center";
        if (icon3) {
            icon3.className = "w-6 h-6 rounded-full bg-slate-200 text-slate-500 flex items-center justify-center text-xs font-black mb-1";
            icon3.innerHTML = `3`;
        }
        if (sub3) {
            sub3.innerText = "Menunggu UPT";
            sub3.className = "text-[9.5px] text-slate-400 mt-0.5";
        }
        if (hintBox) hintBox.className = "mt-2 text-[11px] p-2.5 rounded-lg flex items-start gap-2 bg-blue-50 text-blue-900 border border-blue-200";
        if (hintIcon) hintIcon.className = "fa-solid fa-arrow-right text-blue-600 mt-0.5 shrink-0 text-xs";
        if (hintText) hintText.innerHTML = `<strong>Langkah 2:</strong> Keputusan model ML telah terverifikasi! Silakan klik <strong>Tugaskan ke UPT (Diproses)</strong> untuk mendisposisikan perbaikan ke tim lapangan. Tombol <em>Tandai Selesai</em> masih terkunci hingga status diproses.`;

        if (btnAssign) {
            btnAssign.disabled = false;
            btnAssign.className = "flex-1 font-black text-xs py-2.5 rounded-xl border transition flex items-center justify-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white shadow-md ring-2 ring-blue-300 ring-offset-1 cursor-pointer";
            if (btnAssignText) btnAssignText.innerText = "Tugaskan ke UPT (Diproses)";
        }
        if (btnComplete) {
            btnComplete.disabled = true;
            btnComplete.className = "flex-1 font-bold text-xs py-2.5 rounded-xl border transition flex items-center justify-center gap-1.5 opacity-40 cursor-not-allowed bg-slate-100 text-slate-400 border-slate-200";
            if (btnCompleteText) btnCompleteText.innerText = "Tandai Selesai Dikerjakan";
        }
    } else {
        if (stepPill) {
            stepPill.innerText = "Langkah 1 / 3";
            stepPill.className = "text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-300";
        }
        if (col1) col1.className = "p-2 rounded-lg border bg-white border-amber-500 shadow-xs flex flex-col items-center ring-2 ring-amber-200";
        if (icon1) {
            icon1.className = "w-6 h-6 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center text-xs font-black mb-1";
            icon1.innerHTML = `1`;
        }
        if (sub1) {
            sub1.innerText = "Wajib Pertama";
            sub1.className = "text-[9.5px] text-amber-700 font-bold mt-0.5";
        }
        if (col2) col2.className = "p-2 rounded-lg border bg-slate-100 border-slate-200 opacity-50 flex flex-col items-center";
        if (icon2) {
            icon2.className = "w-6 h-6 rounded-full bg-slate-200 text-slate-500 flex items-center justify-center text-xs font-black mb-1";
            icon2.innerHTML = `2`;
        }
        if (sub2) {
            sub2.innerText = "Terkunci";
            sub2.className = "text-[9.5px] text-slate-400 mt-0.5";
        }
        if (col3) col3.className = "p-2 rounded-lg border bg-slate-100 border-slate-200 opacity-50 flex flex-col items-center";
        if (icon3) {
            icon3.className = "w-6 h-6 rounded-full bg-slate-200 text-slate-500 flex items-center justify-center text-xs font-black mb-1";
            icon3.innerHTML = `3`;
        }
        if (sub3) {
            sub3.innerText = "Terkunci";
            sub3.className = "text-[9.5px] text-slate-400 mt-0.5";
        }
        if (hintBox) hintBox.className = "mt-2 text-[11px] p-2.5 rounded-lg flex items-start gap-2 bg-amber-50 text-amber-900 border border-amber-200";
        if (hintIcon) hintIcon.className = "fa-solid fa-circle-exclamation text-amber-600 mt-0.5 shrink-0 text-xs";
        if (hintText) hintText.innerHTML = `<strong>Langkah 1:</strong> Petugas <strong>wajib memverifikasi</strong> keputusan ML terlebih dahulu (Pilih <em>Hasil Sesuai</em> atau <em>Tidak Sesuai</em>). Tombol <strong>Tugaskan ke UPT</strong> dan <strong>Tandai Selesai</strong> terkunci hingga verifikasi selesai.`;

        if (btnAssign) {
            btnAssign.disabled = true;
            btnAssign.className = "flex-1 font-bold text-xs py-2.5 rounded-xl border transition flex items-center justify-center gap-1.5 opacity-40 cursor-not-allowed bg-slate-100 text-slate-400 border-slate-200";
            if (btnAssignText) btnAssignText.innerText = "Tugaskan ke UPT (Diproses)";
        }
        if (btnComplete) {
            btnComplete.disabled = true;
            btnComplete.className = "flex-1 font-bold text-xs py-2.5 rounded-xl border transition flex items-center justify-center gap-1.5 opacity-40 cursor-not-allowed bg-slate-100 text-slate-400 border-slate-200";
            if (btnCompleteText) btnCompleteText.innerText = "Tandai Selesai Dikerjakan";
        }
    }
}

function adminVerifyMl(isCorrect) {
    const ticket = allTickets.find(t => t.number === currentAdminTicketId);
    if (!ticket) return;

    const manualBox = document.getElementById('admin-manual-severity-box');

    if (isCorrect) {
        if (!ticket.ml) ticket.ml = {};
        ticket.ml.verified = true;
        delete ticket.manualSeverity;
        if (manualBox) manualBox.classList.add('hidden');

        addAuditLog('Verifikasi ML (Sesuai)', (typeof officerProfile !== 'undefined' ? officerProfile.name : 'Petugas TI'), ticket.number, `Petugas menyetujui hasil inferensi model YOLO/RDD (${ticketOverallSeverity(ticket)})`, 'emerald');
        showToast('Hasil analisis ML diverifikasi SESUAI. Tombol penugasan UPT kini aktif!');
    } else {
        if (!ticket.ml) ticket.ml = {};
        ticket.ml.verified = false;
        if (manualBox) manualBox.classList.remove('hidden');

        addAuditLog('Verifikasi ML (Ditolak)', (typeof officerProfile !== 'undefined' ? officerProfile.name : 'Petugas TI'), ticket.number, 'Hasil analisis ML dinilai tidak sesuai. Membuka formulir koreksi keparahan manual.', 'rose');
        showToast('Hasil ML dinilai tidak sesuai. Harap pilih tingkat keparahan manual lalu klik Simpan Koreksi.');
    }

    updateWorkflowState(ticket);
    renderAdminList();
    saveStorage();
}

function adminSaveManualSeverity() {
    const ticket = allTickets.find(t => t.number === currentAdminTicketId);
    if (!ticket) return;

    const select = document.getElementById('admin-manual-severity-select');
    ticket.manualSeverity = select ? select.value : 'Sedang';
    if (!ticket.ml) ticket.ml = {};
    ticket.ml.verified = true;

    addAuditLog('Koreksi Manual Keparahan', (typeof officerProfile !== 'undefined' ? officerProfile.name : 'Petugas TI'), ticket.number, `Tingkat keparahan ditetapkan secara manual menjadi: ${ticket.manualSeverity}`, 'amber');

    const priorityBadge = document.getElementById('admin-detail-priority-badge');
    if (priorityBadge) {
        if (ticket.manualSeverity === 'Berat') {
            priorityBadge.innerHTML = `<span class="bg-rose-600 text-white font-black text-[10.5px] px-3 py-1 rounded-full shadow-sm flex items-center gap-1"><i class="fa-solid fa-bolt text-amber-300"></i> PRIORITAS BERAT (KOREKSI MANUAL)</span>`;
        } else if (ticket.manualSeverity === 'Sedang') {
            priorityBadge.innerHTML = `<span class="bg-amber-500 text-white font-bold text-[10.5px] px-3 py-1 rounded-full shadow-sm">TINGKAT SEDANG (KOREKSI MANUAL)</span>`;
        } else {
            priorityBadge.innerHTML = `<span class="bg-emerald-600 text-white font-bold text-[10.5px] px-3 py-1 rounded-full shadow-sm">TINGKAT RINGAN (KOREKSI MANUAL)</span>`;
        }
    }

    showToast(`Tingkat keparahan disimpan: ${ticket.manualSeverity}. Tombol penugasan UPT kini aktif!`);
    updateWorkflowState(ticket);
    renderAdminList();
    saveStorage();
}

function adminResetVerification() {
    const ticket = allTickets.find(t => t.number === currentAdminTicketId);
    if (!ticket) return;

    if (ticket.status === 'selesai') {
        showToast('Laporan yang telah selesai tidak dapat diubah verifikasinya.', 'info');
        return;
    }

    if (!ticket.ml) ticket.ml = {};
    ticket.ml.verified = false;
    delete ticket.manualSeverity;

    const choiceRow = document.getElementById('admin-verify-choice-row');
    const verifyBadge = document.getElementById('admin-verify-result-badge');
    const manualBox = document.getElementById('admin-manual-severity-box');

    if (choiceRow) choiceRow.classList.remove('hidden');
    if (verifyBadge) verifyBadge.classList.add('hidden');
    if (manualBox) manualBox.classList.add('hidden');

    addAuditLog('Reset Verifikasi ML', (typeof officerProfile !== 'undefined' ? officerProfile.name : 'Petugas TI'), ticket.number, 'Petugas mereset keputusan verifikasi ML untuk dievaluasi ulang', 'amber');
    showToast('Keputusan verifikasi ML direset. Silakan verifikasi ulang.');

    updateWorkflowState(ticket);
    renderAdminList();
    saveStorage();
}

function handleAssignUptAction() {
    const ticket = allTickets.find(t => t.number === currentAdminTicketId);
    if (!ticket) return;

    if (!ticket.ml || !ticket.ml.verified) {
        showToast('⚠️ Lakukan verifikasi keputusan ML terlebih dahulu (Pilih Sesuai atau Koreksi)!');
        return;
    }

    if (ticket.status === 'diproses') {
        showToast('Laporan ini sudah ditugaskan ke UPT dan sedang dalam proses perbaikan.');
        return;
    }

    if (ticket.status === 'selesai') {
        showToast('Laporan ini sudah selesai diperbaiki.');
        return;
    }

    if (typeof openEvidenceModal === 'function') {
        openEvidenceModal('diproses');
    } else {
        adminSetStatus('diproses');
    }
}

function handleCompleteAction() {
    const ticket = allTickets.find(t => t.number === currentAdminTicketId);
    if (!ticket) return;

    if (!ticket.ml || !ticket.ml.verified) {
        showToast('⚠️ Lakukan verifikasi keputusan ML terlebih dahulu sebelum menandai selesai!');
        return;
    }

    if (ticket.status !== 'diproses') {
        if (ticket.status === 'selesai') {
            showToast('Laporan ini sudah selesai dikerjakan.');
            return;
        }
        showToast('⚠️ Laporan harus ditugaskan ke UPT (Diproses) terlebih dahulu sebelum dapat diselesaikan!');
        return;
    }

    if (typeof openEvidenceModal === 'function') {
        openEvidenceModal('selesai');
    } else {
        adminSetStatus('selesai');
    }
}

function adminSetStatus(newStatus) {
    const ticket = allTickets.find(t => t.number === currentAdminTicketId);
    if (!ticket) return;

    ticket.status = newStatus;
    if (newStatus === 'selesai') ticket.completedDate = new Date();

    addAuditLog(`Pembaruan Status (${newStatus.toUpperCase()})`, (typeof officerProfile !== 'undefined' ? officerProfile.name : 'Petugas TI'), ticket.number, `Status penanganan diubah menjadi ${newStatus.toUpperCase()}`, newStatus === 'selesai' ? 'emerald' : 'blue');

    showToast(`Status laporan diperbarui: ${newStatus.toUpperCase()}`);
    updateWorkflowState(ticket);
    renderAdminList();
    saveStorage();
}

function addAuditLog(action, actor, ticketNumber, details, badgeColor) {
    const entry = {
        id: 'LOG-' + String(auditLogs.length + 1).padStart(3, '0'),
        timestamp: formatFullTimestamp(new Date()),
        actor: actor || (typeof officerProfile !== 'undefined' ? officerProfile.name : 'Petugas TI'),
        ticket: ticketNumber || '-',
        action: action,
        details: details || '-',
        type: badgeColor || 'blue'
    };
    auditLogs.unshift(entry);
    renderAuditLogList();
    if (currentAdminTicketId && currentAdminTicketId === ticketNumber) {
        renderTicketMiniAudit(ticketNumber);
    }
    fetch('/api/admin/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entry)
    }).catch(e => console.warn('Audit save failed', e));
}

function renderAuditLogList() {
    const container = document.getElementById('audit-log-container');
    if (!container) return;
    const search = (document.getElementById('audit-filter-search')?.value || '').trim().toLowerCase();

    const filtered = auditLogs.filter(log => {
        if (!search) return true;
        const hay = (log.ticket + ' ' + log.actor + ' ' + log.action + ' ' + log.details).toLowerCase();
        return hay.includes(search);
    });

    if (search !== auditListSig) { auditListSig = search; auditPage = 1; }
    const pgAudit = paginate(filtered, auditPage);
    auditPage = pgAudit.page;
    renderPagination('audit-pagination', pgAudit, 'goAuditPage', 'log');

    if (filtered.length === 0) {
        container.innerHTML = `<div class="bg-white p-8 rounded-2xl border text-center text-slate-400 text-xs">Tidak ada riwayat log audit yang cocok.</div>`;
        return;
    }

    const colorMap = {
        blue: 'bg-blue-50 text-blue-700 border-blue-200',
        emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        purple: 'bg-purple-50 text-purple-700 border-purple-200',
        amber: 'bg-amber-50 text-amber-700 border-amber-200',
        rose: 'bg-rose-50 text-rose-700 border-rose-200'
    };

    container.innerHTML = pgAudit.items.map(log => `
        <div class="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm hover:border-slate-300 transition space-y-2">
            <div class="flex items-center justify-between flex-wrap gap-1">
                <div class="flex items-center gap-2">
                    <span class="text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full border ${colorMap[log.type] || colorMap.blue}">${log.action}</span>
                    <span class="font-mono font-black text-xs text-slate-900">${log.ticket}</span>
                </div>
                <span class="text-[10px] font-mono text-slate-400 flex items-center gap-1"><i class="fa-regular fa-clock text-[9px]"></i> ${log.timestamp}</span>
            </div>
            <p class="text-xs text-slate-700 leading-relaxed">${log.details}</p>
            <div class="text-[10.5px] text-slate-500 pt-1.5 border-t border-slate-100 flex items-center gap-1.5">
                <i class="fa-solid fa-user-shield text-slate-400"></i>
                <span>Pelaksana / Aktor: <strong>${log.actor}</strong></span>
            </div>
        </div>
    `).join('');
}

function clearAuditSearch() {
    const input = document.getElementById('audit-filter-search');
    if (input) input.value = '';
    renderAuditLogList();
}

function renderTicketMiniAudit(ticketNumber) {
    const container = document.getElementById('admin-ticket-mini-audit');
    if (!container) return;
    const relevant = auditLogs.filter(l => l.ticket === ticketNumber);
    if (!relevant.length) {
        container.innerHTML = `<p class="text-slate-400 text-xs">Belum ada aktivitas audit tercatat untuk tiket ini.</p>`;
        return;
    }
    container.innerHTML = relevant.map(l => `
        <div class="border-l-2 border-blue-500 pl-3 py-1 space-y-0.5 bg-slate-50 rounded-r-xl p-2 border-slate-200">
            <div class="flex justify-between items-center">
                <strong class="text-slate-900 text-xs">${l.action}</strong>
                <span class="text-[10px] text-slate-400 font-mono">${l.timestamp.split(' ')[1]} WIB</span>
            </div>
            <p class="text-[11px] text-slate-600">${l.details}</p>
            <span class="text-[9.5px] text-slate-400 font-medium block">Oleh: ${l.actor}</span>
        </div>
    `).join('');
}

let pendingDeleteNumber = null;
function openDeleteTicket(number) {
    const t = allTickets.find(x => x.number === number);
    if (!t) return;
    if (t.status !== 'selesai') { showToast('⚠️ Hanya laporan berstatus Selesai yang dapat dihapus.'); return; }
    pendingDeleteNumber = number;
    document.getElementById('del-number').innerText = t.number;
    document.getElementById('del-nama').innerText = t.nama;
    document.getElementById('del-lokasi').innerText = t.kabupaten;
    document.getElementById('delete-ticket-modal').classList.remove('hidden');
}

function closeDeleteTicket() {
    pendingDeleteNumber = null;
    document.getElementById('delete-ticket-modal').classList.add('hidden');
}

async function confirmDeleteTicket() {
    const idx = allTickets.findIndex(x => x.number === pendingDeleteNumber);
    if (idx === -1 || allTickets[idx].status !== 'selesai') { closeDeleteTicket(); return; }
    const t = allTickets[idx];
    try {
        const resp = await fetch('/api/admin/ticket-delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ number: t.number })
        });
        if (!resp.ok) {
            const err = await resp.json().catch(() => ({}));
            showToast('⚠️ ' + (err.error || 'Gagal menghapus laporan di database.'));
            closeDeleteTicket();
            return;
        }
    } catch (e) {
        showToast('⚠️ Gagal terhubung ke server saat menghapus laporan.');
        closeDeleteTicket();
        return;
    }

    allTickets.splice(idx, 1);
    adminNotifications = adminNotifications.filter(n => n.ticket !== t.number);
    const wasOpen = currentAdminTicketId === t.number;
    closeDeleteTicket();
    if (wasOpen) closeAdminDetail();
    auditLogs.unshift({
        id: 'LOG-' + String(auditLogs.length + 1).padStart(3, '0'),
        timestamp: formatFullTimestamp(new Date()),
        actor: (typeof officerProfile !== 'undefined' ? officerProfile.name : 'Petugas TI'),
        ticket: t.number,
        action: 'Hapus Laporan',
        details: `Laporan selesai dari ${t.nama} di ${t.kabupaten} dihapus dari database`,
        type: 'rose'
    });
    renderAuditLogList();
    updateAdminNotifBadge();
    renderAdminNotifications();
    renderAdminList();
    if (typeof renderAdminMapMarkers === 'function') renderAdminMapMarkers();
    if (adminActiveTab === 'stats' && typeof renderStatsAndKPI === 'function') renderStatsAndKPI(allTickets);
    showToast(`🗑️ Laporan ${t.number} berhasil dihapus`);
}

function playEmergencyAlertSound() {
    try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return;
        const ctx = new AudioContext();
        const now = ctx.currentTime;
        const osc1 = ctx.createOscillator();
        const gain1 = ctx.createGain();
        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(880, now);
        osc1.frequency.setValueAtTime(1174.66, now + 0.15);
        gain1.gain.setValueAtTime(0.3, now);
        gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
        osc1.connect(gain1);
        gain1.connect(ctx.destination);
        osc1.start(now);
        osc1.stop(now + 0.6);
    } catch (e) {}
}

let pendingEmergencyTicket = null;
function showRealtimeEmergencyAlert(ticket) {
    pendingEmergencyTicket = ticket;
    const floater = document.getElementById('admin-realtime-alert');
    const msg = document.getElementById('admin-realtime-alert-msg');
    if (floater && msg) {
        const dt = (ticket.ml && ticket.ml.detections && ticket.ml.detections[0]) ? ticket.ml.detections[0].cls : 'D40';
        msg.innerText = `${ticket.number}: ${ticket.kabupaten} — Terdeteksi ${dt} / ${ML_CLASSES[dt] ? ML_CLASSES[dt].label : dt} (Prioritas Berat).`;
        floater.classList.remove('hidden');
    }
}

function dismissEmergencyAlert() {
    const floater = document.getElementById('admin-realtime-alert');
    if (floater) floater.classList.add('hidden');
}

function viewEmergencyReportFromAlert() {
    dismissEmergencyAlert();
    if (pendingEmergencyTicket) {
        openAdminDetail(pendingEmergencyTicket.number);
    }
}

function toggleAdminNotifModal() {
    document.getElementById('admin-notif-modal').classList.toggle('hidden');
}

function updateAdminNotifBadge() {
    const countElem = document.getElementById('admin-notif-count');
    const unread = adminNotifications.filter(n => !n.read).length;
    if (countElem) {
        countElem.innerText = unread;
        if (unread === 0) countElem.classList.add('hidden');
        else countElem.classList.remove('hidden');
    }
    const footerCount = document.getElementById('admin-notif-footer-count');
    if (footerCount) footerCount.innerText = `${unread} belum dibaca`;
}

function renderAdminNotifications() {
    const list = document.getElementById('admin-notif-list');
    if (!list) return;

    if (adminNotifications.length === 0) {
        list.innerHTML = `<p class="text-slate-400 text-center py-4 text-xs">Belum ada notifikasi baru.</p>`;
        return;
    }

    list.innerHTML = adminNotifications.map(n => `
        <div onclick="openAdminDetail('${n.ticket}'); toggleAdminNotifModal();" class="p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer transition space-y-1 ${n.read ? 'opacity-60 bg-white' : 'bg-rose-50/50 border-rose-200'}">
            <div class="flex items-center justify-between">
                <span class="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                    <i class="fa-solid fa-triangle-exclamation text-rose-600"></i> ${n.title}
                </span>
                <span class="text-[10px] text-slate-400 font-mono">${n.time}</span>
            </div>
            <p class="text-[11px] text-slate-600 leading-snug">${n.msg}</p>
            <span class="font-mono text-[10px] text-blue-700 font-bold block">${n.ticket}</span>
        </div>
    `).join('');
}

function markAllNotifsRead() {
    adminNotifications.forEach(n => n.read = true);
    updateAdminNotifBadge();
    renderAdminNotifications();
    showToast('Semua notifikasi ditandai telah dibaca');
}

function hideAllScreens() {
    const screens = [
        'admin-screen-stats',
        'admin-screen-dashboard',
        'admin-screen-map',
        'admin-screen-feedback',
        'admin-screen-audit',
        'admin-screen-detail'
    ];
    screens.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.classList.add('hidden');
            el.classList.remove('flex');
        }
    });
}

function showToast(msg) {
    let toast = document.getElementById('global-toast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'global-toast';
        toast.className = 'fixed bottom-6 right-6 z-[99999] bg-slate-900/95 backdrop-blur-md text-white text-xs font-bold px-4 py-2.5 rounded-2xl shadow-2xl border border-slate-700 flex items-center gap-2.5 transition-all duration-300';
        document.body.appendChild(toast);
    }
    toast.innerHTML = `<i class="fa-solid fa-circle-check text-emerald-400 text-sm"></i> <span>${msg}</span>`;
    toast.classList.remove('hidden', 'opacity-0');
    toast.classList.add('opacity-100');

    setTimeout(() => {
        toast.classList.add('opacity-0');
        setTimeout(() => toast.classList.add('hidden'), 300);
    }, 3000);
}