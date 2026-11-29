// Leitor de imagens de disco ISO 9660 (com nomes longos Joliet), para packs que trazem os jogos dentro de uma .iso.
// Lê só o que precisa: os descritores, as pastas e os ficheiros pedidos.
//  - .iso solta ou guardada sem compressão dentro de um .zip: acesso direto (File.slice)
//  - .iso comprimida dentro de um .zip: descomprime em fluxo, do princípio ao fim, sem guardar a imagem inteira
import { Inflate } from 'fflate';

const SECTOR = 2048;
const u32 = (d, o) => (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0;
const ucs2 = (b) => { let s = ''; for (let i = 0; i + 1 < b.length; i += 2) s += String.fromCharCode((b[i] << 8) | b[i + 1]); return s; };
const latin = (b) => String.fromCharCode(...b);

function parseDir(buf, joliet, prefix) {
  const out = []; let p = 0;
  while (p < buf.length) {
    const len = buf[p];
    if (!len) { p = (Math.floor(p / SECTOR) + 1) * SECTOR; continue; } // resto do setor vazio
    const lba = u32(buf, p + 2); const size = u32(buf, p + 10); const flags = buf[p + 25]; const nl = buf[p + 32];
    const raw = buf.subarray(p + 33, p + 33 + nl);
    if (!(nl === 1 && (raw[0] === 0 || raw[0] === 1))) {
      let name = joliet ? ucs2(raw) : latin(raw);
      name = name.replace(/;\d+$/, '').replace(/\.$/, '');
      out.push({ path: prefix + name, lba, size, dir: !!(flags & 2) });
    }
    p += len;
  }
  return out;
}
function pickRoot(descs) {
  // prefere Joliet (nomes longos); senão o descritor primário
  let root = null; let joliet = false;
  for (const d of descs) {
    if (d[0] === 2 && latin(d.subarray(1, 6)) === 'CD001' && [0x40, 0x43, 0x45].includes(d[90] === 0x25 && d[91] === 0x2f ? d[92] : 0)) { root = d; joliet = true; break; }
  }
  if (!root) root = descs.find((d) => d[0] === 1 && latin(d.subarray(1, 6)) === 'CD001');
  if (!root) return null;
  return { lba: u32(root, 156 + 2), size: u32(root, 156 + 10), joliet };
}

/** ISO com acesso direto. read(off, len) -> Promise<Uint8Array>. Chama onFile({ path, size, read }) para cada ficheiro. */
export async function isoWalkRandom(read, { wanted, onFile }) {
  const descs = [];
  for (let s = 16; s < 32; s++) { const d = await read(s * SECTOR, SECTOR); descs.push(d); if (d[0] === 255) break; }
  const root = pickRoot(descs); if (!root) throw new Error('imagem .iso não é ISO 9660 (talvez UDF)');
  const stack = [{ lba: root.lba, size: root.size, prefix: '' }];
  while (stack.length) {
    const d = stack.pop();
    const ents = parseDir(await read(d.lba * SECTOR, d.size), root.joliet, d.prefix);
    for (const e of ents) {
      if (e.dir) stack.push({ lba: e.lba, size: e.size, prefix: `${e.path}/` });
      else if (wanted(e.path, e.size)) await onFile({ path: e.path, size: e.size, data: await read(e.lba * SECTOR, e.size) });
    }
  }
}

/**
 * ISO comprimida (deflate) dentro de um zip: descomprime em fluxo. chunks() é um gerador assíncrono de pedaços comprimidos.
 * As pastas ficam normalmente no início da imagem (antes dos dados); se alguma ficar para trás, faz outra passagem.
 */
export async function isoWalkStream(chunks, total, { wanted, onFile, onProgress }) {
  const doneFiles = new Set();
  for (let pass = 0; pass < 3; pass++) {
    let pos = 0; let pending = []; const ready = []; let missed = false; let root = null;
    const asked = new Set(); const descs = [];
    const want = (start, len, kind, meta) => {
      if (len <= 0) return;
      if (start < pos) { missed = true; return; }
      pending.push({ start, end: start + len, buf: new Uint8Array(len), got: 0, kind, meta });
    };
    const handle = (r) => {
      if (r.kind === 'desc') { // descritores um setor de cada vez, até ao terminador (as pastas podem vir logo a seguir)
        descs.push(r.buf);
        if (r.buf[0] !== 255 && descs.length < 16) { want(r.end, SECTOR, 'desc'); return; }
        root = pickRoot(descs); if (!root) throw new Error('imagem .iso não é ISO 9660 (talvez UDF)');
        want(root.lba * SECTOR, root.size, 'dir', { prefix: '', joliet: root.joliet });
      } else if (r.kind === 'dir') {
        for (const e of parseDir(r.buf, r.meta.joliet, r.meta.prefix)) {
          if (e.dir) { if (!asked.has(`d${e.lba}`)) { asked.add(`d${e.lba}`); want(e.lba * SECTOR, e.size, 'dir', { prefix: `${e.path}/`, joliet: r.meta.joliet }); } }
          else if (wanted(e.path, e.size) && !doneFiles.has(e.lba) && !asked.has(`f${e.lba}`)) { asked.add(`f${e.lba}`); want(e.lba * SECTOR, e.size, 'file', { path: e.path, lba: e.lba }); }
        }
      } else { doneFiles.add(r.meta.lba); ready.push({ path: r.meta.path, size: r.buf.length, data: r.buf }); }
    };
    want(16 * SECTOR, SECTOR, 'desc');
    // os dados são entregues até cada fronteira de setor, para que um pedido novo (próximo setor) nunca fique para trás
    const feed = (chunk) => {
      const cs = pos; const ce = pos + chunk.length;
      for (const r of pending) {
        const a = Math.max(cs, r.start); const b = Math.min(ce, r.end);
        if (a < b) { r.buf.set(chunk.subarray(a - cs, b - cs), a - r.start); r.got += b - a; }
      }
      pos = ce;
      const fin = pending.filter((r) => r.got >= r.end - r.start); pending = pending.filter((r) => r.got < r.end - r.start);
      fin.forEach(handle);
    };
    const inf = new Inflate((chunk) => {
      let o = 0;
      while (o < chunk.length) { const step = Math.min(chunk.length - o, SECTOR - (pos % SECTOR)); feed(chunk.subarray(o, o + step)); o += step; }
    });
    let read = 0;
    for await (const c of chunks()) {
      read += c.length; inf.push(c, false);
      while (ready.length) await onFile(ready.shift());
      onProgress?.(Math.min(0.99, read / total));
      if (root && !pending.length) break; // já tem tudo o que pediu
    }
    while (ready.length) await onFile(ready.shift());
    if (!missed) return;
  }
  throw new Error('pastas da .iso fora de ordem');
}
