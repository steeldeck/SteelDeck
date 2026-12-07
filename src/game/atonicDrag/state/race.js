// AtomicDrag — física e regras da corrida (Parte 7). Sem desenho: só números, para se poder testar à parte.
//   Corrida de 1/4 de milha (402,336 m) em reta, 2 faixas: jogador e adversário.
//   Antes do verde (pré-corrida, regras e números em state/preRace.js), cada carro passa pelas fases físicas:
//     'burnout' preso pelas dianteiras (line lock): acelerador a fundo = rotação no limite, traseiras a patinar, pneus a
//               aquecer (temp 0..1); as rodas da frente não rodam
//     'hold'    alinhado e travado: o acelerador só sobe a rotação (sem patinar); os pneus arrefecem muito devagar
//     'go'      verde (ou queima de largada): burnout fora da IDEAL = o carro sai launchPenalty s mais tarde
//   Caixa: 5 velocidades; 6 nos carros ROTOR 7, STORM R e STALLION GT (imagens 6, 7 e 8: Mazda, Skyline prata e Mustang).
//   MANUAL: + sobe e − desce uma mudança (1 até ao máximo); AUTO: muda sozinha perto do limite, basta acelerar.
//   Upgrades (Parte 5): ENGINE / ECU binário +4%/nível, TURBO potência em alta +3%/nível (e pressão do turbo), TRANSMISSION
//   tempo de passagem −6%/nível e embraiagem −3%/nível, TIRES aderência de arranque +3%/nível, WEIGHT massa −3%/nível.
//   N2O: +25% de aceleração e rotação enquanto está ativo, com entrada/saída suave (configuração em nitro.js).
import { carById } from './cars';
import { NITRO } from './nitro';
import { PRE_RACE, burnState, heatStep, launchPenaltyOf } from './preRace';

export const RACE_M = 402.336; // 1/4 de milha
export const REDLINE = 9000; // rpm (o ponteiro chega ao 9 do conta-rotações)
export const IDLE = 900;
export const BURN_RISE_SEC = 3.2; // s para o motor ir do ralenti ao corte de giro com o acelerador a fundo, parado ('hold')
export const BURN_RISE_FAST_SEC = 0.7; // ... no burnout da linha: dispara depressa para o corte (o som acompanha)
export const BURN_FALL_SEC = 4; // ... e do corte ao ralenti ao soltar (desce aos poucos: dá para ir compensando)
export const LIGHT_SEC = PRE_RACE.lightSec; // cada amarelo fica aceso este tempo
export const SIX_SPEED = ['rotor', 'storm', 'stallion'];
export const maxGearOf = (id) => (SIX_SPEED.includes(id) ? 6 : 5);

const MPH = 0.44704;
const G = 9.81;
const PM0 = 128; // potência por massa do carro base (W/kg), afinada para ~14 s no carro base de origem
const MU = 0.92; // aderência de base (g)
const SHIFT_SEC = 0.3;
const BITE_SEC = 0.35;
const AUTO_SHIFT = 0.965; // fração do limite em que a caixa automática passa
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** curva de potência normalizada (fração do limite de rotação → fração da potência máxima), máxima perto do limite */
export const powerCurve = (x) => Math.max(0, x * (1 - 1.1 * (x - 0.62) ** 2));

/** números do carro `id` com os upgrades (níveis 0..5) */
export function carSpec(id, upgrades = {}) {
  const lv = (k) => upgrades[k] || 0;
  const car = carById(id); const S = car.stats.speed;
  if (car.hyper) return hyperSpec(car, upgrades);
  const gears = maxGearOf(id);
  const vTop = car.topKmh ? car.topKmh / 3.6 : (130 + 1.6 * (S - 40)) * MPH; // velocidade no limite da última mudança (topKmh: fixa)
  const power = (PM0 * (S / 40) ** 1.15 * (1 + 0.04 * lv('engine'))) / (1 - 0.03 * lv('weight'));
  return {
    id, gears,
    vtop: Array.from({ length: gears }, (_, i) => vTop * ((i + 1) / gears) ** 0.85),
    power,
    topEnd: 0.03 * lv('turbo'), turbo: lv('turbo') >= 1,
    grip: MU * G * (1 + 0.03 * lv('tires')),
    shiftSec: SHIFT_SEC * (1 - 0.06 * lv('transmission')),
    biteSec: BITE_SEC * (1 - 0.03 * lv('transmission')),
    drag: (PM0 * (S / 40) ** 1.15 * powerCurve(1)) / vTop ** 3 * 0.8,
  };
}

