// =====================================================================
// ================= PROFIL, ACCOUNT SETTING & LOGOUT ===================
// =====================================================================
const sessionUser = window.ADMIN_SESSION_USER || {};
const officerProfile = { 
    name: sessionUser.name || 'Administrator', 
    email: 'dpubm@jatimprov.go.id', 
    role: sessionUser.role || 'Admin', 
    unit: sessionUser.unit || 'UPT PJJ Surabaya' 
};

function applyProfileToUI() {
    document.querySelectorAll('.profile-fullname').forEach(e => e.innerText = officerProfile.name);
    document.querySelectorAll('.profile-role').forEach(e => e.innerText = officerProfile.role);
    document.querySelectorAll('.profile-unit').forEach(e => e.innerText = officerProfile.unit);
}

function closeProfileMenus() {
    const topPopover = document.getElementById('topbar-profile-popover');
    const sideMenu = document.getElementById('sidebar-profile-menu');
    if (topPopover) topPopover.classList.add('hidden');
    if (sideMenu) sideMenu.classList.add('hidden');
}

function toggleProfilePopover(ev) {
    ev.stopPropagation();
    const el = document.getElementById('topbar-profile-popover');
    if (!el) return;
    const open = el.classList.contains('hidden');
    closeProfileMenus();
    if (open) el.classList.remove('hidden');
}

function toggleSidebarProfileMenu(ev) {
    ev.stopPropagation();
    const el = document.getElementById('sidebar-profile-menu');
    if (!el) return;
    const open = el.classList.contains('hidden');
    closeProfileMenus();
    if (open) el.classList.remove('hidden');
}

document.addEventListener('click', e => {
    if (!e.target.closest('#topbar-profile-wrap') && !e.target.closest('#sidebar-profile-wrap')) closeProfileMenus();
});

document.addEventListener('keydown', e => { 
    if (e.key === 'Escape') closeProfileMenus(); 
});

function openAccountSettings() {
    closeProfileMenus();
    document.getElementById('acc-name').value = officerProfile.name;
    document.getElementById('acc-email').value = officerProfile.email;
    const roleSel = document.getElementById('acc-role');
    if (![...roleSel.options].some(op => op.value === officerProfile.role)) {
        roleSel.add(new Option(officerProfile.role, officerProfile.role));
    }
    roleSel.value = officerProfile.role;
    document.getElementById('acc-pass').value = '';
    document.getElementById('account-modal').classList.remove('hidden');
}

function closeAccountSettings() { 
    document.getElementById('account-modal').classList.add('hidden'); 
}

function saveAccountSettings() {
    const name = document.getElementById('acc-name').value.trim();
    const email = document.getElementById('acc-email').value.trim();
    const pass = document.getElementById('acc-pass').value;
    if (!name) { showToast('⚠️ Nama lengkap tidak boleh kosong.'); return; }
    if (email && !/^\S+@\S+\.\S+$/.test(email)) { showToast('⚠️ Format email tidak valid.'); return; }
    if (pass && pass.length < 8) { showToast('⚠️ Kata sandi baru minimal 8 karakter.'); return; }
    
    officerProfile.name = name; 
    officerProfile.email = email; 
    officerProfile.role = document.getElementById('acc-role').value;
    applyProfileToUI();
    closeAccountSettings();
    addAuditLog('Pembaruan Akun', name, '-', pass ? 'Petugas memperbarui profil dan kata sandi' : 'Petugas memperbarui data profil', 'blue');
    showToast('✓ Pengaturan akun berhasil disimpan');
}

function openLogoutConfirm() { 
    closeProfileMenus(); 
    document.getElementById('logout-modal').classList.remove('hidden'); 
}

function closeLogoutConfirm() { 
    document.getElementById('logout-modal').classList.add('hidden'); 
}

function confirmLogout() {
    closeLogoutConfirm();
    window.location.href = '/admin/logout';
}

function loginAgain() {
    document.getElementById('logged-out-screen').classList.add('hidden');
    showToast('Selamat datang kembali, ' + officerProfile.name);
}

// Inisialisasi tampilan profil
applyProfileToUI();