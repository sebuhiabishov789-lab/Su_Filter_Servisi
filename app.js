// --- State Management ---
const STORE_KEY = 'tahir-su-filteri-db';
let customers = [];

// --- Helpers ---
const generateId = () => {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
        return crypto.randomUUID();
    }
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
};

const formatDate = (dateStr) => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    return d.toLocaleDateString('az-AZ');
};

const formatCurrency = (amount) => {
    return Number(amount).toFixed(2) + ' ₼';
};

const getNextServiceDate = (lastDate, type) => {
    const d = new Date(lastDate);
    let months = 0;
    switch(type) {
        case 'filter': months = 6; break;
        case 'membran': months = 24; break;
        case 'kakos': months = 18; break;
        case 'avadanliq': months = 6; break; // Avadanlıq quraşdırılanda 6 ay sonra filtr dəyişimi olur
        default: return null; // Digər üçün yoxdur
    }
    d.setMonth(d.getMonth() + months);
    return d.toISOString().split('T')[0];
};

const getServiceLabel = (type) => {
    const map = {
        'filter': 'Filter (6 ay)',
        'membran': 'Membran (24 ay)',
        'kakos': 'Kakos (mineral) (18 ay)',
        'avadanliq': 'Avadanlıq',
        'diger': 'Digər'
    };
    return map[type] || type;
};

const getServiceLabelForRecord = (customer, record) => {
    if (record.type !== 'avadanliq') return getServiceLabel(record.type);
    const avads = customer.records.filter(r => r.type === 'avadanliq' && (r.active !== false))
        .sort((a, b) => new Date(a.date) - new Date(b.date));
    const idx = avads.findIndex(r => r.id === record.id);
    const count = idx >= 0 ? idx + 1 : avads.length;
    return `Avadanlıq (${count})`;
};

const isoToDisplay = (isoDate) => {
    if (!isoDate) return '';
    const [y, m, d] = isoDate.split('-');
    return `${d}.${m}.${y}`;
};

const displayToIso = (displayDate) => {
    if (!displayDate || displayDate.length !== 10) return '';
    const [d, m, y] = displayDate.split('.');
    return `${y}-${m}-${d}`;
};

const setupDateMasks = () => {
    document.querySelectorAll('.date-mask').forEach(input => {
        input.addEventListener('input', (e) => {
            let v = e.target.value.replace(/\D/g, '');
            if (v.length > 2) v = v.slice(0, 2) + '.' + v.slice(2);
            if (v.length > 5) v = v.slice(0, 5) + '.' + v.slice(5);
            if (v.length > 10) v = v.slice(0, 10);
            e.target.value = v;
        });
    });
};

// --- Data Layer ---
const loadData = () => {
    try {
        const raw = localStorage.getItem(STORE_KEY);
        customers = raw ? JSON.parse(raw) : [];
        // Ensure data integrity
        customers = customers.map(c => ({
            ...c,
            records: c.records || []
        }));
    } catch (e) {
        console.error('Data load error', e);
        customers = [];
    }
};

const saveData = () => {
    localStorage.setItem(STORE_KEY, JSON.stringify(customers));
    updateNotifications();
};

