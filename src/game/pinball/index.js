// FlipperScrap — mesa de pinball com física própria (sub-passos fixos para a bola não atravessar paredes),
// ritmo de pinball clássico de PC: flippers rápidos, mola com carga, nudge com TILT, bumpers, slingshots,
// pistas, órbita, alvos, multiplicador, missões progressivas e o modo SURTO DO BUNKER.
// Desenho em 2 camadas: a arte da mesa (mesa.webp, na resolução original) + camada dinâmica por frame
// (luzes da arte a acender/apagar, flippers, mola, bola, partículas). Unidades = píxeis da imagem (1080 x 1934).
import { createMusic } from './music';
import { MESA_URL, W, H, LANE_X, BALL_R, RAIL, WALLS, SLINGS, BUMPERS, REACTORS, TARGETS, CORE, FLIPPERS, SENSORS, PLUNGER, PATHS, ENTRIES, STUDS, OUTER_RING, INNER_RING, CAPSULES, MULT_LAMPS, ARROWS, INSERTS, FIREWALL_PANEL, NIGHT_LIGHTS, SCREENS, MASCOT_SCREEN } from './table';
import { getSound, setSound, loadBest, saveBest } from '../lcd/engine';
import { onGameCommand, reportGame } from '../gameRemote';
import { createTouchAdjust } from '../touchAdjust';
import { gameAction } from '../gameKeys';
import { t as tr } from '../../i18n';
import '../lcd/lcd.css';
import './pinball.css';

export const BEST_KEY = 'pb_pinball_best';
const CRT_KEY = 'pb_pinball_crt';
const G = 2700;            // gravidade (px/s²) ao longo da mesa
const DT = 1 / 600;        // passo de física
const VMAX = 6200;
const TS = 0.68;
const FLICK_LEN = 0.85; // duração de cada falha da barra de luz (s)           // escala de tempo da física: bola mais lenta e "flutuante", como no pinball clássico de PC
const WALL_E = 0.45;       // ressalto das calhas
const FLIP_E = 0.28;
const BALLS = 3;           // bolas no início (+1 por cada 1000 pontos)
const REACTOR_CD = 0.35; // pausa mínima (s) entre dois toques no mesmo reator
const PTS = 3;             // pontos base de cada peça x3 (bumper 30, rampa 225...)
const STEP = 1000;         // cada 1000 pontos: 1 bolinha no anel externo + bola extra
const SAVE_T = 10;         // segundos de "bola salva" depois do lançamento
const RANKS = ['RECRUTA', 'SUCATEIRO', 'VIGIA', 'ENGENHEIRO', 'COMANDANTE', 'LENDA DO BUNKER'];
const MISSIONS = [
  { key: 'bumper', need: 12, text: 'Acerta {n} vezes nos bumpers' },
  { key: 'lanes', need: 1, text: 'Acende as 3 pistas do topo (os flippers rodam as luzes)' },
  { key: 'firewall', need: 1, text: 'Rompe a Firewall (3 alvos à direita)' },
  { key: 'orbit', need: 2, text: 'Faz {n} rampas ou órbitas' },
  { key: 'core', need: 3, text: 'Passa {n} vezes pelo núcleo' },
  { key: 'sling', need: 8, text: '{n} ressaltos nos slingshots' },
  { key: 'reactor', need: 6, text: 'Passa {n} vezes pelos reatores laranja' },
  { key: 'inlane', need: 3, text: 'Passa {n} vezes pelas pistas interiores' },
];

// ---------- áudio procedural (Web Audio) ----------
let ac = null; let noiseBuf = null;
function audio() {
  try {
    if (!ac) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; ac = new AC(); }
    if (ac.state === 'suspended') ac.resume();
    if (!noiseBuf) { noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  } catch { return null; }
  return ac;
}
function tone(f, d, { type = 'square', vol = 0.05, to = null, delay = 0 } = {}) {
  if (!getSound() || !ac || ac.state !== 'running') return;
  const t0 = ac.currentTime + delay; const o = ac.createOscillator(); const g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t0); if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + d);
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
  o.connect(g).connect(ac.destination); o.start(t0); o.stop(t0 + d + 0.02);
}
function noise(d, { vol = 0.06, freq = 1200, q = 0.8, delay = 0 } = {}) {
  if (!getSound() || !ac || ac.state !== 'running' || !noiseBuf) return;
  const t0 = ac.currentTime + delay; const s = ac.createBufferSource(); s.buffer = noiseBuf;
  const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = ac.createGain(); g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
  s.connect(f).connect(g).connect(ac.destination); s.start(t0); s.stop(t0 + d + 0.02);
}
const SND = {
  alarm: () => { for (let i = 0; i < 4; i++) { tone(880, 0.22, { vol: 0.05, to: 620, type: 'square', delay: i * 0.55 }); tone(620, 0.2, { vol: 0.04, to: 880, type: 'square', delay: i * 0.55 + 0.25 }); } },
  flip: () => { noise(0.05, { vol: 0.09, freq: 500 }); tone(140, 0.05, { vol: 0.04, to: 90 }); },
  flipDown: () => noise(0.03, { vol: 0.03, freq: 300 }),
  bumper: () => { tone(620, 0.09, { vol: 0.06, to: 260 }); noise(0.04, { vol: 0.05, freq: 2500 }); },
  reactor: () => tone(880, 0.06, { vol: 0.045, to: 520, type: 'triangle' }),
  sling: () => { tone(320, 0.06, { vol: 0.05, to: 180 }); noise(0.03, { vol: 0.05, freq: 900 }); },
  target: () => { tone(1320, 0.05, { vol: 0.04 }); tone(1760, 0.07, { vol: 0.035, delay: 0.05 }); },
  lane: () => tone(1500, 0.04, { vol: 0.035, type: 'triangle' }),
  wall: (v) => noise(0.025, { vol: Math.min(0.05, v / 30000), freq: 700 }),
  launch: (p) => { noise(0.25, { vol: 0.08, freq: 400 + p * 900, q: 0.5 }); tone(90, 0.15, { vol: 0.05, to: 60 }); },
  charge: (p) => tone(180 + p * 500, 0.03, { vol: 0.015, type: 'sawtooth' }),
  mult: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.09, { vol: 0.045, delay: i * 0.07 })),
  mission: () => [659, 784, 988, 1319, 1568].forEach((f, i) => tone(f, 0.1, { vol: 0.045, delay: i * 0.07, type: 'triangle' })),
  night: () => [392, 523, 659, 784, 1047, 1319, 1568, 2093].forEach((f, i) => tone(f, 0.12, { vol: 0.05, delay: i * 0.06, type: 'sawtooth' })),
  jackpot: () => [1047, 1319, 1568, 2093, 1568, 2093].forEach((f, i) => tone(f, 0.1, { vol: 0.05, delay: i * 0.06 })),
  nudge: () => noise(0.08, { vol: 0.08, freq: 160, q: 0.4 }),
  warn: () => tone(220, 0.15, { vol: 0.05, type: 'sawtooth' }),
  tilt: () => { tone(110, 0.6, { vol: 0.07, type: 'sawtooth', to: 70 }); tone(116, 0.6, { vol: 0.05, type: 'square', to: 72 }); },
  drain: () => tone(440, 0.6, { vol: 0.05, type: 'sawtooth', to: 70 }),
  save: () => [784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.08, { vol: 0.04, delay: i * 0.08 })),
  over: () => [784, 659, 523, 392, 262].forEach((f, i) => tone(f, 0.22, { vol: 0.05, delay: i * 0.2, type: 'triangle' })),
  extra: () => [523, 784, 1047, 1568].forEach((f, i) => tone(f, 0.14, { vol: 0.05, delay: i * 0.1, type: 'triangle' })),
  // caricas a cair numa caixa de metal (combo do multiplicador)
  caps: (n = 9) => { for (let i = 0; i < n; i++) { const d = i * 0.055 + Math.random() * 0.03; const f = 2400 + Math.random() * 2600; tone(f, 0.07, { vol: 0.03, type: 'triangle', delay: d, to: f * 0.92 }); tone(f * 1.51, 0.05, { vol: 0.012, type: 'sine', delay: d }); noise(0.03, { vol: 0.03, freq: 5200, q: 2, delay: d }); } },
  // tema curto e misterioso (jazz noir) quando a bola entra no circuito rosa — composição original
  stranger: () => {
    [[45, 0, 0.5], [46, 0.45, 0.5], [52, 0.9, 1.3]].forEach(([n, d, len]) => { const f = 440 * 2 ** ((n - 69) / 12); tone(f, len, { vol: 0.06, type: 'sawtooth', delay: d }); tone(f * 2, len * 0.8, { vol: 0.025, type: 'square', delay: d }); });
    noise(1.6, { vol: 0.035, freq: 7000, q: 0.6, delay: 0.85 }); // prato em crescendo
    tone(110, 1.8, { vol: 0.05, type: 'triangle', delay: 0.9, to: 98 });
  },
  // rampa: subida com sopro, como nas mesas de PC dos anos 90
  ramp: () => { noise(0.45, { vol: 0.06, freq: 900, q: 1.2 }); [392, 523, 659, 784].forEach((f, i) => tone(f, 0.08, { vol: 0.035, delay: 0.05 + i * 0.06, type: 'square' })); },
  kick: () => { tone(160, 0.12, { vol: 0.07, to: 60 }); noise(0.08, { vol: 0.07, freq: 300, q: 0.6 }); },
};
const MUTE = new Proxy({}, { get: () => () => {} });

const themeRgb = () => { try { return (getComputedStyle(document.documentElement).getPropertyValue('--c') || '0 255 65').trim() || '0 255 65'; } catch { return '0 255 65'; } };
function palette(crt) {
  const th = `rgb(${themeRgb().split(/\s+/).join(',')})`;
  if (crt) return { green: th, orange: '#ffb000', blue: th, red: th, pink: th, cream: th, skin: th, hat: th, glow: th, ball: '#e8f5ea', text: th, dim: 'rgba(0,0,0,.55)' };
  return { green: '#5dff8a', orange: '#ffa73a', blue: '#57d6ff', red: '#ff4a3a', pink: '#ff63c4', cream: '#f1e6cc', skin: '#f6d2a8', hat: '#e7d08c', glow: '#ffe9a8', ball: '#f4f6f8', text: '#f1e6cc', dim: 'rgba(0,0,0,.55)' };
}

