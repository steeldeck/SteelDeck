// AtomicDrag — HUD da corrida (Parte 7), medido na imagem 1: barra das luzes no topo (4 luzes: amarela, amarela, verde,
// vermelha) e cronómetro 00.000 no canto superior direito. Contagem (pré-corrida): Amarelo → Amarelo → Verde; o vermelho
// só acende na queima de largada. Nos lados da barra, as lâmpadas pequenas PRE-STAGE e STAGE de cada carro (jogador à
// esquerda, aro laranja como a seta do minimapa; adversário à direita, aro verde). Em baixo, a barra de temperatura dos
// pneus (só antes do verde) com a zona ideal marcada.
// O minimapa e os mostradores são os das Partes 2-5 (ui/minimap.js e ui/gauges.js).
import { roundRect } from './draw';
import { COND, LABEL, capFont, spacing } from './fonts';
import { SCALE, CAM0 } from './track';
import { PRE_RACE, tyreZone, tempC } from '../state/preRace';

const gx = (x) => (x - CAM0) * SCALE; // px da imagem 1 → ecrã
const gy = (y) => y * SCALE;
const PANEL = { x0: gx(1086), x1: gx(1879), y1: gy(100), r: gy(14) };
const TIMER = { x0: gx(2177), y1: gy(100), r: gy(14), tx: gx(2518), base: gy(73), cap: gy(54) };
const LIGHT_R = gy(48);
const LIGHT_Y = gy(40);
// ordem da imagem 1: amarela, amarela, verde, vermelha
const LIGHTS = [
  { x: gx(1325), c: ['#ffe066', '#f5c518', '#c98a0c'], off: ['#4a3d12', '#3a2f0c', '#261e07'], k: 'yellow' },
  { x: gx(1432), c: ['#ffe066', '#f5c518', '#c98a0c'], off: ['#4a3d12', '#3a2f0c', '#261e07'], k: 'yellow' },
  { x: gx(1540), c: ['#8dff8d', '#2fe62f', '#119a11'], off: ['#173d17', '#102e10', '#091d09'], k: 'green' },
  { x: gx(1648), c: ['#ff8080', '#ff2626', '#b80d0d'], off: ['#4a1414', '#3a0e0e', '#260808'], k: 'red' },
];

// lâmpadas PRE-STAGE / STAGE (px da imagem 1): jogador à esquerda das 4 luzes, adversário à direita
const BULB_R = gy(17); const BULB_Y = gy(36); const BULB_LBL = gy(82);
const BULBS = { player: { x: [gx(1150), gx(1213)], rim: '#ff7a1a' }, bot: { x: [gx(1760), gx(1823)], rim: '#2fd35a' } };

/**
 * barra das luzes. lit = { amber: 0 | 1 | 2 (amarela acesa), green, red, stage: { player: [pre, stage], bot: [pre, stage] } }
 */
