// Biblioteca de ROMs no próprio aparelho (IndexedDB). Os metadados são leves (nome, sistema, tamanho, estatísticas)
// e ficam num armazém separado dos ficheiros, para listar milhares de ROMs sem carregar os dados.
import { zipEntries, zipRead, zipDataRange } from './zipstream';
import { isoWalkRandom, isoWalkStream } from './iso';
import { SYSTEM, SYSTEMS, systemsFor, extOf } from './systems';
import { removeFavorites, clearFavorites } from './favorites';
import { pbpSystem, isPspIsoHeader, PSP_ISO_HEAD } from './psp';
import { Inflate } from 'fflate';
import { checkRom, entryCorrupt } from './romCheck';

const DB = 'steeldeck_roms';
const VER = 3; // 2: armazém 'shots' (imagem real de cada jogo) · 3: armazém 'covers' (capa escolhida pelo utilizador)
let dbp = null;
function db() {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB, VER);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'id' }).createIndex('system', 'system');
        if (!d.objectStoreNames.contains('files')) d.createObjectStore('files');   // id -> Blob
        if (!d.objectStoreNames.contains('states')) d.createObjectStore('states'); // `${id}:${slot}` -> { data, at }
        if (!d.objectStoreNames.contains('bios')) d.createObjectStore('bios');     // systemId -> { name, blob }
        if (!d.objectStoreNames.contains('shots')) d.createObjectStore('shots');   // id -> Blob PNG (ecrã real do jogo)
        // capa personalizada: id do jogo -> { blob, at }. Separada dos metadados para nada a apagar sem querer
        // (jogar, estatísticas, favoritos, reimportar ou apagar um jogo não lhe tocam; só "Eliminar biblioteca").
        if (!d.objectStoreNames.contains('covers')) d.createObjectStore('covers');
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  return dbp;
}
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function tx(stores, mode, fn) {
  const d = await db(); const t = d.transaction(stores, mode);
  const out = await fn(...(Array.isArray(stores) ? stores : [stores]).map((s) => t.objectStore(s)));
  await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
  return out;
}

// avisa os ecrãs abertos quando a biblioteca muda
const subs = new Set();
export const onLibraryChange = (f) => { subs.add(f); return () => subs.delete(f); };
const changed = () => subs.forEach((f) => f());

export const listRoms = () => tx('meta', 'readonly', (m) => req(m.getAll()));
export async function countsBySystem() {
  const all = await listRoms(); const c = {};
  all.forEach((r) => { c[r.system] = (c[r.system] || 0) + 1; });
  return c;
}
export const getRomFile = (id) => tx('files', 'readonly', (f) => req(f.get(id)));
export const getRom = (id) => tx('meta', 'readonly', (m) => req(m.get(id)));
// Apagar um jogo NÃO apaga a capa personalizada: se o mesmo jogo voltar a ser importado (mesmo id), a capa volta.
export async function removeRom(id) {
  await tx(['meta', 'files', 'states', 'shots'], 'readwrite', async (m, f, s, sh) => {
    m.delete(id); f.delete(id); sh.delete(id);
    const keys = await req(s.getAllKeys()); keys.filter((k) => String(k).startsWith(`${id}:`)).forEach((k) => s.delete(k));
  });
  removeFavorites([id]);
  changed();
}
// apaga todos os jogos, com as gravações e estados (as BIOS ficam). Devolve quantos jogos foram apagados.
export async function clearLibrary() {
  let n = 0;
  // única operação que apaga as capas personalizadas
  await tx(['meta', 'files', 'states', 'shots', 'covers'], 'readwrite', async (m, f, s, sh, cv) => { n = await req(m.count()); m.clear(); f.clear(); s.clear(); sh.clear(); cv.clear(); });
  clearFavorites();
  changed();
  return n;
}
// imagem real do jogo (captada a jogar ou na demo real da pré-visualização)
export const getRomShot = (id) => tx('shots', 'readonly', (s) => req(s.get(id))).catch(() => null);
export async function setRomShot(id, blob) {
  if (!blob || !blob.size) return;
  await tx(['shots', 'meta'], 'readwrite', async (s, m) => { s.put(blob, id); const r = await req(m.get(id)); if (r) m.put({ ...r, hasShot: Date.now() }); });
  changed();
}
// capa personalizada (imagem da galeria), associada ao id estável do jogo (`sistema|ficheiro|tamanho`)
export const listCoverIds = () => tx('covers', 'readonly', (s) => req(s.getAllKeys())).then((k) => new Set(k)).catch(() => new Set());
export const getRomCover = (id) => tx('covers', 'readonly', (s) => req(s.get(id))).then((v) => (v && v.blob instanceof Blob ? v.blob : null)).catch(() => null);
/** Guarda (ou substitui) a capa de um jogo. O Blob é copiado para a base de dados da app: não depende do ficheiro da galeria. */
export async function setRomCover(id, blob) {
  if (!id || !(blob instanceof Blob) || !blob.size) throw new Error('imagem vazia');
  await tx('covers', 'readwrite', (s) => s.put({ blob, at: Date.now() }, id));
  changed();
}
export async function touchRom(id, patch) {
  await tx('meta', 'readwrite', async (m) => { const r = await req(m.get(id)); if (r) m.put({ ...r, ...patch(r) }); });
}

