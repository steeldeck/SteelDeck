// MINI JOGO — partida, som e ecrã (estado em src/game/gameRemote.js + useGameRemote)
import { Gamepad2, Play, Pause, RotateCw, Volume2, VolumeX, Maximize, Trophy, HelpCircle, SlidersHorizontal, Upload, Save, FolderDown, Trash2, ArrowDownUp } from 'lucide-react';
import { onTogglePause, onRestart, onSwitchGame, onToggleSound, onFullscreen, onEditControls, onImportGames, onSaveState, onLoadState, openGamePanel, bumpSound, GAME_LABEL, toggleRomSort, ROM_SORTS } from '@/game/gameRemote';
import { useGameRemote } from '@/game/useGameRemote';
import { getPrefs as getGamePrefs } from '@/game/eraWar/audio';
import { getSound as getLcdSound } from '@/game/lcd/engine';
import { t } from '@/i18n';

// estado do jogo + som ([texto, ligado]) e se o LCD está num menu (sem partida para pausar)
function useGameContext() {
  const g = useGameRemote();
  let sound;
  if (g.game === 'rom') sound = ['SOM', true];
  else if (g.game === 'erawar') { const p = getGamePrefs(); sound = p.music && p.sfx ? ['SOM ON', true] : p.music ? ['SÓ MÚSICA', true] : p.sfx ? ['SÓ EFEITOS', true] : ['SOM OFF', false]; }
  else sound = getLcdSound() ? ['SOM ON', true] : ['SOM OFF', false];
  const lcdIdle = g.game !== 'erawar' && g.game !== 'rom' && g.lcdMode && g.lcdMode !== 'play';
  const rom = g.game === 'rom' && g.inMatch;
  return { ...g, sound, lcdIdle, rom };
}

export default {
  tab: { id: 'minijogo', path: '/minijogo', label: 'Jogo', icon: Gamepad2 },
  ariaLabel: 'Ferramentas do jogo',
  minWidth: 220,
  useContext: useGameContext,
  items: [
    { id: 'pause', label: 'Pausar / Retomar', icon: (g) => (g.paused ? Play : Pause), keepOpen: true, toggle: true, shortcut: 'p',
      isActive: (g) => g.paused, disabledWhen: (g) => !g.inMatch || g.lcdIdle,
      badge: (g) => t(!g.inMatch ? 'SEM PARTIDA' : g.lcdIdle ? 'NO MENU' : g.paused ? 'PAUSADO' : 'EM JOGO'), run: () => onTogglePause() },
    { id: 'restart', label: 'Reiniciar partida', icon: RotateCw, badge: (g) => (g.inMatch ? '↻' : t('JOGAR')), run: () => onRestart() },
    { id: 'switch', label: 'Trocar de jogo', icon: Gamepad2, keepOpen: true, badge: (g) => t(GAME_LABEL[g.game]).toUpperCase(), run: () => onSwitchGame() },
    { id: 'sound', label: 'Áudio do jogo', icon: (g) => (g.sound[1] ? Volume2 : VolumeX), keepOpen: true, toggle: true, shortcut: 'm',
      isActive: (g) => g.sound[1], badge: (g) => t(g.sound[0]), run: (_g, api) => { onToggleSound(); api.later(bumpSound, 120); } },
    { id: 'fullscreen', label: 'Ecrã inteiro', icon: Maximize, toggle: true, shortcut: 'f', isActive: (g) => g.fullscreen,
      badge: (g) => (g.fullscreen ? 'ON' : 'OFF'), run: () => onFullscreen() },
    // ecrã de configuração de teclas/rato/comando para PC (dentro de uma ROM também dá para mudar a posição dos botões no ecrã)
    { id: 'controls', label: 'Ajustar controlos', icon: SlidersHorizontal, badge: () => 'PC', run: () => openGamePanel('controlsPc') },
    { id: 'savestate', label: 'Gravar estado', icon: Save, disabledWhen: (g) => !g.rom, run: () => onSaveState() },
    { id: 'loadstate', label: 'Carregar estado', icon: FolderDown, disabledWhen: (g) => !g.rom, run: () => onLoadState() },
    { id: 'import', label: 'Importar jogos', icon: Upload, badge: () => 'ROM', run: () => onImportGames() },
    // ordem da biblioteca ROM (A–Z, Z–A, consola, favoritos primeiro) e filtro Só favoritos (painel no topo da biblioteca)
    { id: 'sort', label: 'Ordenar', icon: ArrowDownUp, toggle: true, isActive: (g) => g.sortPanel, dot: (g) => g.romSort !== 'recent' || g.favOnly, disabledWhen: (g) => g.inMatch,
      badge: (g) => `${g.favOnly ? '★ ' : ''}${t(ROM_SORTS.find((x) => x.id === g.romSort)?.short || '')}`, run: (g, api) => { toggleRomSort(); if (!g.sortPanel) api.scrollTo('rom-sort-panel'); } },
    { id: 'stats', label: 'Recordes', icon: Trophy, run: () => openGamePanel('stats') },
    { id: 'help', label: 'Ajuda / Controlos', icon: HelpCircle, run: () => openGamePanel('help') },
    // apaga todos os jogos ROM do aparelho (pede confirmação SIM / NÃO); não durante um jogo ROM
    { id: 'resetroms', label: 'Eliminar biblioteca', icon: Trash2, tone: 'danger', disabledWhen: (g) => g.rom, run: () => openGamePanel('resetRoms') },
  ],
};
