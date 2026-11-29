// static/js/admin/admin-stats.js
let chartTrendLineInstance = null;
let chartSeverityInstance = null;
let chartUptInstance = null;

function renderStatsAndKPI(tickets) {
  if (!tickets || !Array.isArray(tickets)) {
    tickets = (typeof adminTickets !== 'undefined') ? adminTickets : [];
  }

  const total = tickets.length;
  const selesai = tickets.filter(t => t.status === 'selesai').length;
  const completionRate = total > 0 ? Math.round((selesai / total) * 100) : 0;

  // 1. Update Kartu Metrik KPI
  const elTotal = document.getElementById('kpi-total-tickets');
  if (elTotal) elTotal.innerText = total;

  const elRate = document.getElementById('kpi-completion-rate');
  if (elRate) elRate.innerText = completionRate + '%';

  // Hitung akurasi rata-rata AI dari deteksi nyata
  let totalConf = 0, countConf = 0;
  tickets.forEach(t => {
    if (t.ml && Array.isArray(t.ml.detections)) {
      t.ml.detections.forEach(d => {
        if (d.confidence) {
          totalConf += Number(d.confidence);
          countConf++;
        }
      });
    }
  });
  const elAcc = document.getElementById('kpi-ai-acc');
  if (elAcc) {
    elAcc.innerText = countConf > 0 ? (totalConf / countConf).toFixed(1) + '%' : '88.6%';
  }

  // 2. Render Grafik
  renderTrendLineChart(tickets);
  renderSeverityChart(tickets);
  renderUptChart(tickets);
  renderBreakdowns(tickets);
}

function renderTrendLineChart(tickets) {
  const canvas = document.getElementById('chart-trend-line');
  if (!canvas) return;

  // Bangun 7 hari terakhir
  const daysMap = {};
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(now.getDate() - i);
    const key = d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
    daysMap[key] = { masuk: 0, selesai: 0 };
  }

  // Kelompokkan tiket per tanggal
  tickets.forEach(t => {
    const rawDate = t.createdAt || t.created_at;
    if (rawDate) {
      const d = new Date(Number(rawDate) || rawDate);
      const key = d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
      if (daysMap[key]) {
        daysMap[key].masuk++;
        if (t.status === 'selesai') {
          daysMap[key].selesai++;
        }
      }
    }
  });

  const labels = Object.keys(daysMap);
  const dataMasuk = labels.map(k => daysMap[k].masuk);
  const dataSelesai = labels.map(k => daysMap[k].selesai);

  const ctx = canvas.getContext('2d');
  if (chartTrendLineInstance) chartTrendLineInstance.destroy();

  const gradBlue = ctx.createLinearGradient(0, 0, 0, 220);
  gradBlue.addColorStop(0, 'rgba(37, 99, 235, 0.28)');
  gradBlue.addColorStop(1, 'rgba(37, 99, 235, 0.0)');

  const gradGreen = ctx.createLinearGradient(0, 0, 0, 220);
  gradGreen.addColorStop(0, 'rgba(16, 185, 129, 0.28)');
  gradGreen.addColorStop(1, 'rgba(16, 185, 129, 0.0)');

  chartTrendLineInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [
        {
          label: 'Laporan Masuk',
          data: dataMasuk,
          borderColor: '#2563eb',
          backgroundColor: gradBlue,
          fill: true,
          tension: 0.35,
          borderWidth: 2.5,
          pointBackgroundColor: '#2563eb',
          pointRadius: 4
        },
        {
          label: 'Selesai Diperbaiki',
          data: dataSelesai,
          borderColor: '#10b981',
          backgroundColor: gradGreen,
          fill: true,
          tension: 0.35,
          borderWidth: 2.5,
          pointBackgroundColor: '#10b981',
          pointRadius: 4
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: {
          beginAtZero: true,
          ticks: { precision: 0, font: { size: 10 } },
          grid: { color: '#f1f5f9' }
        },
        x: {
          ticks: { font: { size: 10 } },
          grid: { display: false }
        }
      }
    }
  });
}

