// AtonicDrag — ecrã VS / APOSTA (Partes 8-9, imagem 3 de referência). Abre em OPÇÕES DE JOGO (Menu Race) com o rival já
// sorteado (game.match): garagem às escuras, painel ao centro com "LOADING TRACK...", "NOME · POWER · STREET  VS  NOME ·
// POWER · STREET" (o jogador com o nome do carro, o rival com um nome sorteado), a tabela PART / YOU / EDGE / RIVAL e a
// APOSTA. Carro do jogador no canto de baixo à esquerda e o do rival à direita, virados um para o outro, sem tapar o texto.
//   APOSTA  DINHEIRO · CARRO
//   VALOR   MIN · − · $ valor · + · MAX (dentro dos limites da IA e nunca acima do saldo); com CARRO, o aviso do risco
//   VOLTAR (Menu Race) · INICIAR CORRIDA (fixa a aposta; com CARRO pede confirmação; a corrida começa quando a pista
//   acabar de carregar)
// Consola: cima/baixo muda de linha, esquerda/direita muda a escolha; + carrega no botão com o foco; − volta ao Menu Race.
import { roundRect, inRect, FOCUS } from '../ui/draw';
import { LABEL, DISPLAY, capFont, spacing } from '../ui/fonts';
import { drawDarkGarage, drawDarkPanel } from '../ui/backdrop';
import { drawCar34, preloadCar34 } from '../ui/car34';
import { preloadTrack, trackProgress } from '../ui/track';
import { W } from '../engine/view';
import { carById } from '../state/cars';
import { powerOf, levelOf } from '../state/upgrades';
import { BET_TYPES, BET_LABEL, betRange, clampBet, stepBet, carBetBlock, activeBet, buildMatch } from '../state/bets';
import { createConfirm } from './overlays';

const PANEL = { x: 186, y: 36, w: 588, h: 468 };
const TABLE = { x: 232, y: 210, w: 496, h: 153 };
const PARTS = [['ENGINE', 'engine'], ['TURBO', 'turbo'], ['GEARBOX', 'transmission'], ['TIRES', 'tires'], ['WEIGHT', 'weight']];
const COL = { part: 333, you: 427, youV: 486, edge: 553, rival: 576, rivalDots: 618, dot: 12.6 };
const BX = 408; // início dos botões da aposta
const B = {
  type: [{ x: BX, y: 369, w: 101, h: 24 }, { x: BX + 106, y: 369, w: 101, h: 24 }],
  amount: [{ x: BX, y: 403, w: 28, h: 24 }, { x: BX + 32, y: 403, w: 22, h: 24 }, { x: BX + 154, y: 403, w: 22, h: 24 }, { x: BX + 180, y: 403, w: 27, h: 24 }],
  value: { x: BX + 58, y: 403, w: 92, h: 24 },
  back: { x: 337, y: 449, w: 134, h: 35 }, start: { x: 476, y: 449, w: 139, h: 35 },
};
const AMOUNT = ['MIN', '−', '+', 'MAX'];
const CARS = { left: { cx: 168, w: 300 }, right: { cx: 795, w: 300 }, ground: 488 };
const BASE_POWER = 300; // classe STREET
const ORANGE = '#ff8a2a'; const GREEN = '#3ee08f'; const RED = '#ff2d3d';
const money$ = (n) => `$ ${Math.floor(n).toLocaleString('en-US')}`;

function button(ctx, b, text, { fill = '#22252c', focus = false, dim = false, size = 9.5, color = '#fff' } = {}) {
  ctx.fillStyle = fill; roundRect(ctx, b.x, b.y, b.w, b.h, 5); ctx.fill();
  if (focus) { ctx.strokeStyle = FOCUS; ctx.lineWidth = 2.5; roundRect(ctx, b.x - 2.5, b.y - 2.5, b.w + 5, b.h + 5, 7); ctx.stroke(); }
  ctx.fillStyle = dim ? '#5d626c' : color; ctx.font = `800 ${size}px ${LABEL}`; spacing(ctx, size < 10 ? 1 : 1.3);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, b.x + b.w / 2, b.y + b.h / 2 + 0.5);
  ctx.textBaseline = 'alphabetic';
}

