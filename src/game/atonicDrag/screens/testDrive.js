// AtomicDrag — modo TEST na oficina (UPGRADE): o carro parado, 1 só marcha, para ouvir o motor e experimentar a resposta.
// Usa os mesmos sistemas da corrida, sem lógica nova:
//   física   state/race.js stepCar na fase parada ('hold': a rotação sobe ao ritmo do burnout até ao corte de giro e
//            oscila no limitador; 'burnout': as traseiras patinam). Segurar o corte BURN_AFTER s → burnout.
//   som      engine/carSound.js (motor do carro, turbo e nitro se a peça estiver equipada) — parado ao sair.
//   nitro    state/nitro.js (depósito do nível, segurar N2O); aqui o depósito volta a encher ao largar o N2O.
//            Só som (sem chama no ecrã).
//   desenho  carro da corrida (drawRaceCar), mostrador do carro (drawGaugeAt), fumo e oscilação do burnout.
// Não mexe no saldo, nos tempos nem no estado guardado. Controlos: GAS (segurar, ou W / ▲ / direcional para cima),
// N2O (segurar: botão, Espaço ou Shift esquerdo), STOP (botão, −, Esc ou Backspace).
import { createCar, carSpec, stepCar, revRateOf, IDLE, REDLINE } from '../state/race';
import { createNitro, NITRO } from '../state/nitro';
import { PRE_RACE } from '../state/preRace';
import { carById } from '../state/cars';
import { startCarSound, updateCarSound, stopCarSound } from '../engine/carSound';
import { drawRaceCar, carWidth, CAR_W, GROUND, wheelsOf, modelSize } from '../ui/carSprite';
import { drawGaugeAt } from '../ui/gauges';
import { roundRect, inRect, FOCUS } from '../ui/draw';
import { LABEL, DISPLAY, COND, capFont, spacing } from '../ui/fonts';
import { puffSprite } from './race';