const niceName = (name) => name.replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ').replace(/\s*[[(][^\])]*[\])]/g, (m) => m).trim();

// ---------- importação (ficheiros soltos, pastas e packs .zip de qualquer tamanho) ----------
// Um .zip pode ser (a) um pack com muitos jogos (pastas NES/, SNES/, MAME/…), (b) um jogo de consola embrulhado, ou
// (c) um romset de arcade (MAME/Neo Geo: ficheiros de chips sem extensão de consola), que tem de ficar inteiro.
// (a) e (b) são lidos por partes (zipstream.js) e cada jogo vira uma entrada da biblioteca; (c) fica como está.
const CONSOLE_EXTS = new Set(SYSTEMS.flatMap((x) => x.exts).filter((e) => !['zip', 'bin', 'html', 'htm'].includes(e)));
const JUNK = /\.(txt|nfo|diz|jpe?g|png|gif|bmp|pdf|url|htm|html|xml|dat|md|ini|cfg|sfv|md5|sha1|db|exe|bat|sh|lnk|ds_store)$/i;
const ARCHIVES = new Set(['7z', 'rar', 'gz', 'tar']);
const base = (n) => n.split('/').pop();
// sistema sugerido pelo caminho (pastas típicas dos packs)
const HINTS = [
  [/neo ?geo ?pocket|(^|[^a-z])ngpc?([^a-z]|$)/i, 'ngp'], [/(^|[^a-z])(neo ?geo|ngeo)([^a-z]|$)/i, 'neogeo'], [/(^|[^a-z])(mame|arcade|fba|fbneo|cps[123]?)([^a-z]|$)/i, 'mame'],
  [/(^|[^a-z])(snes|super ?nintendo|super ?famicom|sfc)([^a-z]|$)/i, 'snes'], [/(^|[^a-z])(nes|famicom|fc)([^a-z]|$)/i, 'nes'],
  [/(^|[^a-z])(n64|nintendo ?64)([^a-z]|$)/i, 'n64'], [/(^|[^a-z])(gba|game ?boy ?advance)([^a-z]|$)/i, 'gba'],
  [/(^|[^a-z])(gbc?|game ?boy( ?colou?r)?|gameboy)([^a-z]|$)/i, 'gb'], [/(^|[^a-z])(game ?gear|gg)([^a-z]|$)/i, 'gg'], [/(^|[^a-z])(32x)([^a-z]|$)/i, 's32x'],
  [/(^|[^a-z])(7800|a78)([^a-z]|$)/i, 'a7800'], [/(^|[^a-z])(lynx)([^a-z]|$)/i, 'lynx'], [/(^|[^a-z])(wonder ?swan|wsc?)([^a-z]|$)/i, 'ws'], [/(^|[^a-z])(virtual ?boy|vb)([^a-z]|$)/i, 'vb'],
  [/(^|[^a-z])(genesis|mega ?drive|megadrive|md|smd)([^a-z]|$)/i, 'md'], [/(^|[^a-z])(sms|master ?system)([^a-z]|$)/i, 'sms'],
  [/(^|[^a-z])(atari|2600|a26)([^a-z]|$)/i, 'atari2600'], [/(^|[^a-z])(pce|pc ?engine|turbo ?grafx|tg16)([^a-z]|$)/i, 'pce'],
  [/(^|[^a-z])(zx|spectrum)([^a-z]|$)/i, 'zx'], [/(^|[^a-z])(psx|ps1|psone|playstation)([^a-z]|$)/i, 'psx'], [/(^|[^a-z])(psp)([^a-z]|$)/i, 'psp'],
];
// a pasta mais funda decide (o nome do pack, como "[NES-SNES-NEOGEO…]", não conta)
export const hintOf = (path) => {
  for (const seg of path.split('/').slice(0, -1).reverse()) {
    const ids = new Set(HINTS.filter(([re]) => re.test(seg)).map(([, id]) => id));
    if (ids.size === 1) return [...ids][0]; // uma pasta com vários sistemas no nome não decide
  }
  return null;
};
const tick = () => new Promise((r) => setTimeout(r, 0));
const STREAM_MIN = 96 * 1024 * 1024; // entradas comprimidas maiores do que isto descomprimem-se aos bocados (sem encher a memória)

