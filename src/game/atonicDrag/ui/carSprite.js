// AtomicDrag — os carros (recortados das fotos enviadas em assets/car_*.webp; geometria em carModels.js) com a customização:
// cor da carroçaria (mantém a luz e os reflexos da foto), vinil, jantes (de origem ou RIM 1-7), cor das jantes e néon.
// A imagem composta fica em cache por carro + customização (só se recalcula quando algo muda).
import { img, canvas, rgbOf, recolor, fitted, ctxScale } from './assets';
import { artOf } from '../state/cars';
import { CAR_MODELS } from './carModels';
import rim1 from '../assets/rim1.webp';
import rim2 from '../assets/rim2.webp';
import rim3 from '../assets/rim3.webp';
import rim4 from '../assets/rim4.webp';
import rim5 from '../assets/rim5.webp';
import rim6 from '../assets/rim6.webp';
import rim7 from '../assets/rim7.webp';
import dFlames from '../assets/decal_flames.webp';
import dSplash from '../assets/decal_splash.webp';
import dEyes from '../assets/decal_eyes.webp';
import dClaws from '../assets/decal_claws.webp';
import dDragon from '../assets/decal_dragon.webp';
import dSwoosh from '../assets/decal_swoosh.webp';
import dBlaze from '../assets/decal_blaze.webp';
import dRetro from '../assets/decal_retro.webp';
import dStripes from '../assets/decal_stripes.webp';
import dWings from '../assets/decal_wings.webp';
import dPanels from '../assets/decal_panels.webp';
import dZebra from '../assets/decal_zebra.webp';
import dChecker from '../assets/decal_checker.webp';
import dShark from '../assets/decal_shark.webp';
import hFlames from '../assets/decalhi_flames.webp';
import hSplash from '../assets/decalhi_splash.webp';
import hEyes from '../assets/decalhi_eyes.webp';
import hClaws from '../assets/decalhi_claws.webp';
import hDragon from '../assets/decalhi_dragon.webp';
import hSwoosh from '../assets/decalhi_swoosh.webp';
import hBlaze from '../assets/decalhi_blaze.webp';
import hRetro from '../assets/decalhi_retro.webp';
import hStripes from '../assets/decalhi_stripes.webp';
import hWings from '../assets/decalhi_wings.webp';
import hPanels from '../assets/decalhi_panels.webp';
import hZebra from '../assets/decalhi_zebra.webp';
import hChecker from '../assets/decalhi_checker.webp';
import hShark from '../assets/decalhi_shark.webp';
import { STOCK, STOCK_SWATCH } from '../state/catalog';

export const RIM_IMG = { deep5: rim1, split5: rim2, mesh: rim3, dish: rim4, twist: rim5, multi: rim6, star14: rim7 };
export const DECAL_IMG = {
  flames: dFlames, splash: dSplash, eyes: dEyes, claws: dClaws, dragon: dDragon, swoosh: dSwoosh, blaze: dBlaze,
  retro: dRetro, stripes: dStripes, wings: dWings, panels: dPanels, zebra: dZebra, checker: dChecker, shark: dShark,
};
// vinis em alta resolução para pintar o carro (DECAL_IMG fica para os ícones): cada máscara cobre a sua caixa DECAL_BOX
const DECAL_MASK = {
  flames: hFlames,
  splash: hSplash,
  eyes: hEyes,
  claws: hClaws,
  dragon: hDragon,
  swoosh: hSwoosh,
  blaze: hBlaze,
  retro: hRetro,
  stripes: hStripes,
  wings: hWings,
  panels: hPanels,
  zebra: hZebra,
  checker: hChecker,
  shark: hShark,
};
// onde cada vinil fica no carro base (px da imagem car_z: [x0, y0, x1, y1], esticado), medido nas imagens de exemplo;
// nos outros carros o vinil acompanha a forma do carro (marcos warp em carModels.js)
export const DECAL_BOX = {
  flames: [10, 134, 1298, 488],
  splash: [398, 219, 1016, 490],
  eyes: [249, 134, 1180, 454],
  claws: [126, 10, 1388, 395],
  dragon: [-14, 138, 1303, 468],
  swoosh: [23, 139, 1382, 470],
  blaze: [44, 161, 1099, 499],
  retro: [347, 208, 1022, 474],
  stripes: [0, 13, 1412, 395],
  wings: [56, 40, 1303, 481],
  panels: [-17, -7, 1412, 497],
  zebra: [-10, -12, 1381, 490],
  checker: [-13, -11, 1403, 488],
  shark: [-2, -2, 1343, 393],
};

