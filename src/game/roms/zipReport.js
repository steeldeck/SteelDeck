// Análise de uma pasta de .zip SEM importar nem alterar nada (só leitura no próprio aparelho): para cada zip diz se abre,
// se está íntegro (CRC de cada ficheiro), o que tem lá dentro, o sistema provável e os problemas encontrados
// (zip vazio, ficheiros danificados, pastas a mais, .cue sem os .bin, BIOS ou jogo pai em falta, nomes com caracteres inválidos).
import { zipEntries, zipRead } from './zipstream';
import { crc32, checkHead } from './romCheck';
import { SYSTEM, SYSTEMS, systemsFor, extOf } from './systems';
import { hintOf } from './library';
import { romsetAlias } from './arcadeNames';

const FULL_CHECK = 160 * 1024 * 1024; // zips até este tamanho são verificados ficheiro a ficheiro
const BAD_CHARS = /[<>:"|?*\u0000-\u001f�]/;
const ARCHIVES = new Set(['7z', 'rar', 'gz', 'tar']);
const CONSOLE_EXTS = new Set(SYSTEMS.flatMap((x) => x.exts).filter((e) => !['zip', 'bin', 'html', 'htm'].includes(e)));
const JUNK = /\.(txt|nfo|diz|jpe?g|png|gif|bmp|pdf|url|htm|html|xml|dat|md|ini|cfg|sfv|md5|sha1|db|exe|bat|sh|lnk|ds_store)$/i;
const NEO_NEW = /-(p|c|m|v|s)\d+[a-z]?\.(p|c|m|v|s)\d+$/i;   // 242-p1.p1, 242-c1.c1 … (romsets atuais: FBNeo / MAME recente)
const NEO_OLD = /^\d{3}-[a-z]{1,3}\d+[a-z]?\.(bin|rom)$/i;  // 242-p1.bin … (romsets antigos: MAME 0.78 / MAME 2003-Plus, WinKawaks)
const base = (n) => n.split('/').pop();
const fmt = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : b >= 1024 ? `${Math.round(b / 1024)} KB` : `${b} B`);

/**
 * Analisa uma lista de ficheiros (pasta escolhida). Só os .zip são analisados.
 * ctx: { biosNeogeo: bool } (a BIOS da Neo Geo já está na biblioteca). onProgress(i, total, nome).
 * Devolve [{ name, path, size, file, status: 'OK'|'Erro', files: [{name, ext, size}], system, notes: [] }]
 */
export async function analyzeZips(fileList, { biosNeogeo = false, onProgress } = {}) {
  const zips = [...fileList].filter((f) => extOf(f.name) === 'zip').sort((a, b) => a.name.localeCompare(b.name));
  const names = new Set(zips.map((f) => f.name.toLowerCase().replace(/\.zip$/, '')));
  const hasNeoBios = biosNeogeo || names.has('neogeo');
  const rows = [];
  for (let i = 0; i < zips.length; i++) {
    const f = zips[i]; onProgress?.(i, zips.length, f.name);
    rows.push(await analyzeOne(f, { names, hasNeoBios }));
  }
  onProgress?.(zips.length, zips.length, '');
  return rows;
}

