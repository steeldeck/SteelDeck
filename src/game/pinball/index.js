// Pinball do Bunker — mesa de pinball com física própria (sub-passos fixos para a bola não atravessar paredes),
// ritmo de pinball clássico de PC: flippers rápidos, mola com carga, nudge com TILT, bumpers, slingshots,
// pistas, órbita, alvos, multiplicador, missões progressivas e o modo SURTO DO BUNKER.
// Desenho em 2 camadas: a arte da mesa (mesa.webp, na resolução original) + camada dinâmica por frame
// (luzes da arte a acender/apagar, flippers, mola, bola, partículas). Unidades = píxeis da imagem (1080 x 1934).
import { MESA_URL, W, H, LANE_X, BALL_R, RAIL, WALLS, GATE, SLINGS, BUMPERS, REACTORS, TARGETS, CORE, FLIPPERS, SENSORS, PLUNGER, RAMP, OUTER_RING, INNER_RING, CAPSULES, MULT_LAMPS, ARROWS, INSERTS, FIREWALL_PANEL } from './table';
import { getSound, setSound, loadBest, saveBest } from '../lcd/engine';
import { onGameCommand, reportGame, toggleFullscreen } from '../gameRemote';
import { t as tr } from '../../i18n';
import '../lcd/lcd.css';
import './pinball.css';

