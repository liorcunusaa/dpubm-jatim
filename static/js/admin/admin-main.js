// ============================================================================
// PANEL ADMIN UTAMA - DINAS PU BINA MARGA JAWA TIMUR
// Berkas: static/js/admin/admin-main.js
// ============================================================================

const PAGE_SIZE = 15;
let adminPage = 1, statsPage = 1, auditPage = 1;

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
    const btn = 'min-w-[28px] h-7 px-2 rounded-lg text-xs font-bold border transition ';
    const pages = nums.map(n => n === '…'
        ? '<span class="px-1 text-slate-400 text-xs">…</span>'
        : `<button onclick="${fnName}(${n})" class="${btn}${n === pg.page ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'}">${n}</button>`).join('');
    const nav = pg.totalPages > 1 ? `
        <div class="flex items-center gap-1 flex-wrap justify-center">
            <button onclick="${fnName}(${pg.page - 1})" ${pg.page === 1 ? 'disabled' : ''} class="${btn}bg-white border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-40" title="Sebelumnya"><i class="fa-solid fa-chevron-left text-[10px]"></i></button>
            ${pages}
            <button onclick="${fnName}(${pg.page + 1})" ${pg.page === pg.totalPages ? 'disabled' : ''} class="${btn}bg-white border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-40" title="Berikutnya"><i class="fa-solid fa-chevron-right text-[10px]"></i></button>
        </div>` : '';
    el.innerHTML = `<div class="flex flex-col sm:flex-row items-center justify-between gap-2">
        <span class="text-[11px] text-slate-500 font-semibold">Menampilkan <b class="text-slate-800">${pg.from}–${pg.to}</b> dari <b class="text-slate-800">${pg.total}</b> ${label}</span>${nav}</div>`;
}

function goAdminPage(n) {
    adminPage = n; renderAdminList();
}
function goStatsPage(n) {
    statsPage = n; renderStatsQueueTable();
}
function goAuditPage(n) {
    auditPage = n; renderAuditLogList();
}

// Global Data Structures
let allTickets = [];
let auditLogs = [];
let adminNotifications = [];
let currentAdminTicketId = null;
let adminActiveTab = 'stats'; // Default awal: Statistik & KPI
let statsMapInstance = null;
let statsMapMarkersLayer = null;

const ML_CLASSES = {
    D00: { label: 'Retak Memanjang', severity: 'Sedang', color: '#22c55e' },
    D10: { label: 'Retak Melintang',  severity: 'Sedang', color: '#eab308' },
    D20: { label: 'Retak Buaya',      severity: 'Berat',  color: '#f97316' },
    D40: { label: 'Lubang Jalan',     severity: 'Berat',  color: '#ef4444' }
};

const SEVERITY_RANK = { 'Ringan': 1, 'Sedang': 2, 'Berat': 3 };

function saveStorage() {
    try {
        localStorage.setItem('dpubm_admin_tickets_cache', JSON.stringify(allTickets));
        localStorage.setItem('dpubm_admin_audit_cache', JSON.stringify(auditLogs));
    } catch(e) {}

    fetch('/api/admin/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tickets: allTickets, auditLogs: auditLogs, adminNotifications: adminNotifications })
    }).catch(e => console.warn('API save failed', e));
}

async function loadStorage() {
    try {
        let cached = [];
        try {
            const raw = localStorage.getItem('dpubm_admin_tickets_cache');
            if (raw) cached = JSON.parse(raw);
        } catch(e) {}

        const r = await fetch('/api/admin/state'); 
        let incomingTickets = [];
        if (r.ok) {
            const state = await r.json();
            incomingTickets = state.tickets || []; 
            auditLogs = state.auditLogs || []; 
            adminNotifications = state.adminNotifications || [];
        } else if (cached.length) {
            incomingTickets = cached;
        }

        incomingTickets.forEach(t => {
            if (t.createdAt && typeof t.createdAt === 'string') t.createdAt = new Date(t.createdAt); 
            if (t.completedDate && typeof t.completedDate === 'string') t.completedDate = new Date(t.completedDate);
            
            // Penggabungan status aman: Jangan timpa status lokal aktif
            const local = cached.find(c => c.number === t.number) || (allTickets.length ? allTickets.find(c => c.number === t.number) : null);
            if (local) {
                if (t.status === 'diterima' && local.status && local.status !== 'diterima') {
                    t.status = local.status;
                }
                if (local.isValid !== undefined) t.isValid = local.isValid;
                if (local.rejectNotes) t.rejectNotes = local.rejectNotes;
                if (local.severitySaved !== undefined) t.severitySaved = local.severitySaved;
                if (local.manualSeverity && !t.manualSeverity) t.manualSeverity = local.manualSeverity;
                if (local.evidence) {
                    t.evidence = Object.assign({}, local.evidence || {}, t.evidence || {});
                }
                if (local.stagedEvidence) t.stagedEvidence = local.stagedEvidence;
                if (local.technicalNotes) t.technicalNotes = local.technicalNotes;
                if (local.statusHistory && local.statusHistory.length > (t.statusHistory ? t.statusHistory.length : 0)) {
                    t.statusHistory = local.statusHistory;
                }
            }

            if (t.status === 'ditolak') {
                t.isValid = false;
            } else if (t.status === 'diproses' || t.status === 'selesai' || t.manualSeverity || (t.ml && t.ml.verified)) {
                t.isValid = true;
            }
            if (t.manualSeverity || t.status === 'diproses' || t.status === 'selesai') {
                t.severitySaved = true;
            }

            if (!t.statusHistory || !Array.isArray(t.statusHistory) || t.statusHistory.length === 0) {
                t.statusHistory = [
                    { status: 'diterima', actor: 'Sistem (Warga)', timestamp: formatFullTimestamp(t.createdAt), notes: 'Laporan pengaduan masuk ke antrean' }
                ];
            }
        });

        allTickets = incomingTickets;
        window.adminTickets = allTickets;
        loadFeedbackData();
        return true;
    } catch(e) {
        console.warn('API load failed', e);
        return false;
    }
}

function setupStorageSync() {
    setInterval(async () => {
        // Jangan sinkronisasi latar belakang jika admin sedang mengedit form workstation detail
        if (currentAdminTicketId) return;

        const prev = allTickets.length;
        if (await loadStorage()) {
            updateDashboardMetrics();
            renderStatsQueueTable();
            renderAdminList(); 
            renderStatsMapMarkers();
            updateAdminNotifBadge();
            renderAdminNotifications();
            if (allTickets.length > prev && allTickets[0]) {
                playEmergencyAlertSound();
                showRealtimeEmergencyAlert(allTickets[0]);
                showToast('📢 Laporan baru masuk: ' + allTickets[0].number);
            }
        }
    }, 4500);
}

window.onload = async function() {
    await loadStorage();
    initStatsMap();
    switchAdminTab('stats');
    updateDashboardMetrics();
    renderStatsQueueTable();
    renderAdminList(); 
    updateAdminNotifBadge(); 
    renderAdminNotifications(); 
    setupStorageSync();
};

function formatFullTimestamp(d) {
    const pad = (n) => String(n).padStart(2, '0');
    const now = d ? new Date(d) : new Date();
    return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + ' ' + 
           pad(now.getHours()) + ':' + pad(now.getMinutes()) + ':' + pad(now.getSeconds()) + ' WIB';
}

function ticketOverallSeverity(ticket) {
    if (!ticket) return 'Sedang';
    if (ticket.manualSeverity) return ticket.manualSeverity;
    if (ticket.ml && ticket.ml.overall_severity) return ticket.ml.overall_severity;
    if (ticket.ml && Array.isArray(ticket.ml.detections) && ticket.ml.detections.length) {
        let top = 'Ringan';
        ticket.ml.detections.forEach(d => {
            const cls = d.cls || d.label || '';
            const sev = ML_CLASSES[cls] ? ML_CLASSES[cls].severity : 'Ringan';
            if ((SEVERITY_RANK[sev] || 1) > (SEVERITY_RANK[top] || 1)) top = sev;
        });
        return top;
    }
    return 'Sedang';
}

function ticketPrimaryClassLabel(ticket) {
    if (ticket.ml && Array.isArray(ticket.ml.detections) && ticket.ml.detections.length) {
        const d = ticket.ml.detections[0];
        const cls = d.cls || d.label || 'D40';
        return `${cls} ${ML_CLASSES[cls] ? ML_CLASSES[cls].label : 'Kerusakan'}`;
    }
    return 'Kerusakan Jalan';
}

