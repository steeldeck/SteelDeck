// AtonicDrag — pista da corrida (Parte 7). Ordem das imagens: partida (imagem 1) → escombros → bancada / torre de
// iluminação → ponte destruída / vedação / barris → meta FINISH. Para a velocidade no ecrã ser a de um carro real (a 160
// km/h o fundo passa a ~2 ecrãs por segundo, como no vídeo de referência), a pista é longa: os 402 m são ~41 000 px da
// imagem 1 e as secções do meio repetem-se em ciclo sem costura (escombros 3×, bancada 7×, ponte 8×; peças feitas em
// track/build_world.py, com fusão suave entre o fim e o início de cada ciclo; o asfalto da bancada e da ponte repete-se
// a cada 1782 px, por isso encaixa sempre).
// Medidas em px "da imagem 1" (altura 1399 px; as peças estão guardadas a 80%). O ecrã mostra a altura toda (SCALE).
import { img, canvas } from './assets';
import tA from '../assets/track_A.webp';
import tR from '../assets/track_R.webp';
import tX23 from '../assets/track_X23.webp';
import tS from '../assets/track_S.webp';
import tX34 from '../assets/track_X34.webp';
import tB from '../assets/track_B.webp';
import tF from '../assets/track_F.webp';
import { W, H } from '../engine/view';

// peças: [imagem, largura em px da imagem 1]
const PIECES = { A: [tA, 2676], R: [tR, 2076], X23: [tX23, 2276], S: [tS, 1782], X34: [tX34, 1782], B: [tB, 1782], F: [tF, 3758] };
const rep = (k, n) => Array(n).fill(k);
const LAYOUT = ['A', ...rep('R', 3), 'X23', ...rep('S', 7), 'X34', ...rep('B', 8), 'F'];
// peça que pode vir antes / depois de cada uma (o conteúdo nas bordas é o mesmo): para o desfoque não ter bordas
const PREV = { A: null, R: 'R', X23: 'R', S: 'S', X34: 'S', B: 'B', F: 'B' };
const NEXT = { A: 'R', R: 'R', X23: 'S', S: 'S', X34: 'B', B: 'B', F: null };
const PLACED = []; let acc = 0;
for (const k of LAYOUT) { PLACED.push({ k, x: acc }); acc += PIECES[k][1]; }
const FINISH_IN_F = 2494; // faixa axadrezada por baixo do pórtico FINISH, dentro da peça F

export const TRACK = {
  w: acc, h: 1399,
  // frente dos carros alinhados na linha (atrás da linha branca da imagem 1, x ≈ 1345) e linha do chão de cada faixa
  start: { player: 1225, bot: 1270 },
  ground: { player: 1020, bot: 735 },
  length: { player: 628, bot: 500 }, // comprimento do carro base em cada faixa (a faixa de cima fica mais longe)
  finish: PLACED[PLACED.length - 1].x + FINISH_IN_F,
};
export const SCALE = H / TRACK.h; // px do ecrã por px da faixa
export const VIEW_W = W / SCALE; // largura da faixa que cabe no ecrã
export const CAM0 = 45; // posição da câmara na partida (enquadramento da imagem 1)

// Para correr fluido num telemóvel, cada peça diferente é preparada uma vez por corrida: blocos de 1024 px já à resolução
// real do ecrã (o frame só copia píxeis) e uma cópia com desfoque horizontal (fundo de uma câmara a seguir um carro rápido)
// também à resolução do ecrã. As peças repetidas usam os mesmos blocos. Em ecrãs muito grandes (computador) a preparação
// fica em TRACK_DEV_MAX px por px do jogo (é a resolução das imagens) e desenha-se ampliada.
// Preparação aos poucos, um bloco por frame (enquanto os carros estão na partida); o ecrã passa da nítida para a
// desfocada conforme a velocidade (mistura só na transição).
const BASE = '#8b7a5c';
const CHUNK = 1024; // px do ecrã por bloco
const BLUR_R = 16; // raio do desfoque (px do jogo)
const BLUR_N = 12; // cópias deslocadas que fazem a média
const BLUR_SCALE = 1; // resolução da cópia desfocada (1 = a do ecrã: copiar 1:1 é o mais leve)
const TRACK_DEV_MAX = 2;
const UNIQUE = Object.keys(PIECES);
let pre = null; // { dev, hd, sharp: { k: [canvas | null] }, blur: { k: [canvas | null] }, queue: [[tipo, k, i]] }

const pieceW = (k, dev) => PIECES[k][1] * SCALE * dev; // largura da peça no canvas
const nChunks = (k, dev) => Math.ceil(pieceW(k, dev) / CHUNK);