// escala de referência: o carro base (1400 px de largura) — w em drawCarSprite é a largura dele no ecrã
export const CAR_W = 1400; export const CAR_H = 553; export const GROUND = 549;
const modelOf = (id) => CAR_MODELS[id] || CAR_MODELS[artOf(id)] || CAR_MODELS.z;
/** centro do cubo (eixo) da roda i: as jantes rodam à volta dele */
const hubOf = (m, i) => (m.hubs ? m.hubs[i] : m.wheels[i]);
const ready = (m) => img(m.full).ok && img(m.paint).ok && img(m.rim).ok && img(m.gap).ok && (!m.dif || img(m.dif).ok);

const pxCache = new Map(); // píxeis da imagem e da máscara de pintura de cada carro (lidos uma vez)
function pixels(m) {
  if (pxCache.has(m)) return pxCache.get(m);
  const read = (url) => { const c = canvas(m.w, m.h); const x = c.getContext('2d'); x.drawImage(img(url), 0, 0, m.w, m.h); return x.getImageData(0, 0, m.w, m.h); };
  const v = { body: read(m.full), paint: read(m.paint).data, lb: null, dif: m.dif ? read(m.dif).data : null };
  if (m.mode === 'black' && !v.dif) { // brilho linear suavizado (caixa de 7 px) para estimar a luz difusa da tinta preta
    const n = m.w * m.h; const L = new Float32Array(n); const t = new Float32Array(n); const d = v.body.data; const r = m.H ? 2 : 3;
    for (let i = 0; i < n; i++) L[i] = 0.299 * LIN[d[i * 4]] + 0.587 * LIN[d[i * 4 + 1]] + 0.114 * LIN[d[i * 4 + 2]];
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) { let sm = 0; let c = 0; for (let k = -r; k <= r; k++) { const xx = x + k; if (xx >= 0 && xx < m.w) { sm += L[y * m.w + xx]; c++; } } t[y * m.w + x] = sm / c; }
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) { let sm = 0; let c = 0; for (let k = -r; k <= r; k++) { const yy = y + k; if (yy >= 0 && yy < m.h) { sm += t[yy * m.w + x]; c++; } } L[y * m.w + x] = sm / c; }
    v.lb = L;
  }
  pxCache.set(m, v); return v;
}

