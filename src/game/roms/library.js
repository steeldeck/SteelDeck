// Biblioteca de ROMs no próprio aparelho (IndexedDB). Os metadados são leves (nome, sistema, tamanho, estatísticas)
// e ficam num armazém separado dos ficheiros, para listar milhares de ROMs sem carregar os dados.
import { zipEntries, zipRead } from './zipstream';
import { SYSTEM, SYSTEMS, systemsFor, extOf } from './systems';

const DB = 'steeldeck_roms';
const VER = 1;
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
export async function removeRom(id) {
  await tx(['meta', 'files', 'states'], 'readwrite', async (m, f, s) => {
    m.delete(id); f.delete(id);
    const keys = await req(s.getAllKeys()); keys.filter((k) => String(k).startsWith(`${id}:`)).forEach((k) => s.delete(k));
  });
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
  [/(^|[^a-z])(zx|spectrum)([^a-z]|$)/i, 'zx'],
];
// a pasta mais funda decide (o nome do pack, como "[NES-SNES-NEOGEO…]", não conta)
const hintOf = (path) => {
  for (const seg of path.split('/').slice(0, -1).reverse()) {
    const ids = new Set(HINTS.filter(([re]) => re.test(seg)).map(([, id]) => id));
    if (ids.size === 1) return [...ids][0]; // uma pasta com vários sistemas no nome não decide
  }
  return null;
};
const tick = () => new Promise((r) => setTimeout(r, 0));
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
  const res = { added: 0, dup: 0, skipped: [], bios: 0, packs: 0, archives: 0, full: false };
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
    const isPack = roms.some((e) => CONSOLE_EXTS.has(extOf(e.name)) || extOf(e.name) === 'zip' || ARCHIVES.has(extOf(e.name)))
      || (roms.length > 0 && roms.every((e) => extOf(e.name) === 'bin' && e.usize >= 2048));
    if (!isPack) {
      // sem jogos de sistemas conhecidos: grande demais para ser um romset de arcade -> não é guardado como um jogo só
      if (f.size > BIG) { res.skipped.push(`${f.name} (pack sem jogos de sistemas suportados: ${[...new Set(roms.map((e) => extOf(e.name)).filter(Boolean))].slice(0, 6).map((x) => `.${x}`).join(' ')})`); continue; }
      queue.push({ file: f, path }); continue; // romset de arcade: fica inteiro
    }
    res.packs++;
    roms.forEach((e) => queue.push({ zip: f, ent: e, path: e.name }));
  }
  // 2) processa a fila
  for (let i = 0; i < queue.length; i++) {
    const it = queue[i]; let file = it.file; const name = base(it.path); const ext = extOf(name);
    if (i % 4 === 0) onProgress?.({ done: i, total: queue.length, name });
    if (ARCHIVES.has(ext)) { res.archives++; continue; }
    const hint = forceSystem || hintOf(it.path);
    if (it.zip) {
      if (!CONSOLE_EXTS.has(ext) && ext !== 'zip' && ext !== 'bin') { continue; } // ficheiros soltos de romsets dentro do pack
      let u8 = null;
      try { u8 = await zipRead(it.zip, it.ent); } catch { u8 = null; }
      if (!u8) { res.skipped.push(`${name} (compressão não suportada)`); continue; }
      file = new File([u8], name, { type: 'application/octet-stream' });
      // zip dentro do pack: jogo de consola embrulhado -> abre; romset de arcade -> fica inteiro
      if (ext === 'zip' && !['mame', 'neogeo'].includes(hint)) {
        try {
          const inner = (await zipEntries(file)).filter((e) => CONSOLE_EXTS.has(extOf(e.name)));
          if (inner.length) { inner.forEach((e) => queue.splice(i + 1, 0, { zip: file, ent: e, path: `${it.path.replace(/[^/]+$/, '')}${base(e.name)}` })); continue; }
        } catch { /* não é zip válido: segue como ficheiro */ }
      }
    }
    // BIOS conhecidas vão para o sítio certo
    const biosFor = Object.values(SYSTEM).find((x) => x.bios && x.bios.file.toLowerCase() === name.toLowerCase());
    if (biosFor && !forceSystem) { await setBios(biosFor.id, file); res.bios++; continue; }
    const auto = systemsFor(name);
    let cands = forceSystem && (auto.some((x) => x.id === forceSystem) || !auto.length) ? [SYSTEM[forceSystem]] : auto;
    if (!cands.length) { if (!it.zip) res.skipped.push(`${name} (formato não suportado)`); continue; }
    let system = cands[0].id;
    if (cands.length > 1) {
      if (hint && cands.some((x) => x.id === hint)) system = hint;
      else if (remembered[ext]) system = remembered[ext];
      else {
        const pick = chooseSystem ? await chooseSystem(file, cands) : { system: cands[0].id };
        if (!pick || !pick.system) { res.skipped.push(`${name} (ignorado)`); continue; }
        system = pick.system; if (pick.all) remembered[ext] = system;
      }
    }
    try { await saveRom(system, name, it.zip ? file : file.slice(0, file.size, file.type || 'application/octet-stream'), res); } catch (e) {
      if (e && (e.name === 'QuotaExceededError' || /quota/i.test(e.message))) { res.full = true; break; }
      res.skipped.push(`${name} (${e.message || e})`);
    }
    if (i % 6 === 5) await tick(); // não bloquear a interface em packs grandes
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
