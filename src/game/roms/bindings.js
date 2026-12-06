// Teclas, botões do comando e modos dos controlos — partilhados pelo ecrã AJUSTAR CONTROLOS (PC), pelos controlos dos
// jogos (controls.js, na app e na página da PSP) e pelos atalhos da interface. Guardados em localStorage (sd_emu_controls_v1),
// junto com a disposição dos botões no ecrã. Quem altera chama saveBindings(); quem usa ouve CONTROLS_CHANGED.

export const CONTROLS_KEY = 'sd_emu_controls_v1';
export const CONTROLS_CHANGED = 'steeldeck:controls-changed';

// teclas por omissão (até 2 por ação); "MouseN" = botão N do rato
export const DEFAULT_KEYS = {
  up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
  A: ['Space'], B: ['KeyX'], X: ['KeyC'], Y: ['KeyV'], L: ['KeyQ'], R: ['KeyE'], L2: ['KeyZ'], R2: ['KeyG'],
  START: ['Enter'], SELECT: ['ShiftRight'], turbo: ['ShiftLeft'],
  pause: ['KeyP'], exit: ['Escape'], sound: ['KeyM'], save: ['KeyK'], load: ['KeyL'], fs: ['KeyF'], restart: ['KeyR'], ff: ['Tab'], menu: ['KeyO'],
  confirm: ['Enter'], back: ['Escape'], chat: ['KeyN'], map: ['KeyB'],
};
// Gamepad API (mapeamento "standard"): botão físico -> ação do jogo
export const DEFAULT_PAD = { A: 0, B: 1, X: 2, Y: 3, L: 4, R: 5, L2: 6, R2: 7, SELECT: 8, START: 9, up: 12, down: 13, left: 14, right: 15 };
// ações que funcionam a SEGURAR (enquanto a tecla está premida) ou a ALTERNAR (um toque liga, outro desliga)
export const DEFAULT_MODES = { turbo: 'hold', ff: 'hold' };

// contexto: 'game' = dentro de um jogo; 'app' = na interface, fora dos jogos (os dois não chocam entre si)
export const SECTIONS = [
  { id: 'move', title: 'Movimento e direção', context: 'game', actions: [
    ['up', 'Mover para cima'], ['down', 'Mover para baixo'], ['left', 'Mover para a esquerda'], ['right', 'Mover para a direita'],
    ['A', 'Saltar / ação principal (A)'], ['B', 'Ação secundária (B)'], ['turbo', 'Correr / turbo (A rápido)', 'mode'],
    ['START', 'Iniciar / pausa do jogo (START)'], ['SELECT', 'Selecionar (SELECT)'],
  ] },
  { id: 'pad', title: 'Botões extra do comando', context: 'game', actions: [
    ['X', 'Botão X'], ['Y', 'Botão Y'], ['L', 'Gatilho L'], ['R', 'Gatilho R'], ['L2', 'Gatilho L2'], ['R2', 'Gatilho R2'],
  ] },
  { id: 'system', title: 'Sistema e emulador', context: 'game', actions: [
    ['save', 'Gravar estado'], ['load', 'Carregar estado'], ['restart', 'Reiniciar jogo'], ['fs', 'Ecrã inteiro'],
    ['sound', 'Áudio / silenciar'], ['ff', 'Avanço rápido', 'mode'], ['menu', 'Abrir menu rápido (≡)'], ['pause', 'Pausa da app'], ['exit', 'Sair do jogo'],
  ] },
  { id: 'ui', title: 'Interface e atalhos', context: 'app', actions: [
    ['confirm', 'Confirmar'], ['back', 'Voltar / cancelar'], ['chat', 'Abrir chat / notas (IA)'], ['map', 'Alternar janela / mapa'],
  ] },
];
// o menu rápido (≡) abre-se dentro e fora dos jogos: choca com as teclas dos dois contextos
export const CONTEXT_OF = (() => { const m = { menu: 'both' }; SECTIONS.forEach((s) => s.actions.forEach(([id]) => { if (!m[id]) m[id] = s.context; })); return m; })();
export const sameContext = (a, b) => CONTEXT_OF[a] === 'both' || CONTEXT_OF[b] === 'both' || CONTEXT_OF[a] === CONTEXT_OF[b];
export const PAD_ACTIONS = Object.keys(DEFAULT_PAD);

