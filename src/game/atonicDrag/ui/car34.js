// AtomicDrag — carro em vista 3/4 (as fotos do ecrã de compra) para o ecrã VS, com a customização: cor (mesma fórmula
// dos carros de lado: mantém a luz e os reflexos da foto), vinil (levado do carro de lado pela homografia do lado
// visível), jantes (as de origem recoloridas ou RIM 1-7 deformadas para a elipse de cada roda) e néon (brilho no chão,
// por baixo do carro). Centrado pela carroçaria e assente na linha do chão; mirror = virado para a direita (as fotos estão
// todas viradas para a esquerda). A imagem composta fica em cache por carro + customização.
import { img, canvas, recolor } from './assets';
import { artOf } from '../state/cars';
import { BUY_VIEWS } from './buyCars';
import { CAR34 } from './car34Models';
import { paintBody, RIM_IMG } from './carSprite';

const PAD = 40; // margem à volta da foto para o brilho do néon
const models = new Map();
function modelOf(id0) {
  const id = artOf(id0);
  if (models.has(id)) return models.get(id);
  const v = BUY_VIEWS[id]; const g = CAR34[id];
  const m = v && g ? { id, w: v.w, h: v.h, full: v.src, paint: g.paint, mode: g.mode, alb: g.alb, wheels: g.wheels, H: g.H, side: g.side, dif: g.dif } : null;
  models.set(id, m); return m;
}
const ellipse = (x, [cx, cy, rx, ry, rot], k = 1) => { x.beginPath(); x.ellipse(cx, cy, rx * k, ry * k, rot, 0, Math.PI * 2); };

/** jantes: as de origem (recoloridas) ou RIM 1-7 por cima, deformadas para a elipse da roda */
function drawRims(x, m, cu, photo) {
  const rimUrl = RIM_IMG[cu.rims];
  if (!rimUrl) {
    if (cu.rimColor === 'none') return true;
    const k = canvas(m.w, m.h); const kx = k.getContext('2d');
    m.wheels.forEach((e) => { ellipse(kx, e, 0.98); kx.fill(); });
    kx.globalCompositeOperation = 'source-in'; kx.drawImage(photo, 0, 0);
    x.drawImage(recolor(k, cu.rimColor), 0, 0); return true;
  }
  const rim = img(rimUrl); if (!rim.ok) return false;
  const sprite = cu.rimColor !== 'none' ? recolor(rim, cu.rimColor) : rim;
  const R = (sprite.naturalWidth || sprite.width) / 2;
  m.wheels.forEach((e) => {
    const [cx, cy, rx, ry, rot] = e;
    x.save(); x.translate(cx, cy); x.rotate(rot); x.scale(rx / R, ry / R);
    const g = x.createRadialGradient(0, 0, R * 0.2, 0, 0, R * 1.06); g.addColorStop(0, '#2a2d31'); g.addColorStop(1, '#0d0e10');
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, R * 1.06, 0, Math.PI * 2); x.fill();
    x.drawImage(sprite, -R, -R, R * 2, R * 2); x.restore();
  });
  return true;
}

/** brilho do néon no chão, entre as rodas (por baixo do carro) */
function drawNeon(x, m, hex) {
  const [f, r] = m.wheels; const tf = f[3] * 1.31; const tr = r[3] * 1.31;
  const ax = f[0]; const ay = f[1] + tf * 0.92; const bx = r[0]; const by = r[1] + tr * 0.92; // onde as rodas tocam no chão
  const mx = (ax + bx) / 2; const my = (ay + by) / 2; const len = Math.hypot(bx - ax, by - ay);
  const R = len * 0.74; // por baixo do carro: um pouco para a frente e para o lado de lá
  x.save(); x.translate(mx - (bx - ax) * 0.16, my - tf * 0.5); x.rotate(Math.atan2(by - ay, bx - ax)); x.scale(1, (tf * 0.7) / R);
  const g = x.createRadialGradient(0, 0, 0, 0, 0, R);
  g.addColorStop(0, `${hex}f0`); g.addColorStop(0.5, `${hex}a0`); g.addColorStop(1, `${hex}00`);
  x.fillStyle = g; x.beginPath(); x.arc(0, 0, R, 0, Math.PI * 2); x.fill(); x.restore();
}

// foto com a sombra mais leve (com néon, para o brilho se ver por baixo do carro)
const lightCache = new Map();
function lightShadow(m, body) {
  const key = body; if (lightCache.has(key)) return lightCache.get(key);
  const c = canvas(m.w, m.h); const x = c.getContext('2d'); x.drawImage(body, 0, 0);
  const d = x.getImageData(0, 0, m.w, m.h); const p = d.data;
  for (let i = 3; i < p.length; i += 4) if (p[i] < 245) p[i] *= 0.3;
  x.putImageData(d, 0, 0);
  lightCache.set(key, c); if (lightCache.size > 4) lightCache.delete(lightCache.keys().next().value);
  return c;
}

const cache = new Map();
const keyOf = (id, cu) => [id, cu.color, cu.vinyl, cu.decalColor, cu.rims, cu.rimColor, cu.neon].join('|');
/** imagem 3/4 do carro com a customização (com PAD px de margem), ou null enquanto as imagens carregam */
export function car34Image(id, cu) {
  const k = keyOf(id, cu); if (cache.has(k)) return cache.get(k);
  const m = modelOf(id); if (!m || !img(m.full).ok || !img(m.paint).ok || (m.dif && !img(m.dif).ok)) return null;
  const body = paintBody(m, cu); if (!body) return null;
  const c = canvas(m.w + PAD * 2, m.h + PAD * 2); const x = c.getContext('2d'); x.translate(PAD, PAD);
  const neon = cu.neon && cu.neon !== 'none';
  if (neon) drawNeon(x, m, cu.neon);
  const car = canvas(m.w, m.h); const cx = car.getContext('2d');
  cx.drawImage(body, 0, 0); if (!drawRims(cx, m, cu, img(m.full))) return null;
  x.drawImage(neon ? lightShadow(m, car) : car, 0, 0);
  cache.set(k, c); if (cache.size > 6) cache.delete(cache.keys().next().value);
  return c;
}

/** desenha o carro `id` com a carroçaria bodyW px de largura, centrada em cx e com as rodas em `ground` */
export function drawCar34(ctx, id0, cu, cx, ground, bodyW, { mirror = false } = {}) {
  const id = artOf(id0); const v = BUY_VIEWS[id]; if (!v) return false;
  const im = (cu && car34Image(id, cu)) || null;
  const k = bodyW / (v.cx1 - v.cx0);
  ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  if (mirror) { ctx.translate(cx, 0); ctx.scale(-1, 1); ctx.translate(-cx, 0); }
  const x = cx - ((v.cx0 + v.cx1) / 2) * k; const y = ground - v.base * k;
  if (im) ctx.drawImage(im, x - PAD * k, y - PAD * k, (v.w + PAD * 2) * k, (v.h + PAD * 2) * k);
  else { const ph = img(v.src); if (ph.ok) ctx.drawImage(ph, x, y, v.w * k, v.h * k); }
  ctx.restore();
  return true;
}
/** pré-carrega a foto 3/4 e a máscara da tinta */
export const preloadCar34 = (id0) => { const id = artOf(id0); const v = BUY_VIEWS[id]; if (v) img(v.src); const g = CAR34[id]; if (g) { img(g.paint); if (g.dif) img(g.dif); } };
