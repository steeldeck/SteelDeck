// Leitor de .zip por partes: lê só o índice (diretório central) e depois extrai um ficheiro de cada vez com File.slice.
// Funciona com packs de vários GB (ZIP64) sem carregar o pack inteiro na memória do telemóvel.
import { inflateSync } from 'fflate';

const u16 = (d, o) => d[o] | (d[o + 1] << 8);
const u32 = (d, o) => (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0;
const u64 = (d, o) => u32(d, o) + u32(d, o + 4) * 4294967296;
const read = async (file, start, len) => new Uint8Array(await file.slice(start, start + len).arrayBuffer());
const utf8 = new TextDecoder('utf-8'); let cp437 = null;
try { cp437 = new TextDecoder('ibm437'); } catch { cp437 = null; }

/** Lista as entradas do zip: [{ name, method, csize, usize, off, crc }] (pastas não incluídas). Lança erro se não for um zip válido. */
export async function zipEntries(file) {
  const tailLen = Math.min(file.size, 65557 + 20);
  const tail = await read(file, file.size - tailLen, tailLen);
  let e = -1;
  for (let i = tail.length - 22; i >= 0; i--) if (u32(tail, i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('zip sem índice');
  let count = u16(tail, e + 10); let cdSize = u32(tail, e + 12); let cdOff = u32(tail, e + 16);
  // ZIP64 (packs com mais de 4 GB ou mais de 65535 ficheiros)
  if (e >= 20 && u32(tail, e - 20) === 0x07064b50) {
    const z64off = u64(tail, e - 12);
    const z = await read(file, z64off, 56);
    if (u32(z, 0) === 0x06064b50) { count = u64(z, 32); cdSize = u64(z, 40); cdOff = u64(z, 48); }
  }
  const cd = await read(file, cdOff, cdSize);
  const out = []; let p = 0;
  for (let i = 0; i < count && p + 46 <= cd.length; i++) {
    if (u32(cd, p) !== 0x02014b50) break;
    const flags = u16(cd, p + 8); const method = u16(cd, p + 10);
    let csize = u32(cd, p + 20); let usize = u32(cd, p + 24);
    const nl = u16(cd, p + 28); const xl = u16(cd, p + 30); const cl = u16(cd, p + 32);
    let off = u32(cd, p + 42);
    const nameBytes = cd.subarray(p + 46, p + 46 + nl);
    const name = (flags & 0x800) || !cp437 ? utf8.decode(nameBytes) : cp437.decode(nameBytes);
    // campo extra ZIP64 com tamanhos/offset reais
    let x = p + 46 + nl; const xe = x + xl;
    while (x + 4 <= xe) {
      const id = u16(cd, x); const sz = u16(cd, x + 2); let q = x + 4;
      if (id === 0x0001) {
        if (usize === 0xffffffff) { usize = u64(cd, q); q += 8; }
        if (csize === 0xffffffff) { csize = u64(cd, q); q += 8; }
        if (off === 0xffffffff) { off = u64(cd, q); }
      }
      x += 4 + sz;
    }
    if (!name.endsWith('/')) out.push({ name, method, csize, usize, off, crc: u32(cd, p + 16) });
    p += 46 + nl + xl + cl;
  }
  return out;
}

/** Extrai uma entrada. Devolve Uint8Array, ou null se a compressão não for suportada (só "stored" e "deflate"). */
export async function zipRead(file, ent) {
  const h = await read(file, ent.off, 30);
  if (u32(h, 0) !== 0x04034b50) return null;
  const start = ent.off + 30 + u16(h, 26) + u16(h, 28);
  const data = await read(file, start, ent.csize);
  if (ent.method === 0) return data;
  if (ent.method === 8) return inflateSync(data, { out: ent.usize ? new Uint8Array(ent.usize) : undefined });
  return null;
}

/** Onde começam os dados (comprimidos) de uma entrada dentro do zip. */
export async function zipDataRange(file, ent) {
  const h = await read(file, ent.off, 30);
  if (u32(h, 0) !== 0x04034b50) throw new Error('entrada do zip inválida');
  return { start: ent.off + 30 + u16(h, 26) + u16(h, 28), ent };
}
