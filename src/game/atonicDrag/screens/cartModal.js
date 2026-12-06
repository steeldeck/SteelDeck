// AtomicDrag — janela CART do Customize (como na imagem de referência): lista das alterações com o preço de cada uma
// e um X para a retirar, TOTAL, BACK e APPLY · $ total. Nada fica guardado antes do APPLY.
// APPLY: se o saldo não chega mostra INSUFFICIENT FUNDS e não compra; senão desconta, guarda o carro e os mostradores comprados.
// Controlos: direcional entre os X, BACK e APPLY; + carrega; − fecha (= BACK).
import { formatMoney, roundRect, inRect, FOCUS } from '../ui/draw';
import { LABEL, DISPLAY, capFont, spacing } from '../ui/fonts';
import { nearest } from '../ui/nav';
import { W, H } from '../engine/view';
import { canSpend, SPEND_DENY } from '../state/gameState';

const X = (v) => v * 0.48; const Y = (v) => v * 0.48 + 54;
const rect = (x0, y0, x1, y1) => ({ x: X(x0), y: Y(y0), w: X(x1 - x0), h: X(y1 - y0) });
const PANEL = rect(722, 50, 1345, 850);
const BACK = rect(765, 773, 1021, 837);
const APPLY = rect(1045, 773, 1300, 837);
const ROW_X0 = 754; const ROW_X1 = 1312; const ROW_Y = 172; const ROW_H = 71; const ROW_STEP = 82; const VISIBLE = 5;
const ORANGE = '#ff6a2a'; const RED = '#932129'; const GREEN = '#29d369';

function text(ctx, s, x, y, { cap = 8, weight = 700, family = LABEL, color = '#fff', align = 'center', ls = 0 } = {}) {
  ctx.font = capFont(ctx, weight, family, cap); spacing(ctx, ls);
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillText(s, x, y); spacing(ctx, 0);
}