// ============================================================================
// PETA SEBARAN (LEAFLET) DI TENGAH LAYAR STATISTIK & KPI
// ============================================================================

function initStatsMap() {
    const mapEl = document.getElementById('admin-stats-map');
    if (!mapEl || statsMapInstance) return;

    statsMapInstance = L.map('admin-stats-map').setView([-7.536064, 112.238402], 8);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18,
        attribution: '&copy; OpenStreetMap contributors'
    }).addTo(statsMapInstance);

    statsMapMarkersLayer = L.layerGroup().addTo(statsMapInstance);
    renderStatsMapMarkers();
}

function renderStatsMapMarkers() {
    if (!statsMapMarkersLayer) return;
    statsMapMarkersLayer.clearLayers();

    allTickets.forEach(t => {
        const lat = t.coords ? t.coords.lat : t.lat;
        const lng = t.coords ? t.coords.lng : t.lng;
        if (lat && lng) {
            const sev = ticketOverallSeverity(t);
            let color = '#3b82f6';
            if (t.status === 'selesai') color = '#10b981';
            else if (t.status === 'ditolak') color = '#e11d48';
            else if (sev === 'Berat') color = '#ef4444';
            else if (sev === 'Sedang') color = '#f59e0b';

            const customMarker = L.divIcon({
                className: '',
                html: `<div style="background-color: ${color}; width: 14px; height: 14px; border-radius: 50%; border: 2px solid #ffffff; box-shadow: 0 0 5px rgba(0,0,0,0.4);"></div>`,
                iconSize: [14, 14],
                iconAnchor: [7, 7]
            });

            const m = L.marker([lat, lng], { icon: customMarker });
            m.bindPopup(`
                <div class="text-xs space-y-1 font-sans">
                    <b class="text-blue-700">${t.number}</b><br>
                    <strong>${t.kabupaten || 'Surabaya'}</strong><br>
                    <span>Status: <b class="uppercase">${t.status}</b> (${sev})</span><br>
                    <button onclick="openAdminDetail('${t.number}')" class="mt-1 bg-blue-600 text-white text-[10px] px-2 py-1 rounded">Tinjau</button>
                </div>
            `);
            statsMapMarkersLayer.addLayer(m);
        }
    });
}

function resetStatsMapView() {
    if (statsMapInstance) {
        statsMapInstance.setView([-7.536064, 112.238402], 8);
    }
}

// ============================================================================
// NAVIGASI LAYAR
// ============================================================================

function switchAdminTab(tabKey) {
    adminActiveTab = tabKey;
    const screens = {
        stats: document.getElementById('admin-screen-stats'),
        dashboard: document.getElementById('admin-screen-dashboard'),
        feedback: document.getElementById('admin-screen-feedback'),
        audit: document.getElementById('admin-screen-audit'),
        detail: document.getElementById('admin-screen-detail')
    };

    Object.keys(screens).forEach(k => {
        if (screens[k]) {
            screens[k].classList.add('hidden');
            screens[k].classList.remove('flex');
        }
    });

    if (screens[tabKey]) {
        screens[tabKey].classList.remove('hidden');
        screens[tabKey].classList.add('flex');
        if (screens[tabKey].scrollTop) screens[tabKey].scrollTop = 0;

        if (tabKey === 'stats') {
            updateDashboardMetrics();
            renderStatsQueueTable();
            setTimeout(() => { if (statsMapInstance) statsMapInstance.invalidateSize(); }, 200);
        } else if (tabKey === 'dashboard') {
            renderAdminList();
        } else if (tabKey === 'feedback') {
            loadFeedbackData();
        } else if (tabKey === 'audit') {
            renderAuditLogList();
        }
    }

    updateAdminNavHighlight();
}