export function createVs(game) {
  let row = 'buttons'; let col = 1; // foco: linha ('type' | 'amount' | 'buttons') e coluna
  let starting = false; let confirm = null; let t0 = null; let shown = 0;
  const st = () => game.store.get();
  const match = () => game.match || (game.match = buildMatch(st()));
  const range = (s = st()) => betRange(s.botDifficulty, s.money);
  const hasAmount = (s = st()) => s.betType === 'MONEY' && range(s).ok;
  const rows = () => (hasAmount() ? ['type', 'amount', 'buttons'] : ['type', 'buttons']);

  const back = () => { game.blip('back'); starting = false; confirm = null; game.match = null; game.go('RACE_SETUP'); };
  function setType(type) {
    const s = st(); if (type === s.betType) return;
    const why = type === 'CAR' ? carBetBlock(s, match().rival) : null;
    if (why) { game.blip('deny'); game.say(why); return; }
    game.store.set({ betType: type }); game.blip('move');
  }
  function amountButton(i) {
    const s = st(); const r = range(s); const cur = clampBet(s.betAmount, r);
    const v = i === 0 ? r.min : i === 3 ? r.max : stepBet(cur, i === 1 ? -1 : 1, r);
    if (v === cur) { game.blip('deny'); return; }
    game.store.set({ betAmount: v }); game.blip('move');
  }
  function lock(bet) { // fixa a aposta; a corrida começa quando a pista estiver carregada (em draw)
    match().bet = bet;
    if (bet.type === 'MONEY') game.store.set({ betAmount: bet.amount });
    starting = true;
  }
  function start() {
    if (starting) return;
    const s = st(); const m = match(); const bet = activeBet(s, m.rival);
    if (bet.type === 'CAR') {
      const name = carById(bet.car).name;
      confirm = createConfirm({
        text: `APOSTAR O ${name}?`, sub: `SE PERDERES A CORRIDA, FICAS SEM O ${name}`, blip: game.blip,
        onYes: () => { confirm = null; lock(bet); }, onNo: () => { confirm = null; },
      });
      game.blip('move'); return; // a janela abre com o foco em NÃO
    }
    game.blip('ok'); lock(bet);
  }
  function move(dir) {
    const list = rows(); const k = Math.max(0, Math.min(list.length - 1, list.indexOf(row) + dir));
    if (list[k] === row) return;
    row = list[k]; col = row === 'type' ? 0 : row === 'amount' ? 2 : 1; game.blip('move');
  }
  function side(dir) {
    if (row === 'type') { const s = st(); const k = BET_TYPES.indexOf(s.betType) + dir; if (k >= 0 && k < BET_TYPES.length) setType(BET_TYPES[k]); return; }
    const n = row === 'amount' ? AMOUNT.length : 2; const c = Math.max(0, Math.min(n - 1, col + dir));
    if (c !== col) { col = c; game.blip('move'); }
  }
  function press() {
    if (row === 'type') { move(1); return; }
    if (row === 'amount') { amountButton(col); return; }
    if (col === 0) back(); else start();
  }

  function dots(ctx, x0, y, lv) {
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i < lv ? '#ff5a1f' : '#26282e';
      ctx.beginPath(); ctx.arc(x0 + i * COL.dot, y, 4.6, 0, Math.PI * 2); ctx.fill();
    }
  }
  function drawTable(ctx, s, rv) {
    ctx.fillStyle = 'rgba(24,25,30,0.95)'; roundRect(ctx, TABLE.x, TABLE.y, TABLE.w, TABLE.h, 8); ctx.fill();
    ctx.font = `600 8.5px ${LABEL}`; spacing(ctx, 0.6); ctx.fillStyle = '#8d929c'; ctx.textAlign = 'left';
    ctx.fillText('PART', COL.part, 223); ctx.fillText('YOU', COL.you - 4, 223); ctx.fillText('RIVAL', COL.rival, 223);
    ctx.textAlign = 'center'; ctx.fillText('EDGE', COL.edge, 223);
    PARTS.forEach(([label, key], i) => {
      const y = 243 + i * 25.5; const a = levelOf(s.upgrades, key); const b = levelOf(rv.upgrades, key); const e = a - b;
      ctx.textAlign = 'left'; ctx.font = `700 10.5px ${LABEL}`; spacing(ctx, 0.3); ctx.fillStyle = '#eef0f3';
      ctx.fillText(label, COL.part, y + 4);
      dots(ctx, COL.you, y, a); dots(ctx, COL.rivalDots, y, b);
      ctx.font = `700 10px ${LABEL}`;
      ctx.fillStyle = e < 0 ? '#9a9ea6' : '#eef0f3'; ctx.fillText(`${a}/5`, COL.youV, y + 4);
      ctx.fillStyle = e > 0 ? '#9a9ea6' : '#eef0f3'; ctx.fillText(`${b}/5`, COL.rival, y + 4);
      ctx.textAlign = 'center'; ctx.fillStyle = e < 0 ? '#ff4d4d' : e > 0 ? GREEN : '#c9ccd2';
      ctx.fillText(e > 0 ? `+${e}` : `${e}`, COL.edge, y + 4);
    });
  }
  function drawBet(ctx, s, rv, t) {
    ctx.fillStyle = 'rgba(22,23,28,0.92)'; roundRect(ctx, 327, 363, 296, 131, 8); ctx.fill();
    const label = (text, y, on) => {
      ctx.textAlign = 'left'; ctx.font = `700 8px ${LABEL}`; spacing(ctx, 1.4); ctx.fillStyle = on ? '#ffffff' : '#7d828c';
      ctx.fillText(text, 337, y);
    };
    const carWhy = carBetBlock(s, rv);
    // APOSTA: DINHEIRO · CARRO
    label('APOSTA', 384, row === 'type');
    BET_TYPES.forEach((type, i) => button(ctx, B.type[i], BET_LABEL[type], {
      fill: s.betType === type ? '#ff7a1a' : '#22252c', focus: row === 'type' && s.betType === type, dim: type === 'CAR' && !!carWhy,
    }));
    // VALOR (dinheiro) ou o risco (carro)
    const r = range(s);
    if (s.betType === 'CAR') {
      label('RISCO', 418, false);
      ctx.textAlign = 'center'; ctx.font = `800 9px ${LABEL}`; spacing(ctx, 0.8); const mid = BX + 103.5;
      ctx.fillStyle = GREEN; ctx.fillText(`SE GANHARES: + ${carById(rv.car).name}`, mid, 412);
      ctx.fillStyle = '#ff5a5a'; ctx.fillText(`SE PERDERES: − ${carById(s.equippedCar).name}`, mid, 425);
    } else if (!r.ok) {
      label('VALOR', 418, false);
      ctx.textAlign = 'center'; ctx.font = `800 9px ${LABEL}`; spacing(ctx, 0.8); ctx.fillStyle = '#ff5a5a';
      ctx.fillText(`SALDO INSUFICIENTE · MÍNIMO ${money$(r.min)}`, BX + 103.5, 412);
      ctx.fillStyle = '#9aa1ad'; ctx.fillText('CORRES SEM APOSTA', BX + 103.5, 425);
    } else {
      const cur = clampBet(s.betAmount, r);
      label('VALOR', 418, row === 'amount');
      AMOUNT.forEach((text, i) => {
        const off = (i < 2 && cur <= r.min) || (i >= 2 && cur >= r.max);
        button(ctx, B.amount[i], text, { focus: row === 'amount' && col === i, dim: off, size: i === 1 || i === 2 ? 12 : 8 });
      });
      ctx.fillStyle = 'rgba(14,15,19,0.9)'; roundRect(ctx, B.value.x, B.value.y, B.value.w, B.value.h, 5); ctx.fill();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `800 11px ${LABEL}`; spacing(ctx, 0.4); ctx.fillStyle = '#ffae2e';
      ctx.fillText(money$(cur), B.value.x + B.value.w / 2, B.value.y + B.value.h / 2 + 0.5); ctx.textBaseline = 'alphabetic';
    }
    // VOLTAR · INICIAR CORRIDA
    button(ctx, B.back, 'VOLTAR', { fill: '#a3222f', focus: row === 'buttons' && col === 0, size: 11 });
    const pulse = starting ? 0.55 + 0.45 * Math.abs(Math.sin(t * 5)) : 1;
    ctx.save(); ctx.globalAlpha = pulse;
    button(ctx, B.start, 'INICIAR CORRIDA', { fill: '#1f9d4f', focus: row === 'buttons' && col === 1, size: 11 });
    ctx.restore();
  }

  return {
    enter() {
      row = 'buttons'; col = 1; starting = false; confirm = null; t0 = null; shown = 0;
      preloadTrack();
      const s = st(); const m = match(); preloadCar34(s.equippedCar); preloadCar34(m.rival.car);
      // aposta escolhida da última vez, ajustada a este rival e ao saldo
      const patch = {};
      if (s.betType === 'CAR' && carBetBlock(s, m.rival)) patch.betType = 'MONEY';
      const r = range(s); if (r.ok && clampBet(s.betAmount, r) !== s.betAmount) patch.betAmount = clampBet(s.betAmount, r);
      if (Object.keys(patch).length) game.store.set(patch);
    },
    action(act) {
      if (confirm) { confirm.action(act); return true; }
      if (act === 'minus') { back(); return true; }
      if (starting) return true;
      if (act === 'up' || act === 'down') { move(act === 'up' ? -1 : 1); return true; }
      if (act === 'left' || act === 'right') { side(act === 'left' ? -1 : 1); return true; }
      if (act === 'plus' && shown > 0.3) { press(); return true; }
      return true;
    },
    pointerDown(p) { if (confirm) confirm.pointerDown(p); },
    click(p) {
      if (confirm) { confirm.click(p); return; }
      const hit = (b) => inRect(p, b);
      if (hit(B.back)) { row = 'buttons'; col = 0; back(); return; }
      if (starting) return;
      if (hit(B.start)) { row = 'buttons'; col = 1; start(); return; }
      let i = B.type.findIndex(hit); if (i >= 0) { row = 'type'; setType(BET_TYPES[i]); return; }
      if (hasAmount()) { i = B.amount.findIndex(hit); if (i >= 0) { row = 'amount'; col = i; amountButton(i); } }
    },
    draw(ctx, t) {
      if (t0 === null) t0 = t;
      shown = t - t0;
      const s = st(); const m = match(); const rv = m.rival;
      if (starting && trackProgress() >= 1) { starting = false; game.go('RACE'); }
      if (!rows().includes(row)) { row = 'buttons'; col = 1; }
      drawDarkGarage(ctx);
      drawDarkPanel(ctx, PANEL.x, PANEL.y, PANEL.w, PANEL.h, 14);
      ctx.textBaseline = 'alphabetic';
      // LOADING TRACK...
      ctx.textAlign = 'center'; spacing(ctx, 1.2);
      ctx.save(); ctx.shadowColor = 'rgba(255,120,30,0.45)'; ctx.shadowBlur = 10;
      ctx.font = capFont(ctx, 400, DISPLAY, 14); ctx.fillStyle = ORANGE; ctx.fillText('LOADING TRACK...', W / 2, 75);
      ctx.restore();
      // NOME · POWER · STREET  VS  NOME · POWER · STREET
      const left = `${carById(s.equippedCar).name}  ·  ${powerOf(BASE_POWER, s.upgrades)}  ·  STREET`;
      const right = `${rv.name}  ·  ${powerOf(BASE_POWER, rv.upgrades)}  ·  STREET`;
      let cap = 16; spacing(ctx, 1);
      ctx.font = capFont(ctx, 400, DISPLAY, cap);
      const wMax = Math.max(ctx.measureText(left).width, ctx.measureText(right).width);
      if (wMax > 236) { cap = Math.max(10, (cap * 236) / wMax); ctx.font = capFont(ctx, 400, DISPLAY, cap); }
      ctx.fillStyle = '#f2efe8';
      ctx.textAlign = 'right'; ctx.fillText(left, W / 2 - 20, 150);
      ctx.textAlign = 'left'; ctx.fillText(right, W / 2 + 24, 150);
      ctx.save(); ctx.textAlign = 'center'; ctx.shadowColor = 'rgba(255,40,60,0.6)'; ctx.shadowBlur = 12;
      ctx.font = capFont(ctx, 400, DISPLAY, 21); ctx.fillStyle = RED; ctx.fillText('VS', W / 2 + 2, 153); ctx.restore();
      drawTable(ctx, s, rv);
      drawBet(ctx, s, rv, t);
      // carros nos cantos de baixo, virados um para o outro (por cima do painel, sem tapar o texto)
      drawCar34(ctx, s.equippedCar, s.customization, CARS.left.cx, CARS.ground, CARS.left.w, { mirror: true });
      drawCar34(ctx, rv.car, rv.look, CARS.right.cx, CARS.ground, CARS.right.w);
      if (confirm) confirm.draw(ctx, t);
      spacing(ctx, 0); ctx.textAlign = 'left';
    },
  };
}