// --- PWA Install ---
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    const btn = document.getElementById('btnInstallApp');
    if (btn) btn.style.display = 'inline-flex';
});
window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    const btn = document.getElementById('btnInstallApp');
    if (btn) btn.style.display = 'none';
});
// --- Assets ---
let RECEIPT_LOGO = null;
const preloadLogo = async () => {
    try {
        const res = await fetch('logo.png', { cache: 'force-cache' });
        const blob = await res.blob();
        return await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result);
            reader.readAsDataURL(blob);
        });
    } catch (e) {
        return null;
    }
};
// --- Auth ---
const PASS_KEY = 'appPasswordHash';
const hashText = async (text) => {
    if (window.crypto && crypto.subtle) {
        const enc = new TextEncoder().encode(text);
        const buf = await crypto.subtle.digest('SHA-256', enc);
        return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
    return btoa(text);
};
const initAuth = () => {
    const modal = document.getElementById('modalAuth');
    if (!modal) return;
    const saved = localStorage.getItem(PASS_KEY);
    const info = document.getElementById('authInfo');
    const label = document.getElementById('authLabel');
    const confirmGroup = document.getElementById('authConfirmGroup');
    const passInput = document.getElementById('authPassword');
    const passConfirm = document.getElementById('authPasswordConfirm');
    const form = document.getElementById('formAuth');
    if (saved) {
        info.textContent = 'Zəhmət olmasa şifrəni daxil edin.';
        label.textContent = 'Şifrə';
        confirmGroup.style.display = 'none';
    } else {
        info.textContent = 'İlk giriş: şifrə təyin edin.';
        label.textContent = 'Yeni şifrə';
        confirmGroup.style.display = 'block';
    }
    modal.style.display = 'block';
    form.onsubmit = async (e) => {
        e.preventDefault();
        const pwd = passInput.value.trim();
        const savedNow = localStorage.getItem(PASS_KEY);
        if (!saved) {
            if (pwd.length < 4) { alert('Şifrə ən az 4 simvol olmalıdır'); return; }
            if (pwd !== passConfirm.value.trim()) { alert('Şifrə təsdiqi uyğun deyil'); return; }
            const h = await hashText(pwd);
            localStorage.setItem(PASS_KEY, h);
            modal.style.display = 'none';
            return;
        } else {
            const currentInput = document.getElementById('authPasswordCurrent');
            if (currentInput && currentInput.closest('.form-group').style.display !== 'none') {
                const curr = currentInput.value.trim();
                const currHash = await hashText(curr);
                if (currHash !== savedNow) { alert('Cari şifrə yanlışdır'); return; }
                if (pwd.length < 4) { alert('Yeni şifrə ən az 4 simvol olmalıdır'); return; }
                if (pwd !== passConfirm.value.trim()) { alert('Şifrə təsdiqi uyğun deyil'); return; }
                const newHash = await hashText(pwd);
                localStorage.setItem(PASS_KEY, newHash);
                alert('Şifrə yeniləndi');
                modal.style.display = 'none';
            } else {
                const h = await hashText(pwd);
                if (h === savedNow) {
                    modal.style.display = 'none';
                } else {
                    alert('Şifrə yanlışdır');
                }
            }
        }
    };
};

const openAuthChange = () => {
    const saved = localStorage.getItem(PASS_KEY);
    const modal = document.getElementById('modalAuth');
    const info = document.getElementById('authInfo');
    const label = document.getElementById('authLabel');
    const confirmGroup = document.getElementById('authConfirmGroup');
    const currentGroup = document.getElementById('authCurrentGroup');
    const passInput = document.getElementById('authPassword');
    const passConfirm = document.getElementById('authPasswordConfirm');
    const currentInput = document.getElementById('authPasswordCurrent');
    if (!saved) {
        info.textContent = 'İlk giriş: şifrə təyin edin.';
        label.textContent = 'Yeni şifrə';
        confirmGroup.style.display = 'block';
        currentGroup.style.display = 'none';
    } else {
        info.textContent = 'Cari şifrəni daxil edin və yeni şifrə təyin edin.';
        label.textContent = 'Yeni şifrə';
        confirmGroup.style.display = 'block';
        currentGroup.style.display = 'block';
    }
    passInput.value = '';
    passConfirm.value = '';
    if (currentInput) currentInput.value = '';
    modal.style.display = 'block';
};

// --- UI Rendering ---
const renderCustomerTable = (filterText = '') => {
    const tbody = document.getElementById('customerTableBody');
    const emptyState = document.getElementById('emptyState');
    tbody.innerHTML = '';
    
    const term = filterText.toLowerCase();
    const filtered = customers.filter(c => 
        c.surname.toLowerCase().includes(term) || 
        c.name.toLowerCase().includes(term) || 
        c.address.toLowerCase().includes(term) ||
        c.phone.includes(term)
    );

    if (filtered.length === 0) {
        emptyState.style.display = 'block';
        return;
    }
    emptyState.style.display = 'none';

    filtered.sort((a, b) => {
        const statusA = a.status || 'active';
        const statusB = b.status || 'active';
        
        // Active first
        if (statusA !== statusB) {
            return statusA === 'active' ? -1 : 1;
        }
        
        // Then alphabetical
        const nameA = (a.surname + ' ' + a.name).toLowerCase();
        const nameB = (b.surname + ' ' + b.name).toLowerCase();
        return nameA.localeCompare(nameB);
    }).forEach(c => {
        const tr = document.createElement('tr');
        const isActive = (c.status || 'active') === 'active';
        if (!isActive) tr.className = 'row-inactive';

        // Clean phone for WhatsApp
        let cleanPhone = c.phone.replace(/\D/g, '');
        if (cleanPhone.startsWith('0')) cleanPhone = cleanPhone.substring(1);
        const waLink = `https://wa.me/994${cleanPhone}`;

        tr.innerHTML = `
            <td data-label="Müştəri">
                <div style="font-weight:bold">${c.surname} ${c.name}</div>
                <div style="font-size:0.85rem;color:#64748b">${c.fatherName || ''}</div>
            </td>
            <td data-label="Ünvan">${c.address}</td>
            <td data-label="Əlaqə">
                <div style="display:flex;align-items:center;gap:5px;justify-content:flex-end">
                    <a href="tel:${c.phone}" style="text-decoration:none;color:var(--primary)">${c.phone}</a>
                    <a href="${waLink}" target="_blank" class="btn-whatsapp">WA</a>
                </div>
            </td>
            <td data-label="Əməliyyat">
                <button class="btn btn-primary btn-small" onclick="openServiceModal('${c.id}')">
                    Göstərilən xidmət
                </button>
                <button class="btn btn-secondary btn-small" onclick="openEditCustomer('${c.id}')">
                    Redaktə et
                </button>
            </td>
        `;
        tbody.appendChild(tr);
    });
};

const renderNotifications = () => {
    const tbody = document.getElementById('notifTableBody');
    const badge = document.getElementById('notifBadge');
    tbody.innerHTML = '';
    
    const today = new Date();
    today.setHours(0,0,0,0);
    
    let count = 0;
    const alerts = [];

    customers.forEach(c => {
        if ((c.status || 'active') !== 'active') return;
        const avadDates = c.records
            .filter(r => r.type === 'avadanliq' && (r.active !== false))
            .map(r => r.date)
            .sort((a, b) => new Date(a) - new Date(b));
        const baselines = avadDates.length ? avadDates : [c.startDate];
        for (let i = 0; i < baselines.length; i++) {
            const start = baselines[i];
            const end = baselines[i + 1] ? baselines[i + 1] : null;
            const equipIndex = avadDates.length ? (i + 1) : undefined;
            ['filter', 'membran', 'kakos'].forEach(type => {
                const inInterval = c.records
                    .filter(r => r.type === type && (r.active !== false))
                    .filter(r => {
                        const d = new Date(r.date);
                        return d >= new Date(start) && (end ? d < new Date(end) : true);
                    })
                    .sort((a, b) => new Date(b.date) - new Date(a.date));
                const lastDate = inInterval.length ? inInterval[0].date : start;
                const nextDateStr = getNextServiceDate(lastDate, type);
                if (!nextDateStr) return;
                const nextDate = new Date(nextDateStr);
                nextDate.setHours(0,0,0,0);
                const diffTime = nextDate - today;
                const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                if (diffDays <= 0) {
                    alerts.push({
                        customer: c,
                        type,
                        days: Math.abs(diffDays),
                        date: nextDateStr,
                        equipIndex
                    });
                }
            });
        }
    });

    // Statistika hesabla (Bütün gecikənlər üzrə)
    const stats = {
        total: alerts.length,
        filter: 0,
        membran: 0,
        kakos: 0,
        diger: 0
    };

    alerts.forEach(a => {
        if (stats[a.type] !== undefined) {
            stats[a.type]++;
        } else {
            stats.diger++;
        }
    });

    const statsHtml = `
        <strong>Göstəriləcək xidmət sayı: ${stats.total}</strong> 
        (Kakos (mineral) - ${stats.kakos}, Filter - ${stats.filter}, Membran - ${stats.membran}${stats.diger ? `, Digər - ${stats.diger}` : ''})
    `;
    const statsEl = document.getElementById('notifStats');
    if (statsEl) statsEl.innerHTML = statsHtml;

    // Axtarış filtri tətbiq et
    const searchInput = document.getElementById('searchNotification');
    const selectedType = searchInput ? searchInput.value : '';
    let displayAlerts = alerts;

    if (selectedType) {
        if (selectedType === 'diger') {
             displayAlerts = alerts.filter(a => !['filter', 'membran', 'kakos'].includes(a.type));
        } else {
             displayAlerts = alerts.filter(a => a.type === selectedType);
        }
    }

    displayAlerts.sort((a, b) => b.days - a.days); // Ən çox gecikənlər yuxarıda

    displayAlerts.forEach(a => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td data-label="Müştəri">
                <div style="font-weight:bold">${a.customer.surname} ${a.customer.name}</div>
            </td>
            <td data-label="Xidmət Növü">${getServiceLabel(a.type)}${a.equipIndex ? ` <span style="color:#64748b">— Avadanlıq (${a.equipIndex})</span>` : ''}</td>
            <td data-label="Nömrə"><a href="tel:${a.customer.phone}">${a.customer.phone}</a></td>
            <td data-label="Gecikmə">
                <span style="color:var(--danger);font-weight:bold">
                    ${a.days === 0 ? 'Bu gün' : `${a.days} gün gecikib`}
                </span>
                <div style="font-size:0.8rem">${formatDate(a.date)}</div>
            </td>
            <td data-label="Əməliyyat">
                <button class="btn btn-primary btn-small" onclick="openServiceModal('${a.customer.id}')">
                    Servis et
                </button>
            </td>
        `;
        tbody.appendChild(tr);
    });

    // Unikal müştəri sayını hesabla
    const uniqueCustomerCount = new Set(alerts.map(a => a.customer.id)).size;

    badge.textContent = uniqueCustomerCount;
    badge.style.display = uniqueCustomerCount > 0 ? 'inline-block' : 'none';
    
    // Başlıqdakı sayı yenilə
    const headerCount = document.getElementById('notifCountDisplay');
    if (headerCount) {
        headerCount.textContent = uniqueCustomerCount > 0 ? `(${uniqueCustomerCount})` : '';
    }
};

const renderHistory = (customerId) => {
    const list = document.getElementById('serviceHistoryList');
    const customer = customers.find(c => c.id === customerId);
    list.innerHTML = '';
    
    if (!customer || !customer.records.length) {
        list.innerHTML = '<p style="text-align:center;color:#64748b">Tarixçə boşdur</p>';
        return;
    }

    // Sort by date desc
    const sorted = [...customer.records].sort((a, b) => new Date(b.date) - new Date(a.date));

    sorted.forEach(r => {
        const item = document.createElement('div');
        item.className = 'history-item';
        if (r.active === false) {
            item.style.opacity = '0.55';
        }
        item.innerHTML = `
            <div class="history-header">
                <span>${getServiceLabelForRecord(customer, r)}</span>
                <span>${formatDate(r.date)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center">
                <span style="font-weight:bold;color:var(--success)">${formatCurrency(r.payment)}</span>
                <div style="display:flex; gap:8px">
                    <button class="btn btn-outline btn-small" onclick="printReceipt('${customerId}', '${r.id}')">Qəbz</button>
                    <button class="btn btn-secondary btn-small" onclick="openEditService('${customerId}', '${r.id}')">Redaktə et</button>
                </div>
            </div>
            ${r.note ? `<div class="history-note">${r.note}</div>` : ''}
        `;
        list.appendChild(item);
    });
};

const updateNotifications = () => {
    // Background update of badge
    renderNotifications();
};

// --- View Navigation ---
const showView = (viewId) => {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.getElementById(viewId).classList.add('active');
    
    // Reset inputs if needed
    if(viewId === 'viewHome') renderCustomerTable(document.getElementById('searchInput').value);
    if(viewId === 'viewNotifications') renderNotifications();
};

// --- Modals ---
const closeModal = (modalId) => {
    document.getElementById(modalId).style.display = 'none';
    if (modalId === 'modalCustomer') {
        const f = document.getElementById('formCustomer');
        f.reset();
        document.getElementById('customerId').value = '';
        document.querySelector('#modalCustomer h2').textContent = 'Yeni Müştəri';
        document.getElementById('btnDeleteCustomer').style.display = 'none';
    }
};

const openServiceModal = (customerId) => {
    const c = customers.find(x => x.id === customerId);
    if (!c) return;

    document.getElementById('serviceCustomerId').value = c.id;
    const ridEl = document.getElementById('serviceRecordId');
    if (ridEl) ridEl.value = '';
    document.getElementById('serviceModalTitle').textContent = 'Xidmət Göstər';
    const btnDel = document.getElementById('btnDeleteService');
    if (btnDel) {
        btnDel.style.display = 'none';
        btnDel.onclick = null;
    }
    const statusSel = document.getElementById('recordStatus');
    if (statusSel) statusSel.value = 'active';
    document.getElementById('serviceCustomerInfo').innerHTML = `
        <h3>${c.surname} ${c.name} ${c.fatherName || ''}</h3>
        <p>${c.address}</p>
    `;
    document.getElementById('serviceDate').value = isoToDisplay(new Date().toISOString().split('T')[0]);
    document.getElementById('serviceType').value = 'filter'; // Default
    
    renderHistory(c.id);
    
    // Reset tabs
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    document.querySelector('[data-tab="newService"]').classList.add('active');
    document.getElementById('tabNewService').classList.add('active');

    document.getElementById('modalService').style.display = 'block';
};

window.openEditService = (customerId, recordId) => {
    const c = customers.find(x => x.id === customerId);
    if (!c) return;
    const r = c.records.find(x => x.id === recordId);
    if (!r) return;
    document.getElementById('serviceCustomerId').value = c.id;
    document.getElementById('serviceRecordId').value = r.id;
    document.getElementById('serviceModalTitle').textContent = 'Xidməti redaktə et';
    const btnDel = document.getElementById('btnDeleteService');
    if (btnDel) {
        btnDel.style.display = 'inline-block';
        btnDel.onclick = () => {
            if (confirm('Seçilmiş xidməti silmək istəyirsiniz?')) {
                const ci = customers.findIndex(x => x.id === customerId);
                if (ci >= 0) {
                    customers[ci].records = customers[ci].records.filter(x => x.id !== recordId);
                    saveData();
                    updateNotifications();
                    calculateStats();
                    document.getElementById('serviceRecordId').value = '';
                    document.getElementById('serviceModalTitle').textContent = 'Xidmət Göstər';
                    const btnDel2 = document.getElementById('btnDeleteService');
                    if (btnDel2) {
                        btnDel2.style.display = 'none';
                        btnDel2.onclick = null;
                    }
                    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
                    document.querySelectorAll('.tab-content').forEach(cn => cn.classList.remove('active'));
                    document.querySelector('[data-tab="serviceHistory"]').classList.add('active');
                    document.getElementById('tabServiceHistory').classList.add('active');
                    renderHistory(customerId);
                }
            }
        };
    }
    document.getElementById('serviceCustomerInfo').innerHTML = `
        <h3>${c.surname} ${c.name} ${c.fatherName || ''}</h3>
        <p>${c.address}</p>
    `;
    document.getElementById('serviceType').value = r.type;
    document.getElementById('serviceDate').value = isoToDisplay(r.date);
    document.querySelector('input[name="payment"]').value = r.payment;
    document.querySelector('textarea[name="serviceNote"]').value = r.note || '';
    const statusSel = document.getElementById('recordStatus');
    if (statusSel) statusSel.value = (r.active !== false) ? 'active' : 'inactive';
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(cn => cn.classList.remove('active'));
    document.querySelector('[data-tab="newService"]').classList.add('active');
    document.getElementById('tabNewService').classList.add('active');
    document.getElementById('modalService').style.display = 'block';
};

window.openEditCustomer = (customerId) => {
    const c = customers.find(x => x.id === customerId);
    if (!c) return;
    const f = document.getElementById('formCustomer');
    document.getElementById('customerId').value = c.id;
    f.surname.value = c.surname || '';
    f.name.value = c.name || '';
    f.fatherName.value = c.fatherName || '';
    f.address.value = c.address || '';
    f.phone.value = c.phone || '';
    f.startDate.value = isoToDisplay(c.startDate) || '';
    f.notes.value = c.notes || '';
    f.status.value = c.status || 'active';
    document.querySelector('#modalCustomer h2').textContent = 'Müştəri redaktəsi';
    
    // Delete Button Logic
    const btnDelete = document.getElementById('btnDeleteCustomer');
    btnDelete.style.display = 'block';
    btnDelete.onclick = () => {
        if (confirm(`"${c.surname} ${c.name}" adlı müştərini silmək istədiyinizə əminsiniz? Bu əməliyyat geri qaytarıla bilməz!`)) {
            customers = customers.filter(cus => cus.id !== customerId);
            saveData();
            closeModal('modalCustomer');
            renderCustomerTable();
            updateNotifications();
            calculateStats();
        }
    };
    
    document.getElementById('modalCustomer').style.display = 'block';
};
// --- Actions ---
const handleAddCustomer = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const existingId = fd.get('customerId');
    const newCustomer = {
        id: existingId || generateId(),
        surname: fd.get('surname').trim(),
        name: fd.get('name').trim(),
        fatherName: fd.get('fatherName').trim(),
        address: fd.get('address').trim(),
        phone: fd.get('phone').trim(),
        startDate: displayToIso(fd.get('startDate')),
        status: fd.get('status') || 'active',
        notes: fd.get('notes').trim(),
        createdAt: Date.now(),
        records: []
    };

    if (existingId) {
        const idx = customers.findIndex(c => c.id === existingId);
        if (idx >= 0) {
            customers[idx].surname = newCustomer.surname;
            customers[idx].name = newCustomer.name;
            customers[idx].fatherName = newCustomer.fatherName;
            customers[idx].address = newCustomer.address;
            customers[idx].phone = newCustomer.phone;
            customers[idx].startDate = newCustomer.startDate;
            customers[idx].status = newCustomer.status;
            customers[idx].notes = newCustomer.notes;
        }
    } else {
        customers.push(newCustomer);
    }
    saveData();
    closeModal('modalCustomer');
    e.target.reset();
    document.getElementById('customerId').value = '';
    document.querySelector('#modalCustomer h2').textContent = 'Yeni Müştəri';
    renderCustomerTable();
};

const handleAddService = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const cid = fd.get('customerId');
    const rid = fd.get('recordId');
    const customer = customers.find(c => c.id === cid);
    
    if (!customer) return;

    const type = fd.get('serviceType');
    const date = displayToIso(fd.get('serviceDate'));
    const payment = fd.get('payment');
    const note = fd.get('serviceNote');
    const status = fd.get('recordStatus') || 'active';
    const isActive = status !== 'inactive';

    if (rid) {
        const idx = customer.records.findIndex(x => x.id === rid);
        if (idx >= 0) {
            customer.records[idx].type = type;
            customer.records[idx].date = date;
            customer.records[idx].payment = parseFloat(payment);
            customer.records[idx].note = note;
            customer.records[idx].active = isActive;
        }
    } else {
        const record = {
            id: generateId(),
            type,
            date,
            payment: parseFloat(payment),
            note,
            active: isActive
        };
        customer.records.push(record);
    }
    saveData();
    updateNotifications();
    calculateStats();
    if (rid) {
        document.getElementById('serviceRecordId').value = '';
        document.getElementById('serviceModalTitle').textContent = 'Xidmət Göstər';
        const btnDel = document.getElementById('btnDeleteService');
        if (btnDel) {
            btnDel.style.display = 'none';
            btnDel.onclick = null;
        }
        document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach(cn => cn.classList.remove('active'));
        document.querySelector('[data-tab="serviceHistory"]').classList.add('active');
        document.getElementById('tabServiceHistory').classList.add('active');
        renderHistory(cid);
    } else {
        // Yeni xidmət üçün əvvəlki davranış: modalı bağlaya bilərik
        closeModal('modalService');
        e.target.reset();
    }
    
    // İstifadəçiyə bildiriş (optional, amma yaxşı olar)
    // alert('Xidmət əlavə edildi'); 
};

// --- Printing & Sharing ---
window.printReceipt = async (customerId, recordId) => {
    const c = customers.find(x => x.id === customerId);
    const r = c?.records.find(x => x.id === recordId);
    if (!c || !r) return;

    const nextDate = getNextServiceDate(r.date, r.type);
    const receiptNo = r.id.slice(-6).toUpperCase();
    
    if (!RECEIPT_LOGO) {
        try { RECEIPT_LOGO = await preloadLogo(); } catch {}
    }
    const logoSrc = RECEIPT_LOGO || 'logo.png';
    const html = `
        <div class="receipt-brand" style="text-align: center;">
            <div style="font-size:1rem; font-weight: bold; color: #000;">SU FİLTRLƏRİ</div>
            <div style="font-size:0.9rem; font-weight: bold; color: #000;">📞 070 332 21 11</div>
        </div>
        
        <div class="receipt-info">
            <div class="receipt-row">
                <span class="receipt-label">Tarix:</span>
                <span>${formatDate(r.date)}</span>
            </div>
        </div>

        <div class="receipt-divider"></div>

        <div class="receipt-info">
            <div class="receipt-row">
                <span class="receipt-label">Xidmət:</span>
                <span>${getServiceLabelForRecord(c, r)}</span>
            </div>
            ${nextDate ? `
            <div class="receipt-row">
                <span class="receipt-label">Növbəti dəyişim:</span>
                <span>${formatDate(nextDate)}</span>
            </div>` : ''}
            ${r.note ? `
            <div style="margin-top:5px;font-size:0.8rem;font-style:italic">
                Qeyd: ${r.note}
            </div>` : ''}
        </div>

        <div class="receipt-divider"></div>

        <div class="receipt-info">
            <div class="receipt-row">
                <span class="receipt-label">Xidmət:</span>
                <span>${getServiceLabel(r.type)}</span>
            </div>
            ${nextDate ? `
            <div class="receipt-row">
                <span class="receipt-label">Növbəti dəyişim:</span>
                <span>${formatDate(nextDate)}</span>
            </div>` : ''}
            ${r.note ? `
            <div style="margin-top:5px;font-size:0.8rem;font-style:italic">
                Qeyd: ${r.note}
            </div>` : ''}
        </div>

        <div class="receipt-divider"></div>

        <div class="receipt-total">
            YEKUN: ${formatCurrency(r.payment)}
        </div>

        <div class="receipt-footer">
            <p>Bizi seçdiyiniz üçün təşəkkürlər!</p>
        </div>
    `;

    const previewArea = document.getElementById('receiptPreviewArea');
    previewArea.innerHTML = html;
    
    // Setup buttons
    const btnShare = document.getElementById('btnShareReceipt');
    const btnDownload = document.getElementById('btnDownloadReceipt');

    // Remove old listeners
    const newBtnShare = btnShare.cloneNode(true);
    const newBtnDownload = btnDownload.cloneNode(true);
    btnShare.parentNode.replaceChild(newBtnShare, btnShare);
    btnDownload.parentNode.replaceChild(newBtnDownload, btnDownload);

    // Add new listeners
    newBtnShare.onclick = () => handleShareReceipt(c, receiptNo);
    newBtnDownload.onclick = () => handleDownloadReceipt(receiptNo);

    document.getElementById('modalReceipt').style.display = 'block';
};

const handleDownloadReceipt = (receiptNo) => {
    const element = document.getElementById('receiptPreviewArea');
    html2canvas(element, { scale: 2, useCORS: true, allowTaint: true, backgroundColor: '#ffffff' }).then(canvas => {
        const link = document.createElement('a');
        link.download = `Tahir_Filter_Qebz_${receiptNo}.png`;
        link.href = canvas.toDataURL();
        link.click();
    });
};

const handleShareReceipt = async (customer, receiptNo) => {
    const element = document.getElementById('receiptPreviewArea');
    
    try {
        const canvas = await html2canvas(element, { scale: 2, useCORS: true, allowTaint: true, backgroundColor: '#ffffff' });
        
        canvas.toBlob(async (blob) => {
            const file = new File([blob], `qebz_${receiptNo}.png`, { type: 'image/png' });
            
            // Web Share API support
            if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
                try {
                    await navigator.share({
                        files: [file],
                        title: 'Tahir Su Filteri Qəbz',
                        text: `Hörmətli ${customer.surname} ${customer.name}, qəbziniz göndərilir.`
                    });
                } catch (err) {
                    console.error('Share failed:', err);
                }
            } else {
                // Fallback: Download and open WhatsApp
                handleDownloadReceipt(receiptNo);
                
                let cleanPhone = customer.phone.replace(/\D/g, '');
                if (cleanPhone.startsWith('0')) cleanPhone = cleanPhone.substring(1);
                const waLink = `https://wa.me/994${cleanPhone}?text=Hörmətli müştəri, qəbziniz yükləndi. Zəhmət olmasa yoxlayın.`;
                
                setTimeout(() => {
                    window.open(waLink, '_blank');
                }, 1000);
            }
        });
    } catch (err) {
        console.error('Canvas error:', err);
        alert('Xəta baş verdi. Zəhmət olmasa təkrar yoxlayın.');
    }
};

