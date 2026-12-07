// AtomicDrag — mostradores (conta-rotações + turbo + barra N2O + mudança + velocidade) a partir das imagens enviadas.
// Cada estilo tem: face (sem ponteiros nem números dinâmicos), máscara do fundo (cor do mostrador), barra N2O,
// ponteiro grande e ponteiro do turbo. Os valores (rotação, turbo, mudança, velocidade, nitro) são desenhados por cima.
// Ângulos em graus no sentido do relógio a partir da direita (90 = para baixo), como no ecrã. Medidas em gaugeMeta.js.
import { img, canvas, rgbOf, shade, recolor, fitted, ctxScale } from './assets';
import { LABEL } from './fonts';
import { GAUGE_META } from './gaugeMeta';

export { GAUGE_META };
export const gaugeMeta = (id) => GAUGE_META[id] || GAUGE_META.STOCK;
/** desenha o mostrador com o conta-rotações de raio r centrado em (cx, cy) — tamanho igual em todos os estilos (HUD) */
export function drawGaugeAt(ctx, id, cx, cy, r, data, look) {
  const m = gaugeMeta(id); const k = r / m.big.r;
  drawGauge(ctx, id, cx - m.big.c[0] * k, cy - m.big.c[1] * k, m.w * k, data, look);
}
/** cor original da barra N2O do estilo (quando a cor N2O é a de origem) */
export const bandColor = (id) => gaugeMeta(id).band.color;

const rad = (d) => (d * Math.PI) / 180;
const NO_NITRO = '#6d7178'; // barra N2O sem nitro: cinzenta (sem cor)
const TURBO_R = 0.47; // raio do mostrador do turbo em relação ao conta-rotações
const memo = new Map();
const cached = (key, make) => { if (memo.has(key)) return memo.get(key); const v = make(); if (v) { memo.set(key, v); if (memo.size > 60) memo.delete(memo.keys().next().value); } return v; };

/** fundo do mostrador recolorido (mantém o sombreado da imagem; números e marcas ficam iguais) */
function faceIn(id, m, hex) {
  const face = img(m.face); if (!face.ok) return null;
  if (!hex || hex === 'none') return face;
  const mask = img(m.mask); if (!mask.ok) return face;
  return cached(`face|${id}|${hex}`, () => {
    const c = canvas(m.w, m.h); const x = c.getContext('2d'); x.drawImage(face, 0, 0, m.w, m.h);
    const d = x.getImageData(0, 0, m.w, m.h); const p = d.data;
    const mc = canvas(m.w, m.h); const mx = mc.getContext('2d'); mx.drawImage(mask, 0, 0, m.w, m.h); const k = mx.getImageData(0, 0, m.w, m.h).data;
    let sum = 0; let n = 0;
    for (let i = 0; i < p.length; i += 4) if (k[i + 3] > 200) { sum += 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]; n++; }
    const ref = Math.max(8, n ? sum / n : 20); const [R, G, B] = rgbOf(hex);
    for (let i = 0; i < p.length; i += 4) {
      const w = k[i + 3] / 255; if (w <= 0) continue;
      // fundo escuro: tom da cor um pouco abaixo do médio · desenho (tint): a cor com o sombreado do próprio desenho
      const r = Math.min(2.2, (0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]) / ref) * (m.faceMode === 'tint' ? 1 : 0.62);
      p[i] += (shade(R, r) - p[i]) * w; p[i + 1] += (shade(G, r) - p[i + 1]) * w; p[i + 2] += (shade(B, r) - p[i + 2]) * w;
    }
    x.putImageData(d, 0, 0); return c;
  });
}
/** barra N2O pintada com uma cor (multiplica o sombreado da imagem) */
function bandIn(id, m, hex) {
  const band = img(m.bandImg); if (!band.ok) return null;
  return cached(`band|${id}|${hex}`, () => {
    const c = canvas(m.w, m.h); const x = c.getContext('2d');
    x.drawImage(band, 0, 0, m.w, m.h);
    if (hex === NO_NITRO) { x.globalCompositeOperation = 'saturation'; x.fillStyle = '#808080'; x.fillRect(0, 0, m.w, m.h); } // sem cor
    x.globalCompositeOperation = 'multiply'; x.fillStyle = hex; x.fillRect(0, 0, m.w, m.h);
    x.globalCompositeOperation = 'destination-in'; x.drawImage(band, 0, 0, m.w, m.h); return c;
  });
}
// a cor escolhida para o ponteiro vale para os dois: conta-rotações e turbo
// agulha só com a ponta (CAT): a cor pinta a parte clara da estrela; contorno e losango escuros ficam
function tipRecolor(image, hex) {
  const c = canvas(image.naturalWidth || image.width, image.naturalHeight || image.height); const x = c.getContext('2d');
  x.drawImage(image, 0, 0); const d = x.getImageData(0, 0, c.width, c.height); const p = d.data; const [R, G, B] = rgbOf(hex);
  for (let i = 0; i < p.length; i += 4) {
    if (!p[i + 3]) continue; const l = (0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]) / 242;
    if (l < 0.25) continue; const k = Math.min(1, l);
    p[i] = R * k; p[i + 1] = G * k; p[i + 2] = B * k;
  }
  x.putImageData(d, 0, 0); return c;
}
function needleIn(id, which, src, hex) {
  const n = img(src); if (!n.ok) return null;
  if (!hex || hex === 'none') return n;
  if (gaugeMeta(id).needleMode === 'tip') return cached(`needle|${id}|${which}|${hex}`, () => tipRecolor(n, hex));
  return cached(`needle|${id}|${which}|${hex}`, () => recolor(n, hex));
}