const STEP = 1 / 240;
export const BURN_AFTER = 1.5; // s no corte de giro com o acelerador a fundo até entrar em burnout
const CAR = { cx: 390, ground: 360, w: 470 }; // carro: centro, linha do chão e largura do carro base
const GAS = { x: 40, y: 440, w: 190, h: 64 };
const N2O = { x: 246, y: 440, w: 130, h: 64 };
const STOP = { x: 790, y: 28, w: 132, h: 40 };
// roda de trás no TEST: mal se acelera roda com a rotação do motor (binário) e no corte de giro fica em BURN_RIM rad/s
export const BURN_RIM = 50;
// ajuste só para afinar (game.devTune): velocidade visual máxima da roda no burnout, em rad/s
const TUNE = { x: 392, y: 457, w: 268, h: 30, min: 2, max: 60 };
let rimTune = BURN_RIM; // fica igual entre testes (só nesta sessão)
const osc = (t, a, b, ph) => 0.6 * Math.sin(t * a + ph) + 0.4 * Math.sin(t * b + ph * 1.7);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createTestDrive(game) {
  let T = null; // estado do teste (null = fechado)
  let last = null;

  function open(id, { customization, upgrades }) {
    const up = upgrades || {};
    const spec = carSpec(id, up);
    T = {
      id, cu: customization, car: createCar(spec), nitro: createNitro(up.nitro || 0),
      // resposta do motor pelos atributos (potência com SPEED, ENGINE, WEIGHT): o carro base sobe ao ritmo do burnout
      rise: revRateOf(spec),
      limT: 0, burning: false, wheelV: 0, padHeld: false, clock: 0, shake: 0, wob: 0, rim: [0, 0], smoke: [], emit: 0,
    };
    last = null;
    startCarSound(id, { turbo: (up.turbo || 0) >= 1, nitro: (up.nitro || 0) >= 1 });
    game.blip('ok');
  }
  function close() {
    if (!T) return;
    stopCarSound(); // motor, turbo e nitro param já (sem sons presos)
    T = null; last = null; game.blip('back');
  }
  const tuneOn = () => !!game.devTune;
  const tuneSet = (v) => { rimTune = clamp(Math.round(v), TUNE.min, TUNE.max); };
  const tuneBtns = () => ({ minus: { x: TUNE.x, y: TUNE.y, w: 30, h: TUNE.h }, plus: { x: TUNE.x + TUNE.w - 30, y: TUNE.y, w: 30, h: TUNE.h },
    bar: { x: TUNE.x + 38, y: TUNE.y, w: TUNE.w - 76, h: TUNE.h } });
  const burnRim = () => (tuneOn() ? rimTune : BURN_RIM);
  function nitroPress() {
    if (!T.nitro.enabled) { game.blip('deny'); game.say('NO NITRO · UPGRADE N2O'); }
  }
  const n2oOn = () => T.n2oPad || game.n2oHeld();
  const gasOn = () => T.padHeld || game.gasKeys();

  function update(dt) {
    const c = T.car; const g = gasOn() ? 1 : 0; T.clock += dt;
    // corte de giro seguro muito tempo → burnout (enquanto o acelerador ficar a fundo)
    if (g && c.limiter) T.limT += dt; else if (!g) T.limT = 0;
    if (!T.burning && T.limT >= BURN_AFTER) T.burning = true;
    if (!g) T.burning = false;
    const want = n2oOn() && !!g; // N2O: segurar, com o acelerador
    if (!want && T.nitro.tank < 100) T.nitro.reset(); // no teste o depósito volta a encher ao largar
    const n = Math.max(1, Math.ceil(dt / STEP)); const h = dt / n;
    for (let i = 0; i < n; i++) {
      T.nitro.update(h, want);
      const k = T.burning ? 1 : T.rise * (1 + NITRO.SPEED_BOOST * T.nitro.power); // o N2O dá mais força: a rotação sobe mais depressa
      const spin0 = c.rearSpin;
      stepCar(c, h * k, { phase: T.burning ? 'burnout' : 'hold', gas: g });
      if (!T.burning) c.rearSpin = spin0 * Math.exp(-h * 3); // depois do burnout as traseiras abrandam aos poucos (como na corrida)
    }
    updateCarSound({ rpm: c.rpm, idle: IDLE, redline: REDLINE, gas: g, limiter: !!c.limiter, shifting: false, burnout: T.burning,
      boost: c.boost, nitro: T.nitro.active, speedFrac: 0.25 + 0.5 * c.xe }, dt);
    const burnI = c.spin ? c.xe : 0;
    T.shake += (burnI - T.shake) * Math.min(1, dt * 6);
    T.wob += (burnI - T.wob) * Math.min(1, dt * 7);
    const rf = clamp((c.rpm - IDLE) / (REDLINE * 0.985 - IDLE), 0, 1); // 0 no ralenti, 1 no corte
    const wt = g ? burnRim() * rf : 0;
    T.wheelV += (wt - T.wheelV) * Math.min(1, dt * (wt > T.wheelV ? 10 : 2.5)); // ao soltar abranda aos poucos
    T.rim[0] += T.wheelV * dt;
    smoke(dt);
  }

  // fumo das traseiras no burnout (como na corrida: patinagem × temperatura)
  function rearWheel() {
    const k = CAR.w / CAR_W; const cw = carWidth(T.id, CAR.w); const front = CAR.cx + cw / 2;
    const wl = wheelsOf(T.id)[0]; const ms = modelSize(T.id);
    return { x: front - (ms.w - wl.x) * k, r: wl.r * k, back: front - cw };
  }
  function smoke(dt) {
    const c = T.car;
    if (c.spin && c.rearSpin > 8) {
      const { x, r } = rearWheel();
      T.emit += dt * 34 * (0.35 + 0.65 * c.xe) * (0.6 + 0.8 * c.temp);
      while (T.emit >= 1) {
        T.emit -= 1;
        T.smoke.push({
          x: x - r * (0.2 + Math.random() * 0.7), y: CAR.ground - r * (0.1 + Math.random() * 0.3),
          vx: -(40 + Math.random() * 90), vy: -(25 + Math.random() * 40),
          r: r * (0.35 + Math.random() * 0.25), grow: r * (1.1 + Math.random() * 0.8), age: 0, life: 1.3 + Math.random() * 0.9,
        });
      }
    }
    T.smoke.forEach((p) => { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.exp(-dt * 1.4); p.vy *= Math.exp(-dt * 0.8); });
    T.smoke = T.smoke.filter((p) => p.age < p.life).slice(-220);
  }

  function button(ctx, r, fill, label, sub, on, ink = '#fff') {
    ctx.save();
    if (on) { ctx.shadowColor = fill; ctx.shadowBlur = 16; }
    roundRect(ctx, r.x, r.y, r.w, r.h, 7); ctx.fillStyle = fill; ctx.fill(); ctx.restore();
    if (on) { roundRect(ctx, r.x - 2, r.y - 2, r.w + 4, r.h + 4, 8.5); ctx.lineWidth = 2; ctx.strokeStyle = FOCUS; ctx.stroke(); }
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = ink;
    ctx.font = capFont(ctx, 900, LABEL, sub ? 12 : 10); spacing(ctx, 1.4);
    ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2 + (sub ? 2 : 5));
    if (sub) { ctx.font = capFont(ctx, 700, COND, 6.4); spacing(ctx, 0.8); ctx.globalAlpha = 0.75; ctx.fillText(sub, r.x + r.w / 2, r.y + r.h - 11); ctx.globalAlpha = 1; }
    spacing(ctx, 0);
  }

  function draw(ctx, t) {
    const dt = last === null ? 0 : Math.max(0, Math.min(0.05, t - last)); last = t;
    update(dt);
    const c = T.car; const P = PRE_RACE;
    ctx.fillStyle = 'rgba(9,9,11,0.9)'; ctx.fillRect(0, 0, 960, 540);
    // título
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#f7f6f1';
    ctx.font = capFont(ctx, 400, DISPLAY, 18); spacing(ctx, 1.2); ctx.fillText('TEST', 61, 54);
    ctx.font = capFont(ctx, 700, COND, 9.2); spacing(ctx, 0.4); ctx.fillStyle = '#f5873e';
    ctx.fillText(`${carById(T.id).name}  ·  1 GEAR  ·  ${c.spec.turbo ? 'TURBO' : 'NO TURBO'}  ·  ${T.nitro.enabled ? 'N2O' : 'NO N2O'}`, 62, 80);
    spacing(ctx, 0);
    roundRect(ctx, 57, 94.6, 878, 1.8, 0.9); ctx.fillStyle = '#e2511d'; ctx.fill();
    // chão e carro (com o tremor e a oscilação do burnout)
    const sx = P.shakePx * T.shake * osc(T.clock, 41, 67, 0); const sy = P.shakePx * 0.7 * T.shake * osc(T.clock, 53, 79, 2.1);
    ctx.save(); ctx.translate(sx, sy);
    const fl = ctx.createLinearGradient(0, CAR.ground - 4, 0, CAR.ground + 60);
    fl.addColorStop(0, 'rgba(60,62,70,0.55)'); fl.addColorStop(1, 'rgba(60,62,70,0)');
    ctx.fillStyle = fl; ctx.fillRect(40, CAR.ground - 4, 700, 64);
    const tilt = T.wob > 0.002 ? ((-P.squatDeg + P.wobbleDeg * osc(T.clock, 17, 29, 0)) * T.wob * Math.PI) / 180 : 0;
    drawRaceCar(ctx, T.cu, CAR.cx - CAR.w / 2, CAR.ground - (GROUND * CAR.w) / CAR_W, CAR.w, {
      car: T.id, shadow: 0.55, tilt,
      rims: [{ a: T.rim[0], rate: T.wheelV }, { a: T.rim[1], rate: 0 }],
    });
    const sp = puffSprite();
    T.smoke.forEach((p) => {
      const k = p.age / p.life; const r = p.r + p.grow * p.age;
      ctx.globalAlpha = 0.3 * (1 - k) ** 1.5; ctx.drawImage(sp, p.x - r, p.y - r, r * 2, r * 2);
    });
    ctx.globalAlpha = 1; ctx.restore();
    // estado: corte de giro / burnout
    const tag = T.burning ? ['BURNOUT', '#ff4b4b'] : c.limiter ? ['REV LIMITER', '#fd9f1f'] : null;
    if (tag) {
      ctx.font = capFont(ctx, 400, DISPLAY, 14); spacing(ctx, 1.4);
      const w = ctx.measureText(tag[0]).width + 34; const a = 0.7 + 0.3 * Math.abs(Math.sin(t * 9));
      ctx.globalAlpha = a; roundRect(ctx, 400 - w / 2, 120, w, 30, 15); ctx.fillStyle = tag[1]; ctx.fill(); ctx.globalAlpha = 1;
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(tag[0], 400, 142); spacing(ctx, 0);
      if (!T.burning) { // barra até ao burnout
        const f = Math.min(1, T.limT / BURN_AFTER);
        roundRect(ctx, 400 - w / 2 + 8, 154, w - 16, 3, 1.5); ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fill();
        roundRect(ctx, 400 - w / 2 + 8, 154, (w - 16) * f, 3, 1.5); ctx.fillStyle = '#ff4b4b'; ctx.fill();
      }
    }
    // mostrador do carro (rotação, turbo, N2O)
    drawGaugeAt(ctx, T.cu.gaugeStyle, 845, 438, 92, {
      rpm: c.rpm / 1000, gear: gasOn() || c.rpm > IDLE * 1.2 ? 1 : 'N', speed: 0,
      turbo: c.boost, turboOff: !c.spec.turbo, nitro: T.nitro.fraction, nitroOff: !T.nitro.enabled, nitroOn: T.nitro.power,
    }, T.cu);
    if (tuneOn()) drawTune(ctx);
    // botões
    button(ctx, GAS, '#29d369', 'GAS', 'HOLD · W / ▲', gasOn(), '#0d3d1e');
    button(ctx, N2O, T.nitro.enabled ? '#2f6bff' : '#2a2e3a', 'N2O', T.nitro.enabled ? 'HOLD · SPACE' : 'NOT INSTALLED', T.nitro.active, T.nitro.enabled ? '#fff' : '#8d939c');
    button(ctx, STOP, '#93212a', 'STOP', '', false);
    ctx.textAlign = 'center'; ctx.font = capFont(ctx, 700, COND, 7.4); spacing(ctx, 0.6); ctx.fillStyle = '#a9b0ba';
    ctx.fillText('HOLD GAS TO REDLINE · STAY ON THE LIMITER FOR BURNOUT · ESC / − = EXIT', 390, 418); spacing(ctx, 0);
  }

  function drawTune(ctx) { // ajuste da velocidade da roda no burnout (só no artefacto de testes)
    const b = tuneBtns(); const f = (rimTune - TUNE.min) / (TUNE.max - TUNE.min);
    [b.minus, b.plus].forEach((r, i) => { roundRect(ctx, r.x, r.y, r.w, r.h, 5); ctx.fillStyle = '#2a2e3a'; ctx.fill();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = capFont(ctx, 900, LABEL, 10); ctx.fillText(i ? '+' : '−', r.x + r.w / 2, r.y + r.h / 2 + 5); });
    const y = b.bar.y + 20;
    roundRect(ctx, b.bar.x, y, b.bar.w, 4, 2); ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fill();
    roundRect(ctx, b.bar.x, y, b.bar.w * f, 4, 2); ctx.fillStyle = '#fd9f1f'; ctx.fill();
    const d = b.bar.x + b.bar.w * ((BURN_RIM - TUNE.min) / (TUNE.max - TUNE.min)); ctx.fillStyle = '#fff'; ctx.fillRect(d - 0.75, y - 3, 1.5, 10); // valor de origem
    ctx.beginPath(); ctx.arc(b.bar.x + b.bar.w * f, y + 2, 5, 0, Math.PI * 2); ctx.fillStyle = '#fd9f1f'; ctx.fill();
    ctx.textAlign = 'left'; ctx.font = capFont(ctx, 800, LABEL, 6.2); spacing(ctx, 0.8); ctx.fillStyle = '#a9b0ba';
    ctx.fillText('WHEEL SPEED ◀ ▶', b.bar.x, b.bar.y + 9);
    ctx.textAlign = 'right'; ctx.fillStyle = '#fff';
    ctx.fillText(`${rimTune.toFixed(0)} rad/s`, b.bar.x + b.bar.w, b.bar.y + 9); spacing(ctx, 0);
  }

  return {
    get active() { return !!T; },
    open, close, draw,
    action(act) {
      if (act === 'minus') { close(); return; }
      if (act === 'n2o') { nitroPress(); return; }
      if (tuneOn() && (act === 'left' || act === 'right')) { tuneSet(rimTune + (act === 'right' ? 1 : -1)); game.blip('move'); return; }
      // + e o direcional: nada (▲ = acelerador, lido em cada frame)
    },
    pointerDown(p) {
      if (tuneOn()) {
        const b = tuneBtns();
        if (inRect(p, b.minus)) { tuneSet(rimTune - 1); game.blip('move'); return; }
        if (inRect(p, b.plus)) { tuneSet(rimTune + 1); game.blip('move'); return; }
        if (inRect(p, b.bar)) { tuneSet(TUNE.min + ((p.x - b.bar.x) / b.bar.w) * (TUNE.max - TUNE.min)); game.blip('move'); return; }
      }
      if (inRect(p, GAS)) T.padHeld = true;
      else if (inRect(p, N2O)) { T.n2oPad = true; nitroPress(); }
    },
    pointerUp() { if (T) { T.padHeld = false; T.n2oPad = false; } },
    click(p) { if (inRect(p, STOP)) close(); },
    /** só para testes */
    get state() { return T; },
  };
}
