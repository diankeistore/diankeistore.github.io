/* "Database" JSON terenkripsi, disimpan di localStorage browser. */
const DB = {
  LS: 'diankei_vault_v1',
  ITER: 250000,
  DEFAULT_PASS: '12345678',
  key: null, salt: null, data: null, _q: Promise.resolve(),

  empty() {
    return {
      seq: {},
      settings: { store: 'Diankei Store', address: '', footer: 'Terima kasih sudah berbelanja!' },
      products: [], sales: [], purchases: [], debts: [], bills: [], cash: []
    };
  },
  exists() { return !!localStorage.getItem(this.LS); },

  async create(pass, data) {
    this.salt = crypto.getRandomValues(new Uint8Array(16));
    this.key = await Cry.key(pass, this.salt, this.ITER);
    this.data = data || this.empty();
    await this.save();
  },
  save() {
    // diserialisasi supaya urutan tulis tidak tertukar
    this._q = this._q.then(async () => {
      if (!this.key) return;
      const e = await Cry.encrypt(this.key, this.data);
      localStorage.setItem(this.LS, JSON.stringify({ v: 1, iter: this.ITER, salt: Cry.b64(this.salt), ...e }));
    });
    return this._q;
  },
  async _open(text, pass) {
    const v = JSON.parse(text);
    const salt = Cry.unb64(v.salt);
    const key = await Cry.key(pass, salt, v.iter);
    try { const data = await Cry.decrypt(key, v.iv, v.data); return { v, salt, key, data }; }
    catch (e) { return null; }
  },
  async unlock(pass) {
    const r = await this._open(localStorage.getItem(this.LS), pass);
    if (!r) return false;
    this.key = r.key; this.salt = r.salt; this.ITER = r.v.iter; this.data = r.data;
    return true;
  },
  async verify(pass) { return !!(await this._open(localStorage.getItem(this.LS), pass)); },
  lock() { this.key = null; this.data = null; },

  // ---- sesi: bertahan saat refresh (sessionStorage, hilang saat tab ditutup) ----
  SS: 'diankei_sess',
  async remember() {
    if (!this.key) return;
    sessionStorage.setItem(this.SS, JSON.stringify({ k: await Cry.exportKey(this.key), t: Date.now() }));
  },
  touch() {
    try { const o = JSON.parse(sessionStorage.getItem(this.SS)); if (o) { o.t = Date.now(); sessionStorage.setItem(this.SS, JSON.stringify(o)); } } catch (e) { }
  },
  forget() { sessionStorage.removeItem(this.SS); },
  async resume(maxIdleMs) {
    try {
      const o = JSON.parse(sessionStorage.getItem(this.SS) || 'null');
      if (!o || Date.now() - o.t > maxIdleMs) { this.forget(); return false; }
      const v = JSON.parse(localStorage.getItem(this.LS));
      const key = await Cry.importKey(o.k);
      this.data = await Cry.decrypt(key, v.iv, v.data);
      this.key = key; this.salt = Cry.unb64(v.salt); this.ITER = v.iter;
      return true;
    } catch (e) { this.forget(); return false; }
  },

  // salinan terenkripsi TANPA token GitHub (untuk push / backup)
  async exportSafe() {
    const d = JSON.parse(JSON.stringify(this.data)); delete d.settings.gh;
    const e = await Cry.encrypt(this.key, d);
    return JSON.stringify({ v: 1, iter: this.ITER, salt: Cry.b64(this.salt), ...e });
  },
  // perangkat baru: ambil data terenkripsi dari situs sendiri (data/db.enc.json) bila ada
  async pullInitial() {
    try {
      const r = await fetch('data/db.enc.json', { cache: 'no-store' }); if (!r.ok) return;
      const t = await r.text(), v = JSON.parse(t);
      if (v && v.salt && v.iv && v.data) localStorage.setItem(this.LS, t);
    } catch (e) { }
  },
  async changePass(p) { await this._q; await this.create(p, this.data); },
  exportText() { return localStorage.getItem(this.LS); },
  async importText(text, pass) {
    const old = localStorage.getItem(this.LS);
    let ok = false;
    try { ok = !!(await this._open(text, pass)); } catch (e) { return false; }
    if (!ok) return false;
    localStorage.setItem(this.LS, text);
    if (!(await this.unlock(pass))) { localStorage.setItem(this.LS, old); return false; }
    return true;
  },
  async reset() { await this._q; await this.create(this.DEFAULT_PASS, this.empty()); },

  // ---- util data ----
  uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); },
  next(name) { const s = this.data.seq; s[name] = (s[name] || 0) + 1; return s[name]; },
  bal(acc) {
    return this.data.cash.filter(c => c.account === acc)
      .reduce((a, c) => a + (c.type === 'in' ? c.amount : -c.amount), 0);
  }
};
