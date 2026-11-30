// Favoritos da biblioteca ROM. Guarda só os IDs únicos dos jogos (favoriteGameIds) no localStorage e avisa todos os
// ecrãs abertos quando mudam (estante, lista de ficheiros, menu ≡ e outros separadores do browser ficam sincronizados).
// Sem React: os componentes leem com useSyncExternalStore(subscribeFavorites, getFavorites).
const KEY = 'sd_rom_favorites';

function load() {
  try {
    const arr = JSON.parse(localStorage.getItem(KEY));
    return new Set(Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : []);
  } catch { return new Set(); }
}
let favoriteGameIds = load(); // Set imutável: cada mudança cria um novo (o React deteta a mudança pela referência)
const subs = new Set();
const emit = () => subs.forEach((f) => f());
function commit(next) {
  favoriteGameIds = next;
  try { localStorage.setItem(KEY, JSON.stringify([...next])); } catch { /* sem armazenamento: fica só nesta sessão */ }
  emit();
}

export const getFavorites = () => favoriteGameIds;
export const subscribeFavorites = (f) => { subs.add(f); return () => subs.delete(f); };
export const isFavorite = (id) => favoriteGameIds.has(id);

/** Alterna o favorito de um jogo. Devolve true se ficou favorito. */
export function toggleFavorite(id) {
  const next = new Set(favoriteGameIds); const on = !next.has(id);
  if (on) next.add(id); else next.delete(id);
  commit(next);
  return on;
}
/** Tira dos favoritos jogos que foram apagados da biblioteca. */
export function removeFavorites(ids) {
  const next = new Set(favoriteGameIds); let changed = false;
  ids.forEach((id) => { if (next.delete(id)) changed = true; });
  if (changed) commit(next);
}
export function clearFavorites() { if (favoriteGameIds.size) commit(new Set()); }

// outro separador/janela da app mudou os favoritos
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === KEY) { favoriteGameIds = load(); emit(); } });
