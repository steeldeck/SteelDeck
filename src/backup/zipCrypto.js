// ZIP protegido por palavra-passe no formato WinZip AES-256 (AE-2): abre no 7-Zip, WinRAR, PeaZip e na própria app.
// Cada ficheiro: deflate -> AES-256-CTR (contador little-endian) -> HMAC-SHA1 (10 bytes).
// Chaves: PBKDF2-HMAC-SHA1, 1000 iterações, sal de 16 bytes por ficheiro (como manda o formato).
// (O Explorador do Windows não abre ZIPs AES: usa 7-Zip/WinRAR para ver as pastas fora da app.)
import { deflateSync, inflateSync, strToU8 } from 'fflate';

// ---------- AES-256 (só cifra: o modo CTR usa a cifra nos dois sentidos) ----------
const SBOX = new Uint8Array(256); const T0 = new Uint32Array(256); const T1 = new Uint32Array(256); const T2 = new Uint32Array(256); const T3 = new Uint32Array(256);
(() => {
  const mul2 = (v) => ((v << 1) ^ (v & 0x80 ? 0x11b : 0)) & 255;
  const mul = (x, y) => { let r = 0; while (y) { if (y & 1) r ^= x; x = mul2(x); y >>= 1; } return r; };
  for (let x = 0; x < 256; x++) {
    let inv = 0; if (x) for (let y = 1; y < 256; y++) if (mul(x, y) === 1) { inv = y; break; }
    let s = inv; let r = inv; for (let i = 0; i < 4; i++) { r = ((r << 1) | (r >> 7)) & 255; s ^= r; }
    SBOX[x] = s ^ 0x63;
  }
  for (let x = 0; x < 256; x++) {
    const s = SBOX[x]; const e = ((mul2(s) << 24) | (s << 16) | (s << 8) | (mul2(s) ^ s)) >>> 0;
    T0[x] = e; T1[x] = ((e >>> 8) | (e << 24)) >>> 0; T2[x] = ((e >>> 16) | (e << 16)) >>> 0; T3[x] = ((e >>> 24) | (e << 8)) >>> 0;
  }
})();
function expandKey(key) { // 32 bytes -> 60 palavras
  const w = new Uint32Array(60);
  for (let i = 0; i < 8; i++) w[i] = (key[4 * i] << 24) | (key[4 * i + 1] << 16) | (key[4 * i + 2] << 8) | key[4 * i + 3];
  let rcon = 1;
  for (let i = 8; i < 60; i++) {
    let t = w[i - 1];
    if (i % 8 === 0) { t = (SBOX[(t >>> 16) & 255] << 24) | (SBOX[(t >>> 8) & 255] << 16) | (SBOX[t & 255] << 8) | SBOX[t >>> 24]; t ^= rcon << 24; rcon = (rcon << 1) ^ ((rcon >> 7) * 0x11b); }
    else if (i % 8 === 4) t = (SBOX[t >>> 24] << 24) | (SBOX[(t >>> 16) & 255] << 16) | (SBOX[(t >>> 8) & 255] << 8) | SBOX[t & 255];
    w[i] = w[i - 8] ^ t;
  }
  return w;
}
function encBlock(w, inp, out) { // 16 bytes
  let a = ((inp[0] << 24) | (inp[1] << 16) | (inp[2] << 8) | inp[3]) ^ w[0], b = ((inp[4] << 24) | (inp[5] << 16) | (inp[6] << 8) | inp[7]) ^ w[1];
  let c = ((inp[8] << 24) | (inp[9] << 16) | (inp[10] << 8) | inp[11]) ^ w[2], d = ((inp[12] << 24) | (inp[13] << 16) | (inp[14] << 8) | inp[15]) ^ w[3];
  let k = 4;
  for (let r = 1; r < 14; r++, k += 4) {
    const a2 = T0[a >>> 24] ^ T1[(b >>> 16) & 255] ^ T2[(c >>> 8) & 255] ^ T3[d & 255] ^ w[k];
    const b2 = T0[b >>> 24] ^ T1[(c >>> 16) & 255] ^ T2[(d >>> 8) & 255] ^ T3[a & 255] ^ w[k + 1];
    const c2 = T0[c >>> 24] ^ T1[(d >>> 16) & 255] ^ T2[(a >>> 8) & 255] ^ T3[b & 255] ^ w[k + 2];
    const d2 = T0[d >>> 24] ^ T1[(a >>> 16) & 255] ^ T2[(b >>> 8) & 255] ^ T3[c & 255] ^ w[k + 3];
    a = a2; b = b2; c = c2; d = d2;
  }
  const S = SBOX; const o = [
    (S[a >>> 24] << 24) | (S[(b >>> 16) & 255] << 16) | (S[(c >>> 8) & 255] << 8) | S[d & 255],
    (S[b >>> 24] << 24) | (S[(c >>> 16) & 255] << 16) | (S[(d >>> 8) & 255] << 8) | S[a & 255],
    (S[c >>> 24] << 24) | (S[(d >>> 16) & 255] << 16) | (S[(a >>> 8) & 255] << 8) | S[b & 255],
    (S[d >>> 24] << 24) | (S[(a >>> 16) & 255] << 16) | (S[(b >>> 8) & 255] << 8) | S[c & 255]];
  for (let i = 0; i < 4; i++) { const v = (o[i] ^ w[k + i]) >>> 0; out[4 * i] = v >>> 24; out[4 * i + 1] = (v >>> 16) & 255; out[4 * i + 2] = (v >>> 8) & 255; out[4 * i + 3] = v & 255; }
}
// AES-CTR do WinZip: contador de 128 bits little-endian a começar em 1
function ctr(key, data) {
  const w = expandKey(key); const out = new Uint8Array(data.length);
  const cnt = new Uint8Array(16); const ks = new Uint8Array(16);
  for (let pos = 0; pos < data.length; pos += 16) {
    for (let i = 0; i < 16; i++) { if (++cnt[i] !== 0) break; }
    encBlock(w, cnt, ks);
    const n = Math.min(16, data.length - pos);
    for (let i = 0; i < n; i++) out[pos + i] = data[pos + i] ^ ks[i];
  }
  return out;
}