// primeiros n bytes de um ficheiro solto ou de uma entrada de zip (descomprime só o necessário)
async function headBytes(it, n) {
  if (!it.zip) return new Uint8Array(await it.file.slice(0, n).arrayBuffer());
  const { start, ent } = await zipDataRange(it.zip, it.ent);
  if (ent.method === 0) return new Uint8Array(await it.zip.slice(start, start + Math.min(n, ent.csize)).arrayBuffer());
  if (ent.method !== 8) return new Uint8Array(0);
  const out = new Uint8Array(n); let got = 0;
  const inf = new Inflate((c) => { if (got >= n) return; const k = Math.min(c.length, n - got); out.set(c.subarray(0, k), got); got += k; });
  const CH = 256 * 1024; const end = start + ent.csize;
  for (let p = start; p < end && got < n; p += CH) inf.push(new Uint8Array(await it.zip.slice(p, Math.min(end, p + CH)).arrayBuffer()), p + CH >= end);
  return out.subarray(0, got);
}
// entrada de zip como Blob: guardada = fatia do zip; comprimida = descomprime em fluxo e junta em Blobs de 64 MB
async function entryBlob(it, onPart) {
  if (!it.zip) return it.file;
  const { start, ent } = await zipDataRange(it.zip, it.ent);
  if (ent.method === 0) return it.zip.slice(start, start + ent.csize);
  if (ent.method !== 8) throw new Error('compressão não suportada (só deflate)');
  let blob = new Blob([]); let parts = []; let bytes = 0;
  const inf = new Inflate((c) => { parts.push(c.slice()); bytes += c.length; });
  const CH = 8 * 1024 * 1024; const end = start + ent.csize;
  for (let p = start; p < end; p += CH) {
    inf.push(new Uint8Array(await it.zip.slice(p, Math.min(end, p + CH)).arrayBuffer()), p + CH >= end);
    if (bytes >= 64 * 1024 * 1024) { blob = new Blob([blob, ...parts]); parts = []; bytes = 0; }
    onPart?.((p + CH - start) / ent.csize);
  }
  return new Blob([blob, ...parts]);
}
// romsets de arcada com os ficheiros dos chips (ex.: Neo Geo «201-p1.bin» dos packs antigos/WinKawaks, «201-p1.p1» dos atuais,
// «1-n3a.bin», «sf2_30a.bin»): ficam inteiros, mesmo que sejam todos .bin (não são um pack de jogos de consola)
const NEO_ROM = /^\d{3}-[a-z]{1,3}\d+[a-z]?\.(bin|rom|[pcmvs]\d+)$/i;
const CHIP = /^[a-z0-9]{1,10}[-_][a-z0-9_-]{1,12}\.[a-z0-9]{1,4}$/i;
const isNeoSet = (ents) => ents.filter((e) => NEO_ROM.test(base(e.name))).length >= 2;
const isChipSet = (ents) => ents.length >= 2 && (isNeoSet(ents) || ents.every((e) => !e.name.includes('/') && CHIP.test(base(e.name))));
const BIG = 400 * 1024 * 1024; // nenhum romset de arcade suportado chega a isto: um .zip maior é sempre um pack