// --- Export ---
const exportData = (type) => {
    let content = '';
    let mimeType = '';
    let extension = '';

    // Xidmət yönümlü Excel cədvəli
    const tableHtml = `
        <table border="1" style="border-collapse:collapse;width:100%">
            <thead>
                <tr>
                    <th>Müştəri ID</th>
                    <th>Xidmət ID</th>
                    <th>Xidmət Tipi</th>
                    <th>Xidmət Növü</th>
                    <th>Xidmət Tarixi</th>
                    <th>Xidmət Tarixi (ISO)</th>
                    <th>Xidmət Statusu</th>
                    <th>Xidmət Active</th>
                    <th>Ödəniş</th>
                    <th>Xidmət Qeydi</th>
                    <th>Növbəti Servis Tarixi</th>
                    <th>Növbəti Servis Tarixi (ISO)</th>
                    <th>Avadanlıq Sayı</th>
                    <th>Müştəri Soyad</th>
                    <th>Müştəri Ad</th>
                    <th>Ata adı</th>
                    <th>Ünvan</th>
                    <th>Əlaqə</th>
                    <th>Müştəri Başlama Tarixi</th>
                    <th>Müştəri Başlama Tarixi (ISO)</th>
                    <th>Müştəri Statusu</th>
                    <th>Müştəri Qeydləri</th>
                </tr>
            </thead>
            <tbody>
                ${customers.map(c => 
                    (c.records || []).map(r => {
                        const label = getServiceLabelForRecord(c, r);
                        const next = getNextServiceDate(r.date, r.type);
                        const avads = c.records.filter(x => x.type === 'avadanliq' && (x.active !== false))
                            .sort((a, b) => new Date(a.date) - new Date(b.date));
                        const avCount = r.type === 'avadanliq' ? avads.findIndex(x => x.id === r.id) + 1 : '';
                        return `
                            <tr>
                                <td>${c.id}</td>
                                <td>${r.id}</td>
                                <td>${r.type}</td>
                                <td>${label}</td>
                                <td>${formatDate(r.date)}</td>
                                <td>${r.date}</td>
                                <td>${(r.active !== false) ? 'Aktiv' : 'Deaktiv'}</td>
                                <td>${(r.active !== false)}</td>
                                <td>${formatCurrency(r.payment || 0)}</td>
                                <td>${r.note || ''}</td>
                                <td>${next ? formatDate(next) : ''}</td>
                                <td>${next || ''}</td>
                                <td>${avCount || ''}</td>
                                <td>${c.surname || ''}</td>
                                <td>${c.name || ''}</td>
                                <td>${c.fatherName || ''}</td>
                                <td>${c.address || ''}</td>
                                <td>${c.phone || ''}</td>
                                <td>${formatDate(c.startDate)}</td>
                                <td>${c.startDate || ''}</td>
                                <td>${c.status === 'inactive' ? 'Deaktiv' : 'Aktiv'}</td>
                                <td>${c.notes || ''}</td>
                            </tr>
                        `;
                    }).join('')
                ).join('')}
            </tbody>
        </table>
    `;

    if (type === 'json') {
        const dataStr = JSON.stringify(customers, null, 2);
        const blob = new Blob([dataStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        
        const a = document.createElement('a');
        a.href = url;
        a.download = `TahirSuFilteri_Backup_${formatDate(new Date().toISOString()).replace(/\./g, '-')}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        return;
    }

    if (type === 'excel') {
        content = `
            <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
            <head><meta charset="UTF-8"></head><body>${tableHtml}</body></html>
        `;
        mimeType = 'application/vnd.ms-excel';
        extension = 'xls';
    }

    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Xidmetler.${extension}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
};

// --- Reports ---
const generateReport = () => {
    const start = document.getElementById('reportStart').value;
    const end = document.getElementById('reportEnd').value;
    const tbody = document.getElementById('reportTableBody');
    
    if (!start || !end) return;

    const startDate = new Date(start);
    const endDate = new Date(end);
    
    let rangeTotal = 0;
    const rows = [];

    customers.forEach(c => {
        c.records.forEach(r => {
            const d = new Date(r.date);
            if (d >= startDate && d <= endDate) {
                rangeTotal += r.payment || 0;
                rows.push({
                    date: r.date,
                    customer: `${c.surname} ${c.name}`,
                    type: r.type,
                    payment: r.payment
                });
            }
        });
    });

    // Render Table
    tbody.innerHTML = '';
    rows.sort((a, b) => new Date(b.date) - new Date(a.date)).forEach(row => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${formatDate(row.date)}</td>
            <td>${row.customer}</td>
            <td>${getServiceLabel(row.type)}</td>
            <td>${formatCurrency(row.payment)}</td>
        `;
        tbody.appendChild(tr);
    });

    document.getElementById('statRange').textContent = formatCurrency(rangeTotal);
};

const calculateStats = () => {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();
    
    let monthly = 0;
    let yearly = 0;

    customers.forEach(c => {
        c.records.forEach(r => {
            const d = new Date(r.date);
            if (d.getFullYear() === currentYear) {
                yearly += r.payment || 0;
                if (d.getMonth() === currentMonth) {
                    monthly += r.payment || 0;
                }
            }
        });
    });

    document.getElementById('statMonthly').textContent = formatCurrency(monthly);
    document.getElementById('statYearly').textContent = formatCurrency(yearly);
};

// --- Initialization ---
document.addEventListener('DOMContentLoaded', () => {
    preloadLogo().then((dataUrl) => { RECEIPT_LOGO = dataUrl; });
    initAuth();
    loadData();
    renderCustomerTable();
    updateNotifications();
    calculateStats();
    setupDateMasks();

    // Event Listeners
    document.getElementById('btnHome').onclick = () => {
        showView('viewHome');
    };
    document.getElementById('btnAddCustomer').onclick = () => {
        document.getElementById('modalCustomer').style.display = 'block';
    };

    document.querySelectorAll('.close-modal').forEach(b => {
        b.onclick = function() {
            const modal = this.closest('.modal');
            if (!modal) return;
            if (modal.id === 'modalService') {
                const cid = document.getElementById('serviceCustomerId')?.value;
                const rid = document.getElementById('serviceRecordId')?.value;
                if (cid && rid) {
                    document.getElementById('serviceRecordId').value = '';
                    document.getElementById('serviceModalTitle').textContent = 'Xidmət Göstər';
                    const btnDel = document.getElementById('btnDeleteService');
                    if (btnDel) {
                        btnDel.style.display = 'none';
                        btnDel.onclick = null;
                    }
                    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
                    document.querySelectorAll('.tab-content').forEach(cn => cn.classList.remove('active'));
                    document.querySelector('[data-tab="serviceHistory"]').classList.add('active');
                    document.getElementById('tabServiceHistory').classList.add('active');
                    renderHistory(cid);
                    return;
                }
            }
            modal.style.display = 'none';
        };
    });

    window.onclick = (e) => {
        if (e.target.classList.contains('modal')) {
            if (e.target.id === 'modalAuth') return;
            e.target.style.display = 'none';
        }
    };

    document.getElementById('formCustomer').onsubmit = handleAddCustomer;
    document.getElementById('formService').onsubmit = handleAddService;

    document.getElementById('searchInput').oninput = (e) => renderCustomerTable(e.target.value);
    
    // Bildiriş axtarışı
    const notifSearch = document.getElementById('searchNotification');
    if (notifSearch) {
        notifSearch.onchange = renderNotifications;
    }

    document.getElementById('btnNotifications').onclick = () => showView('viewNotifications');
    document.getElementById('btnBackFromNotif').onclick = () => showView('viewHome');
    
    document.getElementById('btnReports').onclick = () => {
        showView('viewReports');
        calculateStats();
    };
    document.getElementById('btnBackFromReport').onclick = () => showView('viewHome');

    document.getElementById('btnGenerateReport').onclick = generateReport;

    // Tabs
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.onclick = (e) => {
            const target = e.target.dataset.tab;
            e.target.closest('.modal-tabs').querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            e.target.classList.add('active');
            
            const modal = e.target.closest('.modal-content');
            modal.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
            modal.querySelector(`#tab${target.charAt(0).toUpperCase() + target.slice(1)}`).classList.add('active');
        };
    });

    // Export Dropdown
    document.querySelectorAll('#exportDropdown a:not(#btnImport)').forEach(link => {
        link.onclick = (e) => {
            e.preventDefault();
            exportData(e.target.dataset.type);
        };
    });
    const btnChange = document.getElementById('btnChangePassword');
    if (btnChange) {
        btnChange.onclick = (e) => { e.preventDefault(); openAuthChange(); };
    }
    const btnInstall = document.getElementById('btnInstallApp');
    if (btnInstall) {
        btnInstall.onclick = async (e) => {
            e.preventDefault();
            if (!deferredPrompt) return;
            deferredPrompt.prompt();
            const { outcome } = await deferredPrompt.userChoice;
            deferredPrompt = null;
            btnInstall.style.display = 'none';
        };
    }

    // Import/Restore Logic
    const btnImport = document.getElementById('btnImport');
    const importFile = document.getElementById('importFile');

    if (btnImport && importFile) {
        btnImport.onclick = (e) => {
            e.preventDefault();
            if (confirm('DİQQƏT! Məlumatları bərpa etdikdə mövcud olan bütün məlumatlar silinəcək və yüklədiyiniz faylla əvəz olunacaq. Davam etmək istəyirsiniz?')) {
                importFile.click();
            }
        };

        importFile.onchange = (e) => {
            const file = e.target.files[0];
            if (!file) return;

            const reader = new FileReader();
            reader.onload = (event) => {
                try {
                    const name = file.name.toLowerCase();
                    const text = event.target.result;
                    if (name.endsWith('.json')) {
                        const importedData = JSON.parse(text);
                        if (!Array.isArray(importedData)) throw new Error('Yanlış JSON formatı');
                        customers = importedData;
                    } else if (name.endsWith('.xls') || name.endsWith('.html')) {
                        const parser = new DOMParser();
                        const doc = parser.parseFromString(text, 'text/html');
                        const table = doc.querySelector('table');
                        if (!table) throw new Error('Cədvəl tapılmadı');
                        const headers = Array.from(table.querySelectorAll('thead tr th')).map(h => h.textContent.trim());
                        const idx = (label) => headers.indexOf(label);
                        const rows = Array.from(table.querySelectorAll('tbody tr'));
                        const byId = new Map();
                        rows.forEach(tr => {
                            const tds = Array.from(tr.querySelectorAll('td')).map(td => td.textContent.trim());
                            const custId = tds[idx('Müştəri ID')] || '';
                            const cSurname = tds[idx('Müştəri Soyad')] || '';
                            const cName = tds[idx('Müştəri Ad')] || '';
                            const cFather = tds[idx('Ata adı')] || '';
                            const cAddr = tds[idx('Ünvan')] || '';
                            const cPhone = tds[idx('Əlaqə')] || '';
                            const cStartIso = tds[idx('Müştəri Başlama Tarixi (ISO)')] || '';
                            const cStatus = tds[idx('Müştəri Statusu')] === 'Deaktiv' ? 'inactive' : 'active';
                            const cNotes = tds[idx('Müştəri Qeydləri')] || '';
                            const key = custId || `${cSurname}|${cName}|${cPhone}`;
                            if (!byId.has(key)) {
                                byId.set(key, {
                                    id: custId || generateId(),
                                    surname: cSurname,
                                    name: cName,
                                    fatherName: cFather,
                                    address: cAddr,
                                    phone: cPhone,
                                    startDate: cStartIso || '',
                                    status: cStatus,
                                    notes: cNotes,
                                    records: []
                                });
                            }
                            const rec = {
                                id: tds[idx('Xidmət ID')] || generateId(),
                                type: tds[idx('Xidmət Tipi')] || 'diger',
                                date: tds[idx('Xidmət Tarixi (ISO)')] || '',
                                active: (tds[idx('Xidmət Active')] || 'true') === 'true',
                                payment: Number((tds[idx('Ödəniş')] || '0').replace(/[^\d.,-]/g, '').replace(',', '.')) || 0,
                                note: tds[idx('Xidmət Qeydi')] || ''
                            };
                            byId.get(key).records.push(rec);
                        });
                        customers = Array.from(byId.values());
                    } else if (name.endsWith('.csv')) {
                        const lines = text.split(/\r?\n/).filter(l => l.trim().length);
                        const headers = lines[0].split(',').map(h => h.trim());
                        const idx = (label) => headers.indexOf(label);
                        const byId = new Map();
                        for (let i = 1; i < lines.length; i++) {
                            const cols = lines[i].split(',').map(c => c.trim().replace(/^"|"$/g, ''));
                            const custId = cols[idx('Müştəri ID')] || '';
                            const key = custId || `${cols[idx('Müştəri Soyad')]}|${cols[idx('Müştəri Ad')]}|${cols[idx('Əlaqə')]}`;
                            if (!byId.has(key)) {
                                byId.set(key, {
                                    id: custId || generateId(),
                                    surname: cols[idx('Müştəri Soyad')] || '',
                                    name: cols[idx('Müştəri Ad')] || '',
                                    fatherName: cols[idx('Ata adı')] || '',
                                    address: cols[idx('Ünvan')] || '',
                                    phone: cols[idx('Əlaqə')] || '',
                                    startDate: cols[idx('Müştəri Başlama Tarixi (ISO)')] || '',
                                    status: (cols[idx('Müştəri Statusu')] || '') === 'Deaktiv' ? 'inactive' : 'active',
                                    notes: cols[idx('Müştəri Qeydləri')] || '',
                                    records: []
                                });
                            }
                            byId.get(key).records.push({
                                id: cols[idx('Xidmət ID')] || generateId(),
                                type: cols[idx('Xidmət Tipi')] || 'diger',
                                date: cols[idx('Xidmət Tarixi (ISO)')] || '',
                                active: (cols[idx('Xidmət Active')] || 'true') === 'true',
                                payment: Number((cols[idx('Ödəniş')] || '0').replace(/[^\d.,-]/g, '').replace(',', '.')) || 0,
                                note: cols[idx('Xidmət Qeydi')] || ''
                            });
                        }
                        customers = Array.from(byId.values());
                    } else {
                        throw new Error('Dəstəklənməyən fayl tipi');
                    }
                    saveData();
                    loadData();
                    renderCustomerTable();
                    calculateStats();
                    updateNotifications();
                    alert('Məlumatlar uğurla bərpa olundu!');
                } catch (err) {
                    console.error('Import error:', err);
                    alert('Fayl oxunarkən xəta baş verdi!');
                }
                e.target.value = ''; // Reset input
            };
            reader.readAsText(file);
        };
    }

    // Theme Management
    const toggleBtn = document.getElementById('btnThemeToggle');
    const savedTheme = localStorage.getItem('theme');
    
    if (savedTheme === 'dark') {
        document.body.classList.add('dark-mode');
        toggleBtn.textContent = '☀️';
    }

    toggleBtn.onclick = () => {
        document.body.classList.toggle('dark-mode');
        const isDark = document.body.classList.contains('dark-mode');
        localStorage.setItem('theme', isDark ? 'dark' : 'light');
        toggleBtn.textContent = isDark ? '☀️' : '🌙';
    };
});
