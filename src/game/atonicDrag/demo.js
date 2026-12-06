// AtonicDrag — DEMO para o cartão do jogo na app: parte de uma corrida entre duas IAs sorteadas (screens/race.js em modo
// demo), a repetir sozinha, sem som e sem mexer no dinheiro nem nos recordes. Nítida em qualquer tamanho (view.js).
import { createView, startLoop } from './engine/view';
import { createRace } from './screens/race';
import { loadFonts } from './ui/fonts';

export function mountAtonicDragDemo(canvas) {
  loadFonts();
  const noop = () => {};
  const game = { blip: noop, sfx: noop, gas: () => false, go: noop, store: { get: () => ({}), set: noop }, match: null };
  const view = createView(canvas);
  const race = createRace(game, { demo: true });
  race.enter();
  let t = 0; let visible = true;
  // fora do ecrã (ou com a app escondida) não gasta bateria
  const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(([e]) => { visible = e.isIntersecting; }) : null;
  io?.observe(canvas);
  const stop = startLoop((dt) => {
    if (!visible || document.hidden) return;
    t += dt; view.begin(); race.draw(view.ctx, t, view.scale);
  });
  return () => { stop(); io?.disconnect(); view.destroy(); };
}
