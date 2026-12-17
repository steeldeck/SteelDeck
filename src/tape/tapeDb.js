// TAPE-pB — audioteca offline (IndexedDB "tapepb"): livros, capítulos, áudio (Blob) e posição de leitura.
// Livro: { id, title, created, kind: 'audio' | 'voz' (lido pela voz do aparelho), engine, voice, format,
//          chapters: [{ title, start?, text? }], duration?, size?, pos: { ch, t, sent } }
// O áudio fica noutra "store" (blobs) para a lista abrir depressa.
const DB = 'tapepb'; const VER = 1;
let dbP = null;
function db() {
  if (dbP) return dbP;
  dbP = new Promise((res, rej) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('books', { keyPath: 'id' }); d.createObjectStore('blobs'); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => { dbP = null; rej(r.error); };
  });
  return dbP;
}
const tx = async (stores, mode, fn) => { const d = await db(); return new Promise((res, rej) => { const x = d.transaction(stores, mode); const out = fn(x); x.oncomplete = () => res(out?.result ?? out); x.onerror = () => rej(x.error); x.onabort = () => rej(x.error); }); };

const subs = new Set();
export const onBooksChange = (f) => { subs.add(f); return () => subs.delete(f); };
const changed = () => subs.forEach((f) => f());

export const listBooks = async () => (await tx(['books'], 'readonly', (x) => x.objectStore('books').getAll())).sort((a, b) => b.created - a.created);
export const getBook = (id) => tx(['books'], 'readonly', (x) => x.objectStore('books').get(id));
export const getAudio = (id) => tx(['blobs'], 'readonly', (x) => x.objectStore('blobs').get(id));
export async function saveBook(book, blob) {
  await tx(['books', 'blobs'], 'readwrite', (x) => { x.objectStore('books').put(book); if (blob) x.objectStore('blobs').put(blob, book.id); });
  changed(); return book;
}
// posição de leitura (chamada várias vezes por minuto: não avisa a lista)
export async function savePos(id, pos) {
  try { await tx(['books'], 'readwrite', (x) => { const s = x.objectStore('books'); const g = s.get(id); g.onsuccess = () => { if (g.result) s.put({ ...g.result, pos, opened: Date.now() }); }; }); } catch { /* sem IndexedDB */ }
}
export async function deleteBook(id) { await tx(['books', 'blobs'], 'readwrite', (x) => { x.objectStore('books').delete(id); x.objectStore('blobs').delete(id); }); changed(); }
export async function usage() { try { const e = await navigator.storage?.estimate?.(); return e ? { used: e.usage || 0, quota: e.quota || 0 } : null; } catch { return null; } }
// pede ao browser para não apagar a audioteca quando falta espaço (não bloqueia se recusar)
export const persist = () => navigator.storage?.persist?.().catch(() => false);
