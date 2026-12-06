// AtomicDrag — desenho comum da interface (botões, ícones, dinheiro) no canvas, em coordenadas lógicas 960 × 540.
export const FOCUS = '#ff6b00'; // contorno do botão selecionado
export const MONEY = '#f59e0b';
export const FONT = '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
/** '$ 5,000' */
export const formatMoney = (n) => `$ ${Math.max(0, Math.floor(n)).toLocaleString('en-US')}`;
export const inRect = (p, b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;

const PANEL = 'rgba(28, 33, 44, 0.9)';
/**
 * Botão de menu (painel escuro, ícone branco e nome). Selecionado: contorno laranja #ff6b00 com brilho a pulsar.
 * b = { x, y, w, h, label, icon?: (ctx, cx, cy, s) => void, big?: bool }
 */
export function drawButton(ctx, b, focused, t = 0) {
  ctx.save();
  if (focused) { ctx.shadowColor = FOCUS; ctx.shadowBlur = 14 + 8 * (0.5 + 0.5 * Math.sin(t * 5)); }
  roundRect(ctx, b.x, b.y, b.w, b.h, 6);
  const g = ctx.createLinearGradient(0, b.y, 0, b.y + b.h); g.addColorStop(0, 'rgba(46, 53, 68, 0.92)'); g.addColorStop(1, PANEL);
  ctx.fillStyle = g; ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = focused ? 3 : 1.2; ctx.strokeStyle = focused ? FOCUS : 'rgba(255, 255, 255, 0.22)'; ctx.stroke();
  if (b.icon) b.icon(ctx, b.x + b.w / 2, b.y + b.h * (b.label ? 0.42 : 0.5), Math.min(b.w, b.h) * 0.62);
  if (b.label && !b.icon) { // só texto (ex.: BACK, SIM, NÃO): centrado
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(b.h * 0.36)}px ${FONT}`; ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
  } else if (b.label) {
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = b.big ? `italic 800 ${Math.round(b.h * 0.25)}px ${FONT}` : `700 ${Math.round(b.h * 0.15)}px ${FONT}`;
    ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h * (b.big ? 0.9 : 0.88));
  }
  ctx.restore();
}

// ---------- ícones (traço branco; s = tamanho da caixa do ícone) ----------
const stroke = (ctx, s, w = 0.045) => { ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1.5, s * w); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; };

/** carro visto de frente, em contorno */
export function iconCarFront(ctx, cx, cy, s) {
  ctx.save(); ctx.translate(cx, cy); const k = s / 64; ctx.scale(k, k); stroke(ctx, 64, 0.05);
  ctx.beginPath(); // tejadilho e para-brisas
  ctx.moveTo(-19, -3); ctx.lineTo(-13, -17); ctx.quadraticCurveTo(0, -19.5, 13, -17); ctx.lineTo(19, -3); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-14.5, -4.5); ctx.lineTo(-10.5, -14); ctx.quadraticCurveTo(0, -15.8, 10.5, -14); ctx.lineTo(14.5, -4.5); ctx.closePath(); ctx.stroke();
  roundRect(ctx, -28, -4, 56, 17, 6); ctx.stroke(); // carroçaria
  ctx.beginPath(); ctx.moveTo(-23, 2); ctx.lineTo(-14, 4.5); ctx.moveTo(23, 2); ctx.lineTo(14, 4.5); ctx.stroke(); // faróis
  ctx.beginPath(); ctx.moveTo(-8, 8); ctx.lineTo(8, 8); ctx.stroke(); // grelha
  ctx.beginPath(); ctx.moveTo(-24, 13); ctx.lineTo(-24, 19); ctx.lineTo(-16, 19); ctx.lineTo(-16, 13); ctx.moveTo(24, 13); ctx.lineTo(24, 19); ctx.lineTo(16, 19); ctx.lineTo(16, 13); ctx.stroke(); // rodas
  ctx.beginPath(); ctx.moveTo(-20, -7); ctx.lineTo(-25, -8); ctx.moveTo(20, -7); ctx.lineTo(25, -8); ctx.stroke(); // espelhos
  ctx.restore();
}

/** chave inglesa sobre uma engrenagem (contorno) */
export function iconWrenchGear(ctx, cx, cy, s, bg = '#2c3343') {
  ctx.save(); ctx.translate(cx, cy); const k = s / 64; ctx.scale(k, k);
  ctx.strokeStyle = '#fff'; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // engrenagem (em baixo à direita)
  ctx.save(); ctx.translate(9, 8);
  const teeth = 8; const r0 = 11.5; const r1 = 15.5; ctx.beginPath();
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2; const d = Math.PI / teeth;
    [[a - d * 0.95, r0], [a - d * 0.5, r1], [a + d * 0.5, r1], [a + d * 0.95, r0]].forEach(([q, r], j) => (i === 0 && j === 0 ? ctx.moveTo : ctx.lineTo).call(ctx, Math.cos(q) * r, Math.sin(q) * r));
  }
  ctx.closePath(); ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  // chave inglesa na diagonal, por cima (preenchida com a cor do botão para tapar a engrenagem)
  ctx.save(); ctx.translate(-2, 0); ctx.rotate(Math.PI * 0.75);
  const a = Math.asin(3 / 8);
  ctx.beginPath();
  ctx.moveTo(-4.6, -3); ctx.lineTo(19, -3); ctx.arc(19, 0, 3, -Math.PI / 2, Math.PI / 2); ctx.lineTo(-4.6, 3);
  ctx.arc(-12, 0, 8, a, Math.PI - a); ctx.lineTo(-13, 3); ctx.lineTo(-13, -3); ctx.lineTo(-12 - 8 * Math.cos(a), -3);
  ctx.arc(-12, 0, 8, Math.PI + a, Math.PI * 2 - a); ctx.closePath();
  ctx.fillStyle = bg; ctx.fill(); ctx.lineWidth = 2.8; ctx.stroke();
  ctx.restore();
  ctx.restore();
}

/** bandeira axadrezada a ondular por cima de um carro de frente */
export function iconFlagsCar(ctx, cx, cy, s) {
  ctx.save(); ctx.translate(cx, cy); const k = s / 64; ctx.scale(k, k);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-22, 8); ctx.lineTo(-27, -27); ctx.stroke(); // haste
  const cols = 7; const rows = 4; const fw = 46; const fh = 20; const wave = (u) => Math.sin(u * Math.PI * 1.6) * 3.2 + u * 3;
  const P = (u, v) => [-26 + u * fw, -26 + v * fh + wave(u)];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const u0 = c / cols; const u1 = (c + 1) / cols; const v0 = r / rows; const v1 = (r + 1) / rows;
    ctx.beginPath(); ctx.moveTo(...P(u0, v0)); ctx.lineTo(...P(u1, v0)); ctx.lineTo(...P(u1, v1)); ctx.lineTo(...P(u0, v1)); ctx.closePath();
    ctx.fillStyle = (r + c) % 2 ? '#14161b' : '#fff'; ctx.fill();
  }
  ctx.beginPath(); for (let i = 0; i <= 20; i++) ctx.lineTo(...P(i / 20, 0)); ctx.lineTo(...P(1, 1)); for (let i = 20; i >= 0; i--) ctx.lineTo(...P(i / 20, 1)); ctx.closePath();
  ctx.lineWidth = 1.2; ctx.stroke();
  ctx.save(); ctx.translate(2, 15); ctx.scale(0.72, 0.72); iconCarFront(ctx, 0, 0, 64); ctx.restore();
  ctx.restore();
}