function makeSharp(k, i) {
  const { dev, hd } = pre; const pw = pieceW(k, dev);
  const c = canvas(Math.min(CHUNK, Math.ceil(pw - i * CHUNK)) + 1, hd); const x = c.getContext('2d', { alpha: false });
  x.fillStyle = BASE; x.fillRect(0, 0, c.width, hd); x.imageSmoothingQuality = 'high';
  x.drawImage(img(PIECES[k][0]), -i * CHUNK, 0, pw, hd);
  pre.sharp[k][i] = c;
}
/** desenha a peça k (nítida, já preparada) com a origem em ox (px do canvas) e escala s */
function paintSharp(x, k, ox, s, x1) {
  pre.sharp[k].forEach((c, i) => {
    const dx = (ox + i * CHUNK) * s; if (!c || dx > x1 || dx + c.width * s < 0) return;
    x.drawImage(c, dx, 0, c.width * s, c.height * s);
  });
}
function makeBlur(k, j) {
  const { dev, hd } = pre; const pw = pieceW(k, dev); const s = BLUR_SCALE;
  const R = Math.max(1, Math.round(BLUR_R * dev * s));
  const w = Math.ceil(Math.min(CHUNK, pw - j * CHUNK) * s) + 1; const h = Math.round(hd * s);
  const base = canvas(w + 2 * R, h); const b = base.getContext('2d', { alpha: false });
  b.fillStyle = BASE; b.fillRect(0, 0, base.width, h); b.imageSmoothingQuality = 'high';
  const o = -j * CHUNK + R / s; // origem da peça (px do canvas, antes da escala)
  paintSharp(b, k, o, s, base.width);
  if (PREV[k]) paintSharp(b, PREV[k], o - pieceW(PREV[k], dev), s, base.width);
  if (NEXT[k]) paintSharp(b, NEXT[k], o + pw, s, base.width);
  const c = canvas(w, h); const x = c.getContext('2d', { alpha: false });
  for (let n = 0; n < BLUR_N; n++) { x.globalAlpha = 1 / (n + 1); x.drawImage(base, -2 * R + (2 * R * n) / (BLUR_N - 1), 0); }
  pre.blur[k][j] = c;
}

/** começa a preparar a pista para a escala `dev` (px do canvas por px do jogo); devolve true quando a pode desenhar */
export function prepareTrack(dev) {
  if (!trackReady()) return false;
  if (pre && pre.dev === dev) return true;
  pre = { dev, hd: Math.round(H * dev), sharp: {}, blur: {}, queue: [] };
  UNIQUE.forEach((k) => { pre.sharp[k] = Array(nChunks(k, dev)).fill(null); pre.blur[k] = Array(nChunks(k, dev)).fill(null); });
  ['A', 'R'].forEach((k) => pre.sharp[k].forEach((_, i) => makeSharp(k, i))); // as da partida já
  UNIQUE.forEach((k) => pre.sharp[k].forEach((c, i) => { if (!c) pre.queue.push(['s', k, i]); }));
  UNIQUE.forEach((k) => pre.blur[k].forEach((_, i) => pre.queue.push(['b', k, i]))); // desfocadas (precisam das nítidas vizinhas)
  return true;
}

/** prepara o bloco seguinte (um por chamada); devolve false quando já estão todos */
export function prepareBlurStep() {
  if (!pre || !pre.queue.length) return false;
  const [t, k, i] = pre.queue.shift();
  if (t === 's') makeSharp(k, i); else makeBlur(k, i);
  return true;
}

/**
 * desenha a pista a partir de camX (px da faixa). blur 0..1 = quanto do fundo desfocado (velocidade). dev = px do canvas por
 * px do jogo (view.scale): com ela a pista é copiada 1:1, sem reamostragem. oy = deslocamento vertical (tremor da câmara).
 */
export function drawTrack(ctx, camX, blur = 0, dev = 0, oy = 0) {
  const td = Math.min(dev, TRACK_DEV_MAX); const f = dev / (td || 1); // f > 1 só em ecrãs muito grandes
  if (dev > 0 && prepareTrack(td)) {
    const ox = camX * SCALE * td; const cw = W * td; const dy = Math.round(oy * td);
    ctx.save(); ctx.setTransform(f, 0, 0, f, 0, 0);
    if (dy) { ctx.fillStyle = BASE; ctx.fillRect(0, 0, cw, pre.hd + 2); }
    for (const { k, x } of PLACED) {
      const x0 = Math.round(x * SCALE * td - ox); const pw = pieceW(k, td);
      if (x0 > cw || x0 + pw < 0) continue;
      const sh = pre.sharp[k]; const bl = pre.blur[k];
      for (let i = 0; i < sh.length; i++) {
        const dx = x0 + i * CHUNK; if (dx > cw || dx + CHUNK < 0) continue;
        const bc = bl[i];
        // só nítida, só desfocada (a alta velocidade) ou as duas misturadas (na transição)
        if (!bc || blur < 0.98) {
          ctx.globalAlpha = 1;
          if (sh[i]) ctx.drawImage(sh[i], dx, dy);
          else { const im = img(PIECES[k][0]); ctx.save(); ctx.beginPath(); ctx.rect(dx, dy, Math.min(CHUNK, pw - i * CHUNK) + 1, pre.hd); ctx.clip(); ctx.drawImage(im, x0, dy, pw, pre.hd); ctx.restore(); }
        }
        if (bc && blur > 0.02) { ctx.globalAlpha = blur >= 0.98 ? 1 : blur; ctx.drawImage(bc, dx, dy, bc.width / BLUR_SCALE, pre.hd); }
      }
    }
    ctx.restore();
    return;
  }
  // ainda sem as imagens: desenho direto do que houver
  ctx.fillStyle = BASE; ctx.fillRect(0, 0, W, H);
  for (const { k, x } of PLACED) {
    const w = PIECES[k][1]; if (x + w < camX || x > camX + VIEW_W) continue;
    const im = img(PIECES[k][0]); if (!im.ok) continue;
    ctx.drawImage(im, (x - camX) * SCALE, 0, w * SCALE + 1, H);
  }
}
/** liberta os blocos preparados (memória) ao sair da corrida */
export const releaseTrack = () => { pre = null; };
/** imagens da pista já carregadas? */
export const trackReady = () => UNIQUE.every((k) => img(PIECES[k][0]).ok);
/** pede as imagens da pista (para começarem a carregar antes da corrida) */
export const preloadTrack = () => UNIQUE.forEach((k) => img(PIECES[k][0]));
/** fração das imagens da pista já carregadas (0..1), para a barra LOADING TRACK */
export const trackProgress = () => UNIQUE.filter((k) => img(PIECES[k][0]).ok).length / UNIQUE.length;