// leva uma coordenada de um carro para o carro base, por troços entre marcos (prolonga o 1.º e o último troço)
function pwl(v, from, to) {
  const n = from.length - 1; let i = 0;
  while (i < n - 1 && v > from[i + 1]) i++;
  return to[i] + ((v - from[i]) * (to[i + 1] - to[i])) / (from[i + 1] - from[i]);
}
const decalCache = new WeakMap(); // alfa do vinil já colocado em cada carro
function decalAlpha(m, vinyl, dIm) {
  let per = decalCache.get(m); if (!per) decalCache.set(m, (per = new Map()));
  if (per.has(vinyl)) return per.get(vinyl);
  const Z = CAR_MODELS.z.warp; const [x0, y0, x1, y1] = DECAL_BOX[vinyl];
  const W = dIm.naturalWidth; const H = dIm.naturalHeight;
  const c = canvas(W, H); const cx = c.getContext('2d'); cx.drawImage(dIm, 0, 0); const src = cx.getImageData(0, 0, W, H).data;
  const at = (i, j) => (i < 0 || j < 0 || i >= W || j >= H ? 0 : src[(j * W + i) * 4 + 3]);
  const out = new Uint8ClampedArray(m.w * m.h);
  if (m.H) { // foto 3/4: cada píxel vai para o carro base de lado pela homografia do lado visível (m.H)
    const [a, b, c, d, e, f, g, hh] = m.H;
    for (let y = 0; y < m.h; y++) {
      for (let x = 0; x < m.w; x++) {
        const k = y * m.w + x;
        const q = g * (x + 0.5) + hh * (y + 0.5) + 1; const zx = (a * (x + 0.5) + b * (y + 0.5) + c) / q; const zy = (d * (x + 0.5) + e * (y + 0.5) + f) / q;
        // só no lado do carro: à esquerda de m.side é a frente; acima da linha da cintura (zy < 175) é o capô/tejadilho
        const fade = Math.min(1, Math.max(0, (x - m.side) / 30)) * Math.min(1, Math.max(0, (zy - 135) / 40));
        if (fade <= 0) continue;
        const u = ((zx - x0) / (x1 - x0)) * W - 0.5; const v = ((zy - y0) / (y1 - y0)) * H - 0.5;
        if (u <= -1 || u >= W || v <= -1 || v >= H) continue;
        const i = Math.floor(u); const fx = u - i; const j = Math.floor(v); const fy = v - j;
        const top = at(i, j) + (at(i + 1, j) - at(i, j)) * fx; const bot = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fx;
        out[k] = (top + (bot - top) * fy) * fade;
      }
    }
    per.set(vinyl, out); return out;
  }
  const mx = new Float32Array(m.w); const my = new Float32Array(m.h);
  for (let x = 0; x < m.w; x++) mx[x] = ((pwl(x + 0.5, m.warp.xs, Z.xs) - x0) / (x1 - x0)) * W - 0.5;
  for (let y = 0; y < m.h; y++) my[y] = ((pwl(y + 0.5, m.warp.ys, Z.ys) - y0) / (y1 - y0)) * H - 0.5;
  for (let y = 0; y < m.h; y++) {
    const v = my[y]; if (v <= -1 || v >= H) continue;
    const j = Math.floor(v); const fy = v - j;
    for (let x = 0; x < m.w; x++) {
      const u = mx[x]; if (u <= -1 || u >= W) continue;
      const i = Math.floor(u); const fx = u - i;
      const top = at(i, j) + (at(i + 1, j) - at(i, j)) * fx; const bot = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fx;
      out[y * m.w + x] = top + (bot - top) * fy;
    }
  }
  per.set(vinyl, out); return out;
}

// cor da tinta como nas imagens de exemplo: cada píxel da foto = cor da tinta × luz difusa + reflexo branco (em luz linear).
// Separa-se a luz e o reflexo da tinta de origem (alb) e volta-se a juntar com a cor nova — os reflexos ficam brancos e as
// sombras ficam com a cor certa. mode: 'chroma' (tinta de cor), 'white' (branco/prata), 'black' (preto: a luz difusa vem
// de uma foto colorida do mesmo carro alinhada com esta (dif); o brilho da foto preta é o reflexo).
const LIN = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2);
const SRGB = Uint8ClampedArray.from({ length: 4096 }, (_, i) => Math.round(255 * (i / 4095) ** (1 / 2.2)));
const toS = (v) => SRGB[v >= 1 ? 4095 : v <= 0 ? 0 : (v * 4095) | 0];
const ALB = 0.8; // a cor escolhida fica a cor média da tinta, um pouco mais funda (como nas imagens de exemplo)
const linOf = (hex) => rgbOf(hex).map((v) => LIN[v] * ALB);

