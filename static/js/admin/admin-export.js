// =====================================================================
// ============= EXPORT EXCEL/CSV & CETAK DOKUMEN RESMI ================
// =====================================================================
function toggleAdminExportMenu() {
    document.getElementById('admin-export-dropdown').classList.toggle('hidden');
}

function exportTicketsToCsv() {
    const headers = ["No", "Nomor Tiket", "Token", "Nama Pelapor", "Lokasi Jalan", "UPT Penanggung Jawab", "Keparahan", "Akurasi AI (%)", "Status", "Waktu Pelaporan"];
    const rows = allTickets.map((t, idx) => [
        idx + 1,
        t.number || '',
        t.token || '',
        `"${(t.nama || '').replace(/"/g, '""')}"`,
        `"${(t.kabupaten || '').replace(/"/g, '""')}"`,
        `"${(t.upt || 'UPT PJJ Surabaya').replace(/"/g, '""')}"`,
        ticketOverallSeverity(t),
        ticketAvgConfidence(t),
        (t.status || '').toUpperCase(),
        formatFullTimestamp(t.createdAt)
    ]);

    const csvContent = "\uFEFF" + [headers.join(","), ...rows.map(e => e.join(","))].join("\r\n");
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `Rekap_Pengaduan_Jalan_Jatim_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    addAuditLog('Ekspor CSV', officerProfile.name, '-', 'Mengekspor seluruh rekapitulasi laporan ke berkas CSV/Excel', 'blue');
    showToast('Berkas Excel/CSV berhasil diunduh');
}

function openPrintOfficialReportModal() {
    const modal = document.getElementById('admin-print-modal');
    const tbody = document.getElementById('print-table-body');

    const total = allTickets.length;
    const berat = allTickets.filter(t => ticketOverallSeverity(t) === 'Berat').length;
    const diproses = allTickets.filter(t => t.status === 'diproses').length;
    const selesai = allTickets.filter(t => t.status === 'selesai').length;

    document.getElementById('print-stat-total').innerText = total;
    document.getElementById('print-stat-berat').innerText = berat;
    document.getElementById('print-stat-diproses').innerText = diproses;
    document.getElementById('print-stat-selesai').innerText = selesai;

    const now = new Date();
    const dateStr = now.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    document.getElementById('print-signature-city-date').innerHTML = `Surabaya, ${dateStr}<br><strong>Kepala Seksi Pemeliharaan Jalan</strong>`;

    tbody.innerHTML = allTickets.map((t, idx) => `
        <tr class="border-b border-slate-200">
            <td class="border border-slate-300 p-2 text-center">${idx + 1}</td>
            <td class="border border-slate-300 p-2 font-mono font-bold">${t.number}</td>
            <td class="border border-slate-300 p-2">${t.nama}</td>
            <td class="border border-slate-300 p-2">${t.kabupaten}</td>
            <td class="border border-slate-300 p-2">${t.upt || 'UPT PJJ Surabaya'}</td>
            <td class="border border-slate-300 p-2 font-mono text-[10px]">${(t.ml?.detections || []).map(d => `${d.cls} (${d.confidence}%)`).join(', ') || '-'}</td>
            <td class="border border-slate-300 p-2 text-center font-bold">${ticketOverallSeverity(t)}</td>
            <td class="border border-slate-300 p-2 text-center uppercase font-bold">${t.status}</td>
        </tr>
    `).join('');

    modal.classList.remove('hidden');
}

function closePrintOfficialReportModal() {
    document.getElementById('admin-print-modal').classList.add('hidden');
}

function triggerPrintOfficialReport() {
    addAuditLog('Cetak PDF Resmi', officerProfile.name, '-', 'Mencetak dokumen resmi rekapitulasi berstempel & bertandatangan', 'purple');
    window.print();
}