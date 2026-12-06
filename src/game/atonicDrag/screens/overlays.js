// AtomicDrag — camadas por cima do ecrã atual: PAUSA, confirmação do SAIR e avisos curtos.
import { drawButton, roundRect, FONT } from '../ui/draw';
import { createMenu } from '../ui/menu';
import { W, H } from '../engine/view';

export function drawPause(ctx) {
  ctx.fillStyle = 'rgba(0,0,0,0.62)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `900 76px ${FONT}`;
  ctx.fillText('PAUSA', W / 2, H / 2);
}

/** janela "voltar à garagem?" — direcional muda entre SIM e NÃO, + confirma, − cancela. sub: 2.ª linha (aviso, a vermelho) */
export function createConfirm({ text, sub = '', onYes, onNo, blip }) {
  const menu = createMenu([
    { id: 'YES', label: 'SIM', x: W / 2 - 160, y: 300, w: 150, h: 56 },
    { id: 'NO', label: 'NÃO', x: W / 2 + 10, y: 300, w: 150, h: 56 },
  ], { focus: 1 });
  const pick = (b) => { if (b.id === 'YES') { blip('ok'); onYes(); } else { blip('back'); onNo(); } };
  return {
    action(act) {
      if (act === 'plus') pick(menu.current());
      else if (act === 'minus') { blip('back'); onNo(); } else if (menu.move(act)) blip('move');
    },
    pointerDown(p) { const i = menu.hit(p); if (i >= 0) menu.focus = i; },
    click(p) { const i = menu.hit(p); if (i >= 0) { menu.focus = i; pick(menu.current()); } },
    draw(ctx, t) {
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0, 0, W, H);
      roundRect(ctx, W / 2 - 230, 160, 460, 230, 10); ctx.fillStyle = 'rgba(22,26,35,0.97)'; ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      let size = 30; ctx.font = `800 ${size}px ${FONT}`;
      const tw = ctx.measureText(text).width; if (tw > 420) { size = Math.max(16, (size * 420) / tw); ctx.font = `800 ${size}px ${FONT}`; }
      ctx.fillText(text, W / 2, sub ? 222 : 238);
      if (sub) {
        size = 15; ctx.font = `700 ${size}px ${FONT}`;
        const sw = ctx.measureText(sub).width; if (sw > 420) ctx.font = `700 ${Math.max(10, (size * 420) / sw)}px ${FONT}`;
        ctx.fillStyle = '#ff5a5a'; ctx.fillText(sub, W / 2, 262);
      }
      menu.items.forEach((b, i) => drawButton(ctx, b, i === menu.focus, t));
    },
  };
}

/** aviso curto em baixo, ao centro */
export function drawToast(ctx, text, alpha) {
  if (!text || alpha <= 0) return;
  ctx.save(); ctx.globalAlpha = Math.min(1, alpha);
  ctx.font = `700 20px ${FONT}`; const w = ctx.measureText(text).width + 40;
  roundRect(ctx, W / 2 - w / 2, 28, w, 42, 21); ctx.fillStyle = 'rgba(10,12,16,0.88)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, W / 2, 50);
  ctx.restore();
}