// ---------- jogo ----------
export function createPinball(canvas, { demo = false, onEvent = () => {} } = {}) {
  const S = demo ? MUTE : SND;
  const ctx = canvas.getContext('2d');
  canvas.width = W; canvas.height = H; // resolução nativa da arte
  let crt = false; try { crt = !demo && localStorage.getItem(CRT_KEY) === '1'; } catch { /* sem armazenamento */ }
  let layer = null; let col = palette(crt);
  const img = new Image(); img.decoding = 'async'; img.src = MESA_URL;
  let nightLit = null; let nightDim = null; let mascot = null; let mascotRed = null; let jars = []; let chev = [];
  function buildLayer() {
    col = palette(crt);
    if (!img.complete || !img.naturalWidth) return;
    layer = document.createElement('canvas'); layer.width = W; layer.height = H;
    const c = layer.getContext('2d'); c.drawImage(img, 0, 0, W, H);
    if (crt) { // modo CRT: a arte inteira na cor do tema (ecrã de fósforo)
      c.globalCompositeOperation = 'saturation'; c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
      c.globalCompositeOperation = 'multiply'; c.fillStyle = `rgb(${themeRgb().split(/\s+/).join(',')})`; c.fillRect(0, 0, W, H);
      c.globalCompositeOperation = 'source-over'; c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(0, 0, W, H);
    }
    // chevrons da rampa rosa: píxeis rosa-claro agrupados em faixas ao longo da rampa (efeito túnel de noite)
    { const X0 = 200; const Y0 = 655; const CW = 290; const CH = 260;
      const src = document.createElement('canvas'); src.width = CW; src.height = CH; const sc = src.getContext('2d'); sc.drawImage(layer, -X0, -Y0);
      const sd = sc.getImageData(0, 0, CW, CH).data; const P = PATHS.yellow.pts.slice(0, 6); const PLn = [0]; for (let k = 1; k < P.length; k++) PLn.push(PLn[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1])); const NB = 7;
      const bands = Array.from({ length: NB }, () => sc.createImageData(CW, CH));
      for (let yy = 0; yy < CH; yy++) for (let xx = 0; xx < CW; xx++) {
        const i = (yy * CW + xx) * 4; const r = sd[i]; const gg = sd[i + 1]; const b = sd[i + 2];
        if (!(r > 185 && b > 170 && gg > 110 && r - gg > 45)) continue;
        const x = xx + X0; const y = yy + Y0; let best = 1e9; let sAt = 0;
        for (let k = 1; k < P.length; k++) { const [ax, ay] = P[k - 1]; const [bx, by] = P[k]; const dx = bx - ax; const dy = by - ay; const l2 = dx * dx + dy * dy; let u = ((x - ax) * dx + (y - ay) * dy) / l2; u = Math.max(0, Math.min(1, u)); const d = Math.hypot(ax + dx * u - x, ay + dy * u - y); if (d < best) { best = d; sAt = PLn[k - 1] + u * Math.sqrt(l2); } }
        if (best > 60) continue;
        const bi = Math.min(NB - 1, Math.floor(sAt / (PLn[PLn.length - 1] / NB))); const o = bands[bi].data; o[i] = 255; o[i + 1] = 105; o[i + 2] = 220; o[i + 3] = 255;
      }
      chev = bands.map((id) => { const c = document.createElement('canvas'); c.width = CW; c.height = CH; c.getContext('2d').putImageData(id, 0, 0);
        const bl = document.createElement('canvas'); bl.width = CW; bl.height = CH; const bc = bl.getContext('2d'); bc.filter = 'blur(6px)'; bc.drawImage(c, 0, 0); bc.drawImage(c, 0, 0);
        return { c, bl, x: X0, y: Y0 }; }); }
    // sprites dos frascos (píxeis verde-claros do vidro) para brilharem e piscarem
    jars = CAPSULES.map(([x, y]) => { const c = document.createElement('canvas'); c.width = 180; c.height = 200; const jc = c.getContext('2d'); jc.drawImage(layer, -(x - 90), -(y - 110));
      const id = jc.getImageData(0, 0, 180, 200); const d = id.data;
      for (let i = 0; i < d.length; i += 4) { if (!(d[i + 1] > 160 && d[i + 1] > d[i] + 60 && d[i + 1] > d[i + 2] + 35)) d[i + 3] = 0; }
      jc.putImageData(id, 0, 0); return { c, x: x - 90, y: y - 110 }; });
    // sprite do boneco do painel (píxeis verdes) para o fazer brilhar
    mascot = document.createElement('canvas'); mascot.width = 92; mascot.height = 118;
    { const mc = mascot.getContext('2d'); mc.drawImage(layer, -815, -760); const id = mc.getImageData(0, 0, 92, 118); const d = id.data;
      for (let i = 0; i < d.length; i += 4) { if (!(d[i + 1] > d[i] + 40 && d[i + 1] > d[i + 2] + 25)) d[i + 3] = 0; }
      mc.putImageData(id, 0, 0);
      mascotRed = document.createElement('canvas'); mascotRed.width = 92; mascotRed.height = 118; const rc = mascotRed.getContext('2d'); const rd = rc.createImageData(92, 118);
      for (let i = 0; i < d.length; i += 4) { rd.data[i] = Math.min(255, d[i + 1] * 1.15); rd.data[i + 1] = d[i + 1] * 0.18; rd.data[i + 2] = d[i + 1] * 0.15; rd.data[i + 3] = d[i + 3]; }
      rc.putImageData(rd, 0, 0); }
    // noite: a arte multiplicada pela luz dos elementos marcados (o resto fica no escuro)
    const mask = document.createElement('canvas'); mask.width = W; mask.height = H;
    const m = mask.getContext('2d'); m.fillStyle = '#000'; m.fillRect(0, 0, W, H); m.globalCompositeOperation = 'lighter';
    NIGHT_LIGHTS.forEach(([x, y, r, color]) => { const gr = m.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, color); gr.addColorStop(0.35, color + 'aa'); gr.addColorStop(1, color + '00'); m.fillStyle = gr; m.fillRect(x - r, y - r, r * 2, r * 2); });
    nightDim = document.createElement('canvas'); nightDim.width = W; nightDim.height = H; // máquina 'desligada': arte em verde muito escuro
    { const dc = nightDim.getContext('2d'); dc.drawImage(layer, 0, 0); const id = dc.getImageData(0, 0, W, H); const d = id.data;
      for (let k = 0; k < d.length; k += 4) { const gy = (d[k] + d[k + 1] + d[k + 2]) / 3; d[k] = gy * 0.2; d[k + 1] = gy * 0.62; d[k + 2] = gy * 0.33; }
      dc.putImageData(id, 0, 0); }
    nightLit = document.createElement('canvas'); nightLit.width = W; nightLit.height = H;
    const n = nightLit.getContext('2d'); n.drawImage(layer, 0, 0); n.globalCompositeOperation = 'multiply'; n.drawImage(mask, 0, 0);
    n.globalCompositeOperation = 'destination-in'; n.drawImage(mask, 0, 0); // fora da luz: transparente
  }
  img.onload = buildLayer; buildLayer();
  const lens = (path) => { const L = []; let acc = 0; path.forEach((p, i) => { if (i) acc += Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]); L.push(acc); }); return L; };

  // colisores fixos
  const segs = [];
  WALLS.forEach((p) => { for (let i = 0; i < p.length - 1; i++) segs.push({ ax: p[i][0], ay: p[i][1], bx: p[i + 1][0], by: p[i + 1][1], r: RAIL, kind: 'wall' }); });
  SLINGS.forEach((s, i) => {
    segs.push({ ax: s.a[0], ay: s.a[1], bx: s.b[0], by: s.b[1], r: 5, kind: 'wall' });
    segs.push({ ax: s.b[0], ay: s.b[1], bx: s.c[0], by: s.c[1], r: 5, kind: 'wall' });
    segs.push({ ax: s.a[0], ay: s.a[1], bx: s.c[0], by: s.c[1], r: 6, kind: 'sling', id: i });
  });
  TARGETS.forEach((tg, i) => segs.push({ ax: tg.x, ay: tg.y, bx: tg.x, by: tg.y + tg.h, r: 8, kind: 'target', id: i }));
  const circles = [...BUMPERS.map((b, i) => ({ ...b, kind: 'bumper', id: i })), ...STUDS.map((b, i) => ({ ...b, kind: 'stud', id: i }))];

  // modo de testes (só no artefacto de testes; no site do GitHub fica escondido)
  const T = { colliders: false, lights: true, slow: false, infinite: false, place: false };
  const fl = FLIPPERS.map((f) => ({ ...f, a: f.rest, w: 0, held: false }));
  const ball = { x: PLUNGER.x, y: PLUNGER.rest, vx: 0, vy: 0 };
  let g; // estado da partida
  const input = { L: false, R: false, plunge: false };
  const fx = { parts: [], pops: [], shake: 0, flash: {} };
  let best = loadBest(BEST_KEY);

  function newGame() {
    g = {
      mode: 'play', paused: false, score: 0, ball: 1, extra: 0, mult: 1, reactorHits: 0, reactorCd: [], bonus: 0, tilt: false, tiltLvl: 0,
      lanes: [false, false, false], targets: [false, false, false], missionsDone: 0, rank: 0,
      balls: BALLS, alertT: 0, nextK: STEP, jarNext: 2000, jarIdx: 0, jarI: 0, jarT: 0, outer: 0, inner: 0, night: false, nightK: 0, won: false, show: null, nextShow: 1e9, trail: [], flickT: -1, nextFlick: 20, flickK: 5000,
      mission: 0, prog: 0, inLane: true, charge: 0, saveT: 0, launched: false,
      stuckT: 0, msg: '', msgT: 0, overT: 0, newBest: false, sensorsIn: {}, time: 0, slingCd: [0, 0], lastWallSnd: 0,
    };
    resetBall();
    say(tr(demo ? 'DEMO' : 'Segura LANÇAR para disparar a bola'), 4);
  }
  function resetBall() {
    Object.assign(ball, { x: PLUNGER.x, y: PLUNGER.rest, vx: 0, vy: 0 });
    g.ramp = null; g.inLane = true; g.launched = false; g.charge = 0; g.tilt = false; g.tiltLvl = 0; g.stuckT = 0;
  }
  function say(msg, secs = 2.2) { g.msg = msg; g.msgT = secs; }
  function pop(text, x, y, color) { fx.pops.push({ text, x, y, t: 0, color: color || col.cream }); if (fx.pops.length > 12) fx.pops.shift(); }
  function sparks(x, y, color, n = 10) { for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2; const v = 160 + Math.random() * 600; fx.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 0.3 + Math.random() * 0.35, color }); } if (fx.parts.length > 160) fx.parts.splice(0, fx.parts.length - 160); }
  const missionNeed = () => { const m = MISSIONS[g.mission]; return Math.max(1, Math.round(m.need * (1 + g.rank * 0.5))); };
  const missionText = () => tr(MISSIONS[g.mission].text, { n: missionNeed() });

  function add(pts, x, y) {
    if (g.tilt || g.mode !== 'play') return;
    const v = pts * PTS; // o multiplicador só conta no bónus de fim de bola (como no pinball clássico)
    g.score += v; g.bonus += Math.max(1, Math.round(v / 10));
    if (x != null && v >= 10) pop(String(v), x, y);
    while (g.score >= g.nextK && g.mode === 'play') { g.nextK += STEP; ringStep(); }
    while (g.score >= g.flickK) { g.flickK += 5000; g.flickT = 0; g.nextFlick = g.time + 20; }
    while (g.score >= g.jarNext) { g.jarNext += 2000; g.jarI = g.jarIdx++ % CAPSULES.length; g.jarT = 1.8; } // a cada 2000 pontos pisca um frasco
    if (!demo && g.score > best) { best = g.score; g.newBest = true; }
  }
  function progress(key, n = 1) {
    if (g.tilt) return;
    const m = MISSIONS[g.mission];
    if (m.key !== key) return;
    g.prog += n;
    if (g.prog >= missionNeed()) {
      add(100 * (g.rank + 1)); S.mission();
      say(tr('MISSÃO CUMPRIDA!'), 2.2); g.missionsDone += 1; lightShow('sweep');
      if (g.missionsDone % 4 === 0) { g.rank = Math.min(RANKS.length - 1, g.rank + 1); setTimeout(() => say(tr('NOVA PATENTE: {r}', { r: tr(RANKS[g.rank]) }), 2.4), 1500); }
      g.mission = (g.mission + 1) % MISSIONS.length; g.prog = 0;
    }
  }
  // espetáculo de luzes da mesa: 'flash' (pisca tudo), 'sweep' (faixa de luz de cima a baixo), 'strobe' (insertos a piscar)
  function lightShow(type) { g.show = { type, t: 0 }; }
  // cada 1000 pontos: bola extra + 1 bolinha no anel externo; anel externo cheio = 1 luz no anel interno e troca dia/noite
  function ringStep() {
    g.outer += 1; g.ringTotal = (g.ringTotal || 0) + 1; fx.flash.extra = 1.2;
    if (g.ringTotal % 4 === 0) { g.balls += 1; S.extra(); say(tr('BOLA EXTRA!'), 1.6); } // bola extra a cada 4 bolinhas azuis
    if (g.outer >= OUTER_RING.length) {
      g.outer = 0; g.inner += 1;
      if (g.inner >= INNER_RING.length) { // anel interno completo: fim do jogo (vitória)
        g.won = true; g.mode = 'over'; g.overT = 0; S.night(); lightShow('flash');
        if (!demo && g.score >= best) { best = g.score; g.newBest = true; }
        if (!demo && g.newBest) saveBest(BEST_KEY, best);
        onEvent('over'); return;
      }
      g.night = !g.night; S.night(); lightShow(g.night ? 'strobe' : 'sweep');
      say(g.night ? tr('MODO NOTURNO! O ANEL CONTA A VERMELHO') : tr('MODO DIURNO!'), 2.8);
    } else { say(tr('BOLA EXTRA!'), 1.4); lightShow('flash'); }
  }

  // ---------- física ----------
  function resolve(nx, ny, svx, svy, e, fric = 0.015) {
    const rvx = ball.vx - svx; const rvy = ball.vy - svy; const vn = rvx * nx + rvy * ny;
    if (vn >= 0) return 0;
    const tvx = rvx - vn * nx; const tvy = rvy - vn * ny;
    // atrito só em impactos (a bola encostada a uma rampa continua a rolar); ressalto quase nulo em contactos lentos
    const k = vn < -320 ? 1 - fric : 1; const ee = vn < -160 ? e : 0;
    ball.vx = svx + tvx * k - ee * vn * nx;
    ball.vy = svy + tvy * k - ee * vn * ny;
    return -vn;
  }
  function closest(ax, ay, bx, by) {
    const dx = bx - ax; const dy = by - ay; const l2 = dx * dx + dy * dy;
    let u = l2 ? ((ball.x - ax) * dx + (ball.y - ay) * dy) / l2 : 0; u = u < 0 ? 0 : u > 1 ? 1 : u;
    return [ax + dx * u, ay + dy * u, u];
  }
  function hitSeg(s) {
    const [px, py, u] = closest(s.ax, s.ay, s.bx, s.by);
    let dx = ball.x - px; let dy = ball.y - py; const d2 = dx * dx + dy * dy; const rr = BALL_R + s.r;
    if (d2 >= rr * rr) return;
    const d = Math.sqrt(d2) || 0.0001; dx /= d; dy /= d;
    if (s.kind === 'gate' && ball.vy < 0) return; // a subir passa
    ball.x = px + dx * rr; ball.y = py + dy * rr;
    const imp = resolve(dx, dy, 0, 0, s.kind === 'target' ? 0.3 : WALL_E);
    if (imp <= 0) return;
    if (s.kind === 'sling') {
      if (imp > 160 && u > 0.04 && u < 0.96 && g.slingCd[s.id] <= 0) { // só a face da aresta dá coice (as pontas não)
        ball.vx += dx * 1400; ball.vy += dy * 1400; g.slingCd[s.id] = 0.12; fx.flash[`s${s.id}`] = 0.12;
        S.sling(); add(1, px, py); progress('sling'); sparks(px, py, col.orange, 6);
      }
    } else if (s.kind === 'target') {
      if (imp > 110) targetHit(s.id);
    } else if (imp > 680 && g.time - g.lastWallSnd > 0.05) { g.lastWallSnd = g.time; S.wall(imp); }
  }
  function hitCircle(c) {
    let dx = ball.x - c.x; let dy = ball.y - c.y; const d2 = dx * dx + dy * dy; const rr = BALL_R + c.r;
    if (d2 >= rr * rr) return;
    const d = Math.sqrt(d2) || 0.0001; dx /= d; dy /= d;
    ball.x = c.x + dx * rr; ball.y = c.y + dy * rr;
    const imp = resolve(dx, dy, 0, 0, c.kind === 'stud' ? 0.45 : 0.5);
    if (c.kind === 'stud') { if (imp > 260 && !g.tilt) { fx.flash[`stud${c.id}`] = 0.18; add(2, c.x, c.y - 30); if (imp > 680) S.wall(imp); } return; }
    if (g.tilt) return; // em TILT os bumpers ficam mortos
    const kick = 1400;
    const out = ball.vx * dx + ball.vy * dy;
    if (out < kick) { ball.vx += dx * (kick - out); ball.vy += dy * (kick - out); }
    fx.flash[`${c.kind}${c.id}`] = 0.14;
    if (c.kind === 'bumper') { S.bumper(); add(10, c.x, c.y - 60); progress('bumper'); sparks(c.x + dx * c.r, c.y + dy * c.r, col.cream, 10); }
    else { S.reactor(); add(5, c.x, c.y - 44); progress('reactor'); sparks(c.x + dx * c.r, c.y + dy * c.r, col.orange, 6); }
  }
  function hitFlipper(f) {
    const ex = f.px + Math.cos(f.a) * f.len; const ey = f.py + Math.sin(f.a) * f.len;
    const [px, py, u] = closest(f.px, f.py, ex, ey);
    const r = f.r1 + (f.r2 - f.r1) * u;
    let dx = ball.x - px; let dy = ball.y - py; const d2 = dx * dx + dy * dy; const rr = BALL_R + r;
    if (d2 >= rr * rr) return;
    const d = Math.sqrt(d2) || 0.0001; dx /= d; dy /= d;
    ball.x = px + dx * rr; ball.y = py + dy * rr;
    // velocidade da superfície do flipper no ponto de contacto (ω × r)
    const svx = -f.w * (py - f.py); const svy = f.w * (px - f.px);
    resolve(dx, dy, svx, svy, FLIP_E, 0.02);
  }
  function targetHit(i) {
    if (g.tilt) return;
    fx.flash[`t${i}`] = 0.2; S.target(); add(15, TARGETS[i].x - 40, TARGETS[i].y + 10);
    if (!g.targets[i]) {
      g.targets[i] = true;
      if (g.targets.every(Boolean)) {
        g.targets = [false, false, false]; add(250); say(tr('FIREWALL ROMPIDA!'), 2.2); S.mission();
        fx.flash.fw = 2; progress('firewall'); lightShow('strobe');
      }
    }
  }
  function sensor(id) {
    if (g.tilt) return;
    if (id.startsWith('lane')) {
      const i = Number(id[4]); S.lane(); add(20, SENSORS[i].x, SENSORS[i].y + 40);
      if (g.launchT != null && g.time - g.launchT < 6) { g.launchT = null; add(150); say(tr('SKILL SHOT!'), 1.8); S.jackpot(); } // mola com força certa: a bola cai numa pista
      g.lanes[i] = true;
      if (g.lanes.every(Boolean)) {
        g.lanes = [false, false, false]; add(100);
        if (g.mult < 5) { g.mult += 1; say(tr('MULTIPLICADOR {m}X', { m: g.mult }), 2); S.mult(); S.caps(6 + g.mult * 2); onEvent('duck'); } else say(tr('PISTAS COMPLETAS!'), 1.6);
        progress('lanes');
      }
    } else if (id === 'core') {
      add(25, CORE.x, CORE.y - 70); S.target();
      fx.flash.core = 0.5; progress('core');
    } else if (id === 'inL' || id === 'inR') { add(10); S.lane(); progress('inlane'); fx.flash[id] = 0.4; }
  }

  function stepFlipper(f, dt) {
    const target = f.held && !g.tilt ? f.up : f.rest;
    const dir = Math.sign(target - f.a);
    const speed = f.held && !g.tilt ? 26 : 15;
    if (Math.abs(target - f.a) < 1e-4) f.w = 0;
    else { let na = f.a + dir * speed * dt; if ((dir > 0 && na > target) || (dir < 0 && na < target)) na = target; f.w = (na - f.a) / dt; f.a = na; }
  }
  function stepPhysics(dt) {
    // flippers
    for (const f of fl) stepFlipper(f, dt);
    ball.vy += G * dt;
    const sp = Math.hypot(ball.vx, ball.vy); if (sp > VMAX) { ball.vx *= VMAX / sp; ball.vy *= VMAX / sp; }
    ball.x += ball.vx * dt; ball.y += ball.vy * dt;
    for (const s of segs) hitSeg(s);
    for (const c of circles) hitCircle(c);
    for (const f of fl) hitFlipper(f);
    // bocas das rampas/túneis: a bola entra e segue o caminho desenhado
    if (!g.ramp && !g.tilt) for (const e of ENTRIES) {
      if ((ball.x - e.x) ** 2 + (ball.y - e.y) ** 2 < e.r * e.r && ball.vy < e.vy && (e.vxMax == null || ball.vx < e.vxMax)) { startPath(e.path, Math.hypot(ball.vx, ball.vy)); break; }
    }
    // caminho azul: a mola entrega a bola à calha da direita
    if (!g.ramp && g.inLane && ball.y < PATHS.blue.pts[0][1] && ball.vy < -900) { g.inLane = false; g.saveT = SAVE_T; startPath('blue', -ball.vy); }
    // sensores (dispara ao entrar)
    for (const s of SENSORS) {
      const inside = (ball.x - s.x) ** 2 + (ball.y - s.y) ** 2 < s.r * s.r;
      if (inside && !g.sensorsIn[s.id]) sensor(s.id);
      g.sensorsIn[s.id] = inside;
    }
  }

  const PL = Object.fromEntries(Object.entries(PATHS).map(([k, p]) => [k, lens(p.pts)]));
  const near = (L, pts, marks) => (marks || []).map(([mx, my]) => { let bi = 0; let bd = 1e9; pts.forEach(([x, y], i) => { const d = Math.hypot(x - mx, y - my); if (d < bd) { bd = d; bi = i; } }); return L[bi]; });
  const PMARK = Object.fromEntries(Object.entries(PATHS).map(([k, p]) => [k, { jumps: near(PL[k], p.pts, p.jumps), hide: (p.hide || []).map(([a, b]) => near(PL[k], p.pts, [a, b]).sort((u, v) => u - v)) }]));
  // Launch Bumpers (nº 15): devolve a bola com impulso (acelera e ressalta para fora do centro), acende, faz som, dá pontos
  // e conta para a missão; a cada 6 toques o multiplicador sobe 1X (até 5X)
  function reactorHit(c, k, nx, ny) {
    if (g.tilt) return;
    g.reactorCd[k] = g.time; const R = g.ramp;
    if (R) { R.v = Math.min(2600, R.v + 450 + Math.random() * 250); R.jolt = { x: nx * (10 + Math.random() * 8), y: ny * (10 + Math.random() * 8), t: 0.14 }; }
    fx.flash[`reactor${k}`] = 0.3; S.reactor(); add(5, c.x, c.y - 44); progress('reactor'); sparks(c.x + nx * c.hit, c.y + ny * c.hit, col.orange, 8);
    g.reactorHits += 1;
    if (g.reactorHits % 6 === 0) {
      if (g.mult < 5) { g.mult += 1; say(tr('REATORES: MULTIPLICADOR {m}X', { m: g.mult }), 2); S.mult(); } else say(tr('REATORES NO MÁXIMO!'), 1.4);
    }
  }
  function startPath(kind, speed, wait = 0) {
    // o caminho começa onde a bola está (sem saltos/teleporte até ao primeiro ponto)
    const P0 = PATHS[kind].pts; const off = Math.hypot(ball.x - P0[0][0], ball.y - P0[0][1]);
    const path = off > 2 && off < 120 ? [[ball.x, ball.y], ...P0] : P0; const o = path === P0 ? 0 : off;
    g.ramp = { kind, path, L: o ? [0, ...PL[kind].map((v) => v + o)] : PL[kind], off: o, d: 0, v: Math.min(2400, Math.max(1100, speed || 0)), wait, hit: {} };
    if (kind === 'yellow' || kind === 'red') S.ramp(); else if (kind === 'pink') { S.stranger(); onEvent('duck'); } else if (kind === 'white2') S.kick(); else if (kind !== 'purple') S.flip();
  }
  // altura (saltos por cima dos frascos) e visibilidade (túneis) da bola no caminho
  function pathLook() {
    const R = g.ramp; if (!R) return { z: 0, a: 1 };
    if (PATHS[R.kind].hidden || R.wait > 0) return { z: 0, a: 0 }; // escondida (por baixo da mesa ou retida no painel)
    const m = PMARK[R.kind]; let z = 0.15; let a = 1; const d = R.d - (R.off || 0);
    m.jumps.forEach((dj) => { const k = 1 - Math.abs(d - dj) / 70; if (k > 0) z = Math.max(z, 0.15 + 0.45 * Math.sin(k * Math.PI / 2)); });
    m.hide.forEach(([d0, d1]) => { const k = d < d0 ? d0 - d : d > d1 ? d - d1 : 0; a = Math.min(a, Math.min(1, k / 14)); }); // dentro do túnel: invisível
    return { z, a };
  }
  function endPath(R) {
    const p = PATHS[R.kind]; const [x, y] = p.pts[p.pts.length - 1]; const [vx, vy] = p.exit || [0, 200];
    g.ramp = null; Object.assign(ball, { x, y, vx, vy });
    if (R.kind === 'blue') {
      if (g.launchT != null) { g.launchT = null; add(150, x + 60, y); say(tr('SKILL SHOT!'), 1.8); S.jackpot(); } else { add(30, x + 60, y); }
      fx.flash.ramp = 0.5;
    } else if (R.kind === 'yellow') { add(75, 236, 1180); say(tr('RAMPA!'), 1.2); S.mission(); progress('orbit'); fx.flash.ramp = 0.8; startPath('purple', 1400); }
    else if (R.kind === 'purple') { add(10); S.lane(); }
    else if (R.kind === 'pink') { add(50, 200, 1100); say(tr('ÓRBITA!'), 1.2); S.mult(); progress('orbit'); fx.flash.orbit = 0.6; }
    else if (R.kind === 'red') { add(75, x, y + 50); say(tr('RAMPA!'), 1.2); S.mission(); progress('orbit'); fx.flash.orbit = 0.8; lightShow('sweep'); }
    else if (R.kind === 'white1') { add(100, 850, 760); g.balls += 1; S.extra(); say(tr('¡ALERTA!'), 2.2); S.alarm(); g.alertT = 2.5; startPath('white2', 1800, 2.5); } // retém a bola e dispara-a
    else if (R.kind === 'white2') { S.launch(0.8); fx.shake = 0.12; }
  }

  function drain() {
    if (T.infinite) { resetBall(); return; }
    if (g.saveT > 0 && !g.tilt) { S.save(); say(tr('BOLA SALVA!'), 1.8); resetBall(); return; }
    S.drain();
    const bonus = g.tilt ? 0 : g.bonus * g.mult;
    if (bonus) { g.score += bonus; say(tr('BÓNUS {b} ({m}X)', { b: bonus.toLocaleString(), m: g.mult }), 2.4); }
    if (!demo && g.score > best) { best = g.score; g.newBest = true; }
    g.bonus = 0; g.mult = 1; g.reactorHits = 0;
    while (g.score >= g.nextK && g.mode === 'play') { g.nextK += STEP; ringStep(); } // o bónus também conta para o anel
    if (g.mode === 'over') return;
    g.balls -= 1;
    if (g.balls <= 0) {
      g.mode = 'over'; g.overT = 0; S.over();
      if (!demo && g.newBest) saveBest(BEST_KEY, best);
      onEvent('over');
      return;
    }
    resetBall();
  }

  function nudge(dir) {
    if (g.mode !== 'play' || g.paused || g.tilt) return;
    S.nudge(); fx.shake = 0.18; fx.shakeDir = dir;
    if (!g.inLane && !g.ramp) { if (dir === 0) ball.vy -= 510; else { ball.vx += dir * 400; ball.vy -= 240; } }
    g.tiltLvl += 1;
    if (g.tiltLvl > 3.2) { g.tilt = true; S.tilt(); say('TILT', 99); fl.forEach((f) => { f.held = false; }); }
    else if (g.tiltLvl > 2.1) { S.warn(); say(tr('CUIDADO!'), 1); }
  }

  function demoAI(dt) {
    // flippers automáticos: bate quando a bola desce perto da ponta
    for (const f of fl) {
      const near = Math.hypot(ball.x - (f.px + (f.side === 'L' ? 80 : -80)), ball.y - (f.py + 16)) < 92;
      if (near && ball.vy > -130 && !(f.holdT > 0)) f.holdT = 0.22;
      f.holdT = (f.holdT || 0) - dt; f.held = f.holdT > 0;
    }
    if (g.inLane) { g.charge += dt * 0.8; if (g.charge > 0.85 + Math.random() * 0.1) launch(); }
  }

  function launch() {
    if (!g.inLane) return;
    const near = ball.x > LANE_X && ball.y > PLUNGER.rest - 16;
    if (near) { const p = Math.max(0.15, g.charge); ball.vy = -(1500 + 2800 * p); ball.vx = 0; if (g.msgT > 0 && !g.tilt) { g.msg = ''; g.msgT = 0; } S.launch(p); g.launchT = p > 0.55 && p < 0.82 ? g.time : null; } // skill shot só com a força certa
    g.charge = 0; g.launched = true;
  }

  function update(dt) {
    if (!g) newGame();
    if (g.paused) return;
    if (T.slow) dt *= 0.35;
    g.time += dt;
    if (g.jarT > 0) g.jarT -= dt;
    if (g.alertT > 0) g.alertT -= dt;
    if (g.msgT > 0) { g.msgT -= dt; if (g.msgT <= 0 && !g.tilt) g.msg = ''; }
    fx.shake = Math.max(0, fx.shake - dt);
    Object.keys(fx.flash).forEach((k) => { fx.flash[k] -= dt; if (fx.flash[k] <= 0) delete fx.flash[k]; });
    fx.parts.forEach((p) => { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.96; p.vy *= 0.96; });
    fx.parts = fx.parts.filter((p) => p.t < p.life);
    fx.pops.forEach((p) => { p.t += dt; p.y -= 80 * dt; });
    fx.pops = fx.pops.filter((p) => p.t < 1);
    if (g.mode === 'over') { g.overT += dt; if (demo && g.overT > 3) newGame(); return; }

    if (demo) demoAI(dt);
    else { fl[0].held = input.L; fl[1].held = input.R; }
    // som dos flippers
    fl.forEach((f) => {
      const on = f.held && !g.tilt;
      if (on && !f.wasUp) { // como no pinball clássico: cada flipper roda as luzes das pistas do topo
        S.flip();
        if (!g.inLane) g.lanes = f.side === 'L' ? [g.lanes[1], g.lanes[2], g.lanes[0]] : [g.lanes[2], g.lanes[0], g.lanes[1]];
      } else if (!on && f.wasUp) S.flipDown();
      f.wasUp = on;
    });

    g.tiltLvl = Math.max(0, g.tiltLvl - dt * 0.55);
    g.slingCd = g.slingCd.map((c) => c - dt);
    // dia/noite com transição suave + espetáculos de luz de vez em quando
    g.nightK += ((g.night ? 1 : 0) - g.nightK) * Math.min(1, dt * 2.5);
    if (g.show) { g.show.t += dt; if (g.show.t > 1.2) g.show = null; }
    // a barra de luz falha (pisca) de 20 em 20 segundos ou a cada 5000 pontos
    if (g.flickT >= 0) { g.flickT += dt; if (g.flickT > FLICK_LEN) g.flickT = -1; }
    if (g.time >= g.nextFlick && g.flickT < 0 && g.mode === 'play') { g.flickT = 0; g.nextFlick = g.time + 20; }
    g.trail.push([ball.x, ball.y]); if (g.trail.length > 10) g.trail.shift();

    // mola
    if (g.inLane) {
      if (!demo) {
        if (input.plunge) { const before = g.charge; g.charge = Math.min(1, g.charge + dt / 1.1); if (Math.floor(before * 10) !== Math.floor(g.charge * 10)) S.charge(g.charge); }
        else if (g.charge > 0) launch();
      }
      if (ball.x < LANE_X - BALL_R) { g.inLane = false; g.saveT = SAVE_T; }
    } else if (ball.x > LANE_X && ball.y > PLUNGER.rest - 40 && Math.hypot(ball.vx, ball.vy) < 110) { g.inLane = true; g.charge = 0; } // voltou à calha (tiro fraco)
    if (g.saveT > 0 && !g.inLane) g.saveT -= dt;

    if (g.ramp) { // a bola segue um caminho (rampa, arame ou túnel)
      const R = g.ramp; const P = R.path; const L = R.L;
      if (R.wait > 0) R.wait -= dt;
      else { R.d += R.v * dt * TS; R.v = Math.max(900, R.v - 700 * dt * TS); }
      if (R.d >= L[L.length - 1]) endPath(R);
      else {
        let i = 1; while (L[i] < R.d) i++;
        const [ax, ay] = P[i - 1]; const [bx, by] = P[i]; const u = (R.d - L[i - 1]) / (L[i] - L[i - 1]);
        ball.x = ax + (bx - ax) * u; ball.y = ay + (by - ay) * u; ball.vx = 0; ball.vy = 0;
        if (R.kind === 'yellow') REACTORS.forEach((c, k) => { // Launch Bumpers: cada um conta à parte, com uma pausa curta (sem toques em série)
          const dx = ball.x - c.x; const dy = ball.y - c.y; const dd = Math.hypot(dx, dy);
          if (dd < c.hit + BALL_R + 1 && g.time - (g.reactorCd[k] || -9) > REACTOR_CD) reactorHit(c, k, dx / (dd || 1), dy / (dd || 1));
        });
        if (R.jolt) { const k = Math.max(0, R.jolt.t / 0.14); ball.x += R.jolt.x * k; ball.y += R.jolt.y * k; R.jolt.t -= dt * TS; if (R.jolt.t <= 0) R.jolt = null; }
      }
      fl.forEach((f) => stepFlipper(f, dt * TS));
    } else {
      let left = dt * TS;
      while (left > 1e-6) { const h = Math.min(DT, left); stepPhysics(h); left -= h; }
    }

    // anti-encravamento: bola quase parada fora da calha durante 3 s
    const sp = Math.hypot(ball.vx, ball.vy);
    const cradled = fl.some((f) => f.held && Math.hypot(ball.x - f.px, ball.y - f.py) < f.len + 44);
    if (!g.inLane && !g.ramp && sp < 38 && !cradled) { g.stuckT += dt; if (g.stuckT > 3) { ball.vx = (ball.x < 540 ? 1 : -1) * (220 + Math.random() * 160); ball.vy = -700; g.stuckT = 0; } } else g.stuckT = 0;

    if (ball.y > 1800 || ball.x < 0 || ball.x > W) drain(); // passou o fundo da mesa da arte
  }

  // ---------- desenho ----------
  const glow = (x, y, r, color, a = 1) => {
    const gr = ctx.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, color); gr.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = a; ctx.fillStyle = gr; ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.globalAlpha = 1;
  };
  // desenha só dentro do vidro do painel do mascote (a luz não passa para a moldura nem para o campo)
  const inScreen = (fn) => { const m = MASCOT_SCREEN; ctx.save(); ctx.beginPath(); ctx.rect(m.x, m.y, m.w, m.h); ctx.clip(); fn(); ctx.restore(); };
  const lighter = (fn) => { ctx.globalCompositeOperation = 'lighter'; fn(); ctx.globalCompositeOperation = 'source-over'; };
  // ---- camadas fixas de iluminação (calculadas uma vez) ----
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return [c, c.getContext('2d')]; };
  // luz geral (GI) quente que cai da barra de luz do topo + cantos mais escuros, como numa mesa real
  const [giWarm, gw] = mk();
  { const gr = gw.createRadialGradient(540, 60, 30, 540, 520, 1250); gr.addColorStop(0, 'rgba(255,236,200,.30)'); gr.addColorStop(0.45, 'rgba(255,225,180,.08)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); gw.fillStyle = gr; gw.fillRect(0, 0, W, H); }
  const [vign, gv] = mk();
  { const gr = gv.createRadialGradient(540, 900, 380, 540, 960, 1150); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.42)'); gv.fillStyle = gr; gv.fillRect(0, 0, W, H); }


  // lâmpada já pintada na arte: acesa = brilho por cima; apagada = escurecida
  function bulb(x, y, on, color, r = 11, skipOff = false) {
    if (!on && skipOff) return;
    if (on) { lighter(() => glow(x, y, r * 3.4, color, 0.95)); ctx.beginPath(); ctx.arc(x, y, r * 0.5, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,240,.85)'; ctx.fill(); }
    else { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = 'rgba(14,8,4,.6)'; ctx.fill(); }
  }
  // nome do jogo na faixa de cima da máquina (letreiro aceso)
  function drawMarquee() {
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '900 50px "Arial Black", Impact, sans-serif';
    const c1 = crt ? col.green : '#5dff8a'; const fl = 0.92 + 0.08 * Math.sin(g.time * 17) * Math.sin(g.time * 5.3);
    ctx.globalAlpha = fl; ctx.lineJoin = 'round'; ctx.lineWidth = 9; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.strokeText('FlipperScrap', 540, 40);
    ctx.shadowColor = c1; ctx.shadowBlur = 26; ctx.fillStyle = c1; ctx.fillText('FlipperScrap', 540, 40);
    ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(235,255,240,.75)'; ctx.font = '900 50px "Arial Black", Impact, sans-serif'; ctx.globalAlpha = fl * 0.35; ctx.fillText('FlipperScrap', 540, 38);
    ctx.restore();
  }
  // monitores estilo Pip-Boy no apron: pontos + nível (anel interno do núcleo) e bolas para jogar
  function monitor(x, y, w, h, body) {
    const c1 = crt ? col.green : '#5dff8a';
    ctx.save();
    const rr = (px, py, pw, ph, r) => { ctx.beginPath(); ctx.moveTo(px + r, py); ctx.arcTo(px + pw, py, px + pw, py + ph, r); ctx.arcTo(px + pw, py + ph, px, py + ph, r); ctx.arcTo(px, py + ph, px, py, r); ctx.arcTo(px, py, px + pw, py, r); ctx.closePath(); };
    ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 6;
    const bz = ctx.createLinearGradient(x, y, x, y + h); bz.addColorStop(0, '#5a5f55'); bz.addColorStop(0.5, '#2f332d'); bz.addColorStop(1, '#1a1c19');
    rr(x, y, w, h, 16); ctx.fillStyle = bz; ctx.fill(); ctx.shadowColor = 'transparent';
    ctx.lineWidth = 3; ctx.strokeStyle = '#0d0f0c'; ctx.stroke();
    [[x + 9, y + 9], [x + w - 9, y + 9], [x + 9, y + h - 9], [x + w - 9, y + h - 9]].forEach(([sx, sy]) => { ctx.beginPath(); ctx.arc(sx, sy, 4, 0, Math.PI * 2); ctx.fillStyle = '#8a8f84'; ctx.fill(); ctx.strokeStyle = '#222'; ctx.lineWidth = 1.5; ctx.stroke(); });
    const ix = x + 16; const iy = y + 14; const iw = w - 32; const ih = h - 28;
    rr(ix, iy, iw, ih, 10); const sg = ctx.createRadialGradient(ix + iw / 2, iy + ih / 2, 10, ix + iw / 2, iy + ih / 2, iw * 0.7); sg.addColorStop(0, '#0c3a1c'); sg.addColorStop(1, '#021208');
    ctx.fillStyle = sg; ctx.fill(); ctx.save(); ctx.clip();
    ctx.fillStyle = c1; ctx.strokeStyle = c1; ctx.shadowColor = c1; ctx.shadowBlur = 12; ctx.globalAlpha = 0.9 + 0.1 * Math.sin(g.time * 40);
    body(ix, iy, iw, ih);
    ctx.shadowBlur = 0; ctx.globalAlpha = 0.22; ctx.fillStyle = '#000'; for (let yy = iy; yy < iy + ih; yy += 4) ctx.fillRect(ix, yy, iw, 2); // linhas de varrimento
    ctx.restore(); ctx.lineWidth = 2; rr(ix, iy, iw, ih, 10); ctx.strokeStyle = 'rgba(93,255,138,.35)'; ctx.stroke();
    ctx.restore();
  }
  function drawMonitors() {
    monitor(150, 1637, 231, 109, (x, y, w, h) => {
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.font = 'bold 15px "Courier New", monospace'; ctx.fillText(tr('PONTOS'), x + 10, y + 19);
      ctx.font = 'bold 30px "Courier New", monospace'; ctx.fillText(g.score.toLocaleString(), x + 10, y + 48, w - 20);
      ctx.font = 'bold 15px "Courier New", monospace'; ctx.fillText(`${tr('NÍVEL')} ${g.inner}/${INNER_RING.length}`, x + 10, y + 70);
      for (let i = 0; i < INNER_RING.length; i++) { ctx.beginPath(); ctx.arc(x + w - 12 - (INNER_RING.length - 1 - i) * 11, y + 65, 4, 0, Math.PI * 2); if (i < g.inner) ctx.fill(); else { ctx.lineWidth = 1.5; ctx.stroke(); } }
    });
    monitor(694, 1653, 203, 96, (x, y, w, h) => {
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.font = 'bold 15px "Courier New", monospace'; ctx.fillText(tr('BOLAS'), x + 10, y + 19);
      const n = Math.max(0, g.balls); const show = Math.min(n, 6);
      for (let i = 0; i < show; i++) { const bx = x + 18 + i * 25; const by = y + 44; ctx.beginPath(); ctx.arc(bx, by, 9, 0, Math.PI * 2); ctx.fill(); ctx.save(); ctx.shadowBlur = 0; ctx.fillStyle = '#021208'; ctx.beginPath(); ctx.arc(bx - 3, by - 3, 2.5, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
      if (n > 6) { ctx.font = 'bold 18px "Courier New", monospace'; ctx.textAlign = 'right'; ctx.fillText(`×${n}`, x + w - 8, y + 50); }
      if (n === 0) { ctx.font = 'bold 18px "Courier New", monospace'; ctx.fillText('—', x + 12, y + 50); }
    });
  }
  // brilho animado da noite (bloom): frascos a pulsar, núcleo verde/amarelo, painel e figuras
  function nightGlow(nk) {
    const tm = g.time;
    lighter(() => {
      CAPSULES.forEach(([x, y], i) => glow(x, y, 120, '#5dff8a', nk * (0.42 + 0.12 * Math.sin(tm * 2.1 + i * 1.7))));
      const p = 0.5 + 0.5 * Math.sin(tm * 3);
      glow(548, 1185, 150, '#5dff8a', nk * (0.25 + 0.25 * p)); glow(548, 1185, 90, '#ffe066', nk * (0.15 + 0.3 * (1 - p)));
      inScreen(() => glow(850, 816, 95, '#5dff8a', nk * 0.35)); glow(362, 1330, 70, '#5dff8a', nk * 0.3); glow(733, 1330, 70, '#5dff8a', nk * 0.3);
      [[503, 408], [541, 404], [579, 408]].forEach(([x, y]) => glow(x, y, 34, '#ffffff', nk * 0.55));
    });
  }
  function drawFlipper(f) {
    const ex = f.px + Math.cos(f.a) * f.len; const ey = f.py + Math.sin(f.a) * f.len;
    const nx = -Math.sin(f.a); const ny = Math.cos(f.a);
    const shape = (o) => {
      ctx.beginPath();
      ctx.moveTo(f.px + nx * f.r1 + o, f.py + ny * f.r1 + o); ctx.lineTo(ex + nx * f.r2 + o, ey + ny * f.r2 + o);
      ctx.arc(ex + o, ey + o, f.r2, f.a + Math.PI / 2, f.a - Math.PI / 2, true);
      ctx.lineTo(f.px - nx * f.r1 + o, f.py - ny * f.r1 + o);
      ctx.arc(f.px + o, f.py + o, f.r1, f.a - Math.PI / 2, f.a + Math.PI / 2, true);
      ctx.closePath();
    };
    shape(7); ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fill(); // sombra
    shape(0);
    const gr = ctx.createLinearGradient(f.px + nx * f.r1, f.py + ny * f.r1, f.px - nx * f.r1, f.py - ny * f.r1);
    gr.addColorStop(0, crt ? col.green : '#ffd43a'); gr.addColorStop(0.45, crt ? '#eaffef' : '#ffe98a'); gr.addColorStop(1, crt ? col.green : '#f2b320');
    ctx.fillStyle = g.tilt ? '#666' : gr; ctx.fill();
    ctx.lineJoin = 'round'; ctx.lineWidth = 7; ctx.strokeStyle = crt ? '#0a1a0e' : '#7a1d12'; ctx.stroke();
    ctx.lineWidth = 2.5; ctx.strokeStyle = crt ? '#103018' : '#2a0a06'; ctx.stroke();
    if (g.nightK > 0.01 && T.lights) lighter(() => { glow(f.px, f.py, 75, '#ffa63a', 0.6 * g.nightK); glow(ex, ey, 48, '#5dff8a', 0.75 * g.nightK); }); // noite: base laranja, ponta verde
  }

  // nível da barra de luz (1 acesa, 0 apagada): durante a falha alterna de forma irregular, como uma lâmpada a morrer
  const FLICK = [[0.04, 0.11], [0.18, 0.22], [0.3, 0.46], [0.52, 0.56], [0.63, 0.7], [0.78, 0.8]];
  function tubeLevel() {
    if (!g || g.flickT < 0) return 1;
    const tt = g.flickT; return FLICK.some(([a, b]) => tt >= a && tt < b) ? 0.08 : 0.85 + 0.15 * Math.random();
  }
  // a barra de luz no topo da máquina: é ela que ilumina a mesa de dia
  function drawTube(level, nk) {
    const on = level * (1 - nk); const x = 322; const y = 74; const w = 444; const h = 34;
    ctx.save();
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, 9) : ctx.rect(x, y, w, h);
    if (on > 0.05) {
      const gr = ctx.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, `rgba(255,252,238,${0.75 * on})`); gr.addColorStop(0.5, `rgba(255,255,255,${0.95 * on})`); gr.addColorStop(1, `rgba(255,236,200,${0.7 * on})`);
      ctx.fillStyle = gr; ctx.shadowColor = 'rgba(255,240,205,0.95)'; ctx.shadowBlur = 40 * on; ctx.fill(); ctx.shadowBlur = 0;
      lighter(() => { // luz que cai sobre a mesa
        ctx.save(); ctx.translate(544, 92); ctx.scale(1, 0.32); const gl = ctx.createRadialGradient(0, 0, 10, 0, 0, 520);
        gl.addColorStop(0, `rgba(255,240,210,${0.45 * on})`); gl.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = gl; ctx.fillRect(-520, -520, 1040, 1040); ctx.restore();
      });
    } else { ctx.fillStyle = 'rgba(40,40,44,0.85)'; ctx.fill(); }
    ctx.restore();
  }
  function draw() {
    if (!g) newGame();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    let ox = 0; let oy = 0;
    if (fx.shake > 0) { const k = fx.shake / 0.18; ox = (fx.shakeDir || 0) * 12 * k; oy = -8 * k; }
    if (layer) ctx.drawImage(layer, ox, oy, W, H); else { ctx.fillStyle = '#16181c'; ctx.fillRect(0, 0, W, H); }
    ctx.translate(ox, oy);
    const tl = g.tilt; const blink = Math.floor(g.time * 4) % 2 === 0; const nk = g.nightK; const night = nk > 0.5;
    const curKey = MISSIONS[g.mission].key;
    const chase = (j, n) => (Math.floor(g.time * 8) + j) % n === 0;
    // iluminação: de dia luz quente + cantos escuros; de noite a mesa escurece e só o néon fica ligado
    const lit = T.lights;
    const tube = tubeLevel();
    if (lit && nk < 0.99) {
      ctx.globalAlpha = 1 - nk; ctx.drawImage(vign, 0, 0); ctx.globalAlpha = (1 - nk) * tube; lighter(() => ctx.drawImage(giWarm, 0, 0)); ctx.globalAlpha = 1;
      if (tube < 0.5) { ctx.fillStyle = `rgba(0,0,0,${0.45 * (1 - nk)})`; ctx.fillRect(-20, -20, W + 40, H + 40); } // a lâmpada falha: a mesa escurece
    }
    if (lit) drawTube(tube, nk);
    if (nk > 0.01) { // noite: sala às escuras; só os elementos marcados emitem luz
      ctx.fillStyle = `rgba(1,2,6,${(lit ? 0.94 : 0.62) * nk})`; ctx.fillRect(-20, -20, W + 40, H + 40);
      if (nightDim) { ctx.globalAlpha = 0.42 * nk; lighter(() => ctx.drawImage(nightDim, 0, 0)); ctx.globalAlpha = 1; }
      if (lit && nightLit) { const k = nk * (tube < 0.5 ? 0.45 : 1); ctx.globalAlpha = k; lighter(() => ctx.drawImage(nightLit, 0, 0)); ctx.globalAlpha = 1; nightGlow(k); }
    }
    // noite: os slings ficam sempre acesos (contorno laranja + boneco verde retroiluminado)
    if (nk > 0.01 && lit && layer) SLINGS.forEach((sl) => {
      const P = [sl.a, sl.b, sl.c]; const cx = (P[0][0] + P[1][0] + P[2][0]) / 3; const cy = (P[0][1] + P[1][1] + P[2][1]) / 3;
      const Q = P.map(([x, y]) => [cx + (x - cx) * 1.14, cy + (y - cy) * 1.1]);
      const tri = () => { ctx.beginPath(); Q.forEach(([x, y], j) => (j ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };
      ctx.save(); tri(); ctx.clip(); ctx.globalAlpha = nk; lighter(() => { ctx.drawImage(layer, 0, 0); ctx.drawImage(layer, 0, 0); }); ctx.restore();
      ctx.save(); ctx.globalAlpha = nk; ctx.lineJoin = 'round'; tri(); ctx.shadowColor = '#ffa63a'; ctx.shadowBlur = 22; ctx.lineWidth = 6; ctx.strokeStyle = '#ffb04a'; ctx.stroke();
      ctx.shadowBlur = 0; ctx.lineWidth = 2; ctx.strokeStyle = '#fff1d8'; ctx.stroke(); ctx.restore();
    });
    // rampa rosa à noite: chevrons acendem em loop do maior para o menor (efeito túnel)
    if (lit && nk > 0.01 && chev.length) {
      const ph = (g.time * 7) % chev.length; const cur = Math.floor(ph);
      chev.forEach((cv, i) => { const back = (cur - i + chev.length) % chev.length; const a = back === 0 ? 1 : back === 1 ? 0.45 : back === 2 ? 0.15 : 0; if (a > 0) { ctx.globalAlpha = a * nk; lighter(() => { ctx.drawImage(cv.bl, cv.x, cv.y); ctx.globalAlpha = a * nk * 0.75; ctx.drawImage(cv.c, cv.x, cv.y); }); ctx.globalAlpha = 1; } });
    }
    // triângulos do relâmpago: piscam em sequência até à entrada da rampa (de dia e de noite; mais fortes à noite)
    if (!tl) {
      const cur = Math.floor(g.time * 5) % 4; // 3 triângulos + 1 tempo apagado
      [[705, 797], [674, 845], [649, 888]].forEach(([x, y], i) => {
        const a = (i === cur ? 1 : i === cur - 1 ? 0.35 : 0) * (lit && nk > 0.5 ? 1 : 0.7); if (a <= 0) return;
        lighter(() => {
          ctx.beginPath(); ctx.moveTo(x - 13, y + 1); ctx.lineTo(x + 9, y - 12); ctx.lineTo(x + 7, y + 13); ctx.closePath();
          ctx.fillStyle = `rgba(255,90,220,${0.55 * a})`; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = `rgba(255,180,240,${0.9 * a})`; ctx.stroke();
          glow(x, y, 46, '#ff4fd8', 0.6 * a);
        });
      });
    }
    // frascos: de noite brilham; a cada 2000 pontos um deles pisca (de dia e de noite)
    jars.forEach((j, i) => {
      let a = lit ? 0.55 * nk * (0.85 + 0.15 * Math.sin(g.time * 2.1 + i * 1.7)) : 0;
      if (g.jarT > 0 && g.jarI === i) a = Math.floor(g.jarT * 8) % 2 === 0 ? 1.4 : 0.1;
      if (a <= 0.01) return;
      ctx.globalAlpha = Math.min(1, a); lighter(() => { ctx.drawImage(j.c, j.x, j.y); if (a > 1) ctx.drawImage(j.c, j.x, j.y); }); ctx.globalAlpha = 1;
      if (g.jarT > 0 && g.jarI === i && a > 1) lighter(() => glow(CAPSULES[i][0], CAPSULES[i][1], 120, '#7dff9e', 0.6));
    });
    // boneco do painel: brilha sempre em verde (mais forte à noite) — só os píxeis verdes do desenho
    if (mascot && g.alertT > 0 && mascotRed) { // alerta: boneco e seta a vermelho a piscar
      const on = Math.floor(g.alertT * 6) % 2 === 0;
      ctx.drawImage(mascotRed, 815, 760);
      if (on) { lighter(() => { ctx.drawImage(mascotRed, 815, 760); glow(832, 972, 60, '#ff2a2a', 0.9); }); inScreen(() => lighter(() => glow(855, 815, 110, '#ff2a2a', 0.7))); }
      ctx.beginPath(); ctx.moveTo(832, 958); ctx.lineTo(846, 984); ctx.lineTo(818, 984); ctx.closePath(); ctx.fillStyle = on ? '#ff4040' : '#7a1010'; ctx.fill();
    } else if (mascot) {
      const k = (0.6 + 0.4 * nk) * (0.88 + 0.12 * Math.sin(g.time * 2.4));
      ctx.globalAlpha = k; lighter(() => { ctx.drawImage(mascot, 815, 760); if (nk > 0.3) ctx.drawImage(mascot, 815, 760); }); ctx.globalAlpha = 1;
      inScreen(() => lighter(() => glow(855, 815, 70, '#5dff8a', 0.18 + 0.27 * nk))); // luz contida no vidro do painel
    }
    drawMarquee(); drawMonitors();
    // ecrãs das caixas: verde luminescente a piscar (sempre)
    SCREENS.forEach((q, i) => {
      const ph = g.time * 2.6 + i * 2.1; const k = (Math.sin(ph) > -0.2 ? 1 : 0.25) * (0.75 + 0.25 * Math.sin(g.time * 31 + i)); // pisca + tremeluz
      const cx = q.reduce((s2, p) => s2 + p[0], 0) / 4; const cy = q.reduce((s2, p) => s2 + p[1], 0) / 4;
      // vidro do ecrã (encolhido 8% para o centro: a moldura da arte fica de fora) — a luz nunca sai daqui
      const glass = q.map(([x, y]) => [cx + (x - cx) * 0.92, cy + (y - cy) * 0.92]);
      ctx.save(); ctx.beginPath(); glass.forEach(([x, y], j) => (j ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.clip();
      lighter(() => {
        const rmax = Math.max(...glass.map(([x, y]) => Math.hypot(x - cx, y - cy)));
        const gr = ctx.createRadialGradient(cx, cy, 2, cx, cy, rmax);
        gr.addColorStop(0, `rgba(150,255,180,${0.6 * k})`); gr.addColorStop(0.65, `rgba(93,255,138,${0.42 * k})`); gr.addColorStop(1, `rgba(40,160,80,${0.12 * k})`);
        ctx.fillStyle = gr; ctx.fillRect(cx - rmax, cy - rmax, rmax * 2, rmax * 2);
      });
      ctx.globalAlpha = 0.25; ctx.fillStyle = '#021208'; for (let yy = cy - 40; yy < cy + 40; yy += 3) ctx.fillRect(cx - 50, yy, 100, 1); // linhas do CRT
      ctx.restore();
    });
    // espetáculo de luzes (de vez em quando e nos grandes momentos)
    const sh = lit ? g.show : null; const st = sh ? sh.t / 1.2 : 0;
    const flashOn = sh && sh.type === 'flash' && Math.floor(sh.t * 7) % 2 === 0;
    const sweepY = sh && sh.type === 'sweep' ? -250 + st * (H + 500) : null;
    const strobeOn = sh && sh.type === 'strobe' && Math.floor(sh.t * 12) % 2 === 0;
    const forced = (y) => !!(flashOn || strobeOn || (sweepY != null && Math.abs(y - sweepY) < 140));
    if (flashOn && !night) lighter(() => { ctx.fillStyle = night ? 'rgba(120,200,255,.10)' : 'rgba(255,245,220,.16)'; ctx.fillRect(0, 0, W, H); });
    if (sweepY != null && !night) lighter(() => { const gr = ctx.createLinearGradient(0, sweepY - 160, 0, sweepY + 160); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, night ? 'rgba(90,220,255,.22)' : 'rgba(255,230,170,.24)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = gr; ctx.fillRect(0, sweepY - 160, W, 320); });

    // cápsulas: enchem-se de brilho com os moradores acesos
    const capLvl = g.missionsDone % 5;
    CAPSULES.forEach(([x, y], i) => {
      const on = !tl && (capLvl > i || forced(y));
      const pulse = 0.5 + 0.5 * Math.sin(g.time * 3 + i);
      if (on && jars[i]) { ctx.globalAlpha = 0.35 + 0.3 * pulse; lighter(() => ctx.drawImage(jars[i].c, jars[i].x, jars[i].y)); ctx.globalAlpha = 1; } // só o vidro do frasco acende (sem sombras redondas)
    });
    // pistas do topo (3 luzes na entrada da cúpula)
    SENSORS.slice(0, 3).forEach((sn, i) => {
      const on = !tl && (g.lanes[i] || forced(sn.y));
      ctx.beginPath(); ctx.arc(sn.x, sn.y, 11, 0, Math.PI * 2); ctx.fillStyle = on ? '#d8ffe4' : night && lit ? '#cfd6e4' : '#1d3324'; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#1a110c'; ctx.stroke();
      if (on) lighter(() => glow(sn.x, sn.y, 38, col.green, 0.9));
    });
    // insertos da arte (grupos acendem com o que estás a fazer; com a bola na calha fazem uma sequência)
    INSERTS.forEach(([x, y, c, grp], j) => {
      const color = c === 'g' ? col.green : col.orange;
      let on;
      if (tl) on = false;
      else if (forced(y)) on = true;
      else if (g.inLane) on = chase(j, INSERTS.length) || chase(j + 7, INSERTS.length);
      else if (grp === 'orbit') on = !!fx.flash.ramp || !!fx.flash.orbit || (curKey === 'orbit' && chase(j, 3));
      else if (grp === 'firewall') on = fx.flash.fw > 0 ? blink : g.targets.filter(Boolean).length > j % 3 || (curKey === 'firewall' && blink);
      else if (grp === 'fw') on = g.targets.some(Boolean) || fx.flash.fw > 0;
      else if (grp === 'top') on = g.lanes.filter(Boolean).length > j % 2;
      else on = fx.flash[grp] > 0 || (grp === 'inL' && curKey === 'inlane' && blink);
      bulb(x, y, on, color, 11, night);
    });
    // multiplicador: coluna laranja (2X..5X)
    MULT_LAMPS.forEach(([x, y], i) => bulb(x, y, !tl && (g.mult >= i + 2 || forced(y)), col.orange, 11, night));
    // setas amarelas da rampa
    ARROWS.forEach(([x, y], j) => { const on = !tl && (fx.flash.ramp > 0 || Math.floor(g.time * 6) % 3 === j || (curKey === 'orbit' && (Math.floor(g.time * 6) - j) % 3 !== 0)); if (on) lighter(() => glow(x, y, 34, col.orange, 0.95)); else { ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2); ctx.fillStyle = 'rgba(14,8,4,.5)'; ctx.fill(); } });
    // Firewall: barra verde (3 alvos) e painel
    TARGETS.forEach((tg, i) => {
      const on = !tl && (g.targets[i] || fx.flash[`t${i}`] > 0 || (fx.flash.fw > 0 && blink));
      if (on) lighter(() => glow(tg.x, tg.y + tg.h / 2, 40, col.green, 0.9));
      else { ctx.fillStyle = 'rgba(0,10,4,.55)'; ctx.fillRect(tg.x - 9, tg.y + 1, 18, tg.h - 2); }
    });
    if (fx.flash.fw > 0) lighter(() => glow(FIREWALL_PANEL.x + FIREWALL_PANEL.w / 2, FIREWALL_PANEL.y + FIREWALL_PANEL.h / 2, 110, blink ? col.red : col.green, 0.8));
    // bumpers e reatores a piscar quando batem
    STUDS.forEach((b, i) => { if (fx.flash[`stud${i}`] > 0) lighter(() => glow(b.x, b.y, 48, col.orange, 0.8)); });
    BUMPERS.forEach((b, i) => { if (fx.flash[`bumper${i}`] > 0) lighter(() => glow(b.x, b.y - 6, 95, col.glow, 0.95)); });
    REACTORS.forEach((b, i) => { if (fx.flash[`reactor${i}`] > 0) lighter(() => glow(b.x, b.y, 70, col.orange, 1)); });
    SLINGS.forEach((s, i) => {
      if (!(fx.flash[`s${i}`] > 0)) return;
      ctx.beginPath(); ctx.moveTo(...s.a); ctx.lineTo(...s.c); ctx.lineWidth = 10; ctx.strokeStyle = '#fff6d8'; ctx.shadowColor = col.orange; ctx.shadowBlur = 30; ctx.stroke(); ctx.shadowBlur = 0;
    });
    // núcleo: anel externo (1 bolinha por cada 1000 pontos: azul de dia, a contar a vermelho de noite) e anel interno
    if (!tl && fx.flash.core > 0) lighter(() => glow(CORE.x, CORE.y, 140, col.blue, 0.7));
    if (fx.flash.extra > 0) lighter(() => glow(CORE.x, CORE.y, 170, night ? col.red : '#3fa9ff', 0.6 * fx.flash.extra));
    OUTER_RING.forEach(([x, y], i) => {
      if (i < g.outer) bulb(x, y, true, night ? '#ff2a2a' : '#3fa9ff', 8);
      else { ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fillStyle = night ? 'rgba(60,8,8,.9)' : 'rgba(12,22,34,.9)'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(160,170,180,.55)'; ctx.stroke(); }
    });
    INNER_RING.forEach(([x, y], i) => bulb(x, y, i < g.inner, i === 0 ? col.blue : col.orange, 10, night && i >= g.inner));
    // bola salva
    if (!tl && g.saveT > 0 && !g.inLane && (g.saveT > 3 || blink)) {
      lighter(() => glow(548, 1690, 70, col.green, 0.9));
      ctx.fillStyle = '#eaffef'; ctx.font = '900 30px "Arial Black", Impact, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('SAVE', 548, 1701);
    }
    fl.forEach(drawFlipper);
    // mola
    const pull = g.inLane ? g.charge : 0;
    const py = PLUNGER.rest + BALL_R + 4 + pull * 70; const pb = 1775; // mola metálica por cima da da arte
    ctx.fillStyle = '#b9bec4'; ctx.fillRect(PLUNGER.x - 6, py, 12, pb - py);
    ctx.strokeStyle = '#5b6067'; ctx.lineWidth = 3;
    for (let y = py + 20; y < pb - 8; y += 9) { ctx.beginPath(); ctx.moveTo(PLUNGER.x - 13, y); ctx.lineTo(PLUNGER.x + 13, y + 5); ctx.stroke(); }
    const hg = ctx.createLinearGradient(PLUNGER.x - 17, 0, PLUNGER.x + 17, 0); hg.addColorStop(0, '#6d737a'); hg.addColorStop(0.45, '#f4f6f8'); hg.addColorStop(1, '#5d636a');
    ctx.fillStyle = crt ? col.green : hg; ctx.fillRect(PLUNGER.x - 17, py, 34, 13); ctx.lineWidth = 2.5; ctx.strokeStyle = '#1a1c20'; ctx.strokeRect(PLUNGER.x - 17, py, 34, 13);
    if (g.inLane && pull > 0) {
      ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(1006, 1380, 24, 300);
      ctx.fillStyle = pull > 0.85 ? col.red : col.green; ctx.fillRect(1009, 1677 - 294 * pull, 18, 294 * pull);
    }
    // bola (sombra + metal); na rampa fica "elevada"; de noite brilha e deixa rasto
    if (nk > 0.01 && pathLook().a > 0.5) lighter(() => {
      g.trail.forEach(([tx, ty], k) => glow(tx, ty, BALL_R * (0.8 + k * 0.08), '#9fe8ff', (k / g.trail.length) * 0.35 * nk));
      glow(ball.x, ball.y, BALL_R * 3, '#c8f4ff', 0.4 * nk);
    });
    const look = pathLook(); ctx.globalAlpha = look.a; const lift = 1 + look.z; const sd = 8 + look.z * 60;
    ctx.beginPath(); ctx.ellipse(ball.x + sd, ball.y + sd + 2, BALL_R * lift, BALL_R * 0.85 * lift, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fill();
    const br = BALL_R * lift;
    const bg = ctx.createRadialGradient(ball.x - br * 0.35, ball.y - br * 0.4, 1, ball.x, ball.y, br);
    bg.addColorStop(0, '#ffffff'); bg.addColorStop(0.4, night ? '#eaffff' : col.ball); bg.addColorStop(1, crt ? 'rgba(20,60,30,1)' : night ? '#8fd8ff' : '#5e636b');
    ctx.beginPath(); ctx.arc(ball.x, ball.y, br, 0, Math.PI * 2); ctx.fillStyle = bg; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(20,20,22,.8)'; ctx.stroke(); ctx.globalAlpha = 1;
    // partículas e pontos a subir
    fx.parts.forEach((p) => { ctx.globalAlpha = 1 - p.t / p.life; ctx.fillStyle = p.color; ctx.fillRect(p.x - 3.5, p.y - 3.5, 7, 7); });
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center'; ctx.font = '900 34px "Arial Black", Impact, sans-serif'; ctx.lineJoin = 'round';
    fx.pops.forEach((p) => { ctx.globalAlpha = 1 - p.t; ctx.lineWidth = 7; ctx.strokeStyle = '#1a0f08'; ctx.strokeText(p.text, p.x, p.y); ctx.fillStyle = p.color; ctx.fillText(p.text, p.x, p.y); });
    ctx.globalAlpha = 1;
    if (T.colliders) drawColliders();
    // mensagem grande
    if (g.msg && !demo) {
      const big = g.tilt ? 150 : 46;
      ctx.font = `900 ${big}px "Arial Black", Impact, sans-serif`;
      const wdt = Math.min(920, ctx.measureText(g.msg).width + 60);
      ctx.fillStyle = 'rgba(0,0,0,.62)'; ctx.fillRect(540 - wdt / 2, 1000 - big, wdt, big * 1.45);
      ctx.fillStyle = g.tilt ? col.red : col.text; ctx.shadowColor = g.tilt ? col.red : col.orange; ctx.shadowBlur = 24;
      ctx.fillText(g.msg, 540, 1010, 880); ctx.shadowBlur = 0;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (crt) { ctx.fillStyle = 'rgba(0,0,0,.18)'; for (let y = 0; y < H; y += 6) ctx.fillRect(0, y, W, 2); }
    if (g.mode === 'over' && !demo) {
      ctx.fillStyle = 'rgba(0,0,0,.72)'; ctx.fillRect(0, 0, W, H); ctx.textAlign = 'center';
      ctx.fillStyle = g.won ? col.green : col.red; ctx.font = '900 100px "Arial Black", Impact, sans-serif'; ctx.fillText(g.won ? tr('BUNKER COMPLETO!') : 'GAME OVER', 540, 860, 1000);
      ctx.fillStyle = col.cream; ctx.font = 'bold 72px "Courier New", monospace'; ctx.fillText(g.score.toLocaleString(), 540, 990);
      if (g.newBest) { ctx.fillStyle = col.orange; ctx.font = 'bold 44px "Courier New", monospace'; ctx.fillText(tr('NOVO RECORDE!'), 540, 1075); }
      ctx.fillStyle = col.text; ctx.font = 'bold 36px "Courier New", monospace'; ctx.fillText(tr('Toca ou carrega R para jogar de novo'), 540, 1200, 1000);
    }
    if (g.paused && g.mode === 'play') {
      ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(0, 0, W, H); ctx.textAlign = 'center';
      ctx.fillStyle = col.text; ctx.font = '900 100px "Arial Black", Impact, sans-serif'; ctx.fillText(tr('PAUSA'), 540, 1000);
      ctx.font = 'bold 34px "Courier New", monospace'; ctx.fillText(tr('P ou ❚❚ para continuar'), 540, 1070);
    }
  }

  const PCOL = { blue: '#3fa9ff', yellow: '#ffe14a', purple: '#a35bff', pink: '#ff9ad5', pinkR: '#ff9ad5', red: '#ff3b3b', white1: '#ffffff', white2: '#dddddd' };
  function drawColliders() {
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    Object.entries(PATHS).forEach(([k, p]) => { ctx.setLineDash([14, 10]); ctx.lineWidth = 5; ctx.strokeStyle = PCOL[k] || '#fff'; ctx.beginPath(); p.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); });
    ctx.setLineDash([]);
    segs.forEach((s) => { ctx.lineWidth = s.r * 2; ctx.strokeStyle = s.kind === 'sling' ? 'rgba(255,0,255,.9)' : s.kind === 'target' ? 'rgba(0,255,0,.9)' : 'rgba(0,255,255,.85)'; ctx.beginPath(); ctx.moveTo(s.ax, s.ay); ctx.lineTo(s.bx, s.by); ctx.stroke(); });
    circles.forEach((c) => { ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,0,.9)'; ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2); ctx.stroke(); });
    fl.forEach((f) => { ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,60,60,.95)'; ctx.beginPath(); ctx.moveTo(f.px, f.py); ctx.lineTo(f.px + Math.cos(f.a) * f.len, f.py + Math.sin(f.a) * f.len); ctx.stroke(); });
    ENTRIES.forEach((e) => { ctx.lineWidth = 4; ctx.strokeStyle = PCOL[e.path]; ctx.fillStyle = 'rgba(255,255,255,.15)'; ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); });
    SENSORS.forEach((s) => { ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,150,0,.9)'; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.stroke(); });
    ctx.fillStyle = '#fff'; ctx.font = 'bold 26px monospace'; ctx.textAlign = 'left';
    ctx.fillText(`bola ${Math.round(ball.x)},${Math.round(ball.y)}  v ${Math.round(Math.hypot(ball.vx, ball.vy))}${g.ramp ? `  caminho ${g.ramp.kind}` : ''}`, 120, 250);
    ctx.restore();
  }
  function testAct(a) {
    if (!g) newGame();
    if (a === 'night') { g.night = !g.night; }
    else if (a === 'pts') add(1000 / PTS);
    else if (a === 'ring') ringStep();
    else if (a === 'core') { while (g.outer < OUTER_RING.length - 1) g.outer++; ringStep(); }
    else if (a === 'ball') { g.ramp = null; resetBall(); }
    else if (PATHS[a]) { g.inLane = false; g.saveT = 0; startPath(a, 1600); }
  }
  function placeBall(x, y) { if (!g) return; g.ramp = null; g.inLane = false; g.stuckT = 0; Object.assign(ball, { x, y, vx: 0, vy: 0 }); }

  return {
    update, draw, nudge, newGame, test: T, testAct, placeBall,
    get state() { return g; },
    get ball() { return ball; },
    get best() { return best; },
    get mission() { return g ? `${missionText()} (${Math.min(g.prog, missionNeed())}/${missionNeed()})` : ''; },
    get rank() { return g ? tr(RANKS[g.rank]) : ''; },
    input,
    toLogical(cx, cy) { const r = canvas.getBoundingClientRect(); return [((cx - r.left) / r.width) * W, ((cy - r.top) / r.height) * H]; },
    pause(v) { if (g && g.mode === 'play') g.paused = v ?? !g.paused; },
    setCrt(v) { crt = v; try { localStorage.setItem(CRT_KEY, v ? '1' : '0'); } catch { /* sem armazenamento */ } buildLayer(); },
    get crt() { return crt; },
    rebuild: buildLayer,
  };
}

// Ciclo de animação com dt limitado (separador em segundo plano não faz a bola saltar)
function loop(game) {
  let raf = 0; let last = performance.now();
  const f = (now) => { const dt = Math.min(1 / 30, (now - last) / 1000); last = now; game.update(dt); game.draw(); raf = requestAnimationFrame(f); };
  raf = requestAnimationFrame(f);
  return () => cancelAnimationFrame(raf);
}
export function runPreview(canvas) {
  const game = createPinball(canvas, { demo: true });
  return loop(game);
}

// modo de testes: aparece no artefacto de testes e em desenvolvimento, nunca no site publicado (github.io)
const TEST_MODE = typeof location !== 'undefined' && !/\.github\.io$/.test(location.hostname);
const TEST_BTNS = [
  ['t:lights', 'ILUMINAÇÃO'], ['a:night', 'DIA/NOITE'], ['t:colliders', 'COLISÕES'], ['t:slow', 'LENTO'], ['t:infinite', 'BOLAS ∞'], ['t:place', 'MOVER BOLA'],
  ['a:pts', '+1000'], ['a:ring', 'ANEL +1'], ['a:core', 'NÚCLEO +1'], ['a:ball', 'BOLA NA MOLA'],
  ['a:blue', 'AZUL'], ['a:yellow', 'AMARELO'], ['a:pink', 'ROSA'], ['a:red', 'VERMELHO'], ['a:white1', 'BRANCO'],
];

// ---------- interface completa: HUD, mesa e comando (toque, rato e teclado) ----------
export function mountPinball(root, { onExit = () => {}, autoStart = false } = {}) {
  root.innerHTML = `
<div class="pbl" tabindex="-1">
  <div class="pbl-hud">
    <div class="pbl-sc"><small>${tr('PONTOS')}</small><b data-r="score">0</b></div>
    <div class="pbl-meta">
      <span>${tr('BOLAS')} <b data-r="ball">3</b></span>
      <span><b data-r="mult">1X</b></span>
      <span>${tr('REC')} <b data-r="best">0</b></span>
    </div>
    <div class="pbl-msg"><span data-r="rank"></span> · <span data-r="mission"></span></div>
  </div>
  <div class="pbl-stage"><canvas aria-label="${tr('Mesa de pinball')}"></canvas>${TEST_MODE ? `<div class="pbl-test" hidden>${TEST_BTNS.map(([k, l]) => `<button type="button" class="lcd-pill" data-t="${k}">${l}</button>`).join('')}</div>` : ''}</div>
  <div class="pbl-pad">
    <button type="button" class="lcd-btn pbl-flip" data-h="L" aria-label="${tr('Flipper esquerdo')}">◀</button>
    <div class="pbl-mid">
      <div class="pbl-row">
        <button type="button" class="lcd-pill" data-n="-1" aria-label="${tr('Nudge esquerda')}">⇠</button>
        <button type="button" class="lcd-pill" data-n="0" aria-label="${tr('Nudge cima')}">⇡</button>
        <button type="button" class="lcd-pill" data-n="1" aria-label="${tr('Nudge direita')}">⇢</button>
      </div>
      <button type="button" class="lcd-btn pbl-launch" data-h="P">${tr('LANÇAR')}</button>
      <div class="pbl-row">
        <button type="button" class="lcd-pill" data-a="pause">❚❚</button>
        <button type="button" class="lcd-pill" data-a="sound"></button>
        <button type="button" class="lcd-pill" data-a="music">♫</button>
        <button type="button" class="lcd-pill" data-a="crt">CRT</button>
        <button type="button" class="lcd-pill" data-a="fs" aria-label="${tr('Ecrã inteiro')}">⛶</button>
        ${TEST_MODE ? '<button type="button" class="lcd-pill" data-a="test">TESTE</button>' : ''}
        <button type="button" class="lcd-pill" data-a="exit">${tr('SAIR')}</button>
      </div>
    </div>
    <button type="button" class="lcd-btn pbl-flip" data-h="R" aria-label="${tr('Flipper direito')}">▶</button>
  </div>
  <p class="lcd-help">${tr('Toque: metade esquerda/direita da mesa = flippers; segura LANÇAR (ou a calha da direita) para carregar a mola. PC: ← / A / Shift esq. e → / D / Shift dir. · ↓ ou Espaço lança · Z W X nudge · P pausa · R reinicia · Esc sai.')}</p>
</div>`;
  const el = root.querySelector('.pbl');
  const canvas = el.querySelector('canvas');
  const stage = el.querySelector('.pbl-stage');
  const $ = (k) => el.querySelector(`[data-r="${k}"]`);
  // música (liga/desliga própria, guardada; desliga também com o som)
  const music = createMusic(() => audio());
  let musicOn = true; try { musicOn = localStorage.getItem('pb_pinball_music') !== '0'; } catch { /* sem armazenamento */ }
  let duckT = 0;
  const game = createPinball(canvas, { onEvent: (e) => {
    if (e === 'over') report();
    else if (e === 'duck') { music.duck(true); clearTimeout(duckT); duckT = setTimeout(() => music.duck(false), 2200); }
  } });
  const I = game.input;
  root.__pinball = game; // usado pelos testes automáticos
  audio();

  // tamanho: a mesa cabe inteira no ecrã (altura disponível) mantendo a proporção
  // espaço tapado por barras fixas no fundo do ecrã (barra de separadores da app)
  function bottomInset() {
    if (document.fullscreenElement) return 0;
    let h = 0;
    document.querySelectorAll('nav, footer, [class*="fixed"]').forEach((n) => {
      if (getComputedStyle(n).position !== 'fixed') return;
      const r = n.getBoundingClientRect();
      if (r.bottom >= window.innerHeight - 2 && r.height < 160 && r.width > window.innerWidth * 0.6) h = Math.max(h, r.height);
    });
    return h;
  }
  // tamanho do ecrã escolhido em CONFIG. › ECRÃ TÁTIL: a mesa tem resolução nativa 1080×1934, por isso não perde qualidade
  let scrF = 1;
  const scr = (sw, sh) => { const s0 = Math.min(sw, sh); return scrF <= 1 ? s0 * scrF : Math.min(sw, s0 * scrF); };
  function fit() {
    if (el.classList.contains('is-fs')) { // ecrã inteiro: a mesa ocupa o espaço entre o HUD e o comando
      const st = stage.getBoundingClientRect().top; const padH = el.querySelector('.pbl-pad').offsetHeight;
      const s = scr(stage.clientWidth / W, Math.max(200, window.innerHeight - st - padH - 16) / H);
      canvas.style.width = `${Math.floor(W * s)}px`; canvas.style.height = `${Math.floor(H * s)}px`; return;
    }
    const top = Math.max(0, stage.getBoundingClientRect().top + window.scrollY - root.getBoundingClientRect().top - window.scrollY + 52);
    const padH = el.querySelector('.pbl-pad').offsetHeight;
    const availH = Math.max(300, window.innerHeight - top - padH - bottomInset() - 14);
    const availW = stage.clientWidth;
    const s = scr(availW / W, availH / H);
    canvas.style.width = `${Math.floor(W * s)}px`; canvas.style.height = `${Math.floor(H * s)}px`;
  }
  const ro = new ResizeObserver(fit); ro.observe(stage); window.addEventListener('resize', fit);
  fit();

  // HUD (só mexe no DOM quando muda)
  const last = {};
  const setTxt = (k, v) => { if (last[k] !== v) { last[k] = v; $(k).textContent = v; } };
  const sndBtn = el.querySelector('[data-a="sound"]');
  const crtBtn = el.querySelector('[data-a="crt"]');
  const musBtn = el.querySelector('[data-a="music"]');
  const syncBtns = () => { sndBtn.textContent = getSound() ? '🔊' : '🔇'; crtBtn.classList.toggle('down', game.crt); musBtn.classList.toggle('down', musicOn && getSound()); };
  syncBtns();
  // a música toca durante a partida (não em pausa, no fim ou com o som desligado) e muda de tema com o modo noturno
  function syncMusic() {
    const s = game.state; const want = musicOn && getSound() && s && s.mode === 'play' && !s.paused && !document.hidden;
    if (want && !music.playing) music.start(); else if (!want && music.playing) music.stop();
    if (s) music.setNight(!!s.night);
  }
  function hud() {
    const s = game.state; if (!s) return;
    syncMusic();
    setTxt('score', s.score.toLocaleString());
    setTxt('ball', String(s.balls));
    setTxt('mult', `${s.mult}X ${s.night ? '☾' : '☀'}`);
    setTxt('best', game.best.toLocaleString());
    setTxt('rank', game.rank);
    setTxt('mission', `${tr('ANEL')} ${s.outer}/${OUTER_RING.length} · ${tr('NÚCLEO')} ${s.inner}/${INNER_RING.length} · ${game.mission}`);
  }
  function report() { const s = game.state; reportGame({ paused: !!s?.paused, lcdMode: s ? s.mode : null }); }

  let raf = 0; let prev = performance.now();
  const frame = (now) => { const dt = Math.min(1 / 30, (now - prev) / 1000); prev = now; game.update(dt); game.draw(); hud(); raf = requestAnimationFrame(frame); };
  raf = requestAnimationFrame(frame);
  const repT = setInterval(report, 300);

  // ecrã inteiro só da mesa (na vertical); sem suporte (iPhone) usa uma camada fixa por cima da app
  const fsBtn = el.querySelector('[data-a="fs"]');
  const isFs = () => document.fullscreenElement === el || el.classList.contains('pbl-fs');
  const syncFs = () => { fsBtn?.classList.toggle('down', isFs()); el.classList.toggle('is-fs', isFs()); setTimeout(fit, 60); setTimeout(fit, 400); reportGame({ fullscreen: isFs() }); };
  async function toggleFs() {
    try {
      if (isFs()) { if (document.fullscreenElement) await document.exitFullscreen?.(); el.classList.remove('pbl-fs'); }
      else if (el.requestFullscreen) { await el.requestFullscreen(); await screen.orientation?.lock?.('portrait').catch(() => {}); }
      else el.classList.add('pbl-fs');
    } catch { el.classList.toggle('pbl-fs'); }
    syncFs();
  }
  document.addEventListener('fullscreenchange', syncFs);
  // botões e ecrã ajustáveis (CONFIG. › ECRÃ TÁTIL)
  const touch = createTouchAdjust({
    game: 'pinball', root: el,
    items: [{ id: 'hud', label: tr('PONTOS'), sel: '.pbl-hud' }, { id: 'left', label: tr('FLIPPER ESQUERDO'), sel: '.pbl-flip[data-h="L"]' },
      { id: 'mid', label: tr('LANÇAR · NUDGE · MENU'), sel: '.pbl-mid' }, { id: 'right', label: tr('FLIPPER DIREITO'), sel: '.pbl-flip[data-h="R"]' }],
    screen: { sel: '.pbl-stage', apply: (s) => { scrF = s; fit(); } },
    mode: () => (isFs() ? 'l' : 'p'), toggleFs, isFs, fsLabels: [tr('ECRÃ INTEIRO'), tr('ECRÃ NORMAL')],
  });
  const restart = () => { game.newGame(); report(); };
  const togglePause = () => { game.pause(); report(); };
  const toggleSound = () => { setSound(!getSound()); audio(); syncBtns(); };

  // botões em "segurar"
  const holdBtn = (btn, on) => { btn.classList.toggle('down', on); const h = btn.dataset.h; if (h === 'P') I.plunge = on; else I[h] = on; };
  el.querySelectorAll('[data-h]').forEach((b) => {
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); audio(); b.setPointerCapture?.(e.pointerId); holdBtn(b, true); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => b.addEventListener(ev, () => holdBtn(b, false)));
  });
  el.querySelectorAll('[data-n]').forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); audio(); game.nudge(Number(b.dataset.n)); }));
  el.querySelector('.pbl-mid').addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    if (a === 'pause') togglePause(); else if (a === 'sound') toggleSound();
    else if (a === 'crt') { game.setCrt(!game.crt); syncBtns(); } else if (a === 'exit') onExit();
    else if (a === 'music') { musicOn = !musicOn; try { localStorage.setItem('pb_pinball_music', musicOn ? '1' : '0'); } catch { /* sem armazenamento */ } audio(); syncBtns(); }
    else if (a === 'fs') toggleFs();
    else if (a === 'test') { const p = el.querySelector('.pbl-test'); p.hidden = !p.hidden; e.target.closest('[data-a]').classList.toggle('down', !p.hidden); }
  });
  // painel do modo de testes
  const testPanel = el.querySelector('.pbl-test');
  const syncTest = () => testPanel?.querySelectorAll('[data-t^="t:"]').forEach((b) => b.classList.toggle('down', !!game.test[b.dataset.t.slice(2)]));
  testPanel?.addEventListener('click', (e) => {
    const k = e.target.closest('[data-t]')?.dataset.t; if (!k) return;
    const [kind, name] = k.split(':');
    if (kind === 't') game.test[name] = !game.test[name]; else game.testAct(name);
    testPanel.querySelector('[data-t="a:night"]').classList.toggle('down', !!game.state?.night);
    syncTest();
  });
  syncTest();

  // toque na mesa: metade esquerda/direita = flippers; calha da direita com a bola lá = mola
  const touches = new Map();
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault(); audio(); canvas.setPointerCapture?.(e.pointerId);
    const s = game.state;
    if (s.mode === 'over') { restart(); return; }
    if (s.paused) { togglePause(); return; }
    const [x, y] = game.toLogical(e.clientX, e.clientY);
    if (game.test.place) { game.placeBall(x, y); return; } // modo de testes: toca na mesa para pôr a bola aí
    const what = s.inLane && x > 840 && y > 1350 ? 'plunge' : x < W / 2 ? 'L' : 'R';
    touches.set(e.pointerId, what); I[what] = true;
  });
  const endTouch = (e) => { const w = touches.get(e.pointerId); if (!w) return; touches.delete(e.pointerId); if (![...touches.values()].includes(w)) I[w] = false; };
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => canvas.addEventListener(ev, endTouch));
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // teclado
  // teclas em ../gameKeys.js (mudáveis em AJUSTAR CONTROLOS)
  const HOLD = ['L', 'R', 'plunge'];
  const down = (e) => {
    if (e.target.closest?.('input, textarea, [contenteditable]')) return;
    const k = gameAction('pinball', e.code); if (!k) return;
    if (HOLD.includes(k)) { e.preventDefault(); audio(); if (game.state.mode === 'over' && k === 'plunge') return; I[k] = true; return; }
    e.preventDefault(); if (e.repeat) return;
    if (k === 'nudgeL') game.nudge(-1); else if (k === 'nudgeR') game.nudge(1); else if (k === 'nudgeUp') game.nudge(0);
    else if (k === 'restart') restart(); else if (k === 'pause') togglePause(); else if (k === 'sound') toggleSound();
    else if (k === 'exit') onExit();
  };
  const up = (e) => { const k = gameAction('pinball', e.code); if (HOLD.includes(k)) I[k] = false; };
  const blur = () => { I.L = I.R = I.plunge = false; };
  window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', blur);
  const onVis = () => { if (document.hidden) { blur(); game.pause(true); report(); } };
  document.addEventListener('visibilitychange', onVis);

  // menu ≡ da aba MINI JOGO
  const offCmd = onGameCommand((cmd) => {
    if (cmd === 'pause') togglePause(); else if (cmd === 'restart') restart();
    else if (cmd === 'sound') toggleSound(); else if (cmd === 'fullscreen') toggleFs();
  });
  // o tema da app mudou: redesenha a arte (no modo CRT usa a cor do tema)
  const mo = new MutationObserver(() => game.rebuild());
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'data-pb'] });

  if (autoStart) game.newGame();
  el.focus({ preventScroll: true });
  report();
  return () => {
    touch.destroy();
    cancelAnimationFrame(raf); clearInterval(repT); ro.disconnect(); mo.disconnect(); offCmd(); music.stop(); clearTimeout(duckT);
    window.removeEventListener('resize', fit); window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur);
    document.removeEventListener('visibilitychange', onVis);
    reportGame({ lcdMode: null, paused: false });
  };
}