function updateAdminNavHighlight() {
    const navIds = ['stats', 'dashboard', 'feedback', 'audit'];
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

// ============================================================================
// UPDATE METRIK 4 KARTU KPI (LAYAR 1) & 5 KARTU ANTREAN (LAYAR 2)
// ============================================================================

function updateDashboardMetrics() {
    const total = allTickets.length;
    const ditolak = allTickets.filter(t => t.status === 'ditolak').length;
    const selesai = allTickets.filter(t => t.status === 'selesai').length;
    
    // Status menunggu validasi: belum pernah dinyatakan valid atau ditolak oleh admin
    const pendingValidasi = allTickets.filter(t => t.isValid !== true && t.status !== 'ditolak' && t.status !== 'diproses' && t.status !== 'selesai').length;
    
    // Laporan aktif yang sedang diproses di UPT
    const diprosesUpt = allTickets.filter(t => t.status === 'diproses').length;

    // Rincian tingkat kerusakan
    const berat = allTickets.filter(t => ticketOverallSeverity(t) === 'Berat').length;
    const sedang = allTickets.filter(t => ticketOverallSeverity(t) === 'Sedang').length;
    const ringan = allTickets.filter(t => ticketOverallSeverity(t) === 'Ringan').length;

    // Laporan aktif yang belum selesai dan belum ditolak (untuk notif badge sidebar)
    const belumSelesai = allTickets.filter(t => t.status !== 'selesai' && t.status !== 'ditolak').length;

    // 1. UPDATE 4 CARD KPI (LAYAR 1)
    if (document.getElementById('kpi-total-tickets')) document.getElementById('kpi-total-tickets').innerText = total;
    if (document.getElementById('kpi-ditolak-tickets')) document.getElementById('kpi-ditolak-tickets').innerText = ditolak;
    if (document.getElementById('kpi-selesai-tickets')) document.getElementById('kpi-selesai-tickets').innerText = selesai;

    // 2. UPDATE 5 CARD ANTREAN (LAYAR 2)
    if (document.getElementById('stat-pending')) document.getElementById('stat-pending').innerText = pendingValidasi;
    if (document.getElementById('stat-diproses')) document.getElementById('stat-diproses').innerText = diprosesUpt;
    if (document.getElementById('stat-berat')) document.getElementById('stat-berat').innerText = berat;
    if (document.getElementById('stat-sedang')) document.getElementById('stat-sedang').innerText = sedang;
    if (document.getElementById('stat-ringan')) document.getElementById('stat-ringan').innerText = ringan;

    // 3. UPDATE BADGE NOTIFIKASI SIDEBAR
    if (document.getElementById('sidebar-badge-pending')) document.getElementById('sidebar-badge-pending').innerText = belumSelesai;
}

// ============================================================================
// INTERAKSI KLIK PADA CARD KPI (LAYAR STATISTIK & KPI)
// ============================================================================

function filterStatsByKpi(mode) {
    const statusSel = document.getElementById('stats-filter-status');
    const prioSel = document.getElementById('stats-filter-priority');
    const searchInp = document.getElementById('stats-filter-search');

    if (prioSel) prioSel.value = '';
    if (searchInp) searchInp.value = '';

    if (statusSel) {
        statusSel.value = (mode === 'all') ? '' : mode;
    }

    // Perbarui highlight visual pada kartu KPI yang aktif
    const cards = {
        all: { id: 'kpi-card-all', active: 'border-2 border-blue-500 ring-2 ring-blue-100', idle: 'border border-blue-100' },
        ditolak: { id: 'kpi-card-ditolak', active: 'border-2 border-rose-500 ring-2 ring-rose-100', idle: 'border border-rose-200' },
        selesai: { id: 'kpi-card-selesai', active: 'border-2 border-emerald-500 ring-2 ring-emerald-100', idle: 'border border-emerald-100' }
    };

    Object.keys(cards).forEach(key => {
        const el = document.getElementById(cards[key].id);
        if (!el) return;
        const base = 'cursor-pointer bg-white rounded-2xl p-3 shadow-sm transition ';
        el.className = base + (key === mode ? cards[key].active : cards[key].idle);
    });

    statsPage = 1;
    renderStatsQueueTable();

    const labelMap = {
        all: 'Menampilkan seluruh laporan masuk',
        ditolak: 'Menampilkan laporan berstatus Ditolak',
        selesai: 'Menampilkan laporan berstatus Selesai'
    };
    showToast(labelMap[mode] || 'Filter diterapkan');

    const tbody = document.getElementById('stats-table-body');
    if (tbody) tbody.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// ============================================================================
// FILTER LENGKAP & KARTU CEPAT PADA TAB ANTRIAN & LAPORAN
// ============================================================================

function resetAdminQueueFilters() {
    if (document.getElementById('admin-filter-search')) document.getElementById('admin-filter-search').value = '';
    if (document.getElementById('admin-filter-status')) document.getElementById('admin-filter-status').value = '';
    if (document.getElementById('admin-filter-priority')) document.getElementById('admin-filter-priority').value = '';
    if (document.getElementById('admin-filter-sort')) document.getElementById('admin-filter-sort').value = 'newest';
    adminPage = 1;
    renderAdminList();
    showToast('Filter antrian direset');
}

function filterDashboardQuick(type) {
    const statusSel = document.getElementById('admin-filter-status');
    const prioSel = document.getElementById('admin-filter-priority');
    const searchEl = document.getElementById('admin-filter-search');

    if (searchEl) searchEl.value = '';
    if (prioSel) prioSel.value = '';

    if (type === 'all') {
        if (statusSel) statusSel.value = '';
        showToast('Menampilkan semua antrian laporan');
    } else if (type === 'pending') {
        if (statusSel) statusSel.value = 'menunggu_validasi';
        showToast('Menampilkan antrian yang menunggu validasi');
    } else if (type === 'diproses') {
        if (statusSel) statusSel.value = 'diproses';
        showToast('Menampilkan antrian yang diproses UPT');
    } else if (type === 'selesai') {
        if (statusSel) statusSel.value = 'selesai';
        showToast('Menampilkan antrian yang sudah selesai');
    } else if (type === 'ditolak') {
        if (statusSel) statusSel.value = 'ditolak';
        showToast('Menampilkan antrian yang ditolak');
    }

    adminPage = 1;
    renderAdminList();
}

function filterBySeverity(sev) {
    const statusSel = document.getElementById('admin-filter-status');
    const prioSel = document.getElementById('admin-filter-priority');
    const searchEl = document.getElementById('admin-filter-search');

    if (searchEl) searchEl.value = '';
    if (statusSel) statusSel.value = '';
    if (prioSel) prioSel.value = sev;

    adminPage = 1;
    renderAdminList();
    showToast(`Menampilkan antrian kerusakan ${sev}`);
}

// ============================================================================
// TABEL ANTREAN PRIORITAS (DI BAWAH PETA LAYAR STATISTIK & KPI)
// ============================================================================

function renderStatsQueueTable() {
    const tbody = document.getElementById('stats-table-body');
    if (!tbody) return;

    updateDashboardMetrics();

    const search = (document.getElementById('stats-filter-search')?.value || '').trim().toLowerCase();
    const filterStatus = document.getElementById('stats-filter-status')?.value || '';
    const filterPriority = document.getElementById('stats-filter-priority')?.value || '';

    let list = [...allTickets];

    if (filterStatus) {
        list = list.filter(t => t.status === filterStatus);
    }
    if (filterPriority) {
        list = list.filter(t => ticketOverallSeverity(t) === filterPriority);
    }
    if (search) {
        list = list.filter(t => {
            const text = (t.number + ' ' + t.nama + ' ' + t.kabupaten + ' ' + t.keterangan + ' ' + (t.upt || '')).toLowerCase();
            return text.includes(search);
        });
    }

    list.sort((a, b) => {
        const sevA = SEVERITY_RANK[ticketOverallSeverity(a)] || 0;
        const sevB = SEVERITY_RANK[ticketOverallSeverity(b)] || 0;
        if (sevB !== sevA) return sevB - sevA;
        return new Date(b.createdAt) - new Date(a.createdAt);
    });

    const pgList = paginate(list, statsPage);
    statsPage = pgList.page;
    renderPagination('stats-pagination', pgList, 'goStatsPage', 'pengaduan');

    if (pgList.items.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="text-center py-8 text-slate-400">Tidak ada pengaduan yang sesuai filter.</td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = pgList.items.map(t => {
        const sev = ticketOverallSeverity(t);
        const aiLabel = ticketPrimaryClassLabel(t);

        let prioBadge = `<span class="text-emerald-700 font-bold bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full text-[10.5px]">Low priority</span>`;
        if (sev === 'Berat') prioBadge = `<span class="text-rose-700 font-bold bg-rose-50 border border-rose-200 px-2.5 py-0.5 rounded-full text-[10.5px]">High priority</span>`;
        else if (sev === 'Sedang') prioBadge = `<span class="text-amber-700 font-bold bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full text-[10.5px]">Medium priority</span>`;

        let statusBadge = `<span class="text-amber-700 font-bold bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md text-[10.5px]">Menunggu</span>`;
        if (t.status === 'ditolak') {
            statusBadge = `<span class="text-rose-700 font-bold bg-rose-50 border border-rose-300 px-2 py-0.5 rounded-md text-[10.5px]"><i class="fa-solid fa-ban text-[9px] mr-1"></i>Ditolak</span>`;
        } else if (t.status === 'selesai') {
            statusBadge = `<span class="text-emerald-700 font-bold bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md text-[10.5px]"><i class="fa-solid fa-circle-check text-[9px] mr-1"></i>Selesai</span>`;
        } else if (t.status === 'diproses') {
            statusBadge = `<span class="text-sky-700 font-bold bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-md text-[10.5px]"><i class="fa-solid fa-truck-pickup text-[9px] mr-1"></i>Diproses</span>`;
        }

        return `
            <tr class="hover:bg-slate-50 transition border-b border-slate-100">
                <td class="py-3 px-3 font-mono font-bold text-slate-900">${t.number}</td>
                <td class="py-3 px-3">
                    <strong class="text-slate-900 block">${t.kabupaten || 'Surabaya'}</strong>
                    <span class="text-[10px] text-slate-400 block">${t.upt || 'Sub-unit Jawa Timur'}</span>
                </td>
                <td class="py-3 px-3 font-semibold text-slate-700">${aiLabel}</td>
                <td class="py-3 px-3">${prioBadge}</td>
                <td class="py-3 px-3">${statusBadge}</td>
                <td class="py-3 px-3 text-right">
                    <button onclick="openAdminDetail('${t.number}')" class="bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-bold text-[11px] px-3 py-1.5 rounded-xl transition shadow-xs flex items-center gap-1.5 ml-auto">
                        <span>Tinjau</span>
                        <i class="fa-solid fa-chevron-right text-[9px]"></i>
                    </button>
                </td>
            </tr>
        `;
    }).join('');

    renderStatsMapMarkers();
}

// ============================================================================
// DAFTAR ANTRIAN & LAPORAN (SCREEN 2)
// ============================================================================

function renderAdminList() {
    const search = (document.getElementById('admin-filter-search')?.value || '').trim().toLowerCase();
    const statusFilter = document.getElementById('admin-filter-status')?.value || '';
    const priorityFilter = document.getElementById('admin-filter-priority')?.value || '';
    const sortMode = document.getElementById('admin-filter-sort')?.value || 'newest';

    let list = [...allTickets];

    // 1. Filter Status
    if (statusFilter === 'menunggu_validasi') {
        list = list.filter(t => t.isValid !== true && t.status !== 'ditolak' && t.status !== 'diproses' && t.status !== 'selesai');
    } else if (statusFilter) {
        list = list.filter(t => t.status === statusFilter);
    }

    // 2. Filter Tingkat Keparahan
    if (priorityFilter) {
        list = list.filter(t => ticketOverallSeverity(t) === priorityFilter);
    }

    // 3. Filter Pencarian Teks
    if (search) {
        list = list.filter(t => {
            const text = (t.number + ' ' + t.nama + ' ' + t.kabupaten + ' ' + t.keterangan + ' ' + (t.upt || '')).toLowerCase();
            return text.includes(search);
        });
    }

    // 4. Pengurutan
    if (sortMode === 'oldest') {
        list.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    } else if (sortMode === 'severity') {
        list.sort((a, b) => (SEVERITY_RANK[ticketOverallSeverity(b)] || 0) - (SEVERITY_RANK[ticketOverallSeverity(a)] || 0));
    } else {
        list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }

    renderAdminListWithData(list);
}

function renderAdminListWithData(list) {
    const container = document.getElementById('admin-list-cards');
    if (!container) return;

    updateDashboardMetrics();

    const pgList = paginate(list, adminPage);
    adminPage = pgList.page;
    renderPagination('admin-pagination', pgList, 'goAdminPage', 'laporan');

    if (pgList.items.length === 0) {
        container.innerHTML = `
            <div class="col-span-full bg-white p-12 rounded-3xl border border-slate-200 text-center space-y-2">
                <i class="fa-solid fa-folder-open text-slate-300 text-3xl"></i>
                <p class="text-xs font-bold text-slate-700">Tidak ada pengaduan yang cocok dengan filter.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = pgList.items.map(t => {
        const avgConf = ticketAvgConfidence(t);

        let statusBadge = `<span class="bg-amber-50 text-amber-700 font-bold text-[10px] px-2 py-0.5 rounded-md border border-amber-200">Menunggu</span>`;
        if (t.status === 'ditolak') statusBadge = `<span class="bg-rose-50 text-rose-700 font-bold text-[10px] px-2 py-0.5 rounded-md border border-rose-300">Ditolak</span>`;
        else if (t.status === 'selesai') statusBadge = `<span class="bg-emerald-50 text-emerald-700 font-bold text-[10px] px-2 py-0.5 rounded-md border border-emerald-200">Selesai</span>`;
        else if (t.status === 'diproses') statusBadge = `<span class="bg-sky-50 text-sky-700 font-bold text-[10px] px-2 py-0.5 rounded-md border border-sky-200">Diproses</span>`;

        return `
            <div class="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm hover:shadow-md transition space-y-3 flex flex-col justify-between">
                <div class="space-y-2.5">
                    <div class="flex items-center justify-between">
                        <span class="font-mono font-black text-xs text-slate-800">${t.number}</span>
                        ${statusBadge}
                    </div>

                    <div class="flex gap-3">
                        <div class="w-16 h-16 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 shrink-0 relative">
                            <img src="${t.photo}" class="w-full h-full object-cover" alt="Foto kerusakan">
                            <span class="absolute bottom-0 inset-x-0 bg-black/60 text-white text-[8px] font-mono text-center py-0.2">AI ${avgConf}%</span>
                        </div>
                        <div class="min-w-0 flex-1 space-y-0.5">
                            <h4 class="text-xs font-black text-slate-900 truncate">${t.kabupaten}</h4>
                            <p class="text-[11px] text-slate-600 font-medium truncate">${t.nama}</p>
                            <p class="text-[10px] text-blue-700 font-bold">${t.upt || 'UPT PJJ Surabaya'}</p>
                        </div>
                    </div>

                    <p class="text-[11px] text-slate-500 line-clamp-2 leading-relaxed bg-slate-50 p-2 rounded-xl border border-slate-100">
                        "${t.keterangan}"
                    </p>
                </div>

                <div class="pt-2 border-t border-slate-100 flex items-center justify-end">
                    <button onclick="openAdminDetail('${t.number}')" class="bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-extrabold px-3 py-1.5 rounded-xl transition shadow-xs flex items-center gap-1.5">
                        <i class="fa-solid fa-clipboard-check"></i>
                        <span>Tinjau Laporan</span>
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

function ticketAvgConfidence(ticket) {
    if (!ticket.ml || !ticket.ml.detections || !ticket.ml.detections.length) return 0;
    const sum = ticket.ml.detections.reduce((a, d) => a + (Number(d.confidence) || 0), 0);
    return Math.round(sum / ticket.ml.detections.length);
}

// ============================================================================
// WORKSTATION DETAIL, VALIDASI, FORM PRIORITAS & RIWAYAT STATUS
// ============================================================================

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
    switchAdminTab('stats');
}

function renderAdminDetail(ticket) {
    document.getElementById('admin-detail-ticket-number').innerText = ticket.number;
    document.getElementById('admin-detail-photo').src = ticket.photo || '';
    document.getElementById('admin-detail-nama').innerText = ticket.nama || '-';
    document.getElementById('admin-detail-kabupaten').innerText = ticket.kabupaten || '-';
    document.getElementById('admin-detail-upt').innerText = ticket.upt || 'UPT PJJ Surabaya';

    const lat = ticket.coords ? ticket.coords.lat : ticket.lat;
    const lng = ticket.coords ? ticket.coords.lng : ticket.lng;
    document.getElementById('admin-detail-coords').innerText = (lat && lng) ? `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}` : '-';
    document.getElementById('admin-detail-keterangan').innerText = ticket.keterangan || '-';

    const overallSev = ticketOverallSeverity(ticket);
    const priorityBadge = document.getElementById('admin-detail-priority-badge');
    if (ticket.status === 'ditolak') {
        priorityBadge.innerHTML = `<span class="bg-rose-600 text-white font-black text-[10.5px] px-3 py-1 rounded-full shadow-sm"><i class="fa-solid fa-ban"></i> DITOLAK</span>`;
    } else if (overallSev === 'Berat') {
        priorityBadge.innerHTML = `<span class="bg-rose-600 text-white font-black text-[10.5px] px-3 py-1 rounded-full shadow-sm"><i class="fa-solid fa-bolt text-amber-300"></i> PRIORITAS BERAT</span>`;
    } else if (overallSev === 'Sedang') {
        priorityBadge.innerHTML = `<span class="bg-amber-500 text-white font-bold text-[10.5px] px-3 py-1 rounded-full shadow-sm">TINGKAT SEDANG</span>`;
    } else {
        priorityBadge.innerHTML = `<span class="bg-emerald-600 text-white font-bold text-[10.5px] px-3 py-1 rounded-full shadow-sm">TINGKAT RINGAN</span>`;
    }

    // Bounding Box
    const overlay = document.getElementById('admin-bbox-overlay');
    overlay.innerHTML = '';
    const detectionsContainer = document.getElementById('admin-ml-detections');
    detectionsContainer.innerHTML = '';

    if (ticket.ml && Array.isArray(ticket.ml.detections)) {
        ticket.ml.detections.forEach((det) => {
            const cls = det.cls || det.label || 'D40';
            const info = ML_CLASSES[cls] || { label: cls, color: '#3b82f6', severity: 'Sedang' };
            
            if (det.box && det.box.top !== undefined) {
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
                label.innerText = `${cls}: ${info.label}`;
                box.appendChild(label);
                overlay.appendChild(box);
            }

            const card = document.createElement('div');
            card.className = "bg-slate-50 border border-slate-200 rounded-xl p-2.5 flex items-center justify-between text-xs";
            card.innerHTML = `
                <div class="flex items-center gap-2">
                    <span class="w-3 h-3 rounded-full" style="background-color: ${info.color}"></span>
                    <strong class="text-slate-800">${cls} &middot; ${info.label}</strong>
                </div>
                <span class="font-mono font-bold text-blue-700">${det.confidence || 0}%</span>
            `;
            detectionsContainer.appendChild(card);
        });

        document.getElementById('admin-ml-summary-body').innerHTML = `
            Model mendeteksi <strong>${ticket.ml.detections.length} objek kerusakan jalan</strong>.
        `;
    }

    renderWorkflowState(ticket);
    renderTicketStatusHistory(ticket);
    renderEvidenceGallery(ticket);
    renderEvidenceUnderHandling(ticket);

    const delBtn = document.getElementById('btn-delete-ticket');
    if (delBtn) {
        const canDelete = ticket.status === 'selesai';
        delBtn.classList.toggle('hidden', !canDelete);
        delBtn.classList.toggle('flex', canDelete);
    }
}

// Render status foto bukti di dalam kotak penanganan Form 2
function renderEvidenceUnderHandling(ticket) {
    const statusLabel = document.getElementById('evidence-upload-status');
    const previewBox = document.getElementById('evidence-preview-box');
    const previewThumb = document.getElementById('evidence-preview-thumb');
    const previewTime = document.getElementById('evidence-preview-time');
    const btnUploadTxt = document.getElementById('btn-ev-upload-txt');

    const statusSelect = document.getElementById('admin-status-select');
    const curStatus = statusSelect ? statusSelect.value : 'diterima';

    const staged = ticket.stagedEvidence;
    const committed = ticket.evidence && ticket.evidence[curStatus];

    if (staged) {
        if (statusLabel) {
            statusLabel.innerText = 'Foto Siap Disimpan';
            statusLabel.className = 'text-[10px] text-amber-700 font-bold bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200';
        }
        if (previewBox) previewBox.classList.remove('hidden');
        if (previewThumb) previewThumb.src = staged.img;
        if (previewTime) previewTime.innerText = formatFullTimestamp(staged.at);
        if (btnUploadTxt) btnUploadTxt.innerText = 'Ganti Foto Bukti';
    } else if (committed) {
        if (statusLabel) {
            statusLabel.innerText = 'Foto Tersimpan';
            statusLabel.className = 'text-[10px] text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200';
        }
        if (previewBox) previewBox.classList.remove('hidden');
        if (previewThumb) previewThumb.src = committed.img;
        if (previewTime) previewTime.innerText = formatFullTimestamp(committed.at);
        if (btnUploadTxt) btnUploadTxt.innerText = 'Perbarui Foto Bukti';
    } else {
        if (statusLabel) {
            statusLabel.innerText = 'Belum ada foto';
            statusLabel.className = 'text-[10px] text-slate-500 font-semibold';
        }
        if (previewBox) previewBox.classList.add('hidden');
        if (btnUploadTxt) btnUploadTxt.innerText = 'Ambil / Unggah Foto Bukti';
    }

    onHandlingStatusChange();
}

function onHandlingStatusChange() {
    const statusSelect = document.getElementById('admin-status-select');
    const mandatoryTag = document.getElementById('evidence-mandatory-tag');
    if (!statusSelect || !mandatoryTag) return;

    const val = statusSelect.value;
    // Wajib ada foto bukti jika status 'diproses' (Ditugaskan ke UPT) atau 'selesai'
    mandatoryTag.classList.toggle('hidden', val === 'diterima');

    const ticket = allTickets.find(t => t.number === currentAdminTicketId);
    if (ticket && !ticket.stagedEvidence) {
        // Refresh preview box jika beralih antara diproses / selesai
        const statusLabel = document.getElementById('evidence-upload-status');
        const previewBox = document.getElementById('evidence-preview-box');
        const previewThumb = document.getElementById('evidence-preview-thumb');
        const previewTime = document.getElementById('evidence-preview-time');
        const btnUploadTxt = document.getElementById('btn-ev-upload-txt');

        const committed = ticket.evidence && ticket.evidence[val];
        if (committed) {
            if (statusLabel) {
                statusLabel.innerText = 'Foto Tersimpan';
                statusLabel.className = 'text-[10px] text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200';
            }
            if (previewBox) previewBox.classList.remove('hidden');
            if (previewThumb) previewThumb.src = committed.img;
            if (previewTime) previewTime.innerText = formatFullTimestamp(committed.at);
            if (btnUploadTxt) btnUploadTxt.innerText = 'Perbarui Foto Bukti';
        } else {
            if (statusLabel) {
                statusLabel.innerText = 'Belum ada foto';
                statusLabel.className = 'text-[10px] text-slate-500 font-semibold';
            }
            if (previewBox) previewBox.classList.add('hidden');
            if (btnUploadTxt) btnUploadTxt.innerText = 'Ambil / Unggah Foto Bukti';
        }
    }
}

// ============================================================================
// LOGIKA FORM VALIDASI AWAL, TINGKAT KERUSAKAN, & STATUS PENANGANAN
// ============================================================================

function adminSetInitialValidation(isValid) {
    const ticket = allTickets.find(t => t.number === currentAdminTicketId);
    if (!ticket) return;

    if (!isValid) {
        document.getElementById('box-reject-reason').classList.remove('hidden');
        document.getElementById('valid-workflow-wrapper').classList.add('hidden');
        document.getElementById('reject-notes').focus();
    } else {
        const actorName = (typeof officerProfile !== 'undefined' ? officerProfile.name : 'Petugas TI');
        document.getElementById('box-reject-reason').classList.add('hidden');
        ticket.isValid = true;
        ticket.ml = ticket.ml || {};
        ticket.ml.verified = true;
        if (ticket.status === 'ditolak') ticket.status = 'diterima';

        addStatusHistory(ticket, 'Laporan Divalidasi (Valid)', actorName, 'Foto kerusakan jalan terbukti valid dan jelas. Lolos ke penanganan teknis.');
        addAuditLog('Validasi Laporan (Valid)', actorName, ticket.number, 'Laporan dinyatakan valid secara fisik.', 'emerald');

        // BUKA FORM 1 (PENYESUAIAN TINGKAT KEPARAHAN) SAJA SECARA BERTAHAP
        const validWrapper = document.getElementById('valid-workflow-wrapper');
        const boxSeverity = document.getElementById('box-severity-step');
        const boxHandling = document.getElementById('box-handling-step');
        
        validWrapper.classList.remove('hidden');
        boxSeverity.classList.remove('hidden');
        boxHandling.classList.add('hidden'); // Form 2 disembunyikan sampai tombol simpan kerusakan diklik

        saveStorage();
        renderAdminDetail(ticket);
        showToast('✓ Laporan VALID. Silakan sesuaikan tingkat keparahan lalu klik Simpan Kerusakan.');
    }
}

function cancelRejectValidation() {
    document.getElementById('box-reject-reason').classList.add('hidden');
}

function submitRejectReport() {
    const ticket = allTickets.find(t => t.number === currentAdminTicketId);
    const notes = document.getElementById('reject-notes').value.trim();
    if (!ticket) return;

    if (!notes) {
        showToast('⚠️ Berikan keterangan/alasan penolakan laporan terlebih dahulu!');
        return;
    }

    const actorName = (typeof officerProfile !== 'undefined' ? officerProfile.name : 'Petugas TI');
    ticket.isValid = false;
    ticket.status = 'ditolak'; // STATUS LANGSUNG BERUBAH MENJADI DITOLAK
    ticket.rejectNotes = notes;

    addStatusHistory(ticket, 'Laporan Ditolak', actorName, `Alasan penolakan: ${notes}`);
    addAuditLog('Penolakan Laporan', actorName, ticket.number, `Laporan ditolak: ${notes}`, 'rose');

    document.getElementById('box-reject-reason').classList.add('hidden');
    saveStorage();
    updateDashboardMetrics();
    renderStatsQueueTable();
    renderAdminList();
    renderAdminDetail(ticket);
    showToast('Laporan ditolak dan status berhasil diubah menjadi Ditolak.');
}

// Tahap 1 Valid: Simpan tingkat kerusakan/bobot (LANGSUNG BUKA FORM 2 TANPA RESET)
function adminSaveSeverityStep(e) {
    if (e && e.preventDefault) e.preventDefault();

    const ticket = allTickets.find(t => t.number === currentAdminTicketId);
    if (!ticket) return;

    const sevSelect = document.getElementById('admin-manual-severity-select');
    const newSev = sevSelect ? sevSelect.value : 'Sedang';

    const actorName = (typeof officerProfile !== 'undefined' ? officerProfile.name : 'Petugas TI');
    ticket.manualSeverity = newSev;
    ticket.severitySaved = true;

    addStatusHistory(ticket, `Tingkat Kerusakan Disesuaikan: ${newSev}`, actorName, `Bobot/tingkat keparahan kerusakan ditetapkan ke ${newSev}.`);
    addAuditLog(`Tingkat Kerusakan`, actorName, ticket.number, `Prioritas/keparahan ditetapkan: ${newSev}`, 'amber');

    saveStorage();

    // LANGSUNG BUKA FORM 2 (STATUS PENANGANAN & UPLOAD BUKTI)
    const boxHandlingStep = document.getElementById('box-handling-step');
    const severitySavedPill = document.getElementById('severity-saved-pill');

    if (boxHandlingStep) boxHandlingStep.classList.remove('hidden');
    if (severitySavedPill) severitySavedPill.classList.remove('hidden');

    renderAdminDetail(ticket);
    showToast(`✓ Tingkat kerusakan disimpan (${newSev}). Silakan pilih status penanganan.`);

    if (boxHandlingStep) {
        boxHandlingStep.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
}

// Tahap 2 Valid: Simpan status penanganan & foto bukti (HANYA DISIMPAN SAAT TOMBOL INI DIKLIK)
function adminSubmitHandlingDecision(e) {
    if (e && e.preventDefault) e.preventDefault();

    const ticket = allTickets.find(t => t.number === currentAdminTicketId);
    if (!ticket) return;

    const statusSelect = document.getElementById('admin-status-select');
    const techNotes = document.getElementById('admin-technical-notes');
    const newStatus = statusSelect ? statusSelect.value : 'diterima';
    const notes = techNotes ? techNotes.value.trim() : '';

    if (!ticket.evidence) ticket.evidence = {};

    const hasStaged = !!ticket.stagedEvidence;
    const hasCommittedForPhase = !!(ticket.evidence && ticket.evidence[newStatus]);
    const hasEvidence = hasStaged || hasCommittedForPhase;

    // VALIDASI WAJIB: Jika status 'diproses' atau 'selesai', wajib ada foto bukti lapangan
    if ((newStatus === 'diproses' || newStatus === 'selesai') && !hasEvidence) {
        const labelReq = newStatus === 'diproses' ? 'Ditugaskan ke UPT' : 'Selesai';
        showToast(`⚠️ Wajib mengunggah/mengambil foto bukti lapangan untuk status ${labelReq}!`);
        return;
    }

    const actorName = (typeof officerProfile !== 'undefined' ? officerProfile.name : 'Petugas TI');

    // Eksekusi foto yang sedang disiapkan (staged) menjadi bukti resmi untuk fase status ini
    if (hasStaged) {
        const phaseName = (newStatus === 'selesai') ? 'selesai' : ((newStatus === 'diproses') ? 'diproses' : 'lapangan');
        ticket.evidence[phaseName] = {
            img: ticket.stagedEvidence.img,
            at: ticket.stagedEvidence.at || Date.now(),
            by: actorName,
            phase: phaseName
        };
        delete ticket.stagedEvidence;
    }

    ticket.status = newStatus;
    ticket.technicalNotes = notes;
    if (newStatus === 'selesai') ticket.completedDate = new Date().toISOString();

    const catText = notes ? ` Catatan UPT: "${notes}"` : '';
    const evText = hasEvidence ? ` [Foto Bukti Terlampir]` : '';
    const labelStatus = newStatus === 'selesai' ? 'Pekerjaan Selesai Diperbaiki' : (newStatus === 'diproses' ? 'Ditugaskan ke UPT (Diproses)' : 'Status: Diterima');

    addStatusHistory(ticket, labelStatus, actorName, `${labelStatus}.${catText}${evText}`);
    addAuditLog(`Pembaruan Status (${newStatus.toUpperCase()})`, actorName, ticket.number, `Status: ${newStatus}.${catText}`, newStatus === 'selesai' ? 'emerald' : 'blue');

    saveStorage();
    updateDashboardMetrics();
    renderStatsQueueTable();
    renderAdminList();
    renderAdminDetail(ticket);

    showToast(`✓ Status berhasil diperbarui menjadi ${newStatus.toUpperCase()}!`);
}

function addStatusHistory(ticket, statusLabel, actor, notes) {
    if (!ticket.statusHistory) ticket.statusHistory = [];
    ticket.statusHistory.unshift({
        status: statusLabel,
        actor: actor || 'Petugas TI',
        timestamp: formatFullTimestamp(new Date()),
        notes: notes || '-'
    });
}

function renderTicketStatusHistory(ticket) {
    const container = document.getElementById('admin-ticket-status-history');
    if (!container) return;

    const history = ticket.statusHistory || [];
    if (history.length === 0) {
        container.innerHTML = `<p class="text-slate-400 text-xs">Belum ada riwayat pengerjaan tercatat.</p>`;
        return;
    }

    container.innerHTML = history.map((h, i) => `
        <div class="relative pl-5 pb-3 border-l-2 ${i === 0 ? 'border-blue-600' : 'border-slate-200'} last:pb-0">
            <span class="absolute -left-[5px] top-0.5 w-2 h-2 rounded-full ${i === 0 ? 'bg-blue-600 ring-2 ring-blue-200' : 'bg-slate-300'}"></span>
            <div class="flex items-center justify-between">
                <strong class="text-slate-900 font-extrabold text-xs">${h.status}</strong>
                <span class="text-[10px] text-slate-400 font-mono">${h.timestamp}</span>
            </div>
            <p class="text-[11.5px] text-slate-600 mt-0.5 leading-relaxed bg-slate-50 p-2 rounded-xl border border-slate-100">
                ${h.notes}
            </p>
            <span class="text-[9.5px] text-slate-400 block mt-1"><i class="fa-solid fa-user text-[8px] mr-1"></i>Oleh: ${h.actor}</span>
        </div>
    `).join('');
}

function renderWorkflowState(ticket) {
    const valPill = document.getElementById('initial-validation-pill');
    const validWrapper = document.getElementById('valid-workflow-wrapper');
    const sevSelect = document.getElementById('admin-manual-severity-select');
    const statusSelect = document.getElementById('admin-status-select');
    const techNotes = document.getElementById('admin-technical-notes');
    const boxHandlingStep = document.getElementById('box-handling-step');
    const severitySavedPill = document.getElementById('severity-saved-pill');

    if (ticket.status === 'ditolak') {
        if (valPill) {
            valPill.innerText = "Ditolak (Tidak Valid)";
            valPill.className = "text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 border border-rose-300";
        }
        if (validWrapper) validWrapper.classList.add('hidden');
        return;
    }

    if (ticket.isValid !== true) {
        if (valPill) {
            valPill.innerText = "Menunggu Validasi";
            valPill.className = "text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200";
        }
        if (validWrapper) validWrapper.classList.add('hidden');
        return;
    }

    if (valPill) {
        valPill.innerText = "Laporan Valid";
        valPill.className = "text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300";
    }

    if (validWrapper) {
        validWrapper.classList.remove('hidden');
        if (sevSelect) sevSelect.value = ticketOverallSeverity(ticket);
        if (statusSelect) statusSelect.value = ticket.status || 'diterima';
        if (techNotes) techNotes.value = ticket.technicalNotes || '';

        const isSeveritySaved = !!ticket.severitySaved || ticket.status === 'diproses' || ticket.status === 'selesai';
        if (boxHandlingStep) boxHandlingStep.classList.toggle('hidden', !isSeveritySaved);
        if (severitySavedPill) severitySavedPill.classList.toggle('hidden', !isSeveritySaved);
    }
}

// ============================================================================
// MODAL BUKTI LAPANGAN (HANYA MENYIAPKAN FOTO - TIDAK LANGSUNG MENYIMPAN STATUS)
// ============================================================================

let evidenceStream = null;
let currentEvidenceImage = null;

function openEvidenceModal() {
    const ticket = allTickets.find(t => t.number === currentAdminTicketId);
    if (!ticket) return;
    currentEvidenceImage = null;

    const modal = document.getElementById('evidence-modal');
    if (!modal) return;
    modal.classList.remove('hidden');

    const infoTicket = document.getElementById('ev-info-ticket');
    const infoUpt = document.getElementById('ev-info-upt');
    const infoGps = document.getElementById('ev-info-gps');
    const btnConfirm = document.getElementById('ev-btn-confirm');

    if (infoTicket) infoTicket.innerText = ticket.number;
    if (infoUpt) infoUpt.innerText = ticket.upt || 'UPT PJJ Surabaya';
    const lat = ticket.coords ? ticket.coords.lat : ticket.lat;
    const lng = ticket.coords ? ticket.coords.lng : ticket.lng;
    if (infoGps) infoGps.innerText = (lat && lng) ? `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}` : '-';

    if (btnConfirm) {
        btnConfirm.disabled = true;
        btnConfirm.innerText = 'Pilih Foto Bukti Ini';
    }

    resetEvidenceUI();
}

function closeEvidenceModal() {
    stopEvidenceCamera();
    const modal = document.getElementById('evidence-modal');
    if (modal) modal.classList.add('hidden');
    currentEvidenceImage = null;
}

function resetEvidenceUI() {
    const video = document.getElementById('ev-video');
    const preview = document.getElementById('ev-preview');
    const placeholder = document.getElementById('ev-placeholder');
    const btnStart = document.getElementById('ev-btn-start');
    const btnShoot = document.getElementById('ev-btn-shoot');
    const btnRetake = document.getElementById('ev-btn-retake');
    const btnConfirm = document.getElementById('ev-btn-confirm');

    if (video) { video.classList.add('hidden'); video.srcObject = null; }
    if (preview) { preview.classList.add('hidden'); preview.src = ''; }
    if (placeholder) placeholder.classList.remove('hidden');
    if (btnStart) btnStart.classList.remove('hidden');
    if (btnShoot) btnShoot.classList.add('hidden');
    if (btnRetake) btnRetake.classList.add('hidden');
    if (btnConfirm) btnConfirm.disabled = true;
}

async function startEvidenceCamera() {
    const video = document.getElementById('ev-video');
    const placeholder = document.getElementById('ev-placeholder');
    const btnStart = document.getElementById('ev-btn-start');
    const btnShoot = document.getElementById('ev-btn-shoot');
    const camMsg = document.getElementById('ev-cam-msg');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (camMsg) camMsg.innerText = 'Kamera tidak didukung pada browser ini. Silakan gunakan tombol Unggah File.';
        return;
    }

    try {
        stopEvidenceCamera();
        evidenceStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
        });
        if (video) {
            video.srcObject = evidenceStream;
            video.classList.remove('hidden');
        }
        if (placeholder) placeholder.classList.add('hidden');
        if (btnStart) btnStart.classList.add('hidden');
        if (btnShoot) btnShoot.classList.remove('hidden');
    } catch (err) {
        if (camMsg) camMsg.innerText = 'Izin kamera ditolak atau sedang digunakan aplikasi lain.';
    }
}

function stopEvidenceCamera() {
    if (evidenceStream) {
        evidenceStream.getTracks().forEach(t => t.stop());
        evidenceStream = null;
    }
}

function captureEvidence() {
    const video = document.getElementById('ev-video');
    const canvas = document.getElementById('ev-canvas');
    const preview = document.getElementById('ev-preview');
    const btnShoot = document.getElementById('ev-btn-shoot');
    const btnRetake = document.getElementById('ev-btn-retake');
    const btnConfirm = document.getElementById('ev-btn-confirm');

    if (!video || !video.videoWidth) return;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0);

    stampEvidenceWatermark(canvas);
    currentEvidenceImage = canvas.toDataURL('image/jpeg', 0.85);
    stopEvidenceCamera();

    if (video) video.classList.add('hidden');
    if (preview) {
        preview.src = currentEvidenceImage;
        preview.classList.remove('hidden');
    }
    if (btnShoot) btnShoot.classList.add('hidden');
    if (btnRetake) btnRetake.classList.remove('hidden');
    if (btnConfirm) btnConfirm.disabled = false;
}

function retakeEvidence() {
    currentEvidenceImage = null;
    resetEvidenceUI();
    startEvidenceCamera();
}

function uploadEvidence(input) {
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function(e) {
        const img = new Image();
        img.onload = function() {
            const canvas = document.getElementById('ev-canvas');
            canvas.width = img.width;
            canvas.height = img.height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0);

            stampEvidenceWatermark(canvas);
            currentEvidenceImage = canvas.toDataURL('image/jpeg', 0.85);

            stopEvidenceCamera();
            const video = document.getElementById('ev-video');
            const preview = document.getElementById('ev-preview');
            const placeholder = document.getElementById('ev-placeholder');
            const btnStart = document.getElementById('ev-btn-start');
            const btnShoot = document.getElementById('ev-btn-shoot');
            const btnRetake = document.getElementById('ev-btn-retake');
            const btnConfirm = document.getElementById('ev-btn-confirm');

            if (video) video.classList.add('hidden');
            if (placeholder) placeholder.classList.add('hidden');
            if (preview) { preview.src = currentEvidenceImage; preview.classList.remove('hidden'); }
            if (btnStart) btnStart.classList.add('hidden');
            if (btnShoot) btnShoot.classList.add('hidden');
            if (btnRetake) btnRetake.classList.remove('hidden');
            if (btnConfirm) btnConfirm.disabled = false;
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
}

function useSampleEvidence() {
    const canvas = document.getElementById('ev-canvas');
    canvas.width = 800;
    canvas.height = 600;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 0, 800, 600);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DOKUMENTASI BUKTI PENANGANAN LAPANGAN UPT', 400, 300);

    stampEvidenceWatermark(canvas);
    currentEvidenceImage = canvas.toDataURL('image/jpeg', 0.85);

    stopEvidenceCamera();
    const video = document.getElementById('ev-video');
    const preview = document.getElementById('ev-preview');
    const placeholder = document.getElementById('ev-placeholder');
    const btnStart = document.getElementById('ev-btn-start');
    const btnShoot = document.getElementById('ev-btn-shoot');
    const btnRetake = document.getElementById('ev-btn-retake');
    const btnConfirm = document.getElementById('ev-btn-confirm');

    if (video) video.classList.add('hidden');
    if (placeholder) placeholder.classList.add('hidden');
    if (preview) { preview.src = currentEvidenceImage; preview.classList.remove('hidden'); }
    if (btnStart) btnStart.classList.add('hidden');
    if (btnShoot) btnShoot.classList.add('hidden');
    if (btnRetake) btnRetake.classList.remove('hidden');
    if (btnConfirm) btnConfirm.disabled = false;
}

function stampEvidenceWatermark(canvas) {
    const ticket = allTickets.find(t => t.number === currentAdminTicketId);
    const ctx = canvas.getContext('2d');
    const fs = Math.max(14, Math.round(canvas.width / 45));
    const lines = [
        `STATUS BUKTI LAPANGAN PU BINA MARGA`,
        `TIKET: ${ticket ? ticket.number : '-'} | UPT: ${ticket ? (ticket.upt || 'UPT Surabaya') : '-'}`,
        `WAKTU: ${formatFullTimestamp(new Date())}`
    ];
    const bh = fs * (lines.length * 1.35 + 1);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
    ctx.fillRect(0, canvas.height - bh, canvas.width, bh);
    ctx.font = `bold ${fs}px monospace`;
    ctx.fillStyle = '#38bdf8';
    lines.forEach((l, i) => {
        ctx.fillText(l, 14, canvas.height - bh + (fs * 1.35 * (i + 1)) - (fs * 0.2));
    });
}

// Konfirmasi di modal: HANYA MENYIAPKAN FOTO (TIDAK LANGSUNG SIMPAN STATUS TIKET)
function confirmEvidence() {
    if (!currentEvidenceImage) {
        showToast('⚠️ Belum ada foto bukti lapangan!');
        return;
    }
    const ticket = allTickets.find(t => t.number === currentAdminTicketId);
    if (!ticket) return;

    ticket.stagedEvidence = {
        img: currentEvidenceImage,
        at: Date.now()
    };

    closeEvidenceModal();
    renderEvidenceUnderHandling(ticket);
    showToast('✓ Foto bukti lapangan dipilih. Klik "Simpan & Perbarui Status" untuk memproses.');
}

// ============================================================================
// GALERI RESMI 3 TAHAPAN DOKUMENTASI FISIK
// ============================================================================

function renderEvidenceGallery(ticket) {
    const gallery = document.getElementById('admin-evidence-gallery');
    const countPill = document.getElementById('evidence-count-pill');
    if (!gallery) return;

    const stages = [
        {
            key: 'laporan',
            title: '1. Laporan Warga',
            img: ticket.photo,
            badge: 'Laporan Warga',
            uploaded: !!ticket.photo
        },
        {
            key: 'diproses',
            title: '2. Bukti UPT Lapangan',
            img: (ticket.evidence && ticket.evidence.diproses) ? ticket.evidence.diproses.img : null,
            badge: 'Diproses UPT',
            uploaded: !!(ticket.evidence && ticket.evidence.diproses)
        },
        {
            key: 'selesai',
            title: '3. Bukti Selesai Kerja',
            img: (ticket.evidence && ticket.evidence.selesai) ? ticket.evidence.selesai.img : null,
            badge: 'Selesai',
            uploaded: !!(ticket.evidence && ticket.evidence.selesai)
        }
    ];

    const countUploaded = stages.filter(s => s.uploaded).length;
    if (countPill) countPill.innerText = `${countUploaded}/3`;

    gallery.innerHTML = stages.map(s => {
        if (s.uploaded) {
            return `
                <div class="relative rounded-xl overflow-hidden border border-slate-200 aspect-square group bg-slate-900 shadow-xs">
                    <img src="${s.img}" class="w-full h-full object-cover group-hover:scale-105 transition" alt="${s.title}">
                    <div class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-1.5 text-center">
                        <span class="text-[9px] font-bold text-white block truncate">${s.title}</span>
                    </div>
                    <span class="absolute top-1 left-1 bg-black/60 text-emerald-300 text-[8px] font-bold px-1.5 py-0.2 rounded border border-emerald-400/40">✓ ${s.badge}</span>
                </div>
            `;
        } else {
            return `
                <div class="relative rounded-xl overflow-hidden border-2 border-dashed border-slate-200 aspect-square bg-slate-50 flex flex-col items-center justify-center p-2 text-center text-slate-400">
                    <i class="fa-regular fa-image text-xl mb-1 text-slate-300"></i>
                    <span class="text-[9px] font-bold text-slate-500 block leading-tight">${s.title}</span>
                    <span class="text-[8px] text-slate-400 block mt-0.5">Belum ada foto</span>
                </div>
            `;
        }
    }).join('');
}

// ============================================================================
// AUDIT LOG & UTILITY
// ============================================================================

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
    try { localStorage.setItem('dpubm_admin_audit_cache', JSON.stringify(auditLogs)); } catch(e) {}
    fetch('/api/admin/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entry)
    }).catch(e => console.warn('Audit save failed', e));
}