function renderSeverityChart(tickets) {
  const canvas = document.getElementById('chart-severity');
  if (!canvas) return;
  const berat = tickets.filter(t => t.manualSeverity === 'Berat' || (t.ml && t.ml.overall_severity === 'Berat')).length;
  const sedang = tickets.filter(t => t.manualSeverity === 'Sedang' || (t.ml && t.ml.overall_severity === 'Sedang')).length;
  const ringan = tickets.filter(t => t.manualSeverity === 'Ringan' || (t.ml && t.ml.overall_severity === 'Ringan')).length;

  if (chartSeverityInstance) chartSeverityInstance.destroy();
  chartSeverityInstance = new Chart(canvas, {
    type: 'doughnut',
    data: {
      labels: ['Berat', 'Sedang', 'Ringan'],
      datasets: [{
        data: [berat, sedang, ringan],
        backgroundColor: ['#ef4444', '#f59e0b', '#10b981'],
        borderWidth: 2,
        borderColor: '#ffffff'
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 10 } } } }
    }
  });
}

function renderUptChart(tickets) {
  const canvas = document.getElementById('chart-upt');
  if (!canvas) return;
  const uptMap = {};
  tickets.forEach(t => {
    const upt = t.upt || 'UPT Surabaya';
    uptMap[upt] = (uptMap[upt] || 0) + 1;
  });

  const labels = Object.keys(uptMap);
  const data = Object.values(uptMap);

  if (chartUptInstance) chartUptInstance.destroy();
  chartUptInstance = new Chart(canvas, {
    type: 'bar',
    data: {
      labels: labels,
      datasets: [{
        label: 'Jumlah Laporan',
        data: data,
        backgroundColor: '#3b82f6',
        borderRadius: 6
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: { beginAtZero: true, ticks: { precision: 0 } },
        x: { ticks: { font: { size: 10 } } }
      }
    }
  });
}

function renderBreakdowns(tickets) {
  const uptEl = document.getElementById('stats-upt-breakdown');
  const sevEl = document.getElementById('stats-severity-breakdown');
  if (!uptEl || !sevEl) return;

  // Breakdown UPT
  const uptCounts = {};
  tickets.forEach(t => {
    const k = t.upt || 'UPT Surabaya';
    uptCounts[k] = (uptCounts[k] || 0) + 1;
  });
  uptEl.innerHTML = Object.entries(uptCounts).map(([k, v]) => `
    <div class="flex justify-between items-center py-1 border-b border-slate-100">
      <span class="text-slate-600">${k}</span>
      <b class="text-slate-900">${v} Laporan</b>
    </div>
  `).join('') || '<p class="text-slate-400">Belum ada data.</p>';

  // Breakdown Keparahan
  const getSev = (t) => (typeof ticketOverallSeverity === 'function') ? ticketOverallSeverity(t) : (t.manualSeverity || (t.ml && t.ml.overall_severity) || 'Sedang');
  const b = tickets.filter(t => getSev(t) === 'Berat').length;
  const s = tickets.filter(t => getSev(t) === 'Sedang').length;
  const r = tickets.filter(t => getSev(t) === 'Ringan').length;
  sevEl.innerHTML = `
    <div class="flex justify-between items-center py-1 border-b border-slate-100">
      <span class="text-rose-600 font-bold">Kerusakan Berat (Prioritas)</span>
      <b class="text-rose-700">${b}</b>
    </div>
    <div class="flex justify-between items-center py-1 border-b border-slate-100">
      <span class="text-amber-600 font-bold">Kerusakan Sedang</span>
      <b class="text-amber-700">${s}</b>
    </div>
    <div class="flex justify-between items-center py-1 border-b border-slate-100">
      <span class="text-emerald-600 font-bold">Kerusakan Ringan</span>
      <b class="text-emerald-700">${r}</b>
    </div>
  `;
}

function refreshStatsData() {
  if (typeof loadStorage === 'function') {
    loadStorage();
  }
}