// carro secreto (hyper): de origem e com as 5 peças no máximo, velocidade final e potência/aderência afinadas para os
// tempos de cars.js (hyper.quarter, hyper.kmh); pelo meio, interpolado pelo total de níveis (0..25)
export const HYPER_TUNE = { power: [1299, 3739], grip: [5, 5], drag: [0.5, 0.3] };
function hyperSpec(car, upgrades) {
  const lv = (k) => upgrades[k] || 0;
  const u = ['engine', 'turbo', 'transmission', 'tires', 'weight'].reduce((s, k) => s + lv(k), 0) / 25;
  const L = ([a, b]) => a + (b - a) * u;
  const vTop = L(car.hyper.kmh) / 3.6; const gears = maxGearOf(car.id);
  const power = L(HYPER_TUNE.power);
  return {
    id: car.id, gears,
    vtop: Array.from({ length: gears }, (_, i) => vTop * ((i + 1) / gears) ** 0.85),
    power, topEnd: 0.03 * lv('turbo'), turbo: lv('turbo') >= 1,
    grip: G * L(HYPER_TUNE.grip),
    shiftSec: SHIFT_SEC * (1 - 0.06 * lv('transmission')),
    biteSec: BITE_SEC * (1 - 0.03 * lv('transmission')),
    drag: (power * powerCurve(1)) / vTop ** 3 * L(HYPER_TUNE.drag),
  };
}

/** estado de um carro na linha de partida */
export function createCar(spec, { auto = true } = {}) {
  return {
    spec, auto,
    dist: 0, v: 0, gear: 0, rpm: IDLE, xe: IDLE / REDLINE,
    shift: 0, shiftTo: 0, launch: -1, spin: false, limiter: false,
    boost: -30, finish: null, wheelRear: 0, wheelFront: 0, rearSpin: 0,
    ...burnState(), // burnout estático: temp (0..1), idealT, ready
    penalty: null, goT: 0, // penalização do arranque (s), fixada no verde; tempo desde o verde
  };
}

/** ritmo da subida de rotação parado (TEST e linha de partida da corrida): carros mais potentes sobem mais depressa */
export const revRateOf = (spec) => clamp(Math.sqrt(spec.power / carSpec('z').power), 0.8, 1.45);

function rpmOf(c, x) { return clamp(x, 0, 1.03) * REDLINE; }

/** pede uma mudança (MANUAL): +1 ou −1. Devolve true se aceitou. */
export function shiftGear(c, dir) {
  if (c.gear < 1 || c.shift > 0 || c.finish !== null) return false;
  const to = c.gear + dir;
  if (to < 1 || to > c.spec.gears) return false;
  c.shift = c.spec.shiftSec; c.shiftTo = to;
  return true;
}

/**
 * avança dt segundos. phase: 'burnout' | 'hold' | 'go'; gas: acelerador (true/false ou 0..1); nitro: impulso N2O
 * (0..1, o power suavizado do depósito; true = 1); t: tempo de corrida (s desde o verde) no fim do passo, para marcar a chegada exata.
 * riseSec / rate (só parado): tempo de subida ao corte e ritmo (subida e descida), para a linha de partida da corrida
 * ter a mesma rampa do TEST (BURN_RISE_SEC e revRateOf).
 */