let pendingDeleteNumber = null;
function openDeleteTicket(number) {
    const t = allTickets.find(x => x.number === number);
    if (!t) return;
    if (t.status !== 'selesai') { showToast('⚠️ Hanya laporan berstatus Selesai yang dapat dihapus.'); return; }
    pendingDeleteNumber = number;
    document.getElementById('del-number').innerText = t.number;
    document.getElementById('del-nama').innerText = t.nama || '-';
    document.getElementById('del-lokasi').innerText = t.kabupaten || '-';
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
    saveStorage();
    updateDashboardMetrics();
    renderStatsQueueTable();
    renderAuditLogList();
    updateAdminNotifBadge();
    renderAdminNotifications();
    renderAdminList();
    showToast(`🗑️ Laporan ${t.number} berhasil dihapus`);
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

    const pgAudit = paginate(filtered, auditPage);
    auditPage = pgAudit.page;
    renderPagination('audit-pagination', pgAudit, 'goAuditPage', 'log');

    if (filtered.length === 0) {
        container.innerHTML = `<div class="bg-white p-8 rounded-2xl border text-center text-slate-400 text-xs">Tidak ada riwayat log audit.</div>`;
        return;
    }

    container.innerHTML = pgAudit.items.map(log => `
        <div class="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-2 text-xs">
            <div class="flex items-center justify-between">
                <span class="font-bold text-blue-700 font-mono">${log.action}</span>
                <span class="text-slate-400 font-mono text-[10px]">${log.timestamp}</span>
            </div>
            <p class="text-slate-700">${log.details}</p>
        </div>
    `).join('');
}