/** carroçaria pintada (+ vinil). m: modelo de lado (carModels.js) ou foto 3/4 (car34.js, com H) */
export function paintBody(m, cu) {
  const decalUrl = DECAL_MASK[cu.vinyl];
  const stockColor = cu.color === STOCK.color;
  if (stockColor && !decalUrl) return img(m.full);
  const dIm = decalUrl ? img(decalUrl) : null;
  if (dIm && !dIm.ok) return null;
  const { body, paint, lb, dif } = pixels(m);
  const dA = dIm ? decalAlpha(m, cu.vinyl, dIm) : null; // vinil a cobrir o carro como nas imagens de exemplo
  const out = new ImageData(new Uint8ClampedArray(body.data), m.w, m.h); const o = out.data; const s = body.data;
  const [Dr, Dg, Db] = linOf(cu.decalColor !== 'none' ? cu.decalColor : STOCK_SWATCH.decalColor);
  const [Ar, Ag, Ab] = stockColor ? [Dr, Dg, Db] : linOf(cu.color);
  const [Pr, Pg, Pb] = m.alb; const PL = 0.299 * Pr + 0.587 * Pg + 0.114 * Pb;
  const a11 = Pr * Pr + Pg * Pg + Pb * Pb; const a12 = Pr + Pg + Pb; const det = 3 * a11 - a12 * a12;
  const wk = Math.min(1, Math.max(0, (Math.min(Ar, Ag, Ab) - 0.2) / 0.4)); // quão clara é a cor escolhida
  for (let i = 0; i < o.length; i += 4) {
    const pm = paint[i + 3] / 255; if (pm <= 0 || !s[i + 3]) continue;
    const a = dA ? dA[i >> 2] / 255 : 0;
    const w = stockColor ? pm * a : pm; if (w <= 0) continue;
    const sr = LIN[s[i]]; const sg = LIN[s[i + 1]]; const sb = LIN[s[i + 2]];
    let d; let sp;
    if (m.mode === 'chroma') {
      const b1 = sr * Pr + sg * Pg + sb * Pb; const b2 = sr + sg + sb;
      d = (3 * b1 - a12 * b2) / det; sp = (a11 * b2 - a12 * b1) / det;
      if (sp < 0) { sp = 0; d = b1 / a11; }
      if (d < 0) d = 0;
    } else if (m.mode === 'white') {
      d = (0.299 * sr + 0.587 * sg + 0.114 * sb) / PL; sp = 0;
      if (d > 1.25) { sp = (d - 1.25) * PL; d = 1.25; }
    } else if (dif && m.H) { // foto 3/4 com a luz tirada de fotos do mesmo carro: R/G = luz/reflexo das fotos coloridas,
      // B = luz da foto branca (usada nas cores claras, para o branco ficar branco e não prateado)
      const dw = dif[i + 2] / 127.5;
      d = dif[i] / 127.5 * (1 - wk) + Math.min(dw, 1.3) * wk; sp = dif[i + 1] / 255 * (1 - wk) + Math.max(0, dw - 1.3) * 0.5 * wk;
    } else if (dif) {
      d = dif[i] / 100; sp = Math.max(0, 0.299 * sr + 0.587 * sg + 0.114 * sb - PL * d);
    } else if (m.H) { // foto 3/4 preta: mais contraste na luz difusa (sombras fundas), o resto do brilho é reflexo
      d = Math.min(1.3, Math.pow(lb[i >> 2] / PL, 0.8)); sp = Math.max(0, 0.299 * sr + 0.587 * sg + 0.114 * sb - PL * d) * 0.8;
    } else {
      d = Math.pow(lb[i >> 2] / PL, 0.4); sp = Math.max(0, 0.299 * sr + 0.587 * sg + 0.114 * sb - PL) * 0.7;
    }
    const cr = Ar + (Dr - Ar) * a; const cg = Ag + (Dg - Ag) * a; const cb = Ab + (Db - Ab) * a;
    o[i] = s[i] + (toS(cr * d + sp) - s[i]) * w; o[i + 1] = s[i + 1] + (toS(cg * d + sp) - s[i + 1]) * w; o[i + 2] = s[i + 2] + (toS(cb * d + sp) - s[i + 2]) * w;
  }
  const c = canvas(m.w, m.h); c.getContext('2d').putImageData(out, 0, 0); return c;
}