async function saveRom(system, name, blob, res) {
  const id = `${system}|${name}|${blob.size}`;
  const exists = await tx('meta', 'readonly', (m) => req(m.get(id)));
  if (exists) { res.dup++; return; }
  await tx(['meta', 'files'], 'readwrite', (m, f) => {
    m.put({ id, system, name: niceName(name), file: name, size: blob.size, added: Date.now(), plays: 0, time: 0, last: 0 });
    f.put(blob, id);
  });
  res.added++;
}

/**
 * Importa ficheiros (seletor, pasta ou arrastar e largar), incluindo packs .zip com centenas/milhares de jogos.
 * chooseSystem(file, candidatos) é chamado quando a extensão serve vários sistemas e o caminho não diz qual;
 * devolve { system, all } ou null para saltar. onProgress({ done, total, name }) dá o progresso.
 */
export async function importFiles(fileList, { chooseSystem, onProgress, forceSystem } = {}) {
  const res = { added: 0, dup: 0, skipped: [], corrupt: [], bios: 0, packs: 0, archives: 0, full: false };
  const remembered = {};
  // 1) fila de trabalho: ficheiros soltos ou entradas de um zip (extraídas só quando chega a vez)
  const queue = [];
  const top = [...fileList];
  for (let i = 0; i < top.length; i++) {
    const f = top[i]; const path = f.webkitRelativePath || f.name;
    if (extOf(f.name) !== 'zip' || ['mame', 'neogeo'].includes(forceSystem)) { queue.push({ file: f, path }); continue; }
    onProgress?.({ done: 0, total: top.length, name: `${f.name} — ${'a ler o índice do pack…'}` });
    let ents;
    try { ents = await zipEntries(f); } catch { if (f.size > BIG) { res.skipped.push(`${f.name} (não consegui ler o índice do pack)`); } else queue.push({ file: f, path }); continue; }
    const roms = ents.filter((e) => !JUNK.test(e.name) && !base(e.name).startsWith('.') && !e.name.includes('__MACOSX'));
    const isPack = roms.some((e) => CONSOLE_EXTS.has(extOf(e.name)) || ['zip', 'iso'].includes(extOf(e.name)) || ARCHIVES.has(extOf(e.name)))
      || (roms.length > 0 && roms.every((e) => extOf(e.name) === 'bin' && e.usize >= 2048) && !isChipSet(roms));
    if (!isPack) {
      // sem jogos de sistemas conhecidos: grande demais para ser um romset de arcade -> não é guardado como um jogo só
      if (f.size > BIG) { res.skipped.push(`${f.name} (pack sem jogos de sistemas suportados: ${[...new Set(roms.map((e) => extOf(e.name)).filter(Boolean))].slice(0, 6).map((x) => `.${x}`).join(' ')})`); continue; }
      queue.push({ file: f, path }); continue; // romset de arcade: fica inteiro
    }
    res.packs++;
    roms.forEach((e) => queue.push({ zip: f, ent: e, path: e.name }));
  }
  // 2) guarda um ficheiro já extraído (ou solto): BIOS, zip embrulhado, deteção do sistema e gravação
  const STOP = Symbol('stop');
  async function handle(file, path, fromPack, sysOverride) {
    const name = base(path); const ext = extOf(name); const hint = forceSystem || hintOf(path);
    if (ARCHIVES.has(ext)) { res.archives++; return; }
    if (fromPack && ext === 'zip') { // jogo de consola embrulhado -> abre; romset de arcade -> fica inteiro
      try {
        const all = (await zipEntries(file)).filter((e) => !JUNK.test(e.name) && !e.name.endsWith('/'));
        const inner = all.filter((e) => CONSOLE_EXTS.has(extOf(e.name)));
        // numa pasta de arcada (ex.: «Neo Geo» com jogos da Neo Geo Pocket misturados) só abre se lá dentro só houver jogos de consola
        if (inner.length && (!['mame', 'neogeo'].includes(hint) || inner.length === all.length)) {
          for (const e of inner) {
            const u8 = await zipRead(file, e).catch(() => null);
            const bad = !u8 ? 'dados ilegíveis' : entryCorrupt(e, u8);
            if (bad) { res.corrupt.push(`${base(e.name)} (${bad})`); continue; }
            if ((await handle(new File([u8], base(e.name)), `${path.replace(/[^/]+$/, '')}${base(e.name)}`, false)) === STOP) return STOP;
          }
          return;
        }
      } catch { /* não é zip válido: segue como ficheiro */ }
    }
    const biosFor = Object.values(SYSTEM).find((x) => x.bios && x.bios.file.toLowerCase() === name.toLowerCase());
    if (biosFor && !forceSystem) { await setBios(biosFor.id, file); res.bios++; return; }
    // romset da Neo Geo (pelos nomes dos chips lá dentro): vai direto para a Neo Geo, sem perguntar o sistema
    if (ext === 'zip' && !sysOverride && !forceSystem) {
      try { if (isNeoSet((await zipEntries(file)).filter((e) => !JUNK.test(e.name)))) sysOverride = 'neogeo'; } catch { /* zip ilegível: segue */ }
    }
    // EBOOT.PBP: PSP ou PS1 convertido, decidido pelo conteúdo (não pela extensão)
    const pbp = !sysOverride && ext === 'pbp' ? await pbpSystem(file).catch(() => null) : null;
    const auto = sysOverride ? [SYSTEM[sysOverride]] : pbp ? [SYSTEM[pbp]] : systemsFor(name);
    const cands = forceSystem && (auto.some((x) => x.id === forceSystem) || !auto.length) ? [SYSTEM[forceSystem]] : auto;
    if (!cands.length) { if (!fromPack) res.skipped.push(`${name} (formato não suportado)`); return; }
    let system = cands[0].id;
    if (cands.length > 1) {
      if (hint && cands.some((x) => x.id === hint)) system = hint;
      else if (remembered[ext]) system = remembered[ext];
      else {
        const pick = chooseSystem ? await chooseSystem(file, cands) : { system: cands[0].id };
        if (!pick || !pick.system) { res.skipped.push(`${name} (ignorado)`); return; }
        system = pick.system; if (pick.all) remembered[ext] = system;
      }
    }
    // EBOOT.PBP (jogos de PlayStation convertidos) chamam-se todos assim: usa o nome da pasta do jogo
    const saveName = /^eboot\.pbp$/i.test(name) && path.includes('/') ? `${path.split('/').slice(-2, -1)[0]}.pbp` : name;
    // pré-seleção: ROM corrompida não entra (zips pelo CRC de cada ficheiro, o resto pela assinatura do formato)
    const bad = await checkRom(system, name, file);
    if (bad) { res.corrupt.push(`${name} (${bad})`); return; }
    try { await saveRom(system, saveName, fromPack ? file : file.slice(0, file.size, file.type || 'application/octet-stream'), res); } catch (e) {
      if (e && (e.name === 'QuotaExceededError' || /quota/i.test(e.message))) { res.full = true; return STOP; }
      res.skipped.push(`${name} (${e.message || e})`);
    }
    if ((res.added + res.dup) % 6 === 5) await tick(); // não bloquear a interface em packs grandes
  }
  // imagem .iso (solta ou dentro de um zip): percorre as pastas e trata cada jogo assim que é lido
  const isoWanted = (p, size) => { const x = extOf(p); return !JUNK.test(p) && size < 512 * 1024 * 1024 && (CONSOLE_EXTS.has(x) || x === 'zip' || x === 'bin'); };
  async function handleIso(it) {
    let n = 0; let stop = false;
    const onFile = async (f) => { if (stop) return; n++; if (n % 5 === 0) onProgress?.({ done: n, total: n + 1, name: `${base(it.path)} › ${base(f.path)}` }); if ((await handle(new File([f.data], base(f.path)), f.path, true)) === STOP) stop = true; };
    res.packs++;
    if (it.zip) {
      const { start, ent } = await zipDataRange(it.zip, it.ent);
      if (ent.method === 0) await isoWalkRandom(async (o, l) => new Uint8Array(await it.zip.slice(start + o, start + o + l).arrayBuffer()), { wanted: isoWanted, onFile });
      else if (ent.method === 8) {
        const CH = 8 * 1024 * 1024; const end = start + ent.csize;
        async function* chunks() { for (let p = start; p < end; p += CH) yield new Uint8Array(await it.zip.slice(p, Math.min(end, p + CH)).arrayBuffer()); }
        await isoWalkStream(chunks, ent.csize, { wanted: isoWanted, onFile, onProgress: (k, pass) => onProgress?.({ done: Math.round(k * 1000), total: 1000, name: `${base(it.path)} — ${pass ? `${pass + 1}.ª passagem · ` : ''}${Math.round(k * 100)}%` }) });
      } else throw new Error('compressão da .iso não suportada (só deflate)');
    } else await isoWalkRandom(async (o, l) => new Uint8Array(await it.file.slice(o, o + l).arrayBuffer()), { wanted: isoWanted, onFile });
    return stop ? STOP : undefined;
  }
  // 3) processa a fila
  for (let i = 0; i < queue.length; i++) {
    const it = queue[i]; const name = base(it.path); const ext = extOf(name);
    if (i % 4 === 0) onProgress?.({ done: i, total: queue.length, name });
    if (ext === 'iso') {
      try {
        // UMD de PSP: é um jogo (guardado inteiro), não um pack de ROMs
        if (isPspIsoHeader(await headBytes(it, PSP_ISO_HEAD))) {
          const blob = await entryBlob(it, (k) => onProgress?.({ done: Math.round(Math.min(1, k) * 1000), total: 1000, name: `${name} — ${Math.round(Math.min(1, k) * 100)}%` }));
          if ((await handle(new File([blob], name, { type: 'application/octet-stream' }), it.path, !!it.zip, 'psp')) === STOP) break;
          continue;
        }
        if ((await handleIso(it)) === STOP) break;
      } catch (e) { res.skipped.push(`${name} (${e.message || e})`); }
      continue;
    }
    let file = it.file;
    if (it.zip) {
      if (!CONSOLE_EXTS.has(ext) && ext !== 'zip' && ext !== 'bin' && !ARCHIVES.has(ext)) continue; // ficheiros soltos de romsets dentro do pack
      if (ARCHIVES.has(ext)) { res.archives++; continue; }
      if (it.ent.method === 0 && it.ent.csize <= STREAM_MIN) { // guardado sem compressão e pequeno: lê e confere o CRC
        let u8 = null; try { u8 = await zipRead(it.zip, it.ent); } catch { u8 = null; }
        if (!u8) { res.skipped.push(`${name} (entrada inválida)`); continue; }
        const bad = entryCorrupt(it.ent, u8); if (bad) { res.corrupt.push(`${name} (${bad})`); continue; }
        file = new File([u8], name, { type: 'application/octet-stream' });
      } else if (it.ent.method === 0) { // guardado sem compressão e grande (ex.: .iso/.cso): usa a fatia do zip, sem o ler para a memória
        try { const { start } = await zipDataRange(it.zip, it.ent); file = new File([it.zip.slice(start, start + it.ent.csize)], name, { type: 'application/octet-stream' }); } catch { res.skipped.push(`${name} (entrada inválida)`); continue; }
      } else if (it.ent.method === 8 && it.ent.usize > STREAM_MIN) { // muito grande (ex.: .cso de PSP): aos bocados
        try { file = new File([await entryBlob(it)], name, { type: 'application/octet-stream' }); } catch { res.skipped.push(`${name} (não consegui descomprimir)`); continue; }
      } else {
        let u8 = null;
        try { u8 = await zipRead(it.zip, it.ent); } catch { u8 = null; }
        if (!u8) { res.skipped.push(`${name} (compressão não suportada)`); continue; }
        const bad = entryCorrupt(it.ent, u8); if (bad) { res.corrupt.push(`${name} (${bad})`); continue; }
        file = new File([u8], name, { type: 'application/octet-stream' });
      }
    }
    if ((await handle(file, it.path, !!it.zip)) === STOP) break;
  }
  onProgress?.({ done: queue.length, total: queue.length, name: '' });
  changed();
  return res;
}

// BIOS por sistema (ex.: neogeo.zip)
export async function setBios(system, file) {
  await tx('bios', 'readwrite', (b) => b.put({ name: file.name, blob: file.slice(0, file.size) }, system));
  changed();
}
export const getBios = (system) => tx('bios', 'readonly', (b) => req(b.get(system)));
export async function biosStatus() {
  const keys = await tx('bios', 'readonly', (b) => req(b.getAllKeys()));
  return new Set(keys);
}

// save states (por ROM e por posição)
export const saveState = (id, slot, data) => tx('states', 'readwrite', (s) => s.put({ data, at: Date.now() }, `${id}:${slot}`));
export const loadState = (id, slot) => tx('states', 'readonly', (s) => req(s.get(`${id}:${slot}`)));
