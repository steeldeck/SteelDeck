// AtomicDrag — MENU RACE (Partes 8-9, imagem 2 de referência). Abre ao carregar em Race na Garagem.
//   Cabeçalho: RACE, saldo e o resumo do carro em uso (NOME · POWER · STREET · N GEARS · 1/4 MILE)
//   ADVERSÁRIO   IA FÁCIL · IA MÉDIA · IA PRO (por baixo: limites da aposta, upgrades e carros possíveis dessa IA)
//   TRANSMISSÃO  MANUAL · AUTO
//   VOLTAR (Garagem) · OPÇÕES DE JOGO (sorteia o rival da IA e abre o ecrã VS, onde se escolhe a aposta)
// Consola: Direcional cima/baixo muda de linha, esquerda/direita muda a escolha da linha; + passa à linha seguinte e, nos
// botões, escolhe; − volta à Garagem. Toque: diretamente em cada botão.
import { roundRect, inRect, FOCUS, MONEY, formatMoney } from '../ui/draw';
import { LABEL, DISPLAY, capFont, spacing } from '../ui/fonts';
import { drawDarkGarage, drawDarkPanel } from '../ui/backdrop';
import { carById } from '../state/cars';
import { powerOf } from '../state/upgrades';
import { maxGearOf } from '../state/race';
import { AI_PROFILES, DIFFICULTIES, aiProfile } from '../state/ai';
import { buildMatch } from '../state/bets';
import { preloadTrack } from '../ui/track';

const OX = 340; const OW = 434; // coluna das opções
const row3 = (y) => [0, 1, 2].map((i) => ({ x: OX + i * ((OW - 16) / 3 + 8), y, w: (OW - 16) / 3, h: 40 }));
const row2 = (y) => [0, 1].map((i) => ({ x: OX + i * ((OW - 8) / 2 + 8), y, w: (OW - 8) / 2, h: 40 }));
const B = {
  diff: row3(120), trans: row2(216),
  back: { x: OX, y: 437, w: (OW - 8) / 2, h: 47 }, next: { x: OX + (OW - 8) / 2 + 8, y: 437, w: (OW - 8) / 2, h: 47 },
};
const ROWS = ['diff', 'trans', 'buttons'];
const LABELS = { diff: 'ADVERSÁRIO', trans: 'TRANSMISSÃO' };
const MODES = ['MANUAL', 'AUTO'];
const BASE_POWER = 300;
const money$ = (n) => `$ ${Math.floor(n).toLocaleString('en-US')}`;
const rangeText = (P) => `APOSTA ${money$(P.bet.min)} – ${Number.isFinite(P.bet.max) ? money$(P.bet.max) : 'SALDO'}`;
const lvText = (P) => (P.upgrade[0] === P.upgrade[1] ? `UPGRADES LV ${P.upgrade[0]}/5` : `UPGRADES LV ${P.upgrade[0]}–${P.upgrade[1]}/5`);

/** botão de menu (opção laranja quando escolhida, contorno laranja quando tem o foco) */
export function menuButton(ctx, b, text, { sel = false, focus = false, color = null, dim = false, size = 14 } = {}) {
  ctx.fillStyle = color || (sel ? '#ff6b00' : '#1e2128'); roundRect(ctx, b.x, b.y, b.w, b.h, 8); ctx.fill();
  if (!color && !sel) { ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 1; ctx.stroke(); }
  if (focus) { ctx.strokeStyle = FOCUS; ctx.lineWidth = 3; roundRect(ctx, b.x - 3, b.y - 3, b.w + 6, b.h + 6, 10); ctx.stroke(); }
  ctx.fillStyle = dim ? '#5d626c' : '#fff'; ctx.font = `800 ${size}px ${LABEL}`; spacing(ctx, size < 11 ? 1 : 1.4);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, b.x + b.w / 2, b.y + b.h / 2 + 1);
  ctx.textBaseline = 'alphabetic';
}