/** jantes: as de origem (recoloridas) ou RIM 1-7 por cima das rodas da foto */
function drawRims(x, m, cu) {
  const rimUrl = RIM_IMG[cu.rims];
  if (!rimUrl) {
    if (cu.rimColor === 'none') return true;
    const k = canvas(m.w, m.h); const kx = k.getContext('2d'); // só as jantes de origem mudam de cor
    kx.drawImage(img(m.full), 0, 0); kx.globalCompositeOperation = 'destination-in'; kx.drawImage(img(m.rim), 0, 0);
    x.drawImage(recolor(k, cu.rimColor), 0, 0); return true;
  }
  const rim = img(rimUrl); if (!rim.ok) return false;
  const sprite = cu.rimColor !== 'none' ? recolor(rim, cu.rimColor) : rim;
  m.wheels.forEach(([cx, cy, , rr], i) => {
    // fundo escuro por cima da jante de origem (aro da foto) e a jante nova centrada no cubo (eixo), como a roda roda
    const R = (rr || m.rimR) * 0.98; const [hx, hy] = hubOf(m, i);
    const g = x.createRadialGradient(hx, hy, R * 0.2, hx, hy, R + 2); g.addColorStop(0, '#2a2d31'); g.addColorStop(1, '#0d0e10');
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, R + 3, 0, Math.PI * 2); x.arc(hx, hy, R + 2, 0, Math.PI * 2); x.fill();
    x.drawImage(sprite, hx - R, hy - R, R * 2, R * 2);
  });
  return true;
}

const cache = new Map();
const keyOf = (id, cu) => [id, cu.color, cu.vinyl, cu.decalColor, cu.rims, cu.rimColor].join('|');
/** imagem do carro com a customização, ou null enquanto as imagens carregam */
export function carImage(cu, id = 'z') {
  const k = keyOf(id, cu); if (cache.has(k)) { const v = cache.get(k); cache.delete(k); cache.set(k, v); return v; }
  const m = modelOf(id); if (!ready(m)) return null;
  const body = paintBody(m, cu); if (!body) return null;
  const c = canvas(m.w, m.h); const x = c.getContext('2d');
  x.drawImage(body, 0, 0); if (!drawRims(x, m, cu)) return null;
  cache.set(k, c); if (cache.size > 10) cache.delete(cache.keys().next().value);
  return c;
}

