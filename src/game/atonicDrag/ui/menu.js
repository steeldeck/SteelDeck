// AtomicDrag — lista de botões de um ecrã com um selecionado (foco). O direcional muda o foco; + ou toque escolhe.
import { inRect } from './draw';

const STEP = { left: [-1, 'h'], right: [1, 'h'], up: [-1, 'v'], down: [1, 'v'] };

/** items: [{ id, x, y, w, h, ... }]; axis 'h' (esquerda/direita) ou 'v' (cima/baixo); wrap: do último volta ao primeiro */
export function createMenu(items, { axis = 'h', wrap = true, focus = 0 } = {}) {
  let i = focus;
  return {
    items,
    get focus() { return i; },
    set focus(v) { i = Math.max(0, Math.min(items.length - 1, v)); },
    current: () => items[i],
    /** move o foco; devolve true se mudou */
    move(dir) {
      const s = STEP[dir]; if (!s || s[1] !== axis) return false;
      const n = items.length; const next = wrap ? (i + s[0] + n) % n : Math.max(0, Math.min(n - 1, i + s[0]));
      const changed = next !== i; i = next; return changed;
    },
    /** índice do botão no ponto p (coordenadas do jogo), ou -1 */
    hit: (p) => items.findIndex((b) => inRect(p, b)),
  };
}