// MODUL SARAN & MASUKAN DENGAN SISTEM MERGE STORAGE + API
function loadFeedbackData() {
    let localFbs = [];
    try {
        const raw = localStorage.getItem('dpubm_feedback_cache');
        if (raw) localFbs = JSON.parse(raw);
    } catch(e) {}

    fetch('/api/feedback')
        .then(r => {
            if (!r.ok) throw new Error('Offline feedback');
            return r.json();
        })
        .then(feedbacks => {
            if (!Array.isArray(feedbacks)) feedbacks = [];
            const map = new Map();
            feedbacks.forEach(f => map.set(String(f.at || f.id || JSON.stringify(f)), f));
            localFbs.forEach(f => map.set(String(f.at || f.id || JSON.stringify(f)), f));
            const merged = Array.from(map.values());
            renderFeedbackUI(merged);
        })
        .catch(() => {
            renderFeedbackUI(localFbs);
        });
}

function renderFeedbackUI(feedbacks) {
    const container = document.getElementById('feedback-list-container');
    const pill = document.getElementById('feedback-summary-pill');
    const kpiRating = document.getElementById('kpi-avg-rating');

    if (!Array.isArray(feedbacks)) feedbacks = [];
    if (pill) pill.innerText = `${feedbacks.length} Masukan Masuk`;

    if (feedbacks.length > 0 && kpiRating) {
        const sum = feedbacks.reduce((acc, cur) => acc + (Number(cur.rating) || 0), 0);
        kpiRating.innerText = (sum / feedbacks.length).toFixed(1) + '/5';
    }

    if (!container) return;

    if (feedbacks.length === 0) {
        container.innerHTML = `<div class="p-8 text-center text-xs text-slate-400 bg-white rounded-2xl border">Belum ada saran dari warga.</div>`;
        return;
    }

    container.innerHTML = feedbacks.map(f => {
        const rating = Number(f.rating) || 5;
        const stars = '★'.repeat(rating) + '☆'.repeat(Math.max(0, 5 - rating));
        const rawDate = f.at || f.created_at || f.createdAt;
        const dateStr = rawDate ? formatFullTimestamp(new Date(Number(rawDate) || rawDate)) : '-';
        return `
            <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-2 text-xs">
                <div class="flex items-center justify-between">
                    <span class="text-amber-500 font-bold text-sm tracking-wider">${stars}</span>
                    <span class="text-slate-400 font-mono text-[10px]">${dateStr}</span>
                </div>
                <p class="text-slate-800 bg-slate-50 p-2.5 rounded-xl border border-slate-100">"${f.text || 'Tanpa ulasan tertulis.'}"</p>
            </div>
        `;
    }).join('');
}