/**
 * Desenha um mostrador. (x, y) = canto superior esquerdo; w = largura no ecrã.
 * data = { rpm (milhares, 0..max), turbo (-30..30), gear ('N', 'R', 1..), speed (km/h), nitro (0..1),
 *          turboOff (sem TURBO: mostrador do turbo apagado e ponteiro em repouso), nitroOff (sem NITRO: barra vazia e sem cor),
 *          nitroOn (0..1: N2O ativo — a barra acesa brilha) }
 * look = { needleColor, faceColor, nitroColor } ('none' = cores do próprio estilo)
 */
export function drawGauge(ctx, id, x, y, w, data = {}, look = {}) {
  const m = gaugeMeta(id); const k = w / m.w;
  const face = faceIn(id, m, look.faceColor); if (!face) return;
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  // imagens já reduzidas ao tamanho do ecrã (fitted): o frame só copia píxeis
  const S = ctxScale(ctx); const fit = (im, w, h) => fitted(im, w * S, h * S);
  const nat = (im) => [im.naturalWidth || im.width, im.naturalHeight || im.height];
  const needle = (im, px, py) => { const [w, h] = nat(im); ctx.drawImage(fit(im, w, h), -px, -py, w, h); };
  ctx.drawImage(fit(face, m.w, m.h), 0, 0, m.w, m.h);
  // barra N2O: apagada em toda a volta, acesa até à fração de nitro que resta
  const bc = data.nitroOff ? NO_NITRO : look.nitroColor && look.nitroColor !== 'none' ? look.nitroColor : m.band.color;
  const band = bandIn(id, m, bc);
  if (band) {
    const f = data.nitroOff ? 0 : Math.max(0, Math.min(1, data.nitro ?? 1)); const [cx, cy] = m.band.c;
    const fb = fit(band, m.w, m.h);
    ctx.save(); ctx.globalAlpha = data.nitroOff ? 0.22 : 0.32; ctx.drawImage(fb, 0, 0, m.w, m.h); ctx.restore();
    if (f > 0) {
      ctx.save(); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, m.w * 2, rad(m.band.a0 - 1), rad(m.band.a0 + f * (m.band.a1 - m.band.a0))); ctx.closePath(); ctx.clip();
      ctx.drawImage(fb, 0, 0, m.w, m.h);
      if (data.nitroOn > 0.02) { // N2O ativo: brilho a pulsar na parte acesa
        const pulse = 0.75 + 0.25 * Math.sin((typeof performance !== 'undefined' ? performance.now() : 0) * 0.03);
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.min(1, data.nitroOn) * 0.7 * pulse;
        ctx.shadowColor = bc; ctx.shadowBlur = m.w * 0.04; ctx.drawImage(fb, 0, 0, m.w, m.h);
      }
      ctx.restore();
    }
  }
  // ponteiro do turbo
  const tn = needleIn(id, 't', m.tneedleImg, look.needleColor);
  if (tn) {
    const t = m.turbo; const v = data.turboOff ? t.min : Math.max(t.min, Math.min(t.max, data.turbo ?? t.min));
    const a = t.a0 + ((v - t.min) / (t.max - t.min)) * (t.a1 - t.a0);
    ctx.save(); ctx.translate(...t.c); ctx.rotate(rad(a - m.tneedle.rest)); needle(tn, m.tneedle.pivot[0], m.tneedle.pivot[1]); ctx.restore();
  }
  if (data.turboOff) { // mostrador do turbo apagado: escurece o círculo pequeno (sem tocar no conta-rotações)
    const t = m.turbo; const R = m.big.r * TURBO_R;
    ctx.save(); ctx.beginPath(); ctx.arc(t.c[0], t.c[1], R, 0, Math.PI * 2); ctx.clip();
    ctx.beginPath(); ctx.rect(0, 0, m.w, m.h); ctx.arc(m.big.c[0], m.big.c[1], m.big.r * 1.04, 0, Math.PI * 2, true);
    ctx.fillStyle = 'rgba(6,7,9,0.66)'; ctx.fill('evenodd'); ctx.restore();
  }
  // mudança e velocidade
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const g = m.gear.box; const gh = g[3] - g[1];
  ctx.fillStyle = m.gear.color; ctx.font = `italic 700 ${Math.round(gh * 1.02)}px ${LABEL}`;
  ctx.fillText(String(data.gear ?? 'N'), (g[0] + g[2]) / 2, (g[1] + g[3]) / 2 + gh * 0.04);
  const s = m.speed.box; const sh = s[3] - s[1];
  const val = Math.min(10 ** m.speed.digits - 1, Math.max(0, Math.round(m.speed.unit === 'MPH' ? (data.speed || 0) * 0.621371 : (data.speed || 0))));
  ctx.fillStyle = m.speed.color; ctx.font = `italic 700 ${Math.round(sh * 0.98)}px ${LABEL}`;
  if (m.speed.pad) ctx.fillText(String(val).padStart(m.speed.digits, '0'), (s[0] + s[2]) / 2, (s[1] + s[3]) / 2 + sh * 0.04);
  else if (m.speed.center) ctx.fillText(String(val), (s[0] + s[2]) / 2, (s[1] + s[3]) / 2 + sh * 0.04);
  else { ctx.textAlign = 'right'; ctx.fillText(String(val), s[2] + sh * 0.04, (s[1] + s[3]) / 2 + sh * 0.04); } // na imagem só há um "0": os algarismos crescem para a esquerda
  // ponteiro grande (conta-rotações)
  const bn = needleIn(id, 'b', m.needleImg, look.needleColor);
  if (bn) {
    const b = m.big; const r = Math.max(0, Math.min(b.max, data.rpm ?? 0));
    const a = b.a0 + (r / b.max) * (b.a1 - b.a0);
    ctx.save(); ctx.translate(...b.c); ctx.rotate(rad(a - m.needle.rest)); needle(bn, m.needle.pivot[0], m.needle.pivot[1]); ctx.restore();
  }
  ctx.restore();
}

/** mostrador "parado" (ponto morto, motor ao ralenti) centrado numa caixa — para as listas e pré-visualizações */
export function drawGaugeFit(ctx, id, bx, by, bw, bh, look = {}, data = { rpm: 1, turbo: -30, gear: 'N', speed: 0, nitro: 1 }) {
  const m = gaugeMeta(id); const k = Math.min(bw / m.w, bh / m.h);
  drawGauge(ctx, id, bx + (bw - m.w * k) / 2, by + (bh - m.h * k) / 2, m.w * k, data, look);
}
