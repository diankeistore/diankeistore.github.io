/* Sinkronisasi database terenkripsi ke GitHub (Contents API). Satu file: data/db.enc.json */
const GH = {
  t: null,
  cfg() {
    const s = DB.data.settings;
    s.gh = Object.assign({ owner: 'diankeistore', repo: 'diankeistore.github.io', branch: 'main', path: 'data/db.enc.json', token: '', auto: false, last: '' }, s.gh || {});
    return s.gh;
  },
  ready() { const c = this.cfg(); return !!(c.token && c.owner && c.repo && c.path); },
  async api(method, qs, body, raw) {
    const c = this.cfg();
    const r = await fetch('https://api.github.com/repos/' + encodeURIComponent(c.owner) + '/' + encodeURIComponent(c.repo) + '/contents/' + c.path.split('/').map(encodeURIComponent).join('/') + qs, {
      method,
      headers: { 'Accept': raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'Authorization': 'Bearer ' + c.token, 'X-GitHub-Api-Version': '2022-11-28' },
      body: body ? JSON.stringify(body) : undefined
    });
    if (!r.ok) {
      const e = new Error(r.status === 401 ? 'Token GitHub tidak valid / kedaluwarsa' : r.status === 403 ? 'Token tidak punya izin tulis (Contents: Read and write) atau kena rate limit' : r.status === 404 ? 'Repo / file tidak ditemukan' : r.status === 409 || r.status === 422 ? 'Konflik versi file di GitHub, coba lagi' : 'GitHub error ' + r.status);
      e.status = r.status; throw e;
    }
    return raw ? r.text() : r.json();
  },
  async sha() {
    try { return (await this.api('GET', '?ref=' + encodeURIComponent(this.cfg().branch))).sha; }
    catch (e) { if (e.status === 404) return undefined; throw e; }
  },
  async push() {
    const c = this.cfg(); if (!this.ready()) throw new Error('Isi owner, repo, path & token dulu');
    const text = await DB.exportSafe(), sha = await this.sha();
    await this.api('PUT', '', { message: 'Update data ' + new Date().toISOString(), content: btoa(text), branch: c.branch, sha });
    c.last = new Date().toISOString(); await DB.save();
  },
  async pull() {
    if (!this.ready()) throw new Error('Isi owner, repo, path & token dulu');
    return this.api('GET', '?ref=' + encodeURIComponent(this.cfg().branch), null, true);
  },
  touch() {
    if (!DB.key || !this.ready() || !this.cfg().auto) return;
    clearTimeout(this.t);
    this.t = setTimeout(() => this.push().then(() => toast('Tersinkron ke GitHub')).catch(e => toast('Auto-push gagal: ' + e.message, 'danger')), 15000);
  }
};