function toggleBboxOverlay() {
    const overlay = document.getElementById('admin-bbox-overlay');
    const btn = document.getElementById('btn-toggle-bbox');
    if (!overlay) return;
    const isHidden = overlay.classList.toggle('hidden');
    if (btn) {
        btn.innerHTML = isHidden 
            ? '<i class="fa-regular fa-eye text-purple-600"></i> <span>Tampilkan Bounding Box</span>' 
            : '<i class="fa-solid fa-vector-square text-purple-600"></i> <span>Sembunyikan Bounding Box</span>';
    }
}

function hideAllScreens() {
    ['admin-screen-stats', 'admin-screen-dashboard', 'admin-screen-feedback', 'admin-screen-audit', 'admin-screen-detail'].forEach(id => {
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
        toast.className = 'fixed bottom-6 right-6 z-[99999] bg-slate-900/95 text-white text-xs font-bold px-4 py-2.5 rounded-2xl shadow-2xl border border-slate-700 flex items-center gap-2.5 transition-all duration-300';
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

function playEmergencyAlertSound() {
    try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return;
        const ctx = new AudioContext();
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.setValueAtTime(880, now);
        gain.gain.setValueAtTime(0.3, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.6);
    } catch(e) {}
}

function showRealtimeEmergencyAlert(ticket) {
    const floater = document.getElementById('admin-realtime-alert');
    if (floater) floater.classList.remove('hidden');
}

function dismissEmergencyAlert() {
    const floater = document.getElementById('admin-realtime-alert');
    if (floater) floater.classList.add('hidden');
}

function viewEmergencyReportFromAlert() {
    dismissEmergencyAlert();
    if (allTickets.length) openAdminDetail(allTickets[0].number);
}

function toggleAdminNotifModal() {
    document.getElementById('admin-notif-modal').classList.toggle('hidden');
}

function updateAdminNotifBadge() {
    const countElem = document.getElementById('admin-notif-count');
    const unread = adminNotifications.filter(n => !n.read).length;
    if (countElem) {
        countElem.innerText = unread;
        countElem.classList.toggle('hidden', unread === 0);
    }
}

function renderAdminNotifications() {
    const list = document.getElementById('admin-notif-list');
    if (!list) return;
    if (adminNotifications.length === 0) {
        list.innerHTML = `<p class="text-slate-400 text-center py-4 text-xs">Belum ada notifikasi baru.</p>`;
        return;
    }
    list.innerHTML = adminNotifications.map(n => `
        <div onclick="openAdminDetail('${n.ticket}'); toggleAdminNotifModal();" class="p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer transition space-y-1">
            <span class="font-bold text-slate-900 text-xs">${n.title}</span>
            <p class="text-[11px] text-slate-600">${n.msg}</p>
        </div>
    `).join('');
}

function markAllNotifsRead() {
    adminNotifications.forEach(n => n.read = true);
    updateAdminNotifBadge();
    renderAdminNotifications();
}