export function stepCar(c, dt, { phase, gas, nitro = false, t = 0, riseSec = 0, rate = 1 }) {
  const s = c.spec; const P = PRE_RACE;
  const g = gas === true ? 1 : Math.max(0, Math.min(1, +gas || 0));
  const n2o = nitro === true ? 1 : Math.max(0, Math.min(1, +nitro || 0)); // impulso N2O suavizado (0..1)
  if (phase !== 'go') {
    // motor: rotação a seguir o acelerador (no máximo bate no limitador)
    // a acelerar parado a rotação sobe (BURN_RISE_SEC; no burnout BURN_RISE_FAST_SEC, mais lenta no fim); a soltar desce
    const target = g > 0 ? IDLE + (REDLINE * 1.01 - IDLE) * g : IDLE;
    const rise = riseSec || (phase === 'burnout' ? BURN_RISE_FAST_SEC : BURN_RISE_SEC);
    if (target > c.rpm) c.rpm = Math.min(target, c.rpm + ((REDLINE - IDLE) / rise) * (1.25 - 0.5 * (c.rpm / REDLINE)) * dt * rate);
    else c.rpm = Math.max(target, c.rpm - ((REDLINE - IDLE) / BURN_FALL_SEC) * (0.6 + 0.6 * (c.rpm / REDLINE)) * dt * rate); // desce aos poucos
    c.limiter = g > 0.98 && c.rpm > REDLINE * 0.985;
    if (c.limiter) c.rpm = REDLINE * (0.985 + 0.025 * Math.abs(Math.sin(performance_now() * 0.045)));
    c.xe = c.rpm / REDLINE;
    c.boost += ((s.turbo && g > 0 ? -30 + 60 * smooth(0.35, 0.85, c.xe) : -30) - c.boost) * Math.min(1, dt * 2.5);
    if (phase === 'burnout') { // line lock: só as traseiras rodam
      c.spin = g > 0.05; c.v = 0;
      heatStep(c, dt, c.spin, P); // a acelerar sobe, sem acelerar desce
      c.rearSpin = c.spin ? 55 * (0.4 + 0.6 * c.xe) : c.rearSpin * Math.exp(-dt * 3);
      c.wheelRear += c.rearSpin * dt;
      return;
    }
    c.spin = false; c.v = 0; // 'hold': travado na linha; a temperatura fica como estava ao soltar (o verde não se perde)
    c.rearSpin = c.v / 0.33; c.wheelRear += c.rearSpin * dt; c.wheelFront += (c.v / 0.33) * dt;
    return;
  }
  if (c.penalty === null) c.penalty = launchPenaltyOf(c, P); // verde: penalização pela barra (o ecrã fixa-a no instante do verde)
  if (c.gear === 0) c.gear = 1; // verde: engata a 1.ª
  const done = c.finish !== null;
  // penalização: o carro fica parado c.penalty s depois do verde. Arranca no início do passo em que ela acaba e o
  // tempo da chegada leva o resto (finishAdd), para a diferença ser exatamente c.penalty seja qual for o passo
  if (c.goT + dt <= c.penalty + 1e-12) { c.goT += dt; return; } // ainda parado (o motor fica como estava)
  if (c.finishAdd === undefined) c.finishAdd = Math.max(0, c.penalty - c.goT);
  c.goT += dt;
  const throttle = done ? 0 : g; // 0..1 (o jogador acelera a fundo; a IA FÁCIL pode acelerar a meio)
  if (throttle && c.launch < 0) c.launch = 0;
  if (c.launch >= 0) c.launch += dt;
  // mudança a meio
  let cut = false;
  if (c.shift > 0) {
    c.shift -= dt; cut = true;
    if (c.shift <= 0) { c.shift = 0; c.gear = c.shiftTo; }
  }
  const vt = s.vtop[c.gear - 1];
  let x = c.v / vt; // fração do limite pela velocidade das rodas
  // arranque: a embraiagem patina (rotação do motor acima da das rodas) até a velocidade apanhar
  const slipFloor = c.gear === 1 && c.launch >= 0 && c.launch < s.biteSec + 1.2 ? 0.58 : 0;
  let xe = Math.max(x, throttle ? slipFloor : 0, IDLE / REDLINE);
  c.limiter = !cut && x >= 1;
  let a = 0;
  if (throttle && !cut && !c.limiter) {
    const engage = c.gear === 1 ? smooth(0, s.biteSec, c.launch) * 0.8 + 0.2 : 1;
    const p = s.power * powerCurve(xe) * (1 + s.topEnd * smooth(0.55, 0.85, xe)) * engage * throttle;
    a = p / Math.max(c.v, 3);
    const grip = s.grip;
    c.spin = a > grip;
    if (c.spin) a = grip * 0.93;
    a *= 1 + NITRO.SPEED_BOOST * n2o; // N2O: +25% de aceleração (mesmo com as rodas no limite da aderência)
  } else c.spin = false;
  a -= s.drag * c.v * c.v + 0.12 + (throttle ? 0 : 0.5) + (c.limiter && x > 1.005 ? 2 : 0) + (done ? 6 : 0);
  const v0 = c.v;
  c.v = Math.max(0, c.v + a * dt);
  const d0 = c.dist;
  c.dist += ((v0 + c.v) / 2) * dt;
  if (!done && c.dist >= RACE_M) { // cruzou a meta: tempo exato por interpolação dentro do passo
    const f = (RACE_M - d0) / Math.max(1e-6, c.dist - d0);
    c.finish = t - dt + f * dt + (c.finishAdd || 0);
  }
  // rotação mostrada: durante a passagem desce para a da mudança seguinte
  x = c.v / s.vtop[(c.shift > 0 ? c.shiftTo : c.gear) - 1];
  xe = Math.max(x, throttle ? slipFloor : 0, IDLE / REDLINE);
  let rpm = rpmOf(c, xe);
  // N2O: a rotação sobe com o impulso (+25%), sem chegar ao corte de giro (o limitador continua a ser o da velocidade)
  if (n2o > 0 && !c.limiter) rpm = Math.max(rpm, Math.min(rpm * (1 + NITRO.RPM_BOOST * n2o), REDLINE * 0.97));
  if (c.limiter) rpm = REDLINE * (0.985 + 0.025 * Math.abs(Math.sin(performance_now() * 0.045)));
  if (c.spin) rpm = Math.max(rpm, REDLINE * (0.62 + 0.25 * smooth(0, 1, c.temp)));
  c.rpm += (rpm - c.rpm) * Math.min(1, dt * (c.shift > 0 ? 9 : 14));
  c.xe = c.rpm / REDLINE;
  c.temp = clamp(c.temp - dt / 4, 0, 1);
  // caixa automática
  if (c.auto && !done && c.shift === 0 && c.gear < s.gears && c.v / vt >= AUTO_SHIFT) { c.shift = s.shiftSec; c.shiftTo = c.gear + 1; }
  // rodas (rad): R = 0,33 m; a de trás patina quando falta aderência
  c.wheelFront += (c.v / 0.33) * dt;
  c.rearSpin = c.spin ? Math.max(c.v / 0.33 + 25, c.rearSpin) : c.v / 0.33;
  c.wheelRear += c.rearSpin * dt;
  // turbo: vácuo em vazio, pressão com carga e rotação (só com TURBO)
  let bt = s.turbo && throttle && !cut ? -30 + 60 * smooth(0.35, 0.85, c.xe) : -30;
  if (n2o > 0 && throttle) bt = Math.max(bt, -30 + 60 * n2o); // o ponteiro do boost reage ao N2O
  c.boost += (bt - c.boost) * Math.min(1, dt * (bt > c.boost ? 2.2 : 5));
}

