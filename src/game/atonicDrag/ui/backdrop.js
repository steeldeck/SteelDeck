// AtonicDrag — fundo dos ecrãs Menu Race e VS (imagens de referência do ecrã LOADING TRACK): a garagem às escuras, com
// um vinhetado, e o painel escuro de cantos redondos por cima.
import { img } from './assets';
import { roundRect } from './draw';
import { W, H } from '../engine/view';
import garageUrl from '../assets/garage.jpg';

export function drawDarkGarage(ctx) {
  const bg = img(garageUrl);
  if (bg.ok) ctx.drawImage(bg, 0, 0, W, H); else { ctx.fillStyle = '#15161a'; ctx.fillRect(0, 0, W, H); }
  ctx.fillStyle = 'rgba(8,9,12,0.74)'; ctx.fillRect(0, 0, W, H);
  const v = ctx.createRadialGradient(W / 2, H * 0.48, H * 0.25, W / 2, H * 0.5, W * 0.62);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.6)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
}
/** painel escuro (como o das imagens de referência) */
export function drawDarkPanel(ctx, x, y, w, h, r = 12) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 24;
  ctx.fillStyle = 'rgba(17,17,20,0.93)'; roundRect(ctx, x, y, w, h, r); ctx.fill();
  ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.restore();
}