export function loadControlsCfg() { try { return JSON.parse(localStorage.getItem(CONTROLS_KEY)) || {}; } catch { return {}; } }
// Perfis: GERAL (keys/pad) vale para todos os sistemas; sys[<sistema>] = { keys, pad } só com as teclas que esse sistema muda.
/** Configuração guardada inteira: { keys, pad, modes, sys } (gerais já com os valores por omissão). */
export function getAllBindings() {
  const c = loadControlsCfg();
  return { keys: { ...DEFAULT_KEYS, ...(c.keys || {}) }, pad: { ...DEFAULT_PAD, ...(c.pad || {}) }, modes: { ...DEFAULT_MODES, ...(c.modes || {}) }, sys: c.sys && typeof c.sys === 'object' ? c.sys : {},
    games: c.games && typeof c.games === 'object' ? c.games : {} }; // games: teclas dos jogos do SteelDeck (gameKeys.js)
}
/** Teclas efetivas de um sistema (GERAL + o que esse sistema muda). Sem sistema: só as gerais. */
export function effectiveBindings(all, systemId) {
  const own = (systemId && all.sys && all.sys[systemId]) || {};
  return { keys: { ...all.keys, ...(own.keys || {}) }, pad: { ...all.pad, ...(own.pad || {}) }, modes: all.modes };
}
export const getBindings = (systemId) => effectiveBindings(getAllBindings(), systemId);
/** Guarda teclas, comando, modos e perfis por sistema (a disposição dos botões no ecrã fica como estava) e avisa quem está a usar. */
export function saveBindings({ keys, pad, modes, sys, games }) {
  const c = loadControlsCfg();
  const next = { ...c, keys, pad, modes, sys: sys || c.sys || {}, games: games || c.games || {} };
  localStorage.setItem(CONTROLS_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(CONTROLS_CHANGED));
}

// nome curto e legível de uma tecla/botão
const NAMES = { Space: 'SPACE', Enter: 'ENTER', Escape: 'ESC', Backspace: '⌫', Tab: 'TAB', CapsLock: 'CAPS', ShiftLeft: 'LSHIFT', ShiftRight: 'RSHIFT',
  ControlLeft: 'LCTRL', ControlRight: 'RCTRL', AltLeft: 'LALT', AltRight: 'ALTGR', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: 'Ç', Quote: "'", Comma: ',', Period: '.', Slash: '/',
  IntlBackslash: '<', Insert: 'INS', Delete: 'DEL', Home: 'HOME', End: 'END', PageUp: 'PGUP', PageDown: 'PGDN', NumpadEnter: 'NUM ENTER',
  Mouse0: 'RATO ESQ', Mouse1: 'RATO MEIO', Mouse2: 'RATO DIR', Mouse3: 'RATO 4', Mouse4: 'RATO 5' };
export function keyLabel(code) {
  if (!code) return '';
  if (NAMES[code]) return NAMES[code];
  return code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'NUM ').toUpperCase();
}
export const padLabel = (i) => (i == null || i < 0 ? '' : ({ 0: 'Ⓐ 0', 1: 'Ⓑ 1', 2: 'Ⓧ 2', 3: 'Ⓨ 3', 4: 'LB 4', 5: 'RB 5', 6: 'LT 6', 7: 'RT 7', 8: 'SELECT 8', 9: 'START 9', 12: '▲ 12', 13: '▼ 13', 14: '◀ 14', 15: '▶ 15' }[i] || `BTN ${i}`));

/** Teclas que não se podem atribuir (o sistema ou o browser usam-nas). Devolve o motivo ou null. */
export function reservedReason(code) {
  if (/^F([1-9]|1[0-2])$/.test(code)) return 'As teclas F1–F12 estão reservadas pelo sistema e pelo browser.';
  if (code === 'Escape') return 'ESC está reservada para cancelar e voltar.';
  if (/^(Meta|OS)/.test(code) || code === 'ContextMenu' || code === 'PrintScreen' || code === 'Fn') return 'Esta tecla é do sistema operativo.';
  if (code === 'Mouse0' || code === 'Mouse2') return 'Os botões esquerdo e direito do rato servem para clicar na app.';
  return null;
}
