// IndexedDB 'steeldeck_media': pastas MP4, vídeos (metadados), ficheiros copiados e cache IPTV.
// Fica fora da cópia de segurança (os vídeos podem ser muito grandes) — ver SKIP_DBS em src/backup/backupManager.js.
const NAME = 'steeldeck_media';
const STORES = ['folders', 'videos', 'blobs', 'kv'];
let dbp = null;

export const mediaDb = () => dbp || (dbp = new Promise((res, rej) => {
  const r = indexedDB.open(NAME, 1);
  r.onupgradeneeded = () => {
    const d = r.result;
    STORES.forEach((s) => { if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' }); });
  };
  r.onsuccess = () => res(r.result);
  r.onerror = () => { dbp = null; rej(r.error); };
}));

async function run(store, mode, fn) {
  const d = await mediaDb();
  return new Promise((res, rej) => {
    const x = d.transaction(store, mode);
    const r = fn(x.objectStore(store));
    x.oncomplete = () => res(r?.result);
    x.onerror = () => rej(x.error);
    x.onabort = () => rej(x.error || new Error('abort'));
  });
}

export const dbAll = (store) => run(store, 'readonly', (s) => s.getAll()).then((v) => v || []);
export const dbGet = (store, id) => run(store, 'readonly', (s) => s.get(id));
export const dbPut = (store, rec) => run(store, 'readwrite', (s) => s.put(rec));
export const dbDel = (store, id) => run(store, 'readwrite', (s) => s.delete(id));
export const kvGet = async (id) => (await dbGet('kv', id))?.value;
export const kvSet = (id, value) => dbPut('kv', { id, value });
