/* Enkripsi: PBKDF2 (SHA-256) -> AES-256-GCM via WebCrypto bawaan browser */
const Cry = {
  enc: new TextEncoder(),
  dec: new TextDecoder(),
  b64(buf) {
    const b = new Uint8Array(buf); let s = '';
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return btoa(s);
  },
  unb64(s) { return Uint8Array.from(atob(s), c => c.charCodeAt(0)); },
  async key(pass, salt, iter) {
    const base = await crypto.subtle.importKey('raw', this.enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  },
  async exportKey(key) { return this.b64(await crypto.subtle.exportKey('raw', key)); },
  importKey(b64) { return crypto.subtle.importKey('raw', this.unb64(b64), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']); },
  async encrypt(key, obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, this.enc.encode(JSON.stringify(obj)));
    return { iv: this.b64(iv), data: this.b64(ct) };
  },
  async decrypt(key, iv, data) {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: this.unb64(iv) }, key, this.unb64(data));
    return JSON.parse(this.dec.decode(pt));
  }
};