export function drawLights(ctx, lit = {}) {
  ctx.save();
  ctx.fillStyle = 'rgba(52,52,58,0.93)';
  roundBottom(ctx, PANEL.x0, 0, PANEL.x1 - PANEL.x0, PANEL.y1, PANEL.r); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1; ctx.stroke();
  // contorno preto que une as 4 luzes
  ctx.fillStyle = '#0b0b0c';
  LIGHTS.forEach((l) => { ctx.beginPath(); ctx.arc(l.x, LIGHT_Y, LIGHT_R + gy(6), 0, Math.PI * 2); ctx.fill(); });
  LIGHTS.forEach((l) => {
    const on = l.k === 'yellow' ? lit.amber === (l.x === LIGHTS[0].x ? 1 : 2) : !!lit[l.k]; const c = on ? l.c : l.off;
    const g = ctx.createRadialGradient(l.x - LIGHT_R * 0.35, LIGHT_Y - LIGHT_R * 0.4, LIGHT_R * 0.1, l.x, LIGHT_Y, LIGHT_R);
    g.addColorStop(0, c[0]); g.addColorStop(0.55, c[1]); g.addColorStop(1, c[2]);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(l.x, LIGHT_Y, LIGHT_R, 0, Math.PI * 2); ctx.fill();
    if (on) { // brilho
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const h = ctx.createRadialGradient(l.x, LIGHT_Y, LIGHT_R * 0.6, l.x, LIGHT_Y, LIGHT_R * 2.1);
      h.addColorStop(0, hexA(c[1], 0.35)); h.addColorStop(1, hexA(c[1], 0));
      ctx.fillStyle = h; ctx.beginPath(); ctx.arc(l.x, LIGHT_Y, LIGHT_R * 2.1, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.28)'; // reflexo
    ctx.beginPath(); ctx.ellipse(l.x - LIGHT_R * 0.25, LIGHT_Y - LIGHT_R * 0.45, LIGHT_R * 0.45, LIGHT_R * 0.22, -0.4, 0, Math.PI * 2); ctx.fill();
  });
  // PRE-STAGE / STAGE
  const st = lit.stage || {};
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.font = `800 ${Math.round(gy(17))}px ${LABEL}`; spacing(ctx, 0.3);
  Object.entries(BULBS).forEach(([who, b]) => {
    b.x.forEach((x, i) => {
      const on = !!(st[who] || [])[i];
      ctx.fillStyle = b.rim; ctx.beginPath(); ctx.arc(x, BULB_Y, BULB_R + gy(4), 0, Math.PI * 2); ctx.fill();
      const g = ctx.createRadialGradient(x - BULB_R * 0.3, BULB_Y - BULB_R * 0.35, BULB_R * 0.1, x, BULB_Y, BULB_R);
      if (on) { g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, '#bfe6ff'); g.addColorStop(1, '#4aa8ff'); } else { g.addColorStop(0, '#2a3340'); g.addColorStop(1, '#10151c'); }
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, BULB_Y, BULB_R, 0, Math.PI * 2); ctx.fill();
      if (on) {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const h = ctx.createRadialGradient(x, BULB_Y, BULB_R * 0.5, x, BULB_Y, BULB_R * 2.4);
        h.addColorStop(0, 'rgba(120,190,255,0.45)'); h.addColorStop(1, 'rgba(120,190,255,0)');
        ctx.fillStyle = h; ctx.beginPath(); ctx.arc(x, BULB_Y, BULB_R * 2.4, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
      ctx.fillStyle = on ? '#e8f4ff' : '#9aa1ad'; ctx.fillText(i === 0 ? 'PRE' : 'STAGE', x, BULB_LBL);
    });
  });
  spacing(ctx, 0);
  ctx.restore();
}

/** aviso grande a meio, por baixo das luzes (ex.: FALSE START) */
export function drawBanner(ctx, text, color = '#e0262d') {
  ctx.save();
  ctx.font = `800 17px ${LABEL}`; spacing(ctx, 2);
  const w = ctx.measureText(text).width + 40; const x = (PANEL.x0 + PANEL.x1) / 2; const y = PANEL.y1 + 10;
  ctx.fillStyle = color; roundRect(ctx, x - w / 2, y, w, 32, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y + 17);
  spacing(ctx, 0); ctx.restore();
}

// barra de temperatura dos pneus (pré-corrida): em baixo, ao centro, entre o minimapa e os mostradores
const TT = { x: 318, y: 466, w: 304, h: 56 };
const ZONE_TXT = { cold: ['COLD', '#4aa8ff'], warm: ['WARMING UP', '#9fe0ff'], ideal: ['IDEAL', '#2ee66b'], over: ['OVERHEATED', '#ff3b2f'] };
/** temp 0..1; alpha para aparecer / desaparecer */
/**
 * barra REAR TYRE TEMP. opts: ready (ficou VERDE/READY), prog (0..1 do tempo seguido na IDEAL até ao READY),
 * penalty (s, depois do verde: mostra +0.010 s quando há penalização)
 */
export function drawTyreTemp(ctx, temp, alpha = 1, { ready = false, prog = 0, penalty = null } = {}, P = PRE_RACE) {
  if (alpha <= 0.01) return;
  ctx.save(); ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(12,13,16,0.82)'; roundRect(ctx, TT.x, TT.y, TT.w, TT.h, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 1; ctx.stroke();
  const bx = TT.x + 14; const bw = TT.w - 28; const by = TT.y + 26; const bh = 10;
  const X = (v) => bx + bw * v;
  // título, zona e °C
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.font = `800 9px ${LABEL}`; spacing(ctx, 1.4);
  ctx.fillStyle = '#9aa1ad'; ctx.fillText('REAR TYRE TEMP', bx, TT.y + 16);
  let [zt, zc] = ZONE_TXT[tyreZone(temp, P)];
  const inIdeal = zt === 'IDEAL'; if (ready && inIdeal) [zt, zc] = ['READY', '#2ee66b'];
  if (penalty) [zt, zc] = [`+${penalty.toFixed(3)} s`, '#ff3b2f'];
  ctx.textAlign = 'right'; ctx.font = capFont(ctx, 700, COND, 12); ctx.fillStyle = '#fff'; ctx.fillText(`${tempC(temp, P)} °C`, bx + bw, TT.y + 17);
  const cw = ctx.measureText(`${tempC(temp, P)} °C`).width;
  ctx.font = `800 9px ${LABEL}`; ctx.fillStyle = zc; ctx.fillText(zt, bx + bw - cw - 10, TT.y + 16);
  // barra: frio → ideal → quente
  const g = ctx.createLinearGradient(bx, 0, bx + bw, 0);
  g.addColorStop(0, '#2f6bff'); g.addColorStop(P.cold, '#3fc6ff'); g.addColorStop(P.ideal[0], '#2ee66b'); g.addColorStop(P.ideal[1], '#2ee66b');
  g.addColorStop(P.hot, '#ffb020'); g.addColorStop(1, '#ff3b2f');
  ctx.globalAlpha = alpha * 0.28; ctx.fillStyle = g; roundRect(ctx, bx, by, bw, bh, 5); ctx.fill();
  ctx.globalAlpha = alpha;
  if (temp > 0.004) { ctx.save(); ctx.beginPath(); ctx.rect(bx, by - 1, bw * Math.min(1, temp), bh + 2); ctx.clip(); ctx.fillStyle = g; roundRect(ctx, bx, by, bw, bh, 5); ctx.fill(); ctx.restore(); }
  // zona ideal marcada: moldura branca; o tempo seguido lá dentro enche-a de verde por baixo e, pronto, fica verde
  const zx = X(P.ideal[0]); const zw = X(P.ideal[1]) - zx;
  if (prog > 0 && !ready) { ctx.fillStyle = '#2ee66b'; ctx.fillRect(zx + 2, by + bh + 1, (zw - 4) * prog, 2); }
  ctx.strokeStyle = ready && inIdeal ? '#2ee66b' : '#ffffff'; ctx.lineWidth = ready && inIdeal ? 2.5 : 1.5; roundRect(ctx, zx, by - 3, zw, bh + 6, 3); ctx.stroke();
  ctx.font = `800 7px ${LABEL}`; spacing(ctx, 1); ctx.textAlign = 'center'; ctx.fillStyle = '#2ee66b';
  ctx.fillText('IDEAL', (X(P.ideal[0]) + X(P.ideal[1])) / 2, by + bh + 12);
  // marcador
  const mx = X(Math.min(1, temp));
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(mx, by - 3); ctx.lineTo(mx - 4.5, by - 9); ctx.lineTo(mx + 4.5, by - 9); ctx.closePath(); ctx.fill(); // por cima: não tapa IDEAL
  ctx.fillRect(mx - 1, by - 3, 2, bh + 6);
  spacing(ctx, 0); ctx.restore();
}

/** cronómetro no canto superior direito */
export function drawTimer(ctx, text) {
  ctx.save();
  ctx.fillStyle = 'rgba(52,52,58,0.93)';
  roundBottom(ctx, TIMER.x0, 0, 960 - TIMER.x0 + TIMER.r, TIMER.y1, TIMER.r); ctx.fill();
  ctx.fillStyle = '#ececee'; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
  ctx.font = capFont(ctx, 700, COND, TIMER.cap); spacing(ctx, 0.6);
  ctx.fillText(text, TIMER.tx, TIMER.base);
  spacing(ctx, 0);
  ctx.restore();
}

/** aviso antes da partida (pisca): como começar */
export function drawHint(ctx, t, text) {
  const a = 0.55 + 0.45 * Math.abs(Math.sin(t * 2.6));
  ctx.save(); ctx.globalAlpha = a;
  ctx.font = `700 12px ${LABEL}`; spacing(ctx, 1.2);
  const w = ctx.measureText(text).width + 26; const x = (PANEL.x0 + PANEL.x1) / 2;
  ctx.fillStyle = 'rgba(10,10,12,0.72)'; roundRect(ctx, x - w / 2, PANEL.y1 + 10, w, 22, 11); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, PANEL.y1 + 21.5);
  spacing(ctx, 0); ctx.restore();
}

function roundBottom(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.closePath();
}
function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