export const BEST_KEY = 'pb_pinball_best';
const CRT_KEY = 'pb_pinball_crt';
const G = 2700;            // gravidade (px/s²) ao longo da mesa
const DT = 1 / 600;        // passo de física
const VMAX = 6200;
const WALL_E = 0.45;       // ressalto das calhas
const FLIP_E = 0.28;
const BALLS = 3;           // bolas no início (+1 por cada 1000 pontos)
const PTS = 3;             // pontos base de cada peça x3 (bumper 30, rampa 225...)
const STEP = 1000;         // cada 1000 pontos: 1 bolinha no anel externo + bola extra
const SAVE_T = 10;         // segundos de "bola salva" depois do lançamento
const RANKS = ['RECRUTA', 'SUCATEIRO', 'VIGIA', 'ENGENHEIRO', 'COMANDANTE', 'LENDA DO BUNKER'];
const MISSIONS = [
  { key: 'bumper', need: 12, text: 'Acerta {n} vezes nos bumpers' },
  { key: 'lanes', need: 1, text: 'Acende as 3 pistas do topo (os flippers rodam as luzes)' },
  { key: 'firewall', need: 1, text: 'Rompe a Firewall (3 alvos à direita)' },
  { key: 'orbit', need: 2, text: 'Faz {n} órbitas pela rampa roxa' },
  { key: 'core', need: 3, text: 'Passa {n} vezes pelo núcleo' },
  { key: 'sling', need: 8, text: '{n} ressaltos nos slingshots' },
  { key: 'reactor', need: 6, text: 'Acerta {n} vezes nos reatores laranja' },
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
  }
  img.onload = buildLayer; buildLayer();
  const rampLen = []; { let acc = 0; RAMP.path.forEach((p, i) => { if (i) acc += Math.hypot(p[0] - RAMP.path[i - 1][0], p[1] - RAMP.path[i - 1][1]); rampLen.push(acc); }); }

  // colisores fixos
  const segs = [];
  WALLS.forEach((p) => { for (let i = 0; i < p.length - 1; i++) segs.push({ ax: p[i][0], ay: p[i][1], bx: p[i + 1][0], by: p[i + 1][1], r: RAIL, kind: 'wall' }); });
  SLINGS.forEach((s, i) => {
    segs.push({ ax: s.a[0], ay: s.a[1], bx: s.b[0], by: s.b[1], r: 5, kind: 'wall' });
    segs.push({ ax: s.b[0], ay: s.b[1], bx: s.c[0], by: s.c[1], r: 5, kind: 'wall' });
    segs.push({ ax: s.a[0], ay: s.a[1], bx: s.c[0], by: s.c[1], r: 6, kind: 'sling', id: i });
  });
  TARGETS.forEach((tg, i) => segs.push({ ax: tg.x, ay: tg.y, bx: tg.x, by: tg.y + tg.h, r: 8, kind: 'target', id: i }));
  const gate = { ...GATE, r: 4, kind: 'gate' };
  const circles = [...BUMPERS.map((b, i) => ({ ...b, kind: 'bumper', id: i })), ...REACTORS.map((b, i) => ({ ...b, kind: 'reactor', id: i }))];

  const fl = FLIPPERS.map((f) => ({ ...f, a: f.rest, w: 0, held: false }));
  const ball = { x: PLUNGER.x, y: PLUNGER.rest, vx: 0, vy: 0 };
  let g; // estado da partida
  const input = { L: false, R: false, plunge: false };
  const fx = { parts: [], pops: [], shake: 0, flash: {} };
  let best = loadBest(BEST_KEY);

  function newGame() {
    g = {
      mode: 'play', paused: false, score: 0, ball: 1, extra: 0, mult: 1, bonus: 0, tilt: false, tiltLvl: 0,
      lanes: [false, false, false], targets: [false, false, false], missionsDone: 0, rank: 0,
      balls: BALLS, nextK: STEP, outer: 0, inner: 0, night: false, nightK: 0, won: false, show: null, nextShow: 6, trail: [],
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
    const v = pts * PTS * g.mult;
    g.score += v; g.bonus += Math.max(1, Math.round(pts / 10));
    if (x != null && v >= 10) pop(String(v), x, y);
    while (g.score >= g.nextK && g.mode === 'play') { g.nextK += STEP; ringStep(); }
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
    g.balls += 1; S.extra(); fx.flash.extra = 1.2;
    g.outer += 1;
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
    resolve(dx, dy, 0, 0, 0.5);
    if (g.tilt) return; // em TILT os bumpers ficam mortos
    const kick = c.kind === 'bumper' ? 1730 : 1130;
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
      if (g.launchT != null && g.time - g.launchT < 4) { g.launchT = null; add(150); say(tr('SKILL SHOT!'), 1.8); S.jackpot(); } // mola com força certa: a bola cai numa pista
      g.lanes[i] = true;
      if (g.lanes.every(Boolean)) {
        g.lanes = [false, false, false]; add(100);
        if (g.mult < 5) { g.mult += 1; say(tr('MULTIPLICADOR {m}X', { m: g.mult }), 2); S.mult(); } else say(tr('PISTAS COMPLETAS!'), 1.6);
        progress('lanes');
      }
    } else if (id === 'orbit' || id === 'orbitR') {
      if (ball.vy < -400) { add(50, ball.x, ball.y); say(tr('ÓRBITA!'), 1.2); S.mult(); progress('orbit'); fx.flash.orbit = 0.6; }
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
    hitSeg(gate);
    for (const c of circles) hitCircle(c);
    for (const f of fl) hitFlipper(f);
    // entrada da rampa roxa (só a subir com força)
    if (!g.ramp && ball.vy < -500 && (ball.x - RAMP.in.x) ** 2 + (ball.y - RAMP.in.y) ** 2 < RAMP.in.r ** 2 && !g.tilt) { g.ramp = { d: 0, v: Math.min(2600, Math.max(1300, -ball.vy)) }; S.mult(); }
    // sensores (dispara ao entrar)
    for (const s of SENSORS) {
      const inside = (ball.x - s.x) ** 2 + (ball.y - s.y) ** 2 < s.r * s.r;
      if (inside && !g.sensorsIn[s.id]) sensor(s.id);
      g.sensorsIn[s.id] = inside;
    }
  }

  function drain() {
    if (g.saveT > 0 && !g.tilt) { S.save(); say(tr('BOLA SALVA!'), 1.8); resetBall(); return; }
    S.drain();
    const bonus = g.tilt ? 0 : g.bonus * g.mult;
    if (bonus) { g.score += bonus; say(tr('BÓNUS {b} ({m}X)', { b: bonus.toLocaleString(), m: g.mult }), 2.4); }
    if (!demo && g.score > best) { best = g.score; g.newBest = true; }
    g.bonus = 0; g.mult = 1;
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
    if (near) { const p = Math.max(0.15, g.charge); ball.vy = -(1500 + 2800 * p); ball.vx = 0; S.launch(p); g.launchT = g.time; }
    g.charge = 0; g.launched = true;
  }

  function update(dt) {
    if (!g) newGame();
    if (g.paused) return;
    g.time += dt;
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
    else if (g.time > g.nextShow) { lightShow(['flash', 'sweep', 'strobe'][Math.floor(Math.random() * 3)]); g.nextShow = g.time + 9 + Math.random() * 9; }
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

    if (g.ramp) { // a bola segue a rampa elevada até cair no bolso dos reatores
      g.ramp.d += g.ramp.v * dt; g.ramp.v = Math.max(900, g.ramp.v - 900 * dt);
      const total = rampLen[rampLen.length - 1];
      if (g.ramp.d >= total) {
        const [x, y] = RAMP.path[RAMP.path.length - 1]; Object.assign(ball, { x, y, vx: -40, vy: 380 });
        g.ramp = null; add(75, x + 60, y); say(tr('RAMPA!'), 1.2); S.mission(); progress('orbit'); fx.flash.ramp = 0.8;
      } else {
        let i = 1; while (rampLen[i] < g.ramp.d) i++;
        const [ax, ay] = RAMP.path[i - 1]; const [bx, by] = RAMP.path[i]; const u = (g.ramp.d - rampLen[i - 1]) / (rampLen[i] - rampLen[i - 1]);
        ball.x = ax + (bx - ax) * u; ball.y = ay + (by - ay) * u; ball.vx = 0; ball.vy = 0;
        fl.forEach((f) => stepFlipper(f, dt));
      }
    } else {
      let left = dt;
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
  const lighter = (fn) => { ctx.globalCompositeOperation = 'lighter'; fn(); ctx.globalCompositeOperation = 'source-over'; };
  // ---- camadas fixas de iluminação (calculadas uma vez) ----
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return [c, c.getContext('2d')]; };
  // luz geral (GI) quente que cai da barra de luz do topo + cantos mais escuros, como numa mesa real
  const [giWarm, gw] = mk();
  { const gr = gw.createRadialGradient(540, 60, 30, 540, 520, 1250); gr.addColorStop(0, 'rgba(255,236,200,.30)'); gr.addColorStop(0.45, 'rgba(255,225,180,.08)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); gw.fillStyle = gr; gw.fillRect(0, 0, W, H); }
  const [vign, gv] = mk();
  { const gr = gv.createRadialGradient(540, 900, 380, 540, 960, 1150); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.42)'); gv.fillStyle = gr; gv.fillRect(0, 0, W, H); }
  // néon do modo noturno: calhas, slingshots, bumpers, rampa e núcleo
  const [neon, nc] = mk();
  {
    nc.lineCap = 'round'; nc.lineJoin = 'round';
    const path = (pts) => { nc.beginPath(); pts.forEach(([x, y], i) => (i ? nc.lineTo(x, y) : nc.moveTo(x, y))); };
    const line = (pts, color, w = 6) => {
      [[w * 3.2, 0.22, 46], [w, 1, 20]].forEach(([lw, a, blur]) => { nc.globalAlpha = a; nc.shadowColor = color; nc.shadowBlur = blur; nc.strokeStyle = color; nc.lineWidth = lw; path(pts); nc.stroke(); });
      nc.globalAlpha = 1; nc.shadowBlur = 0; nc.strokeStyle = 'rgba(255,255,255,.85)'; nc.lineWidth = w * 0.35; path(pts); nc.stroke();
    };
    const ell = (x, y, rx, ry, rot, color, w) => line(Array.from({ length: 49 }, (_, i) => { const a = (i / 48) * Math.PI * 2; const ex = Math.cos(a) * rx; const ey = Math.sin(a) * ry; return [x + ex * Math.cos(rot) - ey * Math.sin(rot), y + ex * Math.sin(rot) + ey * Math.cos(rot)]; }), color, w);
    WALLS.forEach((pts, i) => line(pts, i % 2 ? '#ff3fd2' : '#36e8ff', 6));
    line([[GATE.ax, GATE.ay], [GATE.bx, GATE.by]], '#36e8ff', 4);
    SLINGS.forEach((sl) => line([sl.a, sl.b, sl.c, sl.a], '#ff3fd2', 6));
    BUMPERS.forEach((b) => ell(b.x, b.y - 4, b.r + 5, b.r + 5, 0, '#ffe35a', 6));
    REACTORS.forEach((b) => ell(b.x, b.y, b.r + 3, b.r + 3, 0, '#ff8a2a', 5));
    line(RAMP.path, '#c26bff', 12);
    ell(CORE.x, CORE.y, 120, 120, 0, '#36e8ff', 5); ell(CORE.x, CORE.y, 42, 42, 0, '#3fff8a', 4);
    CAPSULES.forEach(([x, y], i) => ell(x, y, 36, 64, i < 2 ? 0.6 : -0.6, '#3fff8a', 4));
    TARGETS.forEach((tg) => line([[tg.x, tg.y], [tg.x, tg.y + tg.h]], '#3fff8a', 8));
  }

  // lâmpada já pintada na arte: acesa = brilho por cima; apagada = escurecida
  function bulb(x, y, on, color, r = 11, skipOff = false) {
    if (!on && skipOff) return;
    if (on) { lighter(() => glow(x, y, r * 3.4, color, 0.95)); ctx.beginPath(); ctx.arc(x, y, r * 0.5, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,240,.85)'; ctx.fill(); }
    else { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = 'rgba(14,8,4,.6)'; ctx.fill(); }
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
    if (nk < 0.99) { ctx.globalAlpha = 1 - nk; ctx.drawImage(vign, 0, 0); lighter(() => ctx.drawImage(giWarm, 0, 0)); ctx.globalAlpha = 1; }
    if (nk > 0.01) {
      ctx.fillStyle = `rgba(3,5,16,${0.8 * nk})`; ctx.fillRect(-20, -20, W + 40, H + 40);
      const flick = 0.88 + 0.12 * Math.sin(g.time * 23) * Math.sin(g.time * 7.3);
      ctx.globalAlpha = nk * flick; lighter(() => ctx.drawImage(neon, 0, 0)); ctx.globalAlpha = 1;
    }
    // espetáculo de luzes (de vez em quando e nos grandes momentos)
    const sh = g.show; const st = sh ? sh.t / 1.2 : 0;
    const flashOn = sh && sh.type === 'flash' && Math.floor(sh.t * 7) % 2 === 0;
    const sweepY = sh && sh.type === 'sweep' ? -250 + st * (H + 500) : null;
    const strobeOn = sh && sh.type === 'strobe' && Math.floor(sh.t * 12) % 2 === 0;
    const forced = (y) => !!(flashOn || strobeOn || (sweepY != null && Math.abs(y - sweepY) < 140));
    if (flashOn) lighter(() => { ctx.fillStyle = night ? 'rgba(120,200,255,.10)' : 'rgba(255,245,220,.16)'; ctx.fillRect(0, 0, W, H); });
    if (sweepY != null) lighter(() => { const gr = ctx.createLinearGradient(0, sweepY - 160, 0, sweepY + 160); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, night ? 'rgba(90,220,255,.22)' : 'rgba(255,230,170,.24)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = gr; ctx.fillRect(0, sweepY - 160, W, 320); });

    // cápsulas: enchem-se de brilho com os moradores acesos
    const capLvl = g.missionsDone % 5;
    CAPSULES.forEach(([x, y], i) => {
      const on = !tl && (capLvl > i || forced(y));
      const pulse = 0.5 + 0.5 * Math.sin(g.time * 3 + i);
      if (on) lighter(() => glow(x, y, 110, col.green, 0.45 + 0.3 * pulse));
      else if (!night) { ctx.save(); ctx.translate(x, y); ctx.rotate(i < 2 ? 0.6 : -0.6); ctx.beginPath(); ctx.ellipse(0, 0, 34, 62, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,12,6,.42)'; ctx.fill(); ctx.restore(); }
    });
    // pistas do topo (3 luzes na entrada da cúpula)
    SENSORS.slice(0, 3).forEach((sn, i) => {
      const on = !tl && (g.lanes[i] || forced(sn.y));
      ctx.beginPath(); ctx.arc(sn.x, sn.y, 11, 0, Math.PI * 2); ctx.fillStyle = on ? '#d8ffe4' : '#1d3324'; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#1a110c'; ctx.stroke();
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
    ARROWS.forEach(([x, y], j) => { const on = !tl && (fx.flash.ramp > 0 || (curKey === 'orbit' && (Math.floor(g.time * 6) - j) % 3 !== 0)); if (on) lighter(() => glow(x, y, 34, col.orange, 0.95)); else { ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2); ctx.fillStyle = 'rgba(14,8,4,.5)'; ctx.fill(); } });
    // Firewall: barra verde (3 alvos) e painel
    TARGETS.forEach((tg, i) => {
      const on = !tl && (g.targets[i] || fx.flash[`t${i}`] > 0 || (fx.flash.fw > 0 && blink));
      if (on) lighter(() => glow(tg.x, tg.y + tg.h / 2, 40, col.green, 0.9));
      else { ctx.fillStyle = 'rgba(0,10,4,.55)'; ctx.fillRect(tg.x - 9, tg.y + 1, 18, tg.h - 2); }
    });
    if (fx.flash.fw > 0) lighter(() => glow(FIREWALL_PANEL.x + FIREWALL_PANEL.w / 2, FIREWALL_PANEL.y + FIREWALL_PANEL.h / 2, 110, blink ? col.red : col.green, 0.8));
    // bumpers e reatores a piscar quando batem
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
    if (nk > 0.01) lighter(() => {
      g.trail.forEach(([tx, ty], k) => glow(tx, ty, BALL_R * (0.8 + k * 0.08), '#9fe8ff', (k / g.trail.length) * 0.35 * nk));
      glow(ball.x, ball.y, BALL_R * 4.2, '#c8f4ff', 0.75 * nk);
    });
    const lift = g.ramp ? 1.15 : 1; const sd = g.ramp ? 18 : 8;
    ctx.beginPath(); ctx.ellipse(ball.x + sd, ball.y + sd + 2, BALL_R * lift, BALL_R * 0.85 * lift, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fill();
    const br = BALL_R * lift;
    const bg = ctx.createRadialGradient(ball.x - br * 0.35, ball.y - br * 0.4, 1, ball.x, ball.y, br);
    bg.addColorStop(0, '#ffffff'); bg.addColorStop(0.4, night ? '#eaffff' : col.ball); bg.addColorStop(1, crt ? 'rgba(20,60,30,1)' : night ? '#8fd8ff' : '#5e636b');
    ctx.beginPath(); ctx.arc(ball.x, ball.y, br, 0, Math.PI * 2); ctx.fillStyle = bg; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(20,20,22,.8)'; ctx.stroke();
    // partículas e pontos a subir
    fx.parts.forEach((p) => { ctx.globalAlpha = 1 - p.t / p.life; ctx.fillStyle = p.color; ctx.fillRect(p.x - 3.5, p.y - 3.5, 7, 7); });
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center'; ctx.font = '900 34px "Arial Black", Impact, sans-serif'; ctx.lineJoin = 'round';
    fx.pops.forEach((p) => { ctx.globalAlpha = 1 - p.t; ctx.lineWidth = 7; ctx.strokeStyle = '#1a0f08'; ctx.strokeText(p.text, p.x, p.y); ctx.fillStyle = p.color; ctx.fillText(p.text, p.x, p.y); });
    ctx.globalAlpha = 1;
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

  return {
    update, draw, nudge, newGame,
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
  <div class="pbl-stage"><canvas aria-label="${tr('Mesa de pinball')}"></canvas></div>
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
        <button type="button" class="lcd-pill" data-a="crt">CRT</button>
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
  const game = createPinball(canvas, { onEvent: (e) => { if (e === 'over') report(); } });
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
  function fit() {
    const top = Math.max(0, stage.getBoundingClientRect().top + window.scrollY - root.getBoundingClientRect().top - window.scrollY + 52);
    const padH = el.querySelector('.pbl-pad').offsetHeight;
    const availH = Math.max(300, window.innerHeight - top - padH - bottomInset() - 14);
    const availW = stage.clientWidth;
    const s = Math.min(availW / W, availH / H);
    canvas.style.width = `${Math.floor(W * s)}px`; canvas.style.height = `${Math.floor(H * s)}px`;
  }
  const ro = new ResizeObserver(fit); ro.observe(stage); window.addEventListener('resize', fit);
  fit();

  // HUD (só mexe no DOM quando muda)
  const last = {};
  const setTxt = (k, v) => { if (last[k] !== v) { last[k] = v; $(k).textContent = v; } };
  const sndBtn = el.querySelector('[data-a="sound"]');
  const crtBtn = el.querySelector('[data-a="crt"]');
  const syncBtns = () => { sndBtn.textContent = getSound() ? '🔊' : '🔇'; crtBtn.classList.toggle('down', game.crt); };
  syncBtns();
  function hud() {
    const s = game.state; if (!s) return;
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
  });

  // toque na mesa: metade esquerda/direita = flippers; calha da direita com a bola lá = mola
  const touches = new Map();
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault(); audio(); canvas.setPointerCapture?.(e.pointerId);
    const s = game.state;
    if (s.mode === 'over') { restart(); return; }
    if (s.paused) { togglePause(); return; }
    const [x, y] = game.toLogical(e.clientX, e.clientY);
    const what = s.inLane && x > 840 && y > 1350 ? 'plunge' : x < W / 2 ? 'L' : 'R';
    touches.set(e.pointerId, what); I[what] = true;
  });
  const endTouch = (e) => { const w = touches.get(e.pointerId); if (!w) return; touches.delete(e.pointerId); if (![...touches.values()].includes(w)) I[w] = false; };
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => canvas.addEventListener(ev, endTouch));
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // teclado
  const KEYS = { ArrowLeft: 'L', KeyA: 'L', ShiftLeft: 'L', ArrowRight: 'R', KeyD: 'R', ShiftRight: 'R', ArrowDown: 'plunge', Space: 'plunge' };
  const down = (e) => {
    if (e.target.closest?.('input, textarea, [contenteditable]')) return;
    const k = KEYS[e.code];
    if (k) { e.preventDefault(); audio(); if (game.state.mode === 'over' && k === 'plunge') return; I[k] = true; return; }
    if (e.repeat) return;
    if (e.code === 'KeyZ') game.nudge(-1); else if (e.code === 'KeyX') game.nudge(1); else if (e.code === 'KeyW') game.nudge(0);
    else if (e.code === 'KeyR') restart(); else if (e.code === 'KeyP') togglePause(); else if (e.code === 'KeyM') toggleSound();
    else if (e.code === 'Escape') onExit();
    else return;
    e.preventDefault();
  };
  const up = (e) => { const k = KEYS[e.code]; if (k) { I[k] = false; } };
  const blur = () => { I.L = I.R = I.plunge = false; };
  window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', blur);
  const onVis = () => { if (document.hidden) { blur(); game.pause(true); report(); } };
  document.addEventListener('visibilitychange', onVis);

  // menu ≡ da aba MINI JOGO
  const offCmd = onGameCommand((cmd) => {
    if (cmd === 'pause') togglePause(); else if (cmd === 'restart') restart();
    else if (cmd === 'sound') toggleSound(); else if (cmd === 'fullscreen') toggleFullscreen().then(fit);
  });
  // o tema da app mudou: redesenha a arte (no modo CRT usa a cor do tema)
  const mo = new MutationObserver(() => game.rebuild());
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'data-pb'] });

  if (autoStart) game.newGame();
  el.focus({ preventScroll: true });
  report();
  return () => {
    cancelAnimationFrame(raf); clearInterval(repT); ro.disconnect(); mo.disconnect(); offCmd();
    window.removeEventListener('resize', fit); window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur);
    document.removeEventListener('visibilitychange', onVis);
    reportGame({ lcdMode: null, paused: false });
  };
}