// néon (como nas imagens de referência): faixa de cor lisa por trás da carroçaria e das rodas — vê-se por baixo da
// embaladeira, entre as rodas e os para-choques, e por entre os raios das jantes; a base é curva e esbatida.
const LIFT = 102; const CURVE = 6.5; const NEON_ALPHA = 0.95;
const smooth = (e0, e1, v) => { const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const maskCache = new Map();
function neonMask(m) {
  if (maskCache.has(m)) return maskCache.get(m);
  const B = m.band; const c = canvas(m.w, m.h); const x = c.getContext('2d'); const d = x.createImageData(m.w, m.h); const o = d.data;
  for (let px = 0; px < m.w; px++) {
    const u = Math.abs(px - B.cx) / B.a; if (u >= 1) continue;
    const bot = B.bottom - LIFT * u ** CURVE; const ax = 1 - smooth(0.93, 1, u);
    for (let py = Math.max(0, Math.floor(B.top - 8)); py < Math.min(m.h, bot + 12); py++) {
      const a = ax * smooth(B.top - 8, B.top, py) * (1 - smooth(bot - 12, bot + 11, py));
      if (a > 0) o[(py * m.w + px) * 4 + 3] = Math.round(a * 255);
    }
  }
  x.putImageData(d, 0, 0); maskCache.set(m, c); return c;
}
const bandCache = new Map();
function neonBand(m, hex) {
  const key = `${m.full}|${hex}`; if (bandCache.has(key)) return bandCache.get(key);
  const c = canvas(m.w, m.h); const x = c.getContext('2d');
  x.drawImage(neonMask(m), 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = hex; x.fillRect(0, 0, m.w, m.h);
  bandCache.set(key, c); if (bandCache.size > 16) bandCache.delete(bandCache.keys().next().value);
  return c;
}
// zonas por entre os raios onde o néon aparece: jante de origem = fundo escuro da jante (fora do disco de travão);
// RIM 1-7 = o que a jante não tapa no aro entre o centro e a borda
const gapCache = new Map();
function gapMask(m, cu) {
  const custom = !!RIM_IMG[cu.rims]; const key = `${m.full}|${custom ? cu.rims : 'stock'}`;
  if (gapCache.has(key)) return gapCache.get(key);
  if (!custom) { if (m.noGaps) return null; const g = img(m.gap); if (!g.ok) return null; gapCache.set(key, g); return g; }
  const rim = img(RIM_IMG[cu.rims]); if (!rim.ok) return null;
  const c = canvas(m.w, m.h); const x = c.getContext('2d'); const R = m.rimR;
  x.fillStyle = '#fff';
  m.wheels.forEach(([, , , rr], i) => { const r = (rr || R) * 0.98; const [cx, cy] = hubOf(m, i); x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.arc(cx, cy, r * 0.62, 0, Math.PI * 2, true); x.fill(); });
  x.globalCompositeOperation = 'destination-out';
  m.wheels.forEach(([, , , rr], i) => { const r = (rr || R) * 0.98; const [cx, cy] = hubOf(m, i); x.drawImage(rim, cx - r, cy - r, r * 2, r * 2); });
  gapCache.set(key, c); return c;
}
const gapNeonCache = new Map();
function neonGaps(m, cu, hex) {
  const key = `${m.full}|${RIM_IMG[cu.rims] ? cu.rims : 'stock'}|${hex}`; if (gapNeonCache.has(key)) return gapNeonCache.get(key);
  const g = gapMask(m, cu); if (!g) return null;
  const c = canvas(m.w, m.h); const x = c.getContext('2d');
  x.drawImage(neonBand(m, hex), 0, 0); x.globalCompositeOperation = 'destination-in'; x.drawImage(g, 0, 0);
  gapNeonCache.set(key, c); if (gapNeonCache.size > 16) gapNeonCache.delete(gapNeonCache.keys().next().value);
  return c;
}

/** largura no ecrã do carro `id` quando o carro base ocupa w */
export const carWidth = (id, w) => modelOf(id).w * (w / CAR_W);

/** rodas do modelo `id`: [{ x, y, r (pneu), rim (jante) }] em px da imagem do carro, da de trás para a da frente */
export const wheelsOf = (id) => { const m = modelOf(id); return m.wheels.map(([x, y, r]) => ({ x, y, r, rim: m.rimR })); };
/** largura (px da imagem) e linha do chão do modelo `id` */
export const modelSize = (id) => { const m = modelOf(id); return { w: m.w, h: m.h, ground: m.ground }; };

// corrida: o carro é preparado uma vez ao tamanho real do ecrã (corpo + um disco por jante, recortado da própria imagem,
// com o néon por entre os raios). Em cada frame só se copia o corpo e se rodam os dois discos — nítidos e baratos,
// como nos jogos de drag. rims = [{ a: ângulo (rad), rate: rad/s }] da roda de trás e da da frente; depressa, um
// rasto curto e leve (2 cópias) dá a sensação de movimento sem esborratar os raios.
// aro exterior igual a toda a volta (média por raio): nas fotos vê-se o fundo da jante só de um lado (perspetiva) e esse
// crescente, a rodar, fazia a jante parecer descentrada. Os raios (até ~0.74 R) ficam como na foto.
function roundLip(c, o, R) {
  const x = c.getContext('2d'); const n = c.width; const d = x.getImageData(0, 0, n, n); const p = d.data;
  const bins = Math.ceil(R) + 2; const acc = new Float64Array(bins * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const r = Math.hypot(i + 0.5 - o, j + 0.5 - o); const b = Math.floor(r); if (b >= bins) continue;
    const k = (j * n + i) * 4; const a = p[k + 3] / 255; acc[b * 4] += p[k] * a; acc[b * 4 + 1] += p[k + 1] * a; acc[b * 4 + 2] += p[k + 2] * a; acc[b * 4 + 3] += a;
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const r = Math.hypot(i + 0.5 - o, j + 0.5 - o) / R; if (r < 0.74 || r > 1.02) continue;
    const b = Math.floor(r * R); const w = acc[b * 4 + 3]; if (!w) continue;
    const t = Math.min(1, (r - 0.74) / 0.08); const k = (j * n + i) * 4;
    for (let q = 0; q < 3; q++) p[k + q] += (acc[b * 4 + q] / w - p[k + q]) * t;
  }
  x.putImageData(d, 0, 0);
}
const raceCache = new Map();
function raceParts(cu, id, mw, mh, S) {
  const m = modelOf(id); const W2 = Math.round(mw * S); const H2 = Math.round(mh * S);
  const neon = cu.neon !== 'none' ? cu.neon : null;
  const key = `${keyOf(id, cu)}|${neon}|${W2}`;
  if (raceCache.has(key)) return raceCache.get(key);
  const im = carImage(cu, id); if (!im) return null;
  const kk = W2 / m.w; const fi = fitted(im, W2, H2);
  const body = canvas(W2, H2); const x = body.getContext('2d');
  if (neon) { x.globalAlpha = NEON_ALPHA; x.drawImage(fitted(neonBand(m, neon), W2, H2), 0, 0, W2, H2); x.globalAlpha = 1; }
  x.drawImage(fi, 0, 0, W2, H2);
  const gaps = neon ? neonGaps(m, cu, neon) : null; const fg = gaps ? fitted(gaps, W2, H2) : null;
  const custom = !!RIM_IMG[cu.rims];
  const rims = m.wheels.map(([lx, ly, , rr], i) => {
    // só a jante roda (o pneu e o guarda-lamas ficam parados), à volta do cubo; a de origem é recortada num círculo
    // à volta do cubo que cabe dentro do aro da foto (o resto do aro fica parado, com a carroçaria)
    const [cx, cy] = hubOf(m, i); const r0 = rr || m.rimR;
    const R = (custom ? r0 * 0.98 + 1 : r0 * 0.97 - Math.hypot(cx - lx, cy - ly)) * kk; const sz = Math.ceil(R * 2) + 4; const o = sz / 2;
    const c = canvas(sz, sz); const y = c.getContext('2d');
    y.beginPath(); y.arc(o, o, R, 0, Math.PI * 2); y.clip();
    y.drawImage(fi, o - cx * kk, o - cy * kk, W2, H2);
    if (!custom) roundLip(c, o, R);
    if (fg) { y.globalAlpha = NEON_ALPHA; y.drawImage(fg, o - cx * kk, o - cy * kk, W2, H2); }
    return { c, cx: cx * kk, cy: cy * kk, sz };
  });
  const v = { body, rims, W2, H2 };
  raceCache.set(key, v); if (raceCache.size > 6) raceCache.delete(raceCache.keys().next().value);
  return v;
}

/**
 * carro da corrida (mesma caixa que drawCarSprite: x, y, w do carro base) com as jantes a rodar. tilt (rad) inclina o carro à
 * volta do ponto de contacto da roda da frente (burnout: traseira a baixar e a oscilar; negativo = traseira desce).
 */
export function drawRaceCar(ctx, cu, x, y, w, { car = 'z', shadow = 0.55, rims = [], tilt = 0 } = {}) {
  const m = modelOf(car); const k = w / CAR_W; const gy = y + GROUND * k;
  const mw = m.w * k; const mh = m.h * k; const mx = x + w / 2 - mw / 2; const my = gy - m.ground * k;
  const S = ctxScale(ctx); const P = raceParts(cu, car, mw, mh, S);
  if (!P) { drawCarSprite(ctx, cu, x, y, w, { shadow, car }); return; }
  ctx.save();
  if (shadow > 0) {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `rgba(0,0,0,${shadow})`); g.addColorStop(0.6, `rgba(0,0,0,${shadow * 0.55})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save(); ctx.translate(x + w * 0.5, gy - 2 * k); ctx.scale(mw * 0.56, 46 * k); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  const sx = mw / P.W2; // px do jogo por px da cópia
  if (tilt) { const fx = mx + P.rims[P.rims.length - 1].cx * sx; ctx.translate(fx, gy); ctx.rotate(tilt); ctx.translate(-fx, -gy); }
  ctx.drawImage(P.body, mx, my, mw, mh);
  P.rims.forEach((r, i) => {
    const sp = rims[i] || { a: 0, rate: 0 }; const X = mx + r.cx * sx; const Y = my + r.cy * sx; const half = (r.sz * sx) / 2;
    const tail = Math.abs(sp.rate) > 6 ? 2 : 0; const step = Math.min(0.2, Math.abs(sp.rate) / 60 * 0.5) * Math.sign(sp.rate);
    for (let j = tail; j >= 0; j--) {
      ctx.save(); ctx.globalAlpha = j === 0 ? 1 : 0.22 / j;
      ctx.translate(X, Y); ctx.rotate(sp.a - j * step);
      ctx.drawImage(r.c, -half, -half, half * 2, half * 2); ctx.restore();
    }
  });
  ctx.restore();
}

/**
 * Desenha o carro `car` (id do catálogo; por defeito o base). (x, y, w) = caixa do carro base no ecrã (canto superior
 * esquerdo e largura); os outros carros ficam à mesma escala, centrados nessa caixa e com as rodas na mesma linha do chão.
 * Inclui a sombra no chão e o néon por baixo (cu.neon). Na corrida usa-se drawRaceCar (jantes a rodar).
 */
export function drawCarSprite(ctx, cu, x, y, w, { shadow = 0.75, car = 'z' } = {}) {
  const m = modelOf(car); const k = w / CAR_W; const gy = y + GROUND * k;
  const mw = m.w * k; const mh = m.h * k; const mx = x + w / 2 - mw / 2; const my = gy - m.ground * k;
  ctx.save();
  if (shadow > 0) { // sombra no chão
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `rgba(0,0,0,${shadow})`); g.addColorStop(0.6, `rgba(0,0,0,${shadow * 0.55})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save(); ctx.translate(x + w * 0.5, gy - 2 * k); ctx.scale(mw * 0.56, 46 * k); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  const neon = cu.neon !== 'none' ? cu.neon : null;
  if (neon) { ctx.save(); ctx.globalAlpha *= NEON_ALPHA; ctx.drawImage(neonBand(m, neon), mx, my, mw, mh); ctx.restore(); } // por trás do carro
  const im = carImage(cu, car);
  if (im) ctx.drawImage(im, mx, my, mw, mh);
  if (neon && im) { // por entre os raios das jantes
    const g = neonGaps(m, cu, neon);
    if (g) { ctx.save(); ctx.globalAlpha *= NEON_ALPHA; ctx.drawImage(g, mx, my, mw, mh); ctx.restore(); }
  }
  ctx.restore();
}