async function analyzeOne(file, { names, hasNeoBios }) {
  const path = file.webkitRelativePath || file.name;
  const row = { name: file.name, path, size: file.size, file, status: 'OK', files: [], system: '—', systemId: null, notes: [] };
  const err = (m) => { row.status = 'Erro'; row.notes.push(m); };
  if (BAD_CHARS.test(file.name)) row.notes.push('nome do .zip com caracteres inválidos');
  let ents;
  try { ents = await zipEntries(file); } catch { err('zip danificado: não abre (índice ilegível ou ficheiro cortado)'); return row; }
  const all = ents.filter((e) => !e.name.endsWith('/'));
  row.files = all.map((e) => ({ name: e.name, ext: extOf(e.name) || '—', size: e.usize }));
  if (!all.length) { err('zip vazio'); return row; }

  // integridade: CRC de cada ficheiro (zips enormes: só o índice)
  if (file.size <= FULL_CHECK) {
    let bad = 0; const badNames = [];
    for (const e of all) {
      if (e.method !== 0 && e.method !== 8) { err(`${base(e.name)}: compressão que a app não lê (método ${e.method})`); continue; }
      let data = null; try { data = await zipRead(file, e); } catch { data = null; }
      if (!data || (e.usize && data.length !== e.usize) || (e.crc && crc32(data) !== e.crc)) { bad++; badNames.push(base(e.name)); continue; }
      e.data = data; // guarda para as verificações seguintes
    }
    if (bad) err(`${bad} ficheiro(s) danificado(s) (CRC errado): ${badNames.slice(0, 3).join(', ')}${bad > 3 ? '…' : ''}`);
  } else row.notes.push(`zip grande (${fmt(file.size)}): verificado só o índice; cada jogo é verificado ao importar`);

  // pastas a mais e nomes inválidos lá dentro
  const tops = new Set(all.map((e) => (e.name.includes('/') ? e.name.split('/')[0] : '')));
  const depth = Math.max(...all.map((e) => e.name.split('/').length - 1));
  if (tops.size === 1 && !tops.has('') && all.length <= 40) row.notes.push(`pasta aninhada desnecessária («${[...tops][0]}/»)`);
  else if (depth >= 3) row.notes.push(`pastas muito aninhadas (${depth} níveis)`);
  const badInside = all.filter((e) => BAD_CHARS.test(base(e.name)));
  if (badInside.length) row.notes.push(`${badInside.length} nome(s) com caracteres inválidos lá dentro (ex.: ${base(badInside[0].name)})`);
  const archives = all.filter((e) => ARCHIVES.has(extOf(e.name)));
  if (archives.length) row.notes.push(`${archives.length} ficheiro(s) .7z/.rar lá dentro: a app só abre .zip`);

  // sistema
  const roms = all.filter((e) => !JUNK.test(e.name) && !ARCHIVES.has(extOf(e.name)));
  const consoleRoms = roms.filter((e) => CONSOLE_EXTS.has(extOf(e.name)));
  const innerZips = roms.filter((e) => extOf(e.name) === 'zip');
  const cues = roms.filter((e) => extOf(e.name) === 'cue');
  const hint = hintOf(path) || hintOf(`${file.name.replace(/\.zip$/i, '')}/x`);
  const zipBase = file.name.toLowerCase().replace(/\.zip$/, '');

  if (zipBase === 'neogeo') { row.system = 'BIOS da Neo Geo (neogeo.zip)'; row.systemId = 'bios'; row.notes.push('é a BIOS: importa-a no botão BIOS da Neo Geo (serve aos jogos Neo Geo do MAME e do FBNeo)'); return finish(row); }

  if (cues.length) {
    row.system = hint === 'psx' || !hint ? 'CD (PlayStation provável) — .cue/.bin' : `${SYSTEM[hint]?.label || hint} — .cue/.bin`; row.systemId = 'cue';
    for (const c of cues) {
      const text = c.data ? new TextDecoder('latin1').decode(c.data) : '';
      const wanted = [...text.matchAll(/FILE\s+"([^"]+)"/gi)].map((m) => m[1].split(/[\\/]/).pop().toLowerCase());
      const have = new Set(all.map((e) => base(e.name).toLowerCase()));
      const miss = wanted.filter((w) => !have.has(w));
      if (miss.length) err(`o .cue refere ficheiro(s) que não estão no zip: ${miss.slice(0, 3).join(', ')}`);
    }
    row.notes.push('a app ainda não abre .cue/.bin: converte para .chd ou .pbp (PS1) para jogar');
    return finish(row);
  }

  if (consoleRoms.length + innerZips.length > 1 && (consoleRoms.length > 1 || innerZips.length > 1)) {
    const per = {}; consoleRoms.forEach((e) => { const s = (hintOf(e.name) && systemsFor(e.name).some((x) => x.id === hintOf(e.name)) ? hintOf(e.name) : systemsFor(e.name)[0]?.id) || '?'; per[s] = (per[s] || 0) + 1; });
    const list = Object.entries(per).sort((a, b) => b[1] - a[1]).map(([s, n]) => `${SYSTEM[s]?.label || s} (${n})`);
    row.system = `Pack: ${consoleRoms.length + innerZips.length} jogos`; row.systemId = 'pack';
    if (list.length) row.notes.push(`sistemas: ${list.slice(0, 4).join(', ')}${list.length > 4 ? '…' : ''}`);
    if (innerZips.length) row.notes.push(`${innerZips.length} .zip lá dentro (jogos embrulhados ou romsets de arcada)`);
    return finish(row);
  }

  if (consoleRoms.length === 1) { // jogo de consola embrulhado num zip
    const e = consoleRoms[0]; const cands = systemsFor(e.name);
    const sys = (hint && cands.some((x) => x.id === hint) ? hint : cands[0]?.id) || null;
    row.systemId = sys; row.system = sys ? SYSTEM[sys].label : extOf(e.name).toUpperCase();
    if (e.data) { const why = checkHead(sys, e.name, e.data.subarray(0, 65536), e.usize); if (why) err(`${base(e.name)}: ${why}`); }
    if (SYSTEM[sys]?.bios?.required) row.notes.push(`precisa da BIOS ${SYSTEM[sys].bios.file}`);
    return finish(row);
  }

  // sem extensões de consola: romset de arcada (fica inteiro; o nome do zip identifica o jogo)
  const files = roms.map((e) => base(e.name).toLowerCase());
  const neoNew = files.filter((n) => NEO_NEW.test(n)).length; const neoOld = files.filter((n) => NEO_OLD.test(n)).length;
  if (neoNew || neoOld) {
    row.systemId = 'neogeo';
    row.system = neoNew >= neoOld ? 'Neo Geo (romset atual → motor FBNeo)' : 'Neo Geo (romset antigo, ex.: WinKawaks → MAME 2003-Plus; o FBNeo também o aceita se os CRC coincidirem)';
    if (!hasNeoBios) row.notes.push('falta a BIOS neogeo.zip (na pasta ou na app): sem ela os jogos Neo Geo não arrancam');
    if (!files.some((n) => /-c\d+\.c\d+$|^\d{3}-c\d+[a-z]?\.(bin|rom)$/.test(n))) row.notes.push('sem ficheiros de gráficos (c1, c2…): é um clone, precisa do jogo pai');
  } else {
    row.systemId = 'mame'; row.system = 'Arcada (MAME / FBNeo)';
  }
  const alias = romsetAlias(zipBase);
  if (alias) row.notes.push(`nome alterado pelo pack: o romset original chama-se ${alias}.zip (a app usa esse nome sozinha)`);
  else if (/[^a-z0-9_]/.test(zipBase)) row.notes.push(`o nome «${file.name}» não parece um romset original (devem ser minúsculas e números, ex.: kof98.zip): os motores procuram o jogo pelo nome`);
  // clone: outro zip da pasta é o pai (ex.: kof98 → kof98a)
  const parent = [...names].filter((n) => n !== zipBase && n.length >= 3 && zipBase.startsWith(n) && zipBase.length - n.length <= 3).sort((a, b) => b.length - a.length)[0];
  if (parent) row.notes.push(`parece clone de ${parent}.zip (pai na pasta: importa os dois)`);
  if (roms.length <= 2 && file.size < 64 * 1024) row.notes.push('romset muito pequeno: pode ser um clone que precisa do jogo pai');
  return finish(row);
}

function finish(row) {
  if (row.status === 'OK' && !row.notes.length) row.notes.push('sem problemas encontrados');
  return row;
}

/** Relatório em CSV (para abrir no Excel). */
export function reportCsv(rows) {
  const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
  const lines = [['Nome do ZIP', 'Estado', 'Ficheiros Internos', 'Sistema Detetado', 'Observações'].map(q).join(';')];
  rows.forEach((r) => lines.push([r.name, r.status, r.files.map((f) => `${f.name} (${f.ext}, ${fmt(f.size)})`).join(' | '), r.system, r.notes.join(' · ')].map(q).join(';')));
  return `﻿${lines.join('\r\n')}`;
}
export { fmt as fmtSize };
