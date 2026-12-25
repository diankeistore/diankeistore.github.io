/* ===================== Helpers ===================== */
const rp = n => (n < 0 ? '-Rp ' : 'Rp ') + Math.abs(Math.round(Number(n) || 0)).toLocaleString('id-ID');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n, l = 2) => String(n).padStart(l, '0');
const fmtD = d => { const x = new Date(); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
const today = () => fmtD();
const nowT = () => { const x = new Date(); return `${pad(x.getHours())}:${pad(x.getMinutes())}`; };
const idDate = s => { if (!s) return '-'; const [y, m, d] = s.split('-'); return `${d}/${m}/${y}`; };
const daysTo = s => Math.round((new Date(s + 'T00:00') - new Date(today() + 'T00:00')) / 864e5);
const addMonth = s => {
  const [y, m, d] = s.split('-').map(Number);
  const dim = new Date(y, m + 1, 0).getDate();
  const n = new Date(y, m, Math.min(d, dim));
  return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`;
};
const ACC = { kecil: 'Kas Kecil', besar: 'Kas Besar' };
const EXPENSE_CATS = ['Biaya Operasional', 'Gaji', 'Sewa', 'Listrik/Air/Internet', 'Transport', 'Tagihan', 'Lainnya'];
const sisa = d => d.total - d.paid;
const prod = id => DB.data.products.find(p => p.id === id);
const val = id => $('#' + id).val();
const numv = id => Number($('#' + id).val()) || 0;

function toast(msg, type = 'success') {
  const el = $(`<div class="toast align-items-center text-bg-${type} border-0" role="alert"><div class="d-flex"><div class="toast-body">${esc(msg)}</div><button class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button></div></div>`);
  $('#toasts').append(el);
  const t = new bootstrap.Toast(el[0], { delay: 3000 }); t.show();
  el.on('hidden.bs.toast', () => el.remove());
}
let M;
function modal(title, body, { ok = 'Simpan', size = '', onOk } = {}) {
  M = M || new bootstrap.Modal('#modal');
  $('#mTitle').text(title); $('#mBody').html(body);
  $('#mDlg').attr('class', 'modal-dialog modal-dialog-scrollable ' + size);
  $('#mOk').text(ok).toggle(!!onOk).off('click').on('click', async () => {
    const r = await onOk(); if (r !== false) M.hide();
  });
  M.show();
}
const closeModal = () => M && M.hide();
function confirmBox(msg, fn, okText = 'Ya, lanjut') {
  modal('Konfirmasi', `<p class="mb-0">${msg}</p>`, { ok: okText, onOk: async () => { await fn(); } });
}
function accSelect(id, def = 'kecil') {
  return `<select id="${id}" class="form-select"><option value="kecil" ${def === 'kecil' ? 'selected' : ''}>Kas Kecil</option><option value="besar" ${def === 'besar' ? 'selected' : ''}>Kas Besar</option></select>`;
}
function field(label, inner, cls = 'col-12') { return `<div class="${cls}"><label class="form-label small mb-1">${label}</label>${inner}</div>`; }
function input(id, v = '', type = 'text', extra = '') { return `<input id="${id}" type="${type}" class="form-control" value="${esc(v)}" ${extra}>`; }
function download(name, text, mime = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: mime }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
}
function csv(rows) { return rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n'); }

function addCash({ date = today(), account, type, amount, category, note = '', ref = '' }) {
  const e = { id: DB.uid(), date, time: nowT(), account, type, amount: Math.round(amount), category, note, ref };
  DB.data.cash.push(e); return e;
}
const outstanding = t => DB.data.debts.filter(d => d.type === t).reduce((a, d) => a + sisa(d), 0);

/* ===================== Auth ===================== */
let fails = 0, lockUntil = 0, idleT, lastTouch = 0;
const IDLE_MS = 10 * 60 * 1000;

async function boot() {
  if (!window.crypto || !crypto.subtle) {
    $('#loginErr').text('Browser tidak mendukung enkripsi (butuh HTTPS).'); $('#loginBtn').prop('disabled', true); return;
  }
  if (!DB.exists()) await DB.pullInitial();              // perangkat baru: ambil data dari repo bila ada
  if (!DB.exists()) await DB.create(DB.DEFAULT_PASS);   // pertama kali: buat brankas dengan passcode awal
  if (await DB.resume(IDLE_MS)) enterApp();             // refresh halaman tidak minta login lagi
}
$('#loginForm').on('submit', async e => {
  e.preventDefault();
  const wait = Math.ceil((lockUntil - Date.now()) / 1000);
  if (wait > 0) return $('#loginErr').text(`Terlalu banyak percobaan. Tunggu ${wait} detik.`);
  $('#loginBtn').prop('disabled', true);
  const ok = await DB.unlock(val('pass'));
  $('#loginBtn').prop('disabled', false);
  if (!ok) {
    fails++; lockUntil = Date.now() + Math.min(30, 2 ** fails) * 1000;
    $('#loginErr').text('Passcode salah.'); $('#pass').val('').focus(); return;
  }
  fails = 0; $('#loginErr').text(''); $('#pass').val('');
  await DB.remember();
  enterApp();
});
function enterApp() {
  $('#login').addClass('d-none'); $('#app').removeClass('d-none');
  buildNav(); route(); resetIdle();
}
function lock() {
  DB.lock(); DB.forget(); App.cart = [];
  $('#app').addClass('d-none'); $('#login').removeClass('d-none'); $('#view').empty();
  clearTimeout(idleT); $('#pass').focus();
}
function resetIdle() {
  clearTimeout(idleT); if (!DB.key) return;
  idleT = setTimeout(lock, IDLE_MS);
  if (Date.now() - lastTouch > 30000) { lastTouch = Date.now(); DB.touch(); }
}
$(document).on('mousemove keydown click touchstart', () => { if (DB.key) resetIdle(); });

/* ===================== Router ===================== */
const App = { cart: [], page: 'dashboard' };
const NAV = [
  ['dashboard', 'Dashboard', 'fa-gauge'], ['kasir', 'Kasir (POS)', 'fa-cash-register'],
  ['penjualan', 'Riwayat Penjualan', 'fa-receipt'], ['pembelian', 'Pembelian', 'fa-truck'],
  ['produk', 'Produk & Stok', 'fa-boxes-stacked'], ['kas', 'Kas Kecil & Besar', 'fa-wallet'],
  ['hutang', 'Hutang & Piutang', 'fa-handshake'], ['tagihan', 'Tagihan', 'fa-file-invoice-dollar'],
  ['laporan', 'Laporan', 'fa-chart-line'], ['setelan', 'Pengaturan', 'fa-gear']
];
function buildNav() {
  $('#nav').html(NAV.map(([k, l, i]) => `<a href="#${k}" class="nav-link" data-p="${k}"><i class="fa-solid ${i}"></i>${l}</a>`).join(''));
}
function route() {
  if (!DB.key) return;
  let p = location.hash.slice(1); if (!Views[p]) p = 'dashboard';
  App.page = p;
  $('#nav .nav-link').removeClass('active').filter(`[data-p=${p}]`).addClass('active');
  $('#brandName').text(DB.data.settings.store || 'Diankei Store');
  Views[p]();
  topKas();
}
function topKas() { $('#topKas').text(rp(DB.bal('kecil') + DB.bal('besar'))); }
$(window).on('hashchange', route);
$(document).on('click', '#nav .nav-link', () => { const o = bootstrap.Offcanvas.getInstance('#side'); if (o) o.hide(); });
const persist = async () => { await DB.save(); topKas(); GH.touch(); };

/* ===================== Views ===================== */
const Views = {};

/* ---------- Dashboard ---------- */
Views.dashboard = function () {
  const d = DB.data, t = today();
  const kecil = DB.bal('kecil'), besar = DB.bal('besar');
  const days = [...Array(7)].map((_, i) => { const x = new Date(); x.setDate(x.getDate() - (6 - i)); return fmtD(x); });
  const sums = days.map(x => d.sales.filter(s => s.date === x).reduce((a, s) => a + s.total, 0));
  const mx = Math.max(...sums, 1);
  const soon = d.bills.filter(b => b.status !== 'lunas' && daysTo(b.due) <= 7).sort((a, b) => a.due.localeCompare(b.due));
  const low = d.products.filter(p => p.stok <= (p.stokMin || 0));
  const last = [...d.cash].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)).slice(0, 8);
  const todaySales = d.sales.filter(s => s.date === t);
  const stat = (cls, label, v, icon) => `<div class="col-6 col-xl-3"><div class="card stat ${cls} h-100"><div class="card-body"><div class="small text-muted"><i class="fa-solid ${icon} me-1"></i>${label}</div><div class="v">${v}</div></div></div></div>`;
  $('#view').html(`
  <h4 class="mb-3">Dashboard</h4>
  <div class="row g-3 mb-3">
    ${stat('green', 'Kas Kecil', rp(kecil), 'fa-coins')}
    ${stat('blue', 'Kas Besar', rp(besar), 'fa-vault')}
    ${stat('', `Penjualan Hari Ini (${todaySales.length} trx)`, rp(todaySales.reduce((a, s) => a + s.total, 0)), 'fa-cart-shopping')}
    ${stat('', 'Total Kas', rp(kecil + besar), 'fa-wallet')}
    ${stat('amber', 'Piutang (belum dibayar pelanggan)', rp(outstanding('piutang')), 'fa-arrow-down-long')}
    ${stat('red', 'Hutang (belum dibayar ke supplier)', rp(outstanding('hutang')), 'fa-arrow-up-long')}
    ${stat('red', 'Tagihan Belum Lunas', rp(d.bills.filter(b => b.status !== 'lunas').reduce((a, b) => a + b.amount, 0)), 'fa-file-invoice-dollar')}
    ${stat('amber', 'Stok Menipis', low.length + ' produk', 'fa-triangle-exclamation')}
  </div>
  <div class="row g-3">
    <div class="col-lg-6"><div class="card h-100"><div class="card-body">
      <h6>Penjualan 7 Hari Terakhir</h6>
      <div class="bars mt-3">${days.map((x, i) => `<div class="b"><div style="height:${Math.round(sums[i] / mx * 100)}px" title="${rp(sums[i])}"></div>${x.slice(8)}/${x.slice(5, 7)}</div>`).join('')}</div>
    </div></div></div>
    <div class="col-lg-6"><div class="card h-100"><div class="card-body">
      <h6>Tagihan Jatuh Tempo ≤ 7 Hari</h6>
      ${soon.length ? soon.map(b => { const n = daysTo(b.due); return `<div class="d-flex justify-content-between border-bottom py-1"><span>${esc(b.name)} <small class="text-muted">${idDate(b.due)}</small></span><span><b>${rp(b.amount)}</b> <span class="badge ${n < 0 ? 'text-bg-danger' : 'text-bg-warning'}">${n < 0 ? 'Telat ' + (-n) + ' hr' : n + ' hr lagi'}</span></span></div>`; }).join('') : '<p class="text-muted mb-0">Tidak ada.</p>'}
      <h6 class="mt-3">Stok Menipis</h6>
      ${low.length ? low.slice(0, 6).map(p => `<span class="badge text-bg-warning me-1">${esc(p.nama)}: ${p.stok}</span>`).join('') : '<p class="text-muted mb-0">Aman.</p>'}
    </div></div></div>
    <div class="col-12"><div class="card"><div class="card-body">
      <h6>Mutasi Kas Terakhir</h6>${cashTable(last, false)}
    </div></div></div>
  </div>`);
};

/* ---------- Produk ---------- */
Views.produk = function () {
  $('#view').html(`
  <div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2"><h4 class="mb-0">Produk &amp; Stok</h4>
    <div class="d-flex gap-2"><input id="q" class="form-control" placeholder="Cari..."><button class="btn btn-primary text-nowrap" data-act="prodForm"><i class="fa-solid fa-plus me-1"></i>Produk</button></div></div>
  <div class="card"><div class="table-responsive"><table class="table table-hover mb-0"><thead class="table-light"><tr><th>SKU</th><th>Nama</th><th>Kategori</th><th class="num">H. Beli</th><th class="num">H. Jual</th><th class="num">Stok</th><th></th></tr></thead><tbody id="tb"></tbody></table></div></div>`);
  const draw = () => {
    const q = val('q').toLowerCase();
    const l = DB.data.products.filter(p => (p.nama + p.sku + (p.kategori || '')).toLowerCase().includes(q));
    $('#tb').html(l.map(p => `<tr><td>${esc(p.sku)}</td><td>${esc(p.nama)}</td><td>${esc(p.kategori)}</td><td class="num">${rp(p.hargaBeli)}</td><td class="num">${rp(p.hargaJual)}</td>
      <td class="num ${p.stok <= (p.stokMin || 0) ? 'text-danger fw-bold' : ''}">${p.stok} ${esc(p.satuan)}</td>
      <td class="num"><button class="btn btn-sm btn-outline-primary" data-act="prodForm" data-id="${p.id}"><i class="fa-solid fa-pen"></i></button> <button class="btn btn-sm btn-outline-danger" data-act="prodDel" data-id="${p.id}"><i class="fa-solid fa-trash"></i></button></td></tr>`).join('')
      || '<tr><td colspan="7" class="text-center text-muted py-4">Belum ada produk.</td></tr>');
  };
  $('#q').on('input', draw); draw();
};
const Act = {};
Act.prodForm = function (id) {
  const p = id ? prod(id) : { sku: '', nama: '', kategori: '', satuan: 'pcs', hargaBeli: 0, hargaJual: 0, stok: 0, stokMin: 0 };
  modal(id ? 'Edit Produk' : 'Produk Baru', `<div class="row g-2">
    ${field('SKU / Barcode', input('f_sku', p.sku), 'col-6')}${field('Kategori', input('f_kat', p.kategori), 'col-6')}
    ${field('Nama Produk', input('f_nama', p.nama))}
    ${field('Harga Beli (modal)', input('f_hb', p.hargaBeli, 'number', 'min=0'), 'col-6')}${field('Harga Jual', input('f_hj', p.hargaJual, 'number', 'min=0'), 'col-6')}
    ${field('Stok', input('f_stok', p.stok, 'number'), 'col-4')}${field('Satuan', input('f_sat', p.satuan), 'col-4')}${field('Stok Minimum', input('f_min', p.stokMin, 'number'), 'col-4')}
  </div>`, {
    onOk: async () => {
      if (!val('f_nama').trim()) { toast('Nama wajib diisi', 'danger'); return false; }
      const o = { sku: val('f_sku').trim(), nama: val('f_nama').trim(), kategori: val('f_kat').trim(), satuan: val('f_sat').trim() || 'pcs', hargaBeli: numv('f_hb'), hargaJual: numv('f_hj'), stok: numv('f_stok'), stokMin: numv('f_min') };
      if (id) Object.assign(p, o); else DB.data.products.push({ id: DB.uid(), ...o });
      await persist(); Views.produk(); toast('Produk tersimpan');
    }
  });
};
Act.prodDel = id => confirmBox('Hapus produk ini? Riwayat penjualan tetap tersimpan.', async () => {
  DB.data.products = DB.data.products.filter(p => p.id !== id); await persist(); Views.produk();
});

/* ---------- Kasir ---------- */
Views.kasir = function () {
  $('#view').html(`
  <div class="row g-3">
    <div class="col-lg-7"><div class="card"><div class="card-body">
      <input id="pq" class="form-control form-control-lg mb-3" placeholder="Cari produk / ketik SKU lalu Enter...">
      <div id="pgrid" class="row g-2"></div>
    </div></div></div>
    <div class="col-lg-5"><div class="card"><div class="card-body">
      <h5><i class="fa-solid fa-basket-shopping me-2"></i>Keranjang</h5>
      <div id="crows" class="cart-rows"></div><hr class="my-2">
      <div class="row g-2">
        ${field('Diskon (Rp)', input('disc', 0, 'number', 'min=0'), 'col-6')}
        ${field('Metode Bayar', `<select id="method" class="form-select"><option value="tunai">Tunai → Kas Kecil</option><option value="transfer">Transfer/QRIS → Kas Besar</option><option value="kredit">Kredit (Piutang)</option></select>`, 'col-6')}
        <div id="extra" class="col-12"></div>
      </div>
      <div class="d-flex justify-content-between mt-2 small"><span>Subtotal</span><span id="tSub"></span></div>
      <div class="d-flex justify-content-between fs-4 fw-bold"><span>TOTAL</span><span id="tTot"></span></div>
      <div id="tKem" class="d-flex justify-content-between text-success"></div>
      <button class="btn btn-success btn-lg w-100 mt-2" data-act="checkout"><i class="fa-solid fa-check me-2"></i>Bayar</button>
      <button class="btn btn-link text-danger w-100" data-act="cartClear">Kosongkan</button>
    </div></div></div>
  </div>`);
  const filt = () => { const q = val('pq').toLowerCase(); return DB.data.products.filter(p => (p.nama + ' ' + p.sku).toLowerCase().includes(q)); };
  window.drawGrid = () => {
    const l = filt().slice(0, 60);
    $('#pgrid').html(l.map(p => `<div class="col-6 col-md-4"><div class="card prod-card h-100 ${p.stok <= 0 ? 'out' : ''}" data-act="addCart" data-id="${p.id}"><div class="card-body p-2"><div class="fw-semibold small">${esc(p.nama)}</div><div class="text-success fw-bold">${rp(p.hargaJual)}</div><div class="small text-muted">Stok ${p.stok} ${esc(p.satuan)}</div></div></div></div>`).join('')
      || '<div class="text-muted text-center py-4">Produk tidak ditemukan. Tambahkan di menu Produk &amp; Stok.</div>');
  };
  $('#pq').on('input', drawGrid).on('keydown', e => {
    if (e.key !== 'Enter') return;
    const q = val('pq').trim().toLowerCase(), l = filt();
    const p = DB.data.products.find(x => x.sku && x.sku.toLowerCase() === q) || (l.length === 1 ? l[0] : null);
    if (p) { Act.addCart(p.id); $('#pq').val(''); drawGrid(); }
  });
  $('#method').on('change', drawExtra);
  $('#view').off('input.k').on('input.k', '#disc,#recv,#dp', calc);
  drawGrid(); drawCart(); drawExtra(); $('#pq').focus();
};
function drawExtra() {
  const m = val('method');
  $('#extra').html(m === 'tunai' ? `<div class="row g-2">${field('Uang Diterima', input('recv', '', 'number', 'min=0'))}</div>`
    : m === 'kredit' ? `<div class="row g-2">${field('Pelanggan *', input('cust', ''), 'col-12')}${field('DP / Bayar Sekarang (→ Kas Kecil)', input('dp', 0, 'number', 'min=0'), 'col-6')}${field('Jatuh Tempo', input('due', addDays(14), 'date'), 'col-6')}</div>`
      : `<div class="row g-2">${field('Nama Pelanggan (opsional)', input('cust', ''))}</div>`);
  calc();
}
function addDays(n) { const x = new Date(); x.setDate(x.getDate() + n); return fmtD(x); }
function cartTotals() {
  const sub = App.cart.reduce((a, c) => a + c.qty * (prod(c.pid)?.hargaJual || 0), 0);
  const disc = Math.min(numv('disc'), sub);
  return { sub, disc, total: sub - disc };
}
function drawCart() {
  $('#crows').html(App.cart.map(c => {
    const p = prod(c.pid); if (!p) return '';
    return `<div class="d-flex align-items-center justify-content-between border-bottom py-1"><div class="me-2" style="min-width:0"><div class="small fw-semibold text-truncate">${esc(p.nama)}</div><div class="small text-muted">${rp(p.hargaJual)}</div></div>
      <div class="d-flex align-items-center gap-1 text-nowrap"><button class="btn btn-sm btn-outline-secondary" data-act="qty" data-id="${p.id}" data-d="-1">−</button><b class="px-1">${c.qty}</b><button class="btn btn-sm btn-outline-secondary" data-act="qty" data-id="${p.id}" data-d="1">+</button>
      <span class="ms-2 fw-semibold" style="min-width:80px;text-align:right">${rp(c.qty * p.hargaJual)}</span></div></div>`;
  }).join('') || '<p class="text-muted text-center py-3 mb-0">Keranjang kosong</p>');
  calc();
}
function calc() {
  const t = cartTotals();
  $('#tSub').text(rp(t.sub)); $('#tTot').text(rp(t.total));
  if (val('method') === 'tunai') { const r = numv('recv'); $('#tKem').html(r ? `<span>Kembalian</span><span>${rp(Math.max(0, r - t.total))}</span>` : ''); } else $('#tKem').empty();
}
Act.addCart = id => {
  const p = prod(id), c = App.cart.find(x => x.pid === id);
  if ((c ? c.qty : 0) + 1 > p.stok) return toast('Stok tidak cukup', 'warning');
  if (c) c.qty++; else App.cart.push({ pid: id, qty: 1 });
  drawCart();
};
Act.qty = (id, el) => {
  const c = App.cart.find(x => x.pid === id), d = Number($(el).data('d'));
  if (d > 0 && c.qty + 1 > prod(id).stok) return toast('Stok tidak cukup', 'warning');
  c.qty += d; if (c.qty <= 0) App.cart = App.cart.filter(x => x !== c);
  drawCart();
};
Act.cartClear = () => { App.cart = []; drawCart(); };
Act.checkout = async function () {
  if (!App.cart.length) return toast('Keranjang kosong', 'warning');
  const t = cartTotals(), m = val('method'), cust = (val('cust') || '').trim();
  let paid = t.total, acc = m === 'transfer' ? 'besar' : 'kecil', due = '';
  if (m === 'tunai' && val('recv') !== '' && numv('recv') < t.total) return toast('Uang diterima kurang', 'danger');
  if (m === 'kredit') {
    if (!cust) return toast('Nama pelanggan wajib untuk kredit', 'danger');
    paid = Math.min(numv('dp'), t.total); due = val('due');
    if (!due) return toast('Isi jatuh tempo', 'danger');
  }
  for (const c of App.cart) if (c.qty > prod(c.pid).stok) return toast('Stok ' + prod(c.pid).nama + ' tidak cukup', 'danger');
  const date = today();
  const items = App.cart.map(c => { const p = prod(c.pid); p.stok -= c.qty; return { pid: p.id, name: p.nama, qty: c.qty, price: p.hargaJual, cost: p.hargaBeli }; });
  const sale = { id: DB.uid(), no: `INV-${date.replace(/-/g, '').slice(2)}-${pad(DB.next('INV' + date), 3)}`, date, time: nowT(), items, subtotal: t.sub, discount: t.disc, total: t.total, method: m, customer: cust, paid, debtId: '' };
  if (paid > 0) addCash({ account: acc, type: 'in', amount: paid, category: 'Penjualan', note: sale.no, ref: sale.id });
  if (paid < t.total) {
    const debt = { id: DB.uid(), type: 'piutang', party: cust, total: t.total, paid, due, date, note: 'Penjualan ' + sale.no, ref: sale.id, payments: paid ? [{ date, amount: paid, account: acc }] : [] };
    DB.data.debts.push(debt); sale.debtId = debt.id;
  }
  DB.data.sales.push(sale);
  const recv = numv('recv');
  App.cart = [];
  await persist();
  Views.kasir(); toast('Transaksi ' + sale.no + ' berhasil');
  showReceipt(sale, m === 'tunai' && recv ? recv : 0);
};

function receiptHtml(s, recv = 0) {
  const st = DB.data.settings, L = (a, b) => `<div class="d-flex justify-content-between"><span>${a}</span><span>${b}</span></div>`;
  return `<div class="receipt"><div class="text-center"><b>${esc(st.store)}</b><br>${esc(st.address)}</div><hr>
    ${L(esc(s.no), idDate(s.date) + ' ' + s.time)}${s.customer ? L('Pelanggan', esc(s.customer)) : ''}<hr>
    ${s.items.map(i => `<div>${esc(i.name)}</div>${L(`${i.qty} x ${i.price.toLocaleString('id-ID')}`, (i.qty * i.price).toLocaleString('id-ID'))}`).join('')}<hr>
    ${L('Subtotal', s.subtotal.toLocaleString('id-ID'))}${s.discount ? L('Diskon', '-' + s.discount.toLocaleString('id-ID')) : ''}
    ${L('<b>TOTAL</b>', '<b>' + s.total.toLocaleString('id-ID') + '</b>')}
    ${L('Metode', { tunai: 'Tunai', transfer: 'Transfer/QRIS', kredit: 'Kredit' }[s.method])}
    ${L('Dibayar', s.paid.toLocaleString('id-ID'))}${s.paid < s.total ? L('Sisa Piutang', (s.total - s.paid).toLocaleString('id-ID')) : ''}
    ${recv ? L('Tunai', recv.toLocaleString('id-ID')) + L('Kembali', Math.max(0, recv - s.total).toLocaleString('id-ID')) : ''}
    <hr><div class="text-center">${esc(st.footer)}</div></div>`;
}
function showReceipt(s, recv = 0) {
  modal('Struk ' + s.no, receiptHtml(s, recv), { ok: 'Cetak', onOk: () => { printHtml(receiptHtml(s, recv)); return false; } });
}
function printHtml(html) {
  const w = window.open('', '_blank', 'width=400,height=600'); if (!w) return toast('Popup diblokir browser', 'warning');
  w.document.write(`<html><head><title>Cetak</title><style>body{font-family:'Courier New',monospace;font-size:12px;max-width:300px;margin:auto}.d-flex{display:flex;justify-content:space-between}.text-center{text-align:center}hr{border:0;border-top:1px dashed #000}table{width:100%;border-collapse:collapse}td,th{padding:3px;border-bottom:1px solid #ccc;text-align:left}</style></head><body>${html}</body></html>`);
  w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
}

/* ---------- Riwayat Penjualan ---------- */
Views.penjualan = function () {
  $('#view').html(`<div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2"><h4 class="mb-0">Riwayat Penjualan</h4>
    <div class="d-flex gap-2"><input type="date" id="d1" class="form-control" value="${today().slice(0, 8)}01"><input type="date" id="d2" class="form-control" value="${today()}"></div></div>
    <div class="card"><div class="table-responsive"><table class="table table-hover mb-0"><thead class="table-light"><tr><th>No</th><th>Tanggal</th><th>Pelanggan</th><th>Metode</th><th class="num">Total</th><th class="num">Dibayar</th><th></th></tr></thead><tbody id="tb"></tbody></table></div></div>`);
  const draw = () => {
    const l = DB.data.sales.filter(s => s.date >= val('d1') && s.date <= val('d2')).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
    $('#tb').html(l.map(s => `<tr><td>${s.no}</td><td>${idDate(s.date)} ${s.time}</td><td>${esc(s.customer) || '-'}</td><td>${s.method}</td><td class="num">${rp(s.total)}</td><td class="num">${rp(s.paid)}</td>
      <td class="num"><button class="btn btn-sm btn-outline-primary" data-act="saleView" data-id="${s.id}"><i class="fa-solid fa-eye"></i></button> <button class="btn btn-sm btn-outline-danger" data-act="saleVoid" data-id="${s.id}" title="Batalkan"><i class="fa-solid fa-ban"></i></button></td></tr>`).join('') || '<tr><td colspan="7" class="text-center text-muted py-4">Tidak ada transaksi.</td></tr>');
  };
  $('#d1,#d2').on('change', draw); draw();
};
Act.saleView = id => showReceipt(DB.data.sales.find(s => s.id === id));
Act.saleVoid = id => confirmBox('Batalkan transaksi ini? Stok dikembalikan, kas &amp; piutang terkait dihapus.', async () => {
  const d = DB.data, s = d.sales.find(x => x.id === id);
  s.items.forEach(i => { const p = prod(i.pid); if (p) p.stok += i.qty; });
  d.cash = d.cash.filter(c => c.ref !== id);
  if (s.debtId) { const db = d.debts.find(x => x.id === s.debtId); if (db) db.payments.forEach(() => { }); d.cash = d.cash.filter(c => c.ref !== s.debtId); d.debts = d.debts.filter(x => x.id !== s.debtId); }
  d.sales = d.sales.filter(x => x.id !== id);
  await persist(); Views.penjualan(); toast('Transaksi dibatalkan');
}, 'Batalkan Transaksi');

/* ---------- Pembelian ---------- */
Views.pembelian = function () {
  $('#view').html(`<div class="d-flex justify-content-between align-items-center mb-3"><h4 class="mb-0">Pembelian Barang</h4><button class="btn btn-primary" data-act="buyForm"><i class="fa-solid fa-plus me-1"></i>Pembelian Baru</button></div>
  <div class="card"><div class="table-responsive"><table class="table table-hover mb-0"><thead class="table-light"><tr><th>No</th><th>Tanggal</th><th>Supplier</th><th>Barang</th><th>Metode</th><th class="num">Total</th><th class="num">Dibayar</th><th></th></tr></thead><tbody>
  ${[...DB.data.purchases].sort((a, b) => b.date.localeCompare(a.date)).map(p => `<tr><td>${p.no}</td><td>${idDate(p.date)}</td><td>${esc(p.supplier)}</td><td class="small">${p.items.map(i => esc(i.name) + ' ×' + i.qty).join(', ')}</td><td>${{ kecil: 'Kas Kecil', besar: 'Kas Besar', hutang: 'Hutang' }[p.method]}</td><td class="num">${rp(p.total)}</td><td class="num">${rp(p.paid)}</td>
  <td class="num"><button class="btn btn-sm btn-outline-danger" data-act="buyVoid" data-id="${p.id}"><i class="fa-solid fa-ban"></i></button></td></tr>`).join('') || '<tr><td colspan="8" class="text-center text-muted py-4">Belum ada pembelian.</td></tr>'}
  </tbody></table></div></div>`);
};
function buyRow() {
  return `<div class="row g-1 mb-1 buy-row"><div class="col-6"><select class="form-select form-select-sm b-prod"><option value="">-- pilih produk --</option>${DB.data.products.map(p => `<option value="${p.id}" data-c="${p.hargaBeli}">${esc(p.nama)}</option>`).join('')}</select></div>
  <div class="col-2"><input type="number" min="1" value="1" class="form-control form-control-sm b-qty"></div><div class="col-3"><input type="number" min="0" value="0" class="form-control form-control-sm b-cost"></div>
  <div class="col-1"><button class="btn btn-sm btn-outline-danger b-del" type="button">×</button></div></div>`;
}
function buyTotal() {
  let t = 0; $('.buy-row').each(function () { t += (Number($(this).find('.b-qty').val()) || 0) * (Number($(this).find('.b-cost').val()) || 0); });
  $('#buyTot').text(rp(t)); return t;
}
Act.buyForm = function () {
  if (!DB.data.products.length) return toast('Tambahkan produk dulu di menu Produk & Stok', 'warning');
  modal('Pembelian Baru', `<div class="row g-2">
    ${field('Supplier', input('b_sup'), 'col-7')}${field('Tanggal', input('b_date', today(), 'date'), 'col-5')}
    <div class="col-12"><div class="row g-1 small text-muted"><div class="col-6">Produk</div><div class="col-2">Qty</div><div class="col-3">Harga Beli</div></div><div id="buyRows">${buyRow()}</div>
      <button class="btn btn-sm btn-outline-primary mt-1" id="buyAdd" type="button"><i class="fa-solid fa-plus"></i> Baris</button></div>
    <div class="col-12 text-end fs-5">Total: <b id="buyTot">Rp 0</b></div>
    ${field('Pembayaran', `<select id="b_m" class="form-select"><option value="besar">Tunai – Kas Besar</option><option value="kecil">Tunai – Kas Kecil</option><option value="hutang">Hutang ke Supplier</option></select>`, 'col-12')}
    <div id="b_hx" class="col-12 d-none"><div class="row g-2">${field('DP dibayar sekarang (→ Kas Besar)', input('b_dp', 0, 'number', 'min=0'), 'col-6')}${field('Jatuh Tempo', input('b_due', addDays(30), 'date'), 'col-6')}</div></div>
  </div>`, {
    size: 'modal-lg',
    onOk: async () => {
      const items = []; let bad = false;
      $('.buy-row').each(function () {
        const pid = $(this).find('.b-prod').val(), qty = Number($(this).find('.b-qty').val()), cost = Number($(this).find('.b-cost').val());
        if (!pid) return; if (qty <= 0 || cost < 0) bad = true; items.push({ pid, name: prod(pid).nama, qty, cost });
      });
      if (!items.length || bad) { toast('Isi barang dengan benar', 'danger'); return false; }
      if (!val('b_sup').trim()) { toast('Supplier wajib diisi', 'danger'); return false; }
      const total = items.reduce((a, i) => a + i.qty * i.cost, 0), m = val('b_m'), date = val('b_date') || today();
      let paid = total, acc = m;
      if (m === 'hutang') { acc = 'besar'; paid = Math.min(numv('b_dp'), total); }
      const rec = { id: DB.uid(), no: `PB-${date.replace(/-/g, '').slice(2)}-${pad(DB.next('PB' + date), 3)}`, date, supplier: val('b_sup').trim(), items, total, method: m, paid, debtId: '' };
      items.forEach(i => { const p = prod(i.pid); p.stok += i.qty; p.hargaBeli = i.cost; });
      if (paid > 0) addCash({ date, account: acc, type: 'out', amount: paid, category: 'Pembelian', note: rec.no + ' – ' + rec.supplier, ref: rec.id });
      if (paid < total) {
        const debt = { id: DB.uid(), type: 'hutang', party: rec.supplier, total, paid, due: val('b_due'), date, note: 'Pembelian ' + rec.no, ref: rec.id, payments: paid ? [{ date, amount: paid, account: acc }] : [] };
        DB.data.debts.push(debt); rec.debtId = debt.id;
      }
      DB.data.purchases.push(rec); await persist(); Views.pembelian(); toast('Pembelian tersimpan, stok bertambah');
    }
  });
  $('#mBody').off('.buy')
    .on('click.buy', '#buyAdd', () => $('#buyRows').append(buyRow()))
    .on('click.buy', '.b-del', function () { if ($('.buy-row').length > 1) { $(this).closest('.buy-row').remove(); buyTotal(); } })
    .on('change.buy', '.b-prod', function () { $(this).closest('.buy-row').find('.b-cost').val($(this).find(':selected').data('c') || 0); buyTotal(); })
    .on('input.buy', '.b-qty,.b-cost', buyTotal)
    .on('change.buy', '#b_m', () => $('#b_hx').toggleClass('d-none', val('b_m') !== 'hutang'));
};
Act.buyVoid = id => confirmBox('Batalkan pembelian ini? Stok dikurangi, kas &amp; hutang terkait dihapus.', async () => {
  const d = DB.data, r = d.purchases.find(x => x.id === id);
  r.items.forEach(i => { const p = prod(i.pid); if (p) p.stok -= i.qty; });
  d.cash = d.cash.filter(c => c.ref !== id && c.ref !== r.debtId);
  d.debts = d.debts.filter(x => x.id !== r.debtId); d.purchases = d.purchases.filter(x => x.id !== id);
  await persist(); Views.pembelian(); toast('Pembelian dibatalkan');
}, 'Batalkan Pembelian');

/* ---------- Kas ---------- */
function cashTable(list, del = true) {
  return `<div class="table-responsive"><table class="table table-sm table-hover mb-0"><thead class="table-light"><tr><th>Tanggal</th><th>Kas</th><th>Kategori</th><th>Keterangan</th><th class="num">Masuk</th><th class="num">Keluar</th>${del ? '<th></th>' : ''}</tr></thead><tbody>
  ${list.map(c => `<tr><td>${idDate(c.date)} <small class="text-muted">${c.time || ''}</small></td><td>${ACC[c.account]}</td><td>${esc(c.category)}</td><td>${esc(c.note)}</td>
  <td class="num text-success">${c.type === 'in' ? rp(c.amount) : ''}</td><td class="num text-danger">${c.type === 'out' ? rp(c.amount) : ''}</td>
  ${del ? `<td class="num">${(!c.ref || c.ref.startsWith('TRF')) ? `<button class="btn btn-sm btn-outline-danger" data-act="cashDel" data-id="${c.id}"><i class="fa-solid fa-trash"></i></button>` : ''}</td>` : ''}</tr>`).join('') || `<tr><td colspan="7" class="text-center text-muted py-3">Belum ada mutasi.</td></tr>`}</tbody></table></div>`;
}
Views.kas = function () {
  $('#view').html(`<div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2"><h4 class="mb-0">Kas Kecil &amp; Kas Besar</h4>
    <div class="d-flex gap-2 flex-wrap"><button class="btn btn-success" data-act="cashForm" data-t="in"><i class="fa-solid fa-arrow-down me-1"></i>Uang Masuk</button><button class="btn btn-danger" data-act="cashForm" data-t="out"><i class="fa-solid fa-arrow-up me-1"></i>Uang Keluar</button><button class="btn btn-outline-primary" data-act="transfer"><i class="fa-solid fa-right-left me-1"></i>Transfer</button></div></div>
  <div class="row g-3 mb-3"><div class="col-6"><div class="card stat green"><div class="card-body"><div class="small text-muted">Kas Kecil (laci kasir / harian)</div><div class="v">${rp(DB.bal('kecil'))}</div></div></div></div>
  <div class="col-6"><div class="card stat blue"><div class="card-body"><div class="small text-muted">Kas Besar (bank / brankas)</div><div class="v">${rp(DB.bal('besar'))}</div></div></div></div></div>
  <div class="card"><div class="card-body"><div class="row g-2 mb-2"><div class="col-6 col-md-3"><select id="fa" class="form-select form-select-sm"><option value="">Semua kas</option><option value="kecil">Kas Kecil</option><option value="besar">Kas Besar</option></select></div>
  <div class="col-6 col-md-3"><input type="date" id="d1" class="form-control form-control-sm" value="${today().slice(0, 8)}01"></div><div class="col-6 col-md-3"><input type="date" id="d2" class="form-control form-control-sm" value="${today()}"></div>
  <div class="col-6 col-md-3"><button class="btn btn-sm btn-outline-secondary w-100" id="csvBtn"><i class="fa-solid fa-file-csv me-1"></i>Ekspor CSV</button></div></div><div id="ct"></div></div></div>`);
  const get = () => DB.data.cash.filter(c => (!val('fa') || c.account === val('fa')) && c.date >= val('d1') && c.date <= val('d2')).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  const draw = () => $('#ct').html(cashTable(get()));
  $('#fa,#d1,#d2').on('change', draw);
  $('#csvBtn').on('click', () => download('mutasi-kas.csv', csv([['Tanggal', 'Kas', 'Kategori', 'Keterangan', 'Masuk', 'Keluar'], ...get().map(c => [c.date, ACC[c.account], c.category, c.note, c.type === 'in' ? c.amount : '', c.type === 'out' ? c.amount : ''])]), 'text/csv'));
  draw();
};
Act.cashForm = function (_, el) {
  const t = $(el).data('t');
  const cats = t === 'in' ? ['Saldo Awal', 'Modal Pemilik', 'Pendapatan Lain', 'Lainnya'] : [...EXPENSE_CATS, 'Prive (Ambil Pribadi)'];
  modal(t === 'in' ? 'Uang Masuk' : 'Uang Keluar', `<div class="row g-2">${field('Ke/Dari Kas', accSelect('c_acc'), 'col-6')}${field('Tanggal', input('c_date', today(), 'date'), 'col-6')}
    ${field('Kategori', `<select id="c_cat" class="form-select">${cats.map(c => `<option>${c}</option>`).join('')}</select>`)}
    ${field('Jumlah (Rp)', input('c_amt', '', 'number', 'min=1'))}${field('Keterangan', input('c_note'))}</div>`, {
    onOk: async () => {
      const a = numv('c_amt'); if (a <= 0) { toast('Jumlah harus > 0', 'danger'); return false; }
      if (t === 'out' && a > DB.bal(val('c_acc'))) { toast('Saldo ' + ACC[val('c_acc')] + ' tidak cukup', 'danger'); return false; }
      addCash({ date: val('c_date'), account: val('c_acc'), type: t, amount: a, category: val('c_cat'), note: val('c_note') });
      await persist(); Views.kas(); toast('Tersimpan');
    }
  });
};
Act.transfer = function () {
  modal('Transfer Antar Kas', `<div class="row g-2">${field('Dari', accSelect('t_from', 'besar'), 'col-6')}${field('Ke', accSelect('t_to', 'kecil'), 'col-6')}${field('Jumlah', input('t_amt', '', 'number', 'min=1'))}${field('Keterangan', input('t_note', 'Tambah modal kas kecil'))}</div>`, {
    onOk: async () => {
      const f = val('t_from'), to = val('t_to'), a = numv('t_amt');
      if (f === to) { toast('Kas asal & tujuan harus berbeda', 'danger'); return false; }
      if (a <= 0) { toast('Jumlah harus > 0', 'danger'); return false; }
      if (a > DB.bal(f)) { toast('Saldo ' + ACC[f] + ' tidak cukup', 'danger'); return false; }
      const ref = 'TRF' + DB.uid(), n = val('t_note');
      addCash({ account: f, type: 'out', amount: a, category: 'Transfer', note: `→ ${ACC[to]}. ${n}`, ref });
      addCash({ account: to, type: 'in', amount: a, category: 'Transfer', note: `← ${ACC[f]}. ${n}`, ref });
      await persist(); Views.kas(); toast('Transfer berhasil');
    }
  });
};
Act.cashDel = id => confirmBox('Hapus mutasi ini?', async () => {
  const c = DB.data.cash.find(x => x.id === id);
  DB.data.cash = c.ref ? DB.data.cash.filter(x => x.ref !== c.ref) : DB.data.cash.filter(x => x.id !== id);
  await persist(); Views.kas();
});

/* ---------- Hutang & Piutang ---------- */
Views.hutang = function (tab = 'piutang') {
  App.dtab = tab;
  $('#view').html(`<div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2"><h4 class="mb-0">Hutang &amp; Piutang</h4><button class="btn btn-primary" data-act="debtForm"><i class="fa-solid fa-plus me-1"></i>Catat Manual</button></div>
  <ul class="nav nav-pills mb-3"><li class="nav-item"><a class="nav-link ${tab === 'piutang' ? 'active' : ''}" href="#" data-act="dtab" data-t="piutang">Piutang <small>(pelanggan berhutang) ${rp(outstanding('piutang'))}</small></a></li>
  <li class="nav-item"><a class="nav-link ${tab === 'hutang' ? 'active' : ''}" href="#" data-act="dtab" data-t="hutang">Hutang <small>(kita berhutang) ${rp(outstanding('hutang'))}</small></a></li></ul>
  <div class="card"><div class="table-responsive"><table class="table table-hover mb-0"><thead class="table-light"><tr><th>${tab === 'piutang' ? 'Pelanggan' : 'Supplier'}</th><th>Tgl</th><th>Jatuh Tempo</th><th>Keterangan</th><th class="num">Total</th><th class="num">Terbayar</th><th class="num">Sisa</th><th>Status</th><th></th></tr></thead><tbody>
  ${DB.data.debts.filter(d => d.type === tab).sort((a, b) => (sisa(a) <= 0) - (sisa(b) <= 0) || a.due.localeCompare(b.due)).map(d => {
    const lunas = sisa(d) <= 0, late = !lunas && daysTo(d.due) < 0;
    return `<tr><td>${esc(d.party)}</td><td>${idDate(d.date)}</td><td>${idDate(d.due)}</td><td class="small">${esc(d.note)}</td><td class="num">${rp(d.total)}</td><td class="num">${rp(d.paid)}</td><td class="num fw-bold">${rp(sisa(d))}</td>
    <td><span class="badge ${lunas ? 'text-bg-success' : late ? 'text-bg-danger' : 'text-bg-warning'}">${lunas ? 'Lunas' : late ? 'Terlambat' : 'Belum lunas'}</span></td>
    <td class="num text-nowrap">${lunas ? '' : `<button class="btn btn-sm btn-success" data-act="debtPay" data-id="${d.id}">${tab === 'piutang' ? 'Terima' : 'Bayar'}</button> `}<button class="btn btn-sm btn-outline-secondary" data-act="debtHist" data-id="${d.id}"><i class="fa-solid fa-clock-rotate-left"></i></button>${d.ref ? '' : ` <button class="btn btn-sm btn-outline-danger" data-act="debtDel" data-id="${d.id}"><i class="fa-solid fa-trash"></i></button>`}</td></tr>`;
  }).join('') || '<tr><td colspan="9" class="text-center text-muted py-4">Tidak ada data.</td></tr>'}</tbody></table></div></div>`);
};
Act.dtab = (_, el) => Views.hutang($(el).data('t'));
Act.debtPay = function (id) {
  const d = DB.data.debts.find(x => x.id === id), isP = d.type === 'piutang';
  modal((isP ? 'Terima Pembayaran dari ' : 'Bayar Hutang ke ') + d.party, `<p class="small text-muted">Sisa: <b>${rp(sisa(d))}</b></p><div class="row g-2">
    ${field('Jumlah', input('p_amt', sisa(d), 'number', 'min=1'), 'col-6')}${field('Tanggal', input('p_date', today(), 'date'), 'col-6')}${field(isP ? 'Masuk ke' : 'Dibayar dari', accSelect('p_acc', isP ? 'kecil' : 'besar'))}</div>`, {
    onOk: async () => {
      const a = numv('p_amt'), acc = val('p_acc');
      if (a <= 0 || a > sisa(d)) { toast('Jumlah tidak valid (maks ' + rp(sisa(d)) + ')', 'danger'); return false; }
      if (!isP && a > DB.bal(acc)) { toast('Saldo ' + ACC[acc] + ' tidak cukup', 'danger'); return false; }
      d.paid += a; d.payments.push({ date: val('p_date'), amount: a, account: acc });
      addCash({ date: val('p_date'), account: acc, type: isP ? 'in' : 'out', amount: a, category: isP ? 'Terima Piutang' : 'Bayar Hutang', note: d.party + ' – ' + d.note, ref: d.id });
      await persist(); Views.hutang(d.type); toast('Pembayaran dicatat');
    }
  });
};
Act.debtHist = id => {
  const d = DB.data.debts.find(x => x.id === id);
  modal('Riwayat – ' + d.party, `<p class="small">${esc(d.note)}<br>Total ${rp(d.total)} · Sisa ${rp(sisa(d))}</p>${d.payments.map(p => `<div class="d-flex justify-content-between border-bottom py-1"><span>${idDate(p.date)} <small class="text-muted">${ACC[p.account]}</small></span><b>${rp(p.amount)}</b></div>`).join('') || '<p class="text-muted">Belum ada pembayaran.</p>'}`);
};
Act.debtForm = function () {
  modal('Catat Hutang / Piutang Manual', `<div class="row g-2">${field('Jenis', `<select id="m_type" class="form-select"><option value="piutang">Piutang (orang berhutang ke kita)</option><option value="hutang">Hutang (kita berhutang)</option></select>`)}
    ${field('Nama Pihak', input('m_party'))}${field('Jumlah', input('m_amt', '', 'number', 'min=1'), 'col-6')}${field('Jatuh Tempo', input('m_due', addDays(30), 'date'), 'col-6')}${field('Keterangan', input('m_note'))}
    ${field('Mutasi kas saat dibuat', `<select id="m_acc" class="form-select"><option value="">Tidak ada (hanya pencatatan)</option><option value="kecil">Ya – lewat Kas Kecil</option><option value="besar">Ya – lewat Kas Besar</option></select><div class="form-text">Piutang = uang keluar (kita meminjamkan). Hutang = uang masuk (kita meminjam).</div>`)}</div>`, {
    onOk: async () => {
      const type = val('m_type'), a = numv('m_amt'), acc = val('m_acc');
      if (!val('m_party').trim() || a <= 0) { toast('Lengkapi nama & jumlah', 'danger'); return false; }
      if (acc && type === 'piutang' && a > DB.bal(acc)) { toast('Saldo kas tidak cukup', 'danger'); return false; }
      const d = { id: DB.uid(), type, party: val('m_party').trim(), total: a, paid: 0, due: val('m_due'), date: today(), note: val('m_note') || 'Manual', ref: '', payments: [] };
      DB.data.debts.push(d);
      if (acc) addCash({ account: acc, type: type === 'piutang' ? 'out' : 'in', amount: a, category: type === 'piutang' ? 'Pinjaman Diberikan' : 'Pinjaman Diterima', note: d.party, ref: 'LOAN' + d.id });
      await persist(); Views.hutang(type); toast('Tersimpan');
    }
  });
};
Act.debtDel = id => confirmBox('Hapus catatan ini (termasuk mutasi kas terkait)?', async () => {
  DB.data.cash = DB.data.cash.filter(c => c.ref !== id && c.ref !== 'LOAN' + id);
  DB.data.debts = DB.data.debts.filter(d => d.id !== id); await persist(); Views.hutang(App.dtab);
});

/* ---------- Tagihan ---------- */
Views.tagihan = function () {
  const l = [...DB.data.bills].sort((a, b) => (a.status === 'lunas') - (b.status === 'lunas') || a.due.localeCompare(b.due));
  $('#view').html(`<div class="d-flex justify-content-between align-items-center mb-3"><h4 class="mb-0">Tagihan</h4><button class="btn btn-primary" data-act="billForm"><i class="fa-solid fa-plus me-1"></i>Tagihan Baru</button></div>
  <div class="card"><div class="table-responsive"><table class="table table-hover mb-0"><thead class="table-light"><tr><th>Tagihan</th><th>Jatuh Tempo</th><th>Ulang</th><th class="num">Jumlah</th><th>Status</th><th></th></tr></thead><tbody>
  ${l.map(b => { const lunas = b.status === 'lunas', n = daysTo(b.due); return `<tr><td>${esc(b.name)}<div class="small text-muted">${esc(b.note)}</div></td><td>${idDate(b.due)}</td><td>${b.repeat === 'monthly' ? 'Tiap bulan' : '-'}</td><td class="num">${rp(b.amount)}</td>
  <td><span class="badge ${lunas ? 'text-bg-success' : n < 0 ? 'text-bg-danger' : n <= 7 ? 'text-bg-warning' : 'text-bg-secondary'}">${lunas ? 'Lunas ' + idDate(b.paidDate) : n < 0 ? 'Telat ' + (-n) + ' hr' : n + ' hari lagi'}</span></td>
  <td class="num text-nowrap">${lunas ? '' : `<button class="btn btn-sm btn-success" data-act="billPay" data-id="${b.id}">Bayar</button> <button class="btn btn-sm btn-outline-primary" data-act="billForm" data-id="${b.id}"><i class="fa-solid fa-pen"></i></button> `}<button class="btn btn-sm btn-outline-danger" data-act="billDel" data-id="${b.id}"><i class="fa-solid fa-trash"></i></button></td></tr>`; }).join('') || '<tr><td colspan="6" class="text-center text-muted py-4">Belum ada tagihan (listrik, sewa, internet, dll).</td></tr>'}</tbody></table></div></div>`);
};
Act.billForm = function (id) {
  const b = id ? DB.data.bills.find(x => x.id === id) : { name: '', amount: '', due: addDays(7), repeat: 'none', note: '' };
  modal(id ? 'Edit Tagihan' : 'Tagihan Baru', `<div class="row g-2">${field('Nama Tagihan', input('g_name', b.name))}${field('Jumlah', input('g_amt', b.amount, 'number', 'min=1'), 'col-6')}${field('Jatuh Tempo', input('g_due', b.due, 'date'), 'col-6')}
    ${field('Pengulangan', `<select id="g_rep" class="form-select"><option value="none" ${b.repeat === 'none' ? 'selected' : ''}>Sekali</option><option value="monthly" ${b.repeat === 'monthly' ? 'selected' : ''}>Tiap bulan</option></select>`)}${field('Catatan', input('g_note', b.note))}</div>`, {
    onOk: async () => {
      if (!val('g_name').trim() || numv('g_amt') <= 0 || !val('g_due')) { toast('Lengkapi data', 'danger'); return false; }
      const o = { name: val('g_name').trim(), amount: numv('g_amt'), due: val('g_due'), repeat: val('g_rep'), note: val('g_note') };
      if (id) Object.assign(b, o); else DB.data.bills.push({ id: DB.uid(), status: 'belum', paidDate: '', ...o });
      await persist(); Views.tagihan(); toast('Tersimpan');
    }
  });
};
Act.billPay = function (id) {
  const b = DB.data.bills.find(x => x.id === id);
  modal('Bayar ' + b.name, `<p>Jumlah: <b>${rp(b.amount)}</b></p><div class="row g-2">${field('Dibayar dari', accSelect('y_acc', 'besar'), 'col-6')}${field('Tanggal', input('y_date', today(), 'date'), 'col-6')}</div>`, {
    ok: 'Bayar', onOk: async () => {
      const acc = val('y_acc'); if (b.amount > DB.bal(acc)) { toast('Saldo ' + ACC[acc] + ' tidak cukup', 'danger'); return false; }
      b.status = 'lunas'; b.paidDate = val('y_date');
      addCash({ date: b.paidDate, account: acc, type: 'out', amount: b.amount, category: 'Tagihan', note: b.name, ref: 'BILL' + b.id });
      if (b.repeat === 'monthly') DB.data.bills.push({ id: DB.uid(), name: b.name, amount: b.amount, due: addMonth(b.due), repeat: 'monthly', note: b.note, status: 'belum', paidDate: '' });
      await persist(); Views.tagihan(); toast('Tagihan dibayar');
    }
  });
};
Act.billDel = id => confirmBox('Hapus tagihan ini? (mutasi kas pembayaran ikut dihapus)', async () => {
  DB.data.cash = DB.data.cash.filter(c => c.ref !== 'BILL' + id);
  DB.data.bills = DB.data.bills.filter(b => b.id !== id); await persist(); Views.tagihan();
});

/* ---------- Laporan ---------- */
Views.laporan = function () {
  $('#view').html(`<div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2"><h4 class="mb-0">Laporan Keuangan</h4>
    <div class="d-flex gap-2"><input type="date" id="d1" class="form-control" value="${today().slice(0, 8)}01"><input type="date" id="d2" class="form-control" value="${today()}"><button class="btn btn-outline-secondary" id="prn"><i class="fa-solid fa-print"></i></button></div></div><div id="rep"></div>`);
  const draw = () => {
    const a = val('d1'), b = val('d2'), d = DB.data, inR = x => x.date >= a && x.date <= b;
    const sales = d.sales.filter(inR), omzet = sales.reduce((s, x) => s + x.total, 0);
    const hpp = sales.reduce((s, x) => s + x.items.reduce((q, i) => q + i.qty * i.cost, 0), 0);
    const cash = d.cash.filter(inR), exp = {};
    cash.filter(c => c.type === 'out' && EXPENSE_CATS.includes(c.category)).forEach(c => exp[c.category] = (exp[c.category] || 0) + c.amount);
    const totExp = Object.values(exp).reduce((x, y) => x + y, 0), kotor = omzet - hpp, bersih = kotor - totExp;
    const flow = {}; cash.filter(c => c.category !== 'Transfer').forEach(c => { const f = flow[c.category] = flow[c.category] || { in: 0, out: 0 }; f[c.type] += c.amount; });
    const tin = Object.values(flow).reduce((s, f) => s + f.in, 0), tout = Object.values(flow).reduce((s, f) => s + f.out, 0);
    const R = (l, v, b) => `<tr class="${b ? 'fw-bold table-light' : ''}"><td>${l}</td><td class="num">${rp(v)}</td></tr>`;
    $('#rep').html(`<div class="print-area"><h5 class="mb-1">${esc(d.settings.store)}</h5><p class="text-muted">Periode ${idDate(a)} s/d ${idDate(b)}</p>
    <div class="row g-3"><div class="col-lg-6"><div class="card"><div class="card-body"><h6>Laba Rugi</h6><table class="table table-sm mb-0"><tbody>
      ${R(`Penjualan (${sales.length} transaksi, setelah diskon)`, omzet)}${R('Harga Pokok Penjualan (HPP)', -hpp)}${R('Laba Kotor', kotor, 1)}
      ${Object.entries(exp).map(([k, v]) => R('&nbsp;&nbsp;' + esc(k), -v)).join('')}${R('Total Biaya', -totExp)}${R('LABA BERSIH', bersih, 1)}</tbody></table>
      <p class="small text-muted mt-2 mb-0">Penjualan &amp; HPP berbasis transaksi; biaya berbasis kas keluar.</p></div></div></div>
    <div class="col-lg-6"><div class="card"><div class="card-body"><h6>Arus Kas (tanpa transfer internal)</h6><table class="table table-sm mb-0"><thead><tr><th>Kategori</th><th class="num">Masuk</th><th class="num">Keluar</th></tr></thead><tbody>
      ${Object.entries(flow).map(([k, f]) => `<tr><td>${esc(k)}</td><td class="num">${f.in ? rp(f.in) : ''}</td><td class="num">${f.out ? rp(f.out) : ''}</td></tr>`).join('')}
      <tr class="fw-bold table-light"><td>Total</td><td class="num">${rp(tin)}</td><td class="num">${rp(tout)}</td></tr><tr class="fw-bold"><td>Kas bersih periode</td><td colspan="2" class="num">${rp(tin - tout)}</td></tr></tbody></table></div></div></div>
    <div class="col-12"><div class="card"><div class="card-body"><h6>Posisi Saat Ini</h6><div class="row text-center">
      <div class="col-6 col-md-3"><div class="text-muted small">Kas Kecil</div><b>${rp(DB.bal('kecil'))}</b></div><div class="col-6 col-md-3"><div class="text-muted small">Kas Besar</div><b>${rp(DB.bal('besar'))}</b></div>
      <div class="col-6 col-md-3"><div class="text-muted small">Piutang</div><b>${rp(outstanding('piutang'))}</b></div><div class="col-6 col-md-3"><div class="text-muted small">Hutang</div><b>${rp(outstanding('hutang'))}</b></div>
      <div class="col-6 col-md-3 mt-2"><div class="text-muted small">Nilai Stok (modal)</div><b>${rp(d.products.reduce((s, p) => s + p.stok * p.hargaBeli, 0))}</b></div></div></div></div></div></div></div>`);
  };
  $('#d1,#d2').on('change', draw); $('#prn').on('click', () => window.print()); draw();
};

/* ---------- Pengaturan ---------- */
Views.setelan = function () {
  const s = DB.data.settings, g = GH.cfg();
  $('#view').html(`<h4 class="mb-3">Pengaturan</h4><div class="row g-3">
  <div class="col-lg-6"><div class="card"><div class="card-body"><h6>Profil Toko (untuk struk)</h6><div class="row g-2">${field('Nama Toko', input('s_name', s.store))}${field('Alamat / Telp', input('s_addr', s.address))}${field('Footer Struk', input('s_foot', s.footer))}</div>
    <button class="btn btn-primary mt-3" data-act="saveProfile">Simpan</button></div></div></div>
  <div class="col-lg-6"><div class="card"><div class="card-body"><h6>Ganti Passcode</h6><div class="row g-2">${field('Passcode Lama', input('o_pass', '', 'password'))}${field('Passcode Baru (min. 6 karakter)', input('n_pass', '', 'password'), 'col-6')}${field('Ulangi', input('n_pass2', '', 'password'), 'col-6')}</div>
    <button class="btn btn-warning mt-3" data-act="changePass">Ganti Passcode</button></div></div></div>
  <div class="col-lg-6"><div class="card"><div class="card-body"><h6>Backup &amp; Restore (JSON terenkripsi)</h6>
    <p class="small text-muted">Data hanya ada di browser ini. Unduh backup berkala — file tetap terenkripsi dan hanya bisa dibuka dengan passcode saat backup dibuat.</p>
    <button class="btn btn-outline-primary" data-act="backup"><i class="fa-solid fa-download me-1"></i>Unduh Backup</button>
    <label class="btn btn-outline-secondary mb-0"><i class="fa-solid fa-upload me-1"></i>Restore<input type="file" id="restoreFile" accept=".json" hidden></label></div></div></div>
  <div class="col-12"><div class="card"><div class="card-body"><h6><i class="fa-brands fa-github me-1"></i>Sinkronisasi ke GitHub</h6>
    <p class="small text-muted mb-2">Database (tetap <b>terenkripsi</b>) di-push sebagai satu file JSON ke repo lewat GitHub API, mirip admin panel SPPG. Token disimpan terenkripsi di perangkat ini dan <b>tidak ikut</b> ter-push.</p>
    <div class="row g-2">${field('Owner', input('g_owner', g.owner), 'col-6 col-md-3')}${field('Repo', input('g_repo', g.repo), 'col-6 col-md-3')}${field('Branch', input('g_branch', g.branch), 'col-6 col-md-2')}${field('Path file', input('g_path', g.path), 'col-6 col-md-4')}
    ${field('Personal Access Token' + (g.token ? ' <span class="text-success">(tersimpan)</span>' : ''), input('g_token', '', 'password', 'placeholder="' + (g.token ? 'kosongkan = pakai yang tersimpan' : 'github_pat_...') + '" autocomplete="off"'), 'col-md-8')}
    <div class="col-md-4 d-flex align-items-end"><div class="form-check"><input class="form-check-input" type="checkbox" id="g_auto" ${g.auto ? 'checked' : ''}><label class="form-check-label small" for="g_auto">Auto-push 15 dtk setelah perubahan</label></div></div></div>
    <div class="small text-muted mt-2">Token: GitHub → Settings → Developer settings → Fine-grained tokens → pilih <b>hanya repo ini</b> → Permissions: <b>Contents: Read and write</b>.<br>Terakhir push: ${g.last ? new Date(g.last).toLocaleString('id-ID') : '-'}</div>
    <div class="alert alert-warning py-2 small mt-2 mb-2"><i class="fa-solid fa-triangle-exclamation me-1"></i>Repo GitHub Pages bersifat publik, jadi file data bisa diunduh siapa saja. Isinya aman hanya jika passcode kuat — <b>ganti passcode 8 digit dengan passphrase panjang</b> sebelum push.</div>
    <button class="btn btn-primary" data-act="ghSave">Simpan Konfigurasi</button>
    <button class="btn btn-success" data-act="ghPush"><i class="fa-solid fa-cloud-arrow-up me-1"></i>Push ke GitHub</button>
    <button class="btn btn-outline-primary" data-act="ghPull"><i class="fa-solid fa-cloud-arrow-down me-1"></i>Tarik dari GitHub</button></div></div></div>
  <div class="col-12"><div class="card"><div class="card-body"><h6>Editor Data (JSON)</h6>
    <p class="small text-muted">Lihat dan ubah seluruh database langsung sebagai JSON. Setelah disimpan, data otomatis dienkripsi ulang. Hati-hati: struktur yang salah bisa merusak laporan.</p>
    <button class="btn btn-dark" data-act="jsonEdit"><i class="fa-solid fa-code me-1"></i>Edit JSON</button>
    <button class="btn btn-outline-dark" data-act="jsonExport"><i class="fa-solid fa-file-export me-1"></i>Ekspor JSON (tidak terenkripsi)</button>
    <label class="btn btn-outline-dark mb-0"><i class="fa-solid fa-file-import me-1"></i>Impor JSON<input type="file" id="jsonFile" accept=".json" hidden></label></div></div></div>
  <div class="col-lg-6"><div class="card border border-danger"><div class="card-body"><h6 class="text-danger">Zona Bahaya</h6><p class="small text-muted">Hapus semua data dan kembalikan passcode ke bawaan.</p><button class="btn btn-danger" data-act="resetAll">Hapus Semua Data</button></div></div></div></div>`);
  $('#jsonFile').on('change', function () {
    const f = this.files[0]; if (!f) return; const r = new FileReader();
    r.onload = () => jsonApply(r.result); r.readAsText(f); this.value = '';
  });
  $('#restoreFile').on('change', function () {
    const f = this.files[0]; if (!f) return; const r = new FileReader();
    r.onload = () => modal('Restore Backup', `<p class="small">Data saat ini akan <b>diganti</b>. Masukkan passcode milik backup tersebut.</p>${input('r_pass', '', 'password', 'placeholder="Passcode backup"')}`, {
      ok: 'Restore', onOk: async () => {
        const gh = DB.data.settings.gh;
        if (!(await DB.importText(r.result, val('r_pass')))) { toast('Passcode salah / file tidak valid', 'danger'); return false; }
        DB.data.settings.gh = gh; await DB.save(); await DB.remember();
        toast('Restore berhasil'); route();
      }
    });
    r.readAsText(f); this.value = '';
  });
};
Act.saveProfile = async () => { Object.assign(DB.data.settings, { store: val('s_name').trim() || 'Diankei Store', address: val('s_addr'), footer: val('s_foot') }); await persist(); $('#brandName').text(DB.data.settings.store); toast('Tersimpan'); };
Act.changePass = async () => {
  if (!(await DB.verify(val('o_pass')))) return toast('Passcode lama salah', 'danger');
  const n = val('n_pass'); if (n.length < 6) return toast('Passcode baru minimal 6 karakter', 'danger');
  if (n !== val('n_pass2')) return toast('Ulangi passcode tidak sama', 'danger');
  await DB.changePass(n); await DB.remember(); toast('Passcode diganti. Gunakan yang baru saat login berikutnya.'); Views.setelan();
};
Act.backup = async () => download(`diankei-backup-${today()}.json`, await DB.exportSafe());
Act.resetAll = () => modal('Hapus Semua Data', `<p class="text-danger">Semua produk, transaksi, kas, hutang & tagihan akan hilang permanen. Ketik <b>HAPUS</b> untuk melanjutkan.</p>${input('x_conf')}`, {
  ok: 'Hapus Permanen', onOk: async () => { if (val('x_conf') !== 'HAPUS') { toast('Ketik HAPUS', 'danger'); return false; } await DB.reset(); App.cart = []; lock(); toast('Data direset. Passcode kembali ke bawaan.', 'warning'); }
});
/* ---- GitHub sync ---- */
const plainData = () => { const d = JSON.parse(JSON.stringify(DB.data)); delete d.settings.gh; return d; };
function ghRead() {
  const g = GH.cfg(), t = val('g_token').trim();
  Object.assign(g, { owner: val('g_owner').trim(), repo: val('g_repo').trim(), branch: val('g_branch').trim() || 'main', path: val('g_path').trim().replace(/^\/+/, ''), auto: $('#g_auto').is(':checked') });
  if (t) g.token = t; return g;
}
Act.ghSave = async () => { ghRead(); await DB.save(); toast('Konfigurasi GitHub tersimpan'); Views.setelan(); };
Act.ghPush = async function (_, el) {
  ghRead(); await DB.save(); const b = $(el).prop('disabled', true);
  try { await GH.push(); toast('Data berhasil di-push ke GitHub'); Views.setelan(); }
  catch (e) { toast(e.message, 'danger'); } finally { b.prop('disabled', false); }
};
Act.ghPull = async function () {
  ghRead(); await DB.save();
  let text; try { text = await GH.pull(); JSON.parse(text); } catch (e) { return toast('Gagal menarik: ' + e.message, 'danger'); }
  modal('Tarik dari GitHub', '<p class="small">Data di perangkat ini akan <b>diganti</b> dengan versi GitHub. Masukkan passcode milik data tersebut.</p>' + input('pl_pass', '', 'password', 'placeholder="Passcode"'), {
    ok: 'Tarik & Ganti', onOk: async () => {
      const gh = DB.data.settings.gh;
      if (!(await DB.importText(text, val('pl_pass')))) { toast('Passcode salah / file tidak valid', 'danger'); return false; }
      DB.data.settings.gh = gh; await DB.save(); await DB.remember(); toast('Data ditarik dari GitHub'); route();
    }
  });
};

/* ---- Editor JSON ---- */
async function jsonApply(text) {
  let o; try { o = JSON.parse(text); } catch (e) { toast('JSON tidak valid: ' + e.message, 'danger'); return false; }
  const base = DB.empty();
  if (!o || typeof o !== 'object' || Array.isArray(o)) { toast('Root harus berupa objek', 'danger'); return false; }
  for (const k of ['products', 'sales', 'purchases', 'debts', 'bills', 'cash'])
    if (o[k] === undefined) o[k] = base[k]; else if (!Array.isArray(o[k])) { toast('"' + k + '" harus berupa array', 'danger'); return false; }
  o.settings = { ...base.settings, ...(o.settings || {}) }; o.seq = o.seq || {};
  o.settings.gh = DB.data.settings.gh;   // token GitHub tidak pernah tampil/berubah lewat editor
  const bad = o.cash.find(c => !['kecil', 'besar'].includes(c.account) || !['in', 'out'].includes(c.type) || !isFinite(c.amount));
  if (bad) { toast('Ada mutasi kas dengan account/type/amount tidak valid', 'danger'); return false; }
  DB.data = o; await DB.save(); toast('Data JSON disimpan & dienkripsi'); route(); return true;
}
Act.jsonEdit = () => {
  modal('Editor Database (JSON)', `<div class="alert alert-warning py-2 small mb-2">Backup dulu sebelum mengubah. Field uang berupa angka (tanpa titik/koma). Kas hanya: <code>kecil</code> / <code>besar</code>, tipe: <code>in</code> / <code>out</code>.</div>
    <textarea id="jsonTa" class="form-control" spellcheck="false" style="font-family:monospace;font-size:.8rem;height:55vh;white-space:pre">${esc(JSON.stringify(plainData(), null, 2))}</textarea>
    <div class="mt-2"><button class="btn btn-sm btn-outline-secondary" id="jsonFmt" type="button">Rapikan / Cek</button> <span id="jsonMsg" class="small ms-2"></span></div>`, {
    size: 'modal-xl', ok: 'Simpan JSON', onOk: async () => (await jsonApply(val('jsonTa'))) === true
  });
  $('#jsonFmt').on('click', () => { try { $('#jsonTa').val(JSON.stringify(JSON.parse(val('jsonTa')), null, 2)); $('#jsonMsg').text('JSON valid').attr('class', 'small ms-2 text-success'); } catch (e) { $('#jsonMsg').text(e.message).attr('class', 'small ms-2 text-danger'); } });
};
Act.jsonExport = () => confirmBox('File ekspor <b>tidak terenkripsi</b> (teks biasa). Simpan di tempat aman. Lanjut?', () => download('diankei-data-' + today() + '.json', JSON.stringify(plainData(), null, 2)), 'Ekspor');
Act.lock = lock;

/* ===================== Event delegation ===================== */
$(document).on('click', '[data-act]', function (e) {
  const a = $(this).data('act'); if (!Act[a]) return;
  e.preventDefault(); Act[a]($(this).data('id'), this);
});

boot().then(() => $('#pass').focus());