// relógio só para o tremer do limitador (fora dos testes usa o do browser)
const performance_now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** corrida simulada (arranque perfeito no verde; burnout = temperatura dos pneus no verde, 0..1, fora da IDEAL = +0,010 s): tempo em s — referência */
export function simulate(id, upgrades = {}, { auto = true, burnout = 0.8, dt = 1 / 240 } = {}) {
  const c = createCar(carSpec(id, upgrades), { auto });
  c.temp = burnout;
  let t = 0;
  while (c.finish === null && t < 60) {
    t += dt;
    stepCar(c, dt, { phase: 'go', gas: true, t });
    if (!auto && c.shift === 0 && c.gear < c.spec.gears && c.v / c.spec.vtop[c.gear - 1] >= 0.985) shiftGear(c, 1);
  }
  return { time: c.finish, mph: c.v / MPH };
}

/** chave da categoria dos melhores tempos: carro + transmissão (cada carro tem o seu Top 3 em MANUAL e em AUTO) */
export const categoryKey = (carId, mode) => `${carId}|${mode === 'MANUAL' ? 'MANUAL' : 'AUTO'}`;
export const categoryLabel = (carId, mode) => `${carById(carId).name} · ${mode === 'MANUAL' ? 'MANUAL' : 'AUTO'}`;

/** junta um tempo ao Top 3 (ordenado, do mais rápido); devolve { list, place } (place = 0..2, ou -1 se não entrou) */
export function addRecord(list = [], time) {
  const all = [...list, time].filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  const top = all.slice(0, 3);
  const place = top.indexOf(time);
  return { list: top, place };
}

/** tempo no formato do cronómetro: 00.000 */
export function fmtTime(sec) {
  const v = Math.max(0, Math.min(99.999, sec || 0));
  const s = Math.floor(v); const ms = Math.floor((v - s) * 1000 + 1e-6);
  return `${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}
export const toMph = (v) => v / MPH;
