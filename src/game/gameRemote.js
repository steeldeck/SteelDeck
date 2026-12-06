// Comando remoto dos minijogos (Guerra das Eras, Patrulha Estelar, Cobra) para o menu ≡ da aba MINI JOGO.
// O menu envia comandos; o jogo em curso executa-os e devolve o estado (em partida, pausado, ecrã inteiro).

export const GAME_IDS = ['erawar', 'space', 'snake', 'pinball', 'atomicdrag'];
export const GAME_LABEL = { erawar: 'Guerra das Eras', space: 'Patrulha Estelar', snake: 'Cobra', pinball: 'FlipperScrap', atomicdrag: 'AtonicDrag', rom: 'ROM' };

// ordem da biblioteca ROM (menu ≡ › Ordenar)
export const ROM_SORTS = [
  { id: 'recent', label: 'Mais recentes (jogados / importados)', short: 'RECENTES' },
  { id: 'az', label: 'Ordem alfabética: A–Z', short: 'A–Z' },
  { id: 'za', label: 'Ordem alfabética: Z–A', short: 'Z–A' },
  { id: 'system', label: 'Tipo de consola', short: 'CONSOLA' },
  { id: 'fav', label: 'Favoritos primeiro', short: 'FAVORITOS' },
];

let state = {
  game: 'erawar',   // jogo escolhido no seletor
  inMatch: false,   // há uma partida aberta (jogo montado)
  paused: false,
  lcdMode: null,    // jogos LCD: 'title' | 'play' | 'over'… (pausa só durante 'play')
  fullscreen: false,
  panel: null,      // null | 'stats' | 'help'
  tick: 0,          // muda quando o som é alterado pelo menu (o seletor relê as preferências)
  romSort: (() => { try { const v = localStorage.getItem('sd_rom_sort'); return ROM_SORTS.some((x) => x.id === v) ? v : 'recent'; } catch { return 'recent'; } })(),
  sortPanel: false, // painel ORDENAR da biblioteca ROM aberto
  favOnly: false,   // filtro: mostrar só os jogos favoritos (combina com sistema e pesquisa)
};
const listeners = new Set();
const set = (patch) => { state = { ...state, ...patch }; listeners.forEach((l) => l()); };
export const getGame = () => state;
export const subscribeGame = (l) => { listeners.add(l); return () => listeners.delete(l); };
export const reportGame = (patch) => { if (Object.keys(patch).some((k) => state[k] !== patch[k])) set(patch); };

// ---- comandos (menu -> jogo/separador) ----
const EVT = 'steeldeck:game-cmd';
const send = (cmd) => window.dispatchEvent(new CustomEvent(EVT, { detail: cmd }));
export const onTogglePause = () => send('pause');     // ⏸ / ▶ (só com partida ativa)
export const onRestart = () => send('restart');       // ↻ recomeça já (ou começa, se estiver no seletor)
export const onSwitchGame = () => send('switch');     // 🎮 próximo jogo, de volta ao seletor
export const onToggleSound = () => send('sound');     // 🔊 / 🔇 (sincronizado com MÚSICA / EFEITOS)
export const onFullscreen = () => send('fullscreen'); // ⛶ ecrã inteiro + horizontal
export const onEditControls = () => send('controls'); // ⚙ modo ajuste de controlos (ecrã das ROMs)
export const onSaveState = () => send('save');        // 💾 gravar estado (ROMs)
export const onLoadState = () => send('load');        // ⏏ carregar estado (ROMs)
export const onImportGames = () => send('import');    // ⬆ abre o seletor de ficheiros (transferências/documentos)
export const openGamePanel = (panel, arg = null) => set({ panel, panelArg: arg }); // arg: ex. o sistema do jogo em AJUSTAR CONTROLOS
export const setRomSort = (id) => { try { localStorage.setItem('sd_rom_sort', id); } catch { /* sem armazenamento */ } set({ romSort: id }); };
export const toggleRomSort = () => { const open = !state.sortPanel; set({ sortPanel: open }); if (open) send('sort'); }; // abre a biblioteca ROM, se preciso
export const closeRomSort = () => set({ sortPanel: false });
export const setFavOnly = (on) => set({ favOnly: !!on });
export const closeGamePanel = () => set({ panel: null, panelArg: null });
export const bumpSound = () => set({ tick: state.tick + 1 });

export function onGameCommand(handler) {
  const fn = (e) => handler(e.detail);
  window.addEventListener(EVT, fn);
  return () => window.removeEventListener(EVT, fn);
}

// Ecrã inteiro genérico (jogos LCD): pede ecrã inteiro e tenta rodar para horizontal; o browser pode recusar
export async function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen?.();
      await screen.orientation?.lock?.('landscape').catch(() => {});
    } else await document.exitFullscreen?.();
  } catch { /* sem suporte: fica como está */ }
  reportGame({ fullscreen: !!document.fullscreenElement });
}
if (typeof document !== 'undefined') document.addEventListener('fullscreenchange', () => reportGame({ fullscreen: !!document.fullscreenElement }));
