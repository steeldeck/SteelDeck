// Deteção de jogos de PSP no meio dos outros formatos:
//  - EBOOT.PBP tanto pode ser um jogo de PSP como um jogo de PlayStation 1 convertido (PSone Classic);
//    distingue-se pela categoria no PARAM.SFO ("ME" = PS1) e pelo início do DATA.PSAR ("PSISOIMG"/"PSTITLEIMG" = PS1).
//  - Uma .iso tanto pode ser um UMD de PSP como um pack de ROMs; os UMD têm "PSP GAME" como identificador do sistema.
const u16 = (d, o) => d[o] | (d[o + 1] << 8);
const u32 = (d, o) => (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0;
const ascii = (d) => { let s = ''; for (const c of d) { if (!c) break; s += String.fromCharCode(c); } return s; };

function sfoValue(s, key) {
  if (!(s[0] === 0 && s[1] === 0x50 && s[2] === 0x53 && s[3] === 0x46)) return null; // "\0PSF"
  const keys = u32(s, 8); const data = u32(s, 12); const n = Math.min(u32(s, 16), 256);
  for (let i = 0; i < n; i++) {
    const e = 20 + i * 16; if (e + 16 > s.length) break;
    const k = ascii(s.subarray(keys + u16(s, e), keys + u16(s, e) + 64));
    if (k === key) { const off = data + u32(s, e + 12); return ascii(s.subarray(off, off + u32(s, e + 4))); }
  }
  return null;
}

/** Sistema de um EBOOT.PBP: 'psp', 'psx' ou null se não for um PBP. */
export async function pbpSystem(blob) {
  const h = new Uint8Array(await blob.slice(0, 40).arrayBuffer());
  if (!(h.length >= 40 && h[0] === 0 && h[1] === 0x50 && h[2] === 0x42 && h[3] === 0x50)) return null; // "\0PBP"
  const sfoOff = u32(h, 8); const sfoEnd = u32(h, 12); const psar = u32(h, 36);
  if (psar && psar + 10 <= blob.size && /^PS(ISO|TITLE)IMG/.test(ascii(new Uint8Array(await blob.slice(psar, psar + 10).arrayBuffer())))) return 'psx';
  if (sfoEnd > sfoOff && sfoEnd - sfoOff < 65536 && sfoEnd <= blob.size) {
    const cat = sfoValue(new Uint8Array(await blob.slice(sfoOff, sfoEnd).arrayBuffer()), 'CATEGORY');
    if (cat === 'ME') return 'psx';
    if (cat) return 'psp';
  }
  return 'psp';
}

/** Os primeiros 34 KB de uma .iso dizem se é um UMD de PSP (descritor primário com "PSP GAME"). */
export const PSP_ISO_HEAD = 32768 + 48;
export const isPspIsoHeader = (u8) => u8.length >= PSP_ISO_HEAD && u8[32768] === 1 && ascii(u8.subarray(32769, 32774)) === 'CD001'
  && /^PSP GAME/.test(String.fromCharCode(...u8.subarray(32776, 32808)));
