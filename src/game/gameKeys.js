// Teclas dos jogos do SteelDeck (os jogos feitos para a app, não as ROMs). Aparecem no ecrã AJUSTAR CONTROLOS (PC),
// separador TECLADO E RATO › Perfil, cada um com as suas ações. Para um jogo novo aparecer na lista basta juntar aqui
// a entrada dele (id, nome e ações com as teclas de origem) e ler as teclas com gameAction(id, e.code).
// As teclas mudadas pelo jogador ficam em sd_emu_controls_v1 › games[id][ação] (só as que mudam) e os jogos abertos
// passam logo a usar as novas (CONTROLS_CHANGED).
import { loadControlsCfg, CONTROLS_CHANGED } from './roms/bindings';

const DIRS = (up = 'Cima', down = 'Baixo', left = 'Esquerda', right = 'Direita') => [
  ['up', up, ['ArrowUp', 'KeyW']], ['down', down, ['ArrowDown', 'KeyS']],
  ['left', left, ['ArrowLeft', 'KeyA']], ['right', right, ['ArrowRight', 'KeyD']],
];

/** jogos e ações: [id da ação, nome, teclas de origem (até 2, códigos KeyboardEvent.code)] */
export const GAME_KEYS = [
  { id: 'atomicdrag', label: 'AtomicDrag', actions: [
    ...DIRS('Direcional cima / acelerador', 'Direcional baixo', 'Direcional esquerda', 'Direcional direita'),
    ['plus', 'Botão + (confirmar / subir mudança)', ['Enter', 'ShiftRight']],
    ['minus', 'Botão − (voltar / descer mudança)', ['Backspace', 'Escape']],
    ['n2o', 'Botão N2O (nitro, segurar)', ['Space', 'ShiftLeft']],
    ['exit', 'SAIR', []], ['pause', 'PAUSA', ['KeyP']], ['sound', 'SOM', ['KeyM']], ['screen', 'ECRÃ (ecrã inteiro)', ['KeyF']],
  ] },
  { id: 'erawar', label: 'Guerra das Eras', actions: [
    ['train1', 'Treinar tropa 1', ['Digit1', 'Numpad1']], ['train2', 'Treinar tropa 2', ['Digit2', 'Numpad2']], ['train3', 'Treinar tropa 3', ['Digit3', 'Numpad3']],
    ['special', 'Ataque especial', ['KeyQ']], ['evolve', 'Evoluir de era', ['KeyE']], ['turret', 'Comprar torre', ['KeyT']],
    ['pause', 'Pausa', ['KeyP', 'Escape']],
  ] },
  { id: 'space', label: 'Patrulha Estelar', actions: [
    ...DIRS(), ['fire', 'DISPARO (manter = automático)', ['Space', 'KeyJ']], ['alt', 'LASER', ['KeyX', 'KeyK']],
    ['ok', 'PAUSA / começar', ['Enter', 'KeyP']], ['back', 'SAIR', ['Escape', 'Backspace']], ['mute', 'SOM', ['KeyM']],
  ] },
  { id: 'snake', label: 'Cobra', actions: [
    ...DIRS(), ['fire', 'Começar', ['Space', 'KeyJ']],
    ['ok', 'PAUSA / começar', ['Enter', 'KeyP']], ['back', 'SAIR', ['Escape', 'Backspace']], ['mute', 'SOM', ['KeyM']],
  ] },
  { id: 'pinball', label: 'FlipperScrap', actions: [
    ['L', 'Flipper esquerdo', ['ArrowLeft', 'ShiftLeft']], ['R', 'Flipper direito', ['ArrowRight', 'ShiftRight']],
    ['plunge', 'Lançador (manter e largar)', ['ArrowDown', 'Space']],
    ['nudgeL', 'Abanar a mesa para a esquerda', ['KeyZ']], ['nudgeR', 'Abanar a mesa para a direita', ['KeyX']], ['nudgeUp', 'Abanar a mesa para cima', ['KeyW']],
    ['restart', 'Recomeçar', ['KeyR']], ['pause', 'Pausa', ['KeyP']], ['sound', 'Som', ['KeyM']], ['exit', 'Sair', ['Escape']],
  ] },
];
export const GAME_KEY = Object.fromEntries(GAME_KEYS.map((g) => [g.id, g]));

/** teclas de origem de um jogo: { ação: [códigos] } */
export const defaultGameKeys = (id) => Object.fromEntries((GAME_KEY[id]?.actions || []).map(([a, , k]) => [a, k.slice()]));

/** teclas efetivas de um jogo (origem + o que o jogador mudou), a partir da configuração inteira (ou da guardada) */
export function effectiveGameKeys(id, games = loadControlsCfg().games) {
  const own = (games && games[id]) || {};
  const out = defaultGameKeys(id);
  Object.keys(out).forEach((a) => { if (Array.isArray(own[a])) out[a] = own[a].slice(0, 2); });
  return out;
}

// tabela tecla -> ação por jogo, refeita quando os controlos mudam
let cache = {};
if (typeof window !== 'undefined') {
  window.addEventListener(CONTROLS_CHANGED, () => { cache = {}; });
  window.addEventListener('storage', () => { cache = {}; });
}
function mapOf(id) {
  if (!cache[id]) {
    const m = {}; const k = effectiveGameKeys(id);
    Object.entries(k).forEach(([a, codes]) => codes.forEach((c) => { if (c && !m[c]) m[c] = a; }));
    cache[id] = m;
  }
  return cache[id];
}
/** ação do jogo `id` para a tecla `code` (KeyboardEvent.code), ou null */
export const gameAction = (id, code) => mapOf(id)[code] || null;