export function createRaceSetup(game) {
  let row = 2; let col = 1; // foco: linha e (nos botões) coluna
  const st = () => game.store.get();
  const back = () => { game.blip('back'); game.go('GARAGE'); };
  const next = () => { game.match = buildMatch(st()); game.blip('ok'); game.go('VS'); };
  function setDiff(id) { if (id === st().botDifficulty) return; game.store.set({ botDifficulty: id }); game.blip('move'); }
  function setMode(m) { if (m === st().transmissionMode) return; game.store.set({ transmissionMode: m }); game.blip('move'); }
  function side(dir) {
    const s = st(); const r = ROWS[row];
    const shift = (list, cur, fn) => { const k = list.indexOf(cur) + dir; if (k >= 0 && k < list.length) fn(list[k]); };
    if (r === 'diff') shift(DIFFICULTIES, s.botDifficulty, setDiff);
    else if (r === 'trans') shift(MODES, s.transmissionMode, setMode);
    else { const c = Math.max(0, Math.min(1, col + dir)); if (c !== col) { col = c; game.blip('move'); } }
  }
  const move = (dir) => { const r = Math.max(0, Math.min(ROWS.length - 1, row + dir)); if (r !== row) { row = r; game.blip('move'); } };

  return {
    enter() { row = 2; col = 1; preloadTrack(); },
    action(act) {
      if (act === 'up' || act === 'down') { move(act === 'up' ? -1 : 1); return true; }
      if (act === 'left' || act === 'right') { side(act === 'left' ? -1 : 1); return true; }
      if (act === 'plus') { if (ROWS[row] === 'buttons') { if (col === 0) back(); else next(); } else move(1); return true; }
      if (act === 'minus') { back(); return true; }
      return true;
    },
    pointerDown() {},
    click(p) {
      const hit = (b) => inRect(p, b);
      let i = B.diff.findIndex(hit); if (i >= 0) { row = 0; setDiff(DIFFICULTIES[i]); return; }
      i = B.trans.findIndex(hit); if (i >= 0) { row = 1; setMode(MODES[i]); return; }
      if (hit(B.back)) { row = 2; col = 0; back(); return; }
      if (hit(B.next)) { row = 2; col = 1; next(); }
    },
    draw(ctx) {
      const s = st(); const P = aiProfile(s.botDifficulty);
      drawDarkGarage(ctx);
      drawDarkPanel(ctx, 153, 25, 654, 492, 14);
      // título, carro em uso e saldo
      ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; spacing(ctx, 1.5);
      ctx.fillStyle = '#fff'; ctx.font = capFont(ctx, 400, DISPLAY, 22, 'italic'); ctx.fillText('RACE', 189, 68);
      ctx.font = capFont(ctx, 400, DISPLAY, 11); ctx.fillStyle = '#ff8a2a'; spacing(ctx, 1.2);
      ctx.fillText(`${carById(s.equippedCar).name}  ·  ${powerOf(BASE_POWER, s.upgrades)}  ·  STREET  ·  ${maxGearOf(s.equippedCar)} GEARS  ·  1/4 MILE`, 189, 94);
      ctx.textAlign = 'right'; ctx.font = `700 20px ${LABEL}`; spacing(ctx, 0.5); ctx.fillStyle = MONEY;
      ctx.fillText(formatMoney(s.money), 771, 68);
      const label = (key, y) => {
        ctx.textAlign = 'left'; ctx.font = `700 12px ${LABEL}`; spacing(ctx, 1.6);
        ctx.fillStyle = ROWS[row] === key ? '#ffffff' : '#9aa1ad'; ctx.fillText(LABELS[key], 189, y);
      };
      // ADVERSÁRIO
      label('diff', 145);
      DIFFICULTIES.forEach((id, i) => menuButton(ctx, B.diff[i], AI_PROFILES[id].label, { sel: id === s.botDifficulty, focus: row === 0 && id === s.botDifficulty, size: 13 }));
      ctx.textAlign = 'center'; ctx.font = `600 10.5px ${LABEL}`; spacing(ctx, 0.8); ctx.fillStyle = '#8d939e';
      ctx.fillText(`${rangeText(P)}  ·  ${lvText(P)}`, OX + OW / 2, 179);
      ctx.fillText(`CARROS: ${P.cars.map((id) => carById(id).name).join(' · ')}`, OX + OW / 2, 195);
      // TRANSMISSÃO
      label('trans', 241);
      MODES.forEach((m, i) => menuButton(ctx, B.trans[i], m, { sel: m === s.transmissionMode, focus: row === 1 && m === s.transmissionMode }));
      // VOLTAR · OPÇÕES DE JOGO
      menuButton(ctx, B.back, 'VOLTAR', { color: '#93212a', focus: row === 2 && col === 0 });
      menuButton(ctx, B.next, 'OPÇÕES DE JOGO', { color: '#1f9d4f', focus: row === 2 && col === 1 });
      ctx.textAlign = 'left'; spacing(ctx, 0);
    },
  };
}
