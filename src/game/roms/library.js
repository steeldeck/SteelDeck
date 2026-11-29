// Biblioteca de ROMs no próprio aparelho (IndexedDB). Os metadados são leves (nome, sistema, tamanho, estatísticas)
// e ficam num armazém separado dos ficheiros, para listar milhares de ROMs sem carregar os dados.
import { SYSTEM, systemsFor } from './systems';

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

// identificador estável: sistema + nome + tamanho (importar o mesmo ficheiro duas vezes não duplica)
const romId = (system, file) => `${system}|${file.name}|${file.size}`;
const niceName = (name) => name.replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ').replace(/\s*[[(][^\])]*[\])]/g, (m) => m).trim();

/**
 * Importa ficheiros (de um seletor, de uma pasta ou de arrastar e largar).
 * chooseSystem(file, candidatos) é chamado quando a extensão serve vários sistemas (ex.: .zip em MAME e Neo Geo);
 * devolve o id escolhido, ou null para saltar. A mesma escolha pode ser aplicada aos restantes ficheiros com essa extensão.
 * onProgress({ done, total, name }) dá o progresso; o ciclo cede a vez à interface entre ficheiros.
 */
export async function importFiles(fileList, { chooseSystem, onProgress, forceSystem } = {}) {
  const files = [...fileList];
  const res = { added: 0, dup: 0, skipped: [], bios: 0 };
  const remembered = {}; // extensão -> sistema escolhido para "aplicar a todos"
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    onProgress?.({ done: i, total: files.length, name: file.name });
    // ficheiros de BIOS conhecidos vão para o sítio certo
    const biosFor = Object.values(SYSTEM).find((s) => s.bios && s.bios.file.toLowerCase() === file.name.toLowerCase());
    if (biosFor && !forceSystem) { await setBios(biosFor.id, file); res.bios++; continue; }
    let cands = forceSystem ? [SYSTEM[forceSystem]] : systemsFor(file.name);
    if (!cands.length) { res.skipped.push(`${file.name} (${'formato não suportado'})`); continue; }
    let system = cands[0].id;
    if (cands.length > 1) {
      const ext = file.name.split('.').pop().toLowerCase();
      if (remembered[ext]) system = remembered[ext];
      else {
        const pick = chooseSystem ? await chooseSystem(file, cands) : { system: cands[0].id };
        if (!pick || !pick.system) { res.skipped.push(`${file.name} (ignorado)`); continue; }
        system = pick.system; if (pick.all) remembered[ext] = system;
      }
    }
    const id = romId(system, file);
    const exists = await tx('meta', 'readonly', (m) => req(m.get(id)));
    if (exists) { res.dup++; continue; }
    const blob = file.slice(0, file.size, file.type || 'application/octet-stream');
    await tx(['meta', 'files'], 'readwrite', (m, f) => {
      m.put({ id, system, name: niceName(file.name), file: file.name, size: file.size, added: Date.now(), plays: 0, time: 0, last: 0 });
      f.put(blob, id);
    });
    res.added++;
    if (i % 8 === 7) await new Promise((r) => setTimeout(r, 0)); // não bloquear a interface em coleções grandes
  }
  onProgress?.({ done: files.length, total: files.length, name: '' });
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
