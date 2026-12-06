// AtomicDrag — imagens do jogo (peças enviadas pelo utilizador, recortadas em src/game/atonicDrag/assets/).
// img(url) cria a imagem uma vez; .ok fica true quando acabou de carregar (até lá o ecrã desenha sem ela).
const cache = new Map();
export function img(url) {
  let im = cache.get(url);
  if (!im) {
    im = new Image(); im.ok = false; im.decoding = 'async';
    im.onload = () => { im.ok = true; };
    im.src = url; cache.set(url, im);
  }
  return im;
}
/** canvas auxiliar (fora do ecrã) */
export function canvas(w, h) {
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}
/**
 * cópia de src já reduzida para w × h px (feita uma vez, em passos de metade, com boa qualidade). Desenhar imagens grandes
 * reduzidas em cada frame é o que mais pesa num telemóvel; com isto o frame só copia píxeis (1:1 com o ecrã).
 */
const fitCache = new WeakMap();
export function fitted(src, w, h) {
  const tw = Math.max(1, Math.round(w)); const th = Math.max(1, Math.round(h));
  const sw = src.naturalWidth || src.width; const sh = src.naturalHeight || src.height;
  if (!sw || !sh || tw >= sw * 0.92) return src;
  let m = fitCache.get(src); if (!m) { m = new Map(); m.made = []; fitCache.set(src, m); }
  const key = tw * 100000 + th; let c = m.get(key);
  if (c) return c;
  // tamanho a mudar a cada frame (animação)? não vale a pena preparar cópias: desenha a original
  const now = performance.now(); m.made = m.made.filter((t) => now - t < 1000);
  if (m.made.length >= 5) return src;
  m.made.push(now);
  let cur = src; let cw = sw; let ch = sh;
  while (cw / 2 >= tw) { // passos de metade: sem serrilhado
    const n = canvas(cw / 2, ch / 2); const x = n.getContext('2d'); x.imageSmoothingQuality = 'high';
    x.drawImage(cur, 0, 0, n.width, n.height); cur = n; cw = n.width; ch = n.height;
  }
  c = canvas(tw, th); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, tw, th);
  m.set(key, c); if (m.size > 4) m.delete(m.keys().next().value);
  return c;
}
/** escala atual do contexto (px do ecrã por unidade), para pedir a cópia certa a fitted() */
export const ctxScale = (ctx) => { const t = ctx.getTransform(); return Math.hypot(t.a, t.b) || 1; };
/** '#rrggbb' -> [r, g, b] */
export const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** recolore por luminância: c (0..255) com a razão de luz do píxel original (1 = tom médio) */
export const shade = (c, ratio) => (ratio <= 1 ? c * ratio : c + (255 - c) * Math.min(1, (ratio - 1) * 1.6));
/** recolore uma imagem inteira mantendo a luz/sombra (agulhas, jantes). weight(r,g,b) 0..1 diz que píxeis mudam */
export function recolor(image, hex, weight = () => 1) {
  const c = canvas(image.naturalWidth || image.width, image.naturalHeight || image.height); const x = c.getContext('2d');
  x.drawImage(image, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height); const p = d.data;
  let sum = 0; let n = 0;
  for (let i = 0; i < p.length; i += 4) if (p[i + 3] > 200) { sum += 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]; n++; }
  const ref = Math.max(20, n ? sum / n : 128); const [R, G, B] = rgbOf(hex);
  for (let i = 0; i < p.length; i += 4) {
    if (!p[i + 3]) continue;
    const w = weight(p[i], p[i + 1], p[i + 2]); if (w <= 0) continue;
    const k = (0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]) / ref;
    p[i] += (shade(R, k) - p[i]) * w; p[i + 1] += (shade(G, k) - p[i + 1]) * w; p[i + 2] += (shade(B, k) - p[i + 2]) * w;
  }
  x.putImageData(d, 0, 0); return c;
}
/** pinta a forma (alfa) de uma imagem com uma cor lisa */
export function tint(image, color) {
  const c = canvas(image.naturalWidth || image.width, image.naturalHeight || image.height); const x = c.getContext('2d');
  x.drawImage(image, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
  return c;
}