export function createCartModal(game, { items, draft, revert, close }) {
  const { store } = game;
  let focusId = items().length ? 'apply' : 'back'; let top = 0;

  const total = () => items().reduce((s, it) => s + it.price, 0);
  function targets() {
    const list = items(); const out = [];
    list.slice(top, top + VISIBLE).forEach((it, k) => {
      const y = ROW_Y + k * ROW_STEP;
      out.push({ id: `x:${top + k}`, row: top + k, ...rect(1248, y + 15, 1292, y + 59) });
    });
    out.push({ id: 'back', ...BACK });
    out.push({ id: 'apply', ...APPLY, skip: !list.length });
    return out;
  }
  function keepVisible() {
    const m = /^x:(\d+)$/.exec(focusId); if (!m) return;
    const r = Number(m[1]); if (r < top) top = r; if (r >= top + VISIBLE) top = r - VISIBLE + 1;
  }
  function apply() {
    const list = items(); if (!list.length) { game.blip('deny'); return; }
    const s = store.get(); const sum = total();
    if (!canSpend(s.money, sum)) { game.blip('deny'); game.say(SPEND_DENY); return; }
    const d = draft();
    store.set({ money: s.money - sum, customization: { ...d }, ownedGauges: [...new Set([...s.ownedGauges, d.gaugeStyle])] });
    game.sfx('spray'); game.say('CHANGES APPLIED'); close();
  }
  function press(t) {
    if (!t) return;
    if (t.id === 'back') { game.blip('back'); close(); return; }
    if (t.id === 'apply') { apply(); return; }
    const it = items()[t.row]; if (!it) return;
    revert(it.keys); game.blip('back');
    const n = items().length;
    if (!n) focusId = 'back';
    else { const r = Math.min(t.row, n - 1); focusId = `x:${r}`; top = Math.max(0, Math.min(top, n - VISIBLE)); keepVisible(); }
  }

  return {
    action(act) {
      if (act === 'minus') { game.blip('back'); close(); return; }
      const ts = targets(); const i = Math.max(0, ts.findIndex((t) => t.id === focusId));
      if (act === 'plus') { press(ts[i]); return; }
      if (act === 'up' || act === 'down') { // a lista pode ter mais linhas do que as que cabem: desliza
        const m = /^x:(\d+)$/.exec(focusId); const n = items().length;
        if (m) {
          const r = Number(m[1]) + (act === 'down' ? 1 : -1);
          if (r >= 0 && r < n) { focusId = `x:${r}`; keepVisible(); game.blip('move'); return; }
          if (act === 'down') { focusId = 'apply'; game.blip('move'); }
          return;
        }
        if (act === 'up' && n) { focusId = `x:${Math.min(n - 1, top + VISIBLE - 1)}`; keepVisible(); game.blip('move'); }
        return;
      }
      const j = nearest(ts, i, act); if (j >= 0) { focusId = ts[j].id; game.blip('move'); }
    },
    pointerDown(p) { const t = targets().find((it) => !it.skip && inRect(p, it)); if (t) focusId = t.id; },
    click(p) {
      if (!inRect(p, PANEL)) { game.blip('back'); close(); return; }
      const t = targets().find((it) => !it.skip && inRect(p, it)); if (t) { focusId = t.id; press(t); }
    },
    draw(ctx, t) {
      ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(0, 0, W, H);
      roundRect(ctx, PANEL.x, PANEL.y, PANEL.w, PANEL.h, 6); ctx.fillStyle = 'rgba(14,11,11,0.88)'; ctx.fill();
      const cx = PANEL.x + PANEL.w / 2;
      text(ctx, 'CART', cx, Y(93) + 6, { cap: 12, weight: 400, family: DISPLAY, ls: 1, color: '#f6f3ea' });
      text(ctx, 'Review your changes. Nothing saves until you apply.', cx, Y(138) + 2.8, { cap: 5.6, weight: 600, color: '#a9b0bb' });
      const list = items();
      if (!list.length) text(ctx, 'YOUR CART IS EMPTY', cx, Y(400), { cap: 8, weight: 800, ls: 1, color: '#8d939c' });
      const ts = targets();
      list.slice(top, top + VISIBLE).forEach((it, k) => {
        const y = ROW_Y + k * ROW_STEP; const r = rect(ROW_X0, y, ROW_X1, y + ROW_H);
        roundRect(ctx, r.x, r.y, r.w, r.h, 4.8); ctx.fillStyle = '#161e1e'; ctx.fill();
        text(ctx, it.name, X(765), Y(y + 32), { cap: 8, weight: 800, ls: 0.5, align: 'left' });
        text(ctx, it.detail, X(765), Y(y + 62), { cap: 6, weight: 700, ls: 0.4, align: 'left', color: '#a0a6ae' });
        text(ctx, formatMoney(it.price), X(1223), Y(y + 44), { cap: 8, weight: 800, ls: 0.4, align: 'right', color: ORANGE });
        const xb = rect(1248, y + 15, 1292, y + 59);
        roundRect(ctx, xb.x, xb.y, xb.w, xb.h, 4.4); ctx.fillStyle = RED; ctx.fill();
        text(ctx, 'X', xb.x + xb.w / 2, xb.y + xb.h / 2 + 3.4, { cap: 6.8, weight: 800 });
      });
      if (list.length > VISIBLE) { // indicação de que há mais linhas
        const more = `${top + 1}-${Math.min(list.length, top + VISIBLE)} / ${list.length}`;
        text(ctx, more, X(1312), Y(ROW_Y + VISIBLE * ROW_STEP) + 2, { cap: 5, weight: 700, align: 'right', color: '#8d939c' });
      }
      text(ctx, `TOTAL  ·  ${formatMoney(total())}`, cx, Y(646), { cap: 10, weight: 700, ls: 0.6, color: ORANGE });
      roundRect(ctx, BACK.x, BACK.y, BACK.w, BACK.h, 5.6); ctx.fillStyle = RED; ctx.fill();
      text(ctx, 'BACK', BACK.x + BACK.w / 2 + 0.5, BACK.y + BACK.h / 2 + 4, { cap: 8, weight: 800, ls: 1 });
      roundRect(ctx, APPLY.x, APPLY.y, APPLY.w, APPLY.h, 5.6); ctx.fillStyle = list.length ? GREEN : '#2a2e3a'; ctx.fill();
      text(ctx, `APPLY  ·  ${formatMoney(total())}`, APPLY.x + APPLY.w / 2 + 0.5, APPLY.y + APPLY.h / 2 + 4, { cap: 8, weight: 800, ls: 1, color: list.length ? '#12361f' : '#6c727c' });
      const f = ts.find((it) => it.id === focusId);
      if (f) {
        ctx.save(); ctx.shadowColor = FOCUS; ctx.shadowBlur = 10 + 6 * (0.5 + 0.5 * Math.sin(t * 5));
        roundRect(ctx, f.x - 2, f.y - 2, f.w + 4, f.h + 4, 6.5); ctx.lineWidth = 2.2; ctx.strokeStyle = '#ffffff'; ctx.stroke(); ctx.restore();
      }
    },
  };
}
