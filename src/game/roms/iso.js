// Leitor de imagens de disco ISO 9660 (com nomes longos Joliet), para packs que trazem os jogos dentro de uma .iso.
// Lê só o que precisa: os descritores, as pastas e os ficheiros pedidos.
//  - .iso solta ou guardada sem compressão dentro de um .zip: acesso direto (File.slice)
//  - .iso comprimida dentro de um .zip: descomprime em fluxo, do princípio ao fim, sem guardar a imagem inteira
import { Inflate } from 'fflate';

const SECTOR = 2048;
const u32 = (d, o) => (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0;
const ucs2 = (b) => { let s = ''; for (let i = 0; i + 1 < b.length; i += 2) s += String.fromCharCode((b[i] << 8) | b[i + 1]); return s; };
const latin = (b) => String.fromCharCode(...b);

// nome longo Rock Ridge (entrada "NM" na área de sistema do registo), usado quando a imagem não tem Joliet
function rockName(buf, a, end) {
  let name = '';
  while (a + 4 <= end) {
    const l = buf[a + 2]; if (l < 4 || a + l > end) break;
    if (buf[a] === 0x4e && buf[a + 1] === 0x4d) { const fl = buf[a + 4]; if (!(fl & 6)) name += new TextDecoder().decode(buf.subarray(a + 5, a + l)); }
    a += l;
  }
  return name;
}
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
      if (!joliet) { const rr = rockName(buf, p + 33 + nl + (nl % 2 ? 0 : 1), p + len); if (rr) name = rr; }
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
 * Numa passagem lê tudo o que consegue pela ordem do disco. Se alguma pasta ou jogo estiver antes da pasta que o aponta
 * (comum em imagens feitas por algumas ferramentas), lembra-se do que já descobriu e faz outra passagem para o apanhar.
 */
export async function isoWalkStream(chunks, total, { wanted, onFile, onProgress }) {
  let root = null;
  const dirsKnown = new Map(); const dirsRead = new Set(); const filesKnown = new Map(); const doneFiles = new Set();
  for (let pass = 0; pass < 12; pass++) {
    let pos = 0; let pending = []; const ready = []; let missed = false; let progress = false; const descs = [];
    const want = (start, len, kind, meta) => {
      if (len <= 0) { if (kind === 'dir') dirsRead.add(meta.lba); return; }
      if (start < pos) { missed = true; return; }
      pending.push({ start, end: start + len, buf: new Uint8Array(len), got: 0, kind, meta });
    };
    const wantDir = (lba) => { const d = dirsKnown.get(lba); want(lba * SECTOR, d.size, 'dir', { lba, prefix: d.prefix }); };
    const wantFile = (lba) => { const f = filesKnown.get(lba); want(lba * SECTOR, f.size, 'file', { lba, path: f.path }); };
    const handle = (r) => {
      if (r.kind === 'desc') { // descritores um setor de cada vez, até ao terminador (as pastas podem vir logo a seguir)
        descs.push(r.buf);
        if (r.buf[0] !== 255 && descs.length < 16) { want(r.end, SECTOR, 'desc'); return; }
        root = pickRoot(descs); if (!root) throw new Error('imagem .iso não é ISO 9660 (talvez UDF)');
        progress = true; dirsKnown.set(root.lba, { size: root.size, prefix: '' }); wantDir(root.lba);
      } else if (r.kind === 'dir') {
        dirsRead.add(r.meta.lba); progress = true;
        for (const e of parseDir(r.buf, root.joliet, r.meta.prefix)) {
          if (e.dir) { if (!dirsKnown.has(e.lba)) { dirsKnown.set(e.lba, { size: e.size, prefix: `${e.path}/` }); wantDir(e.lba); } }
          else if (wanted(e.path, e.size) && !filesKnown.has(e.lba)) { filesKnown.set(e.lba, { path: e.path, size: e.size }); wantFile(e.lba); }
        }
      } else { doneFiles.add(r.meta.lba); progress = true; ready.push({ path: r.meta.path, size: r.buf.length, data: r.buf }); }
    };
    if (!root) want(16 * SECTOR, SECTOR, 'desc');
    else {
      for (const lba of dirsKnown.keys()) if (!dirsRead.has(lba)) wantDir(lba);
      for (const lba of filesKnown.keys()) if (!doneFiles.has(lba)) wantFile(lba);
    }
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
      onProgress?.(Math.min(0.99, read / total), pass);
      if (root && !pending.length) break; // já tem tudo o que conseguia nesta passagem
    }
    while (ready.length) await onFile(ready.shift());
    if (!missed) return;
    if (!progress) break;
  }
  if (!doneFiles.size) throw new Error('não foi possível ler as pastas da .iso');
}
