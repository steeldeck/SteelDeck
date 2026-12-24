// IronWave sem internet: as músicas da própria app (audio/ironwave/...) ficam guardadas na Cache API do aparelho.
// Ao tocar, cada faixa fica guardada; o botão GUARDAR SEM REDE guarda todas de uma vez (uma de cada vez, para não encher a rede).
import { faixas, atualizaLista } from './playlist';
import VOZ from './voz.json';

export const MUSIC_CACHE = 'ironwave-musica';
// músicas (cache ironwave-musica) e falas gravadas do locutor (cache ironwave-voz)
const local = () => [...new Set(faixas().map((t) => t.src).filter((s) => s && !/^(https?:|blob:|data:)/.test(s)))];
const voices = () => {
  const A = VOZ.alerta; const g = (o) => Object.values(o).map((x) => x.ficheiro);
  return [...new Set([...Object.values(VOZ.frases), ...Object.values(VOZ.horas), VOZ.apresentacao.ficheiro, ...Object.values(A.abre).flat(), ...g(A.distritos), ...g(A.tipos), ...g(A.fechos)])];
};
const abs = (s) => new URL(s, location.href).href;

/** @returns {Promise<{saved: number, total: number}>} */
export async function offlineStatus() {
  await atualizaLista();
  const list = local();
  if (typeof caches === 'undefined') return { saved: 0, total: list.length };
  try {
    const c = await caches.open(MUSIC_CACHE);
    const keys = new Set((await c.keys()).map((r) => r.url));
    // limpa ficheiros que já não estão na playlist
    for (const k of keys) if (!list.some((s) => abs(s) === k)) await c.delete(k);
    return { saved: list.filter((s) => keys.has(abs(s))).length, total: list.length };
  } catch (e) { return { saved: 0, total: list.length }; }
}

/** Guarda todas as faixas locais; onProgress(saved, total). Devolve false se falhar a meio (ex.: sem rede). */
export async function saveOffline(onProgress) {
  await atualizaLista();
  const list = local();
  const c = await caches.open(MUSIC_CACHE);
  const cv = await caches.open('ironwave-voz');
  for (const s of voices()) { const u = abs(s); if (!(await cv.match(u))) { try { const r = await fetch(u); if (r.ok) await cv.put(u, r); } catch (e) { return false; } } }
  let saved = 0;
  for (const s of list) {
    const u = abs(s);
    if (!(await c.match(u))) {
      try { const r = await fetch(u); if (!r.ok) return false; await c.put(u, r); } catch (e) { return false; }
    }
    saved++; if (onProgress) onProgress(saved, list.length);
  }
  return true;
}