// ---------- chaves e autenticação (WebCrypto) ----------
async function derive(password, salt) {
  const base = await crypto.subtle.importKey('raw', strToU8(password), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-1', salt, iterations: 1000 }, base, 66 * 8));
  return { enc: bits.slice(0, 32), mac: bits.slice(32, 64), pwv: bits.slice(64, 66) };
}
async function hmac10(key, data) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data)).slice(0, 10);
}

// ---------- escrita ----------
const le16 = (v) => [v & 255, (v >>> 8) & 255];
const le32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
function dosTime(d) {
  return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}
/**
 * @param {Record<string, Uint8Array>} files caminho -> conteúdo (pastas pelo "/" no caminho)
 * @param {string} password
 * @returns {Promise<Uint8Array>}
 */
export async function zipEncrypted(files, password, onProgress) {
  const parts = []; const central = []; let offset = 0;
  const { time, date } = dosTime(new Date());
  const names = Object.keys(files);
  for (let n = 0; n < names.length; n++) {
    const path = names[n]; const raw = files[path];
    if (n % 20 === 0) onProgress?.(n, names.length);
    const comp = raw.length > 64 ? deflateSync(raw, { level: 6 }) : null;
    const method = comp && comp.length < raw.length ? 8 : 0;
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const k = await derive(password, salt);
    const enc = ctr(k.enc, method === 8 ? comp : raw);
    const auth = await hmac10(k.mac, enc);
    const size = 16 + 2 + enc.length + 10;
    const name = strToU8(path);
    const extra = [0x01, 0x99, ...le16(7), ...le16(2), 0x41, 0x45, 3, ...le16(method)]; // AE-2, AES-256
    const common = [...le16(51), ...le16(1 | 0x800), ...le16(99), ...le16(time), ...le16(date), ...le32(0), ...le32(size), ...le32(raw.length), ...le16(name.length), ...le16(extra.length)];
    const local = new Uint8Array([...le32(0x04034b50), ...common, ...name, ...extra]);
    parts.push(local, salt, k.pwv, enc, auth);
    central.push(new Uint8Array([...le32(0x02014b50), ...le16(51), ...common, ...le16(0), ...le16(0), ...le16(0), ...le32(0), ...le32(offset), ...name, ...extra]));
    offset += local.length + size;
  }
  const cdSize = central.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array([...le32(0x06054b50), 0, 0, 0, 0, ...le16(names.length), ...le16(names.length), ...le32(cdSize), ...le32(offset), 0, 0]);
  const all = [...parts, ...central, end]; const total = all.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total); let p = 0; for (const a of all) { out.set(a, p); p += a.length; }
  return out;
}

// ---------- leitura ----------
const r16 = (b, o) => b[o] | (b[o + 1] << 8);
const r32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
function entries(buf) {
  let e = -1; for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (r32(buf, i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('zip');
  const n = r16(buf, e + 10); let o = r32(buf, e + 16); const list = [];
  for (let i = 0; i < n; i++) {
    if (r32(buf, o) !== 0x02014b50) throw new Error('zip');
    const method = r16(buf, o + 10); const csize = r32(buf, o + 20); const nl = r16(buf, o + 28); const xl = r16(buf, o + 30); const cl = r16(buf, o + 32); const lo = r32(buf, o + 42);
    const name = new TextDecoder().decode(buf.subarray(o + 46, o + 46 + nl)); const extra = buf.subarray(o + 46 + nl, o + 46 + nl + xl);
    list.push({ name, method, csize, lo, extra }); o += 46 + nl + xl + cl;
  }
  return list;
}
/** true se o ZIP tem ficheiros cifrados com AES (precisa de palavra-passe) */
export function isEncryptedZip(buf) { try { return entries(buf).some((x) => x.method === 99); } catch { return false; } }

export class WrongPassword extends Error {}
/** Abre um ZIP AES; lança WrongPassword se a palavra-passe não serve. */
export async function unzipEncrypted(buf, password) {
  const out = {};
  for (const x of entries(buf)) {
    const nl = r16(buf, x.lo + 26); const xl = r16(buf, x.lo + 28); const start = x.lo + 30 + nl + xl;
    const data = buf.subarray(start, start + x.csize);
    if (x.method !== 99) { out[x.name] = x.method === 8 ? inflateSync(data) : data.slice(); continue; }
    let real = 0; for (let i = 0; i + 4 <= x.extra.length;) { const id = r16(x.extra, i); const sz = r16(x.extra, i + 2); if (id === 0x9901) real = r16(x.extra, i + 9); i += 4 + sz; }
    const salt = data.subarray(0, 16); const pwv = data.subarray(16, 18); const enc = data.subarray(18, data.length - 10); const auth = data.subarray(data.length - 10);
    const k = await derive(password, salt);
    if (k.pwv[0] !== pwv[0] || k.pwv[1] !== pwv[1]) throw new WrongPassword('pw');
    const mac = await hmac10(k.mac, enc);
    if (mac.some((v, i) => v !== auth[i])) throw new Error('auth');
    const plain = ctr(k.enc, enc);
    out[x.name] = real === 8 ? inflateSync(plain) : plain;
  }
  return out;
}
