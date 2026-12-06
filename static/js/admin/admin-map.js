// =====================================================================
// ============= GEOSPATIAL DISTRIBUTION MAP (LEAFLET) =================
// =====================================================================
let adminMapInstance = null;
let adminMapMarkersLayer = null;

function makeBaseLayers() {
    const web = location.protocol === 'http:' || location.protocol === 'https:';
    const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors' });
    const esri = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Tiles © Esri' });
    const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Tiles © Esri' });
    return { def: web ? osm : esri, layers: { 'Peta Jalan (OpenStreetMap)': osm, 'Peta Jalan (Esri)': esri, 'Satelit (Esri)': sat } };
}

function initAdminDistributionMap() {
    setTimeout(() => {
        if (!adminMapInstance) {
            adminMapInstance = L.map('admin-distribution-map', {
                zoomControl: true,
                attributionControl: false
            }).setView([-7.2891, 112.7344], 12);

            const adminBase = makeBaseLayers();
            adminBase.def.addTo(adminMapInstance);
            L.control.layers(adminBase.layers, null, { position: 'topright' }).addTo(adminMapInstance);

            adminMapMarkersLayer = L.layerGroup().addTo(adminMapInstance);
        } else {
            adminMapInstance.invalidateSize();
        }

        renderAdminMapMarkers();
    }, 150);
}

function renderAdminMapMarkers() {
    if (!adminMapMarkersLayer) return;
    adminMapMarkersLayer.clearLayers();

    let count = 0;
    allTickets.forEach(t => {
        if (!t.coords) return;
        count++;
        const sev = ticketOverallSeverity(t);

        let pulseClass = 'gps-pulse-amber';
        if (t.status === 'selesai') {
            pulseClass = 'gps-pulse-emerald';
        } else if (sev === 'Berat') {
            pulseClass = 'gps-pulse-red';
        }

        const icon = L.divIcon({
            className: 'custom-pulse-marker',
            html: `<div class="${pulseClass}"></div>`,
            iconSize: [18, 18],
            iconAnchor: [9, 9]
        });

        const marker = L.marker([t.coords.lat, t.coords.lng], { icon: icon });
        marker.ticketNumber = t.number;

        marker.bindPopup(`
            <div class="p-1 space-y-1.5 text-xs text-slate-800 max-w-[200px]">
                <div class="h-20 w-full rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
                    <img src="${t.photo}" class="w-full h-full object-cover">
                </div>
                <div>
                    <strong class="font-mono text-[11px] block text-blue-700">${t.number}</strong>
                    <p class="font-bold text-slate-900 leading-tight">${t.kabupaten}</p>
                    <span class="text-[10px] text-slate-500 block">Keparahan: <strong>${sev}</strong></span>
                </div>
                <button onclick="openAdminDetail('${t.number}')" class="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold text-[10px] py-1 rounded-md transition shadow-xs">
                    Buka Detail ML
                </button>
            </div>
        `);

        adminMapMarkersLayer.addLayer(marker);
    });

    const countLabel = document.getElementById('map-marker-count-label');
    if (countLabel) countLabel.innerText = `Menampilkan ${count} Titik`;
}

function resetMapView() {
    if (adminMapInstance) {
        adminMapInstance.setView([-7.2891, 112.7344], 12);
    }
}

function highlightTicketOnMap(ticketNumber) {
    const ticket = allTickets.find(t => t.number === ticketNumber);
    if (!ticket || !ticket.coords) {
        showToast('Koordinat GPS tidak tersedia');
        return;
    }

    switchAdminTab('map');

    setTimeout(() => {
        if (adminMapInstance) {
            adminMapInstance.setView([ticket.coords.lat, ticket.coords.lng], 14);
            if (adminMapMarkersLayer) {
                adminMapMarkersLayer.eachLayer(layer => {
                    if (layer.ticketNumber === ticketNumber) {
                        layer.openPopup();
                    }
                });
            }
        }
    }, 250);
}

function highlightDetailOnMap() {
    if (!currentAdminTicketId) return;
    highlightTicketOnMap(currentAdminTicketId);
}