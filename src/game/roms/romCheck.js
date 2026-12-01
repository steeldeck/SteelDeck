// Verificação das ROMs ao importar ("pré-seleção"): o que está corrompido não entra na biblioteca.
//  - .zip (romsets de arcada e jogos embrulhados): índice legível, não vazio, compressão que o emulador lê e CRC32 de cada
//    ficheiro igual ao registado no zip (um único byte trocado é apanhado).
//  - ficheiros de consola: não vazios, não só zeros/0xFF, e com a "assinatura" obrigatória do formato quando existe
//    (cabeçalho iNES, logótipo da Nintendo no Game Boy/GBA, ordem de bytes da N64, LYNX, SNK, PBP, CHD, CISO, ZXTape…).
// Só se recusa o que tem a certeza de estar estragado; formatos sem assinatura (SNES, PC Engine, Master System…) passam.
import { zipEntries, zipRead } from './zipstream';
import { extOf } from './systems';

const T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
/** CRC32 (o mesmo que os zips guardam). */
export function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = T[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

const ZIP_FULL_CHECK = 160 * 1024 * 1024; // zips até este tamanho são verificados ficheiro a ficheiro
const asc = (u8, o, n) => String.fromCharCode(...u8.subarray(o, o + n));
const same = (u8, o, bytes) => bytes.every((b, i) => u8[o + i] === b);

/** Verifica um .zip inteiro. Devolve o motivo se estiver estragado, ou null se estiver bom. */
export async function checkZip(file) {
  let ents;
  try { ents = await zipEntries(file); } catch { return 'zip danificado (índice ilegível)'; }
  const files = ents.filter((e) => !e.name.endsWith('/'));
  if (!files.length) return 'zip vazio';
  if (file.size > ZIP_FULL_CHECK) return null; // packs enormes: cada jogo é verificado quando é extraído
  for (const e of files) {
    if (e.method !== 0 && e.method !== 8) return `${e.name.split('/').pop()}: compressão que o emulador não lê (método ${e.method})`;
    let data;
    try { data = await zipRead(file, e); } catch { data = null; }
    if (!data) return `${e.name.split('/').pop()}: dados ilegíveis`;
    if (e.usize && data.length !== e.usize) return `${e.name.split('/').pop()}: ficheiro incompleto`;
    if (e.crc && crc32(data) !== e.crc) return `${e.name.split('/').pop()}: CRC errado (ficheiro danificado)`;
  }
  return null;
}

/** CRC de uma entrada já extraída de um pack. */
export const entryCorrupt = (ent, data) => (ent && ent.crc && data && data.length === ent.usize && crc32(data) !== ent.crc ? 'CRC errado (ficheiro danificado no pack)' : null);

const NINTENDO_LOGO = [0xCE, 0xED, 0x66, 0x66, 0xCC, 0x0D, 0x00, 0x0B];
const GBA_LOGO = [0x24, 0xFF, 0xAE, 0x51, 0x69, 0x9A, 0xA2, 0x21];
/** Verifica o início de uma ROM de consola. Devolve o motivo se estiver estragada, ou null. */
export function checkHead(system, name, h, size) {
  if (!size) return 'ficheiro vazio';
  const ext = extOf(name);
  if (h.length >= 1024) { const b = h[0]; let flat = true; for (let i = 1; i < h.length; i++) if (h[i] !== b) { flat = false; break; } if (flat && (b === 0 || b === 0xFF)) return 'só zeros (ficheiro apagado ou danificado)'; }
  switch (system) {
    case 'nes':
      if (ext === 'nes' && !same(h, 0, [0x4E, 0x45, 0x53, 0x1A])) return 'sem cabeçalho iNES (danificado ou não é NES)';
      if (ext === 'fds' && !(asc(h, 0, 3) === 'FDS' || asc(h, 1, 14) === '*NINTENDO-HVC*')) return 'disco FDS sem assinatura';
      if ((ext === 'unf' || ext === 'unif') && asc(h, 0, 4) !== 'UNIF') return 'sem assinatura UNIF';
      return null;
    case 'gb': {
      if (h.length < 0x150) return 'ficheiro demasiado pequeno para Game Boy';
      let x = 0; for (let i = 0x134; i <= 0x14C; i++) x = (x - h[i] - 1) & 0xFF;
      if (!same(h, 0x104, NINTENDO_LOGO) && x !== h[0x14D]) return 'cabeçalho do Game Boy estragado';
      return null;
    }
    case 'gba': {
      if (h.length < 0xC0) return 'ficheiro demasiado pequeno para GBA';
      let c = 0; for (let i = 0xA0; i <= 0xBC; i++) c = (c - h[i]) & 0xFF; c = (c - 0x19) & 0xFF;
      if (h[0xB2] !== 0x96 && !same(h, 4, GBA_LOGO) && c !== h[0xBD]) return 'cabeçalho do GBA estragado';
      return null;
    }
    case 'n64': {
      const m = [h[0], h[1], h[2], h[3]].join(',');
      if (!['128,55,18,64', '55,128,64,18', '64,18,55,128'].includes(m)) return 'não começa como uma ROM de N64';
      return null;
    }
    case 'lynx': return ext === 'lnx' && asc(h, 0, 4) !== 'LYNX' ? 'sem cabeçalho LYNX' : null;
    case 'ngp': return /^ ?(COPYRIGHT|LICENSED) BY SNK CORPORATION/.test(asc(h, 0, 30)) ? null : 'sem a assinatura da SNK';
    case 'psx':
      if (ext === 'pbp' && !same(h, 0, [0, 0x50, 0x42, 0x50])) return 'EBOOT.PBP sem assinatura';
      if (ext === 'chd' && asc(h, 0, 8) !== 'MComprHD') return 'CHD sem assinatura';
      return null;
    case 'psp':
      if (ext === 'pbp' && !same(h, 0, [0, 0x50, 0x42, 0x50])) return 'EBOOT.PBP sem assinatura';
      if (ext === 'cso' && asc(h, 0, 4) !== 'CISO') return 'CSO sem assinatura';
      if (ext === 'iso' && !(h.length >= 32774 && asc(h, 32769, 5) === 'CD001')) return 'imagem de disco sem descritor ISO';
      return null;
    case 'zx': return ext === 'tzx' && asc(h, 0, 7) !== 'ZXTape!' ? 'TZX sem assinatura' : null;
    default: return null;
  }
}

/** Verifica um ficheiro antes de entrar na biblioteca: zips por CRC, o resto pelo início. Devolve o motivo ou null. */
export async function checkRom(system, name, file) {
  try {
    if (extOf(name) === 'zip') return await checkZip(file);
    const n = system === 'psp' ? 34816 : 65536;
    return checkHead(system, name, new Uint8Array(await file.slice(0, n).arrayBuffer()), file.size);
  } catch { return 'não foi possível ler o ficheiro'; }
}
