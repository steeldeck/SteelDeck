// AtomicDrag — CORRIDA (Parte 7). Pista contínua das imagens 1 → 4 (partida, escombros, bancada, ponte, meta FINISH),
// os dois carros alinhados na partida como na imagem 1 (jogador na faixa de baixo, adversário na de cima), luzes no topo,
// cronómetro 00.000 em cima à direita, minimapa em baixo à esquerda e mostradores em baixo à direita.
//   Pré-corrida (regras e parâmetros em state/preRace.js): os carros começam na zona de burnout, atrás da linha.
//   Acelerador (manter o Direcional para cima / W / ↑, ou o dedo no ecrã) = BURNOUT: dianteiras travadas, traseiras a
//   patinar no limite, fumo, marcas, a traseira a oscilar e a câmara a tremer; os pneus aquecem (barra REAR TYRE TEMP com a
//   zona ideal). Ao soltar, o carro avança sozinho até à linha (PRE-STAGE, STAGE). Com os dois alinhados: Amarelo →
//   Amarelo → Verde. Alinhado, o acelerador só sobe a rotação; no verde o carro arranca (com a aderência dada pela
//   temperatura dos pneus). Queima de largada: em MANUAL, + antes do verde (depois do burnout) acende o vermelho e perde a
//   corrida (o tempo não conta para o Top 3). O tempo conta desde o verde até cada carro cruzar a meta.
//   MANUAL: + sobe e − desce a mudança; AUTO: muda sozinho. N2O: impulso de 3 s enquanto houver carga.
//   No fim: painel com o vencedor, o tempo desta corrida e os 3 melhores tempos da categoria (carro + transmissão).
//   Painel: Direcional entre RACE AGAIN e GARAGE, + escolhe, − vai para a Garagem.
// Fluidez (como no vídeo de referência): pista já à resolução do ecrã, fundo com desfoque horizontal que cresce com a
// velocidade, jantes nítidas a rodar a um ritmo que se lê (sem o efeito de roda parada ou a andar para trás) e fumo
// desenhado a partir de um sprite.
// Adversário (Partes 8-9): o rival sorteado em OPÇÕES DE JOGO (game.match: carro, customização e upgrades da IA escolhida) e
// conduzido pela IA (state/ai.js): burnout até à temperatura do seu plano, alinha, segura a rotação nos amarelos, reage
// ao verde com o tempo de reação da IA, muda de mudança como o perfil manda (FÁCIL fora do tempo, MÉDIA falha até 30%,
// PRO perfeita) e usa o N2O que tiver. No fim, a aposta resolve-se (state/bets.js) e o painel mostra o resultado.
//   RACE AGAIN: novo rival com as mesmas escolhas (ecrã VS, onde se volta a escolher a aposta).
// DEMO ({ demo: true }, cartão do jogo na app): duas IAs sorteadas (carro, pintura, upgrades e dificuldade) correm sozinhas,
// sem som, sem apostas e sem recordes; no fim mostra o vencedor e começa outra corrida.
import { drawTrack, prepareBlurStep, preloadTrack, TRACK, SCALE, CAM0, VIEW_W } from '../ui/track';
import { canvas } from '../ui/assets';
import { drawLights, drawTimer, drawHint, drawBanner, drawTyreTemp } from '../ui/raceHud';
import { drawMinimap } from '../ui/minimap';
import { drawGaugeAt } from '../ui/gauges';
import { drawRaceCar, carWidth, CAR_W, GROUND, wheelsOf, modelSize } from '../ui/carSprite';
import { roundRect, FOCUS } from '../ui/draw';
import { LABEL, COND, DISPLAY, capFont, spacing } from '../ui/fonts';
import { createMenu } from '../ui/menu';
import { createNitro } from '../state/nitro';
import { carSpec, createCar, stepCar, shiftGear, RACE_M, categoryKey, categoryLabel, addRecord, fmtTime, IDLE, REDLINE, revRateOf, BURN_RISE_SEC } from '../state/race';
import { startCarSound, updateCarSound } from '../engine/carSound';
import { PRE_RACE, launchPenaltyOf } from '../state/preRace';
import { createDriver, rollRival, DIFFICULTIES } from '../state/ai';
import { buildMatch, resolveBet } from '../state/bets';

const PXM = (TRACK.finish - TRACK.start.player) / RACE_M; // px da faixa por metro
const STEP = 1 / 240;
const LANES = ['bot', 'player'];
// jantes: rotação visual = real até ~2 voltas/s e depois satura (tanh); a 60 fps nunca passa da metade do espaço entre
// raios, por isso a roda vê-se sempre a rodar para a frente, sem saltos. A de trás a patinar pode ir um pouco além.
const RIM_MAX = 13; // rad/s
const rimRate = (w, max = RIM_MAX) => max * Math.tanh(w / max);
// desfoque do fundo: velocidade da câmara (m/s) → mistura 0..BLUR_MAX
const BLUR_V0 = 8; const BLUR_V1 = 30; const BLUR_MAX = 1;
const smooth01 = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// fumo: um sprite redondo esbatido (desenhado uma vez) em vez de um gradiente por partícula em cada frame
let puff = null;
export function puffSprite() {
  if (puff) return puff;
  puff = canvas(96, 96); const x = puff.getContext('2d');
  const g = x.createRadialGradient(48, 48, 4.8, 48, 48, 48);
  g.addColorStop(0, 'rgba(232,232,234,1)'); g.addColorStop(0.6, 'rgba(214,214,218,0.55)'); g.addColorStop(1, 'rgba(210,210,214,0)');
  x.fillStyle = g; x.fillRect(0, 0, 96, 96);
  return puff;
}
const lane = (which) => {
  const len = TRACK.length[which];
  return { kref: len / CAR_W, ground: TRACK.ground[which], start: TRACK.start[which], w: len * SCALE, sc: len / TRACK.length.player };
};
// antes do verde a rotação sobe com a mesma rampa do TEST na oficina (BURN_RISE_SEC ao ritmo do carro)
const ramp = (c) => ({ riseSec: BURN_RISE_SEC, rate: revRateOf(c.spec) });
const physPhase = (c) => (c.pre === 'go' ? 'go' : 'burnout'); // antes do verde: sempre o burnout estático (controlo da barra)
const osc = (t, a, b, ph) => 0.6 * Math.sin(t * a + ph) + 0.4 * Math.sin(t * b + ph * 1.7);
const BTN = { again: { id: 'AGAIN', x: 318, y: 372, w: 154, h: 38 }, garage: { id: 'GARAGE', x: 488, y: 372, w: 154, h: 38 } };

export function createRace(game, { demo = false } = {}) {
  const panelMenu = createMenu([BTN.again, BTN.garage], { axis: 'h' });
  let R = null; let last = null;

  function newDemo() {
    const dif = () => DIFFICULTIES[Math.floor(Math.random() * DIFFICULTIES.length)];
    const a = rollRival(dif()); let b = rollRival(dif()); for (let i = 0; i < 6 && (b.car === a.car || b.name === a.name); i++) b = rollRival(dif());
    const mk = (rv) => Object.assign(createCar(carSpec(rv.car, rv.upgrades), { auto: false }), { dist: 0, pre: 'ready' });
    const bot = mk(a); const player = mk(b);
    R = {
      demo: true, id: b.car, mode: 'AUTO', cu: b.look, match: { rival: a }, botId: a.car, botLook: a.look, names: [b.name, a.name],
      driver: createDriver(a.difficulty, bot.spec, a.upgrades.nitro || 0), driver2: createDriver(b.difficulty, player.spec, b.upgrades.nitro || 0),
      player, bot, nitro: createNitro(0), plGas: false, plNear: 0, endT: 0,
      phase: 'pre', cdT: 0, t: 0, clock: 0, startedAt: null, foul: false, foulT: 0, readyBlip: true, stageLeft: null, botGas: false, botNear: 0,
      shake: 0, wob: { player: 0, bot: 0 },
      marks: { player: [], bot: [] }, cur: { player: null, bot: null }, emit: { player: 0, bot: 0 }, smoke: [],
      result: null, doneT: 0,
      rims: { player: [0, 0], bot: [0, 0] }, cam: null, camV: 0, blur: 0,
    };
    last = null;
  }
  function newRace() {
    if (demo) { newDemo(); return; }
    const s = game.store.get();
    const m = game.match || (game.match = buildMatch(s)); const rv = m.rival;
    const id = s.equippedCar; const mode = m.mode;
    const mk = (spec, auto) => Object.assign(createCar(spec, { auto }), { dist: 0, pre: 'ready' }); // já na linha de partida (é lá o burnout)
    const bot = mk(carSpec(rv.car, rv.upgrades), false); // a IA muda sozinha (não usa a caixa automática)
    // sons do carro do jogador: motor (os carros que já têm som) + turbo e nitro se estiverem equipados
    startCarSound(id, { turbo: (s.upgrades.turbo || 0) >= 1, nitro: (s.upgrades.nitro || 0) >= 1 });
    R = {
      id, mode, cu: s.customization, match: m, botId: rv.car, botLook: rv.look,
      driver: createDriver(m.difficulty, bot.spec, rv.upgrades.nitro || 0),
      player: mk(carSpec(id, s.upgrades), mode !== 'MANUAL'),
      bot,
      nitro: createNitro(s.upgrades.nitro || 0),
      phase: 'pre', cdT: 0, t: 0, clock: 0, startedAt: null, foul: false, foulT: 0, readyBlip: false, stageLeft: null, botGas: false, botNear: 0,
      shake: 0, wob: { player: 0, bot: 0 },
      marks: { player: [], bot: [] }, cur: { player: null, bot: null }, emit: { player: 0, bot: 0 }, smoke: [],
      result: null, doneT: 0,
      rims: { player: [0, 0], bot: [0, 0] }, cam: null, camV: 0, blur: 0,
    };
    panelMenu.focus = 0; last = null;
  }
  // queima de largada (MANUAL: + antes do verde, já fora da zona de burnout): vermelho, o carro sai e perde a corrida
  function falseStart() {
    R.foul = true; R.foulT = 0; R.player.pre = 'go'; game.blip('deny');
  }
  const panelOpen = () => R.result && R.doneT > 0.8;
  const choose = (id) => {
    if (id === 'AGAIN') {
      game.match = buildMatch(game.store.get()); game.blip('ok'); game.go('VS'); return; // novo rival; a aposta escolhe-se no VS
    }
    game.match = null; game.blip('back'); game.go('GARAGE');
  };

  function finishPlayer() {
    const key = categoryKey(R.id, R.mode);
    const s = game.store.get(); const recs = s.records || {};
    const win = !R.foul && (R.bot.finish === null || R.player.finish <= R.bot.finish);
    const bet = resolveBet(s, { ...R.match, bet: R.match.bet || { type: 'NONE' } }, win); // aposta: dinheiro ou carro (queima de largada = derrota)
    if (R.foul) { // o tempo não conta para o Top 3
      if (Object.keys(bet.patch).length) game.store.set(bet.patch);
      R.result = { key, label: categoryLabel(R.id, R.mode), list: recs[key] || [], place: -1, win, bet }; return;
    }
    const { list, place } = addRecord(recs[key], R.player.finish);
    game.store.set({ ...bet.patch, records: { ...recs, [key]: list } });
    R.result = { key, label: categoryLabel(R.id, R.mode), list, place, win, bet };
  }

  function update(dt) {
    const P = PRE_RACE; const pl = R.player; const bt = R.bot;
    R.clock += dt; if (R.foul) R.foulT += dt;
    let gasIn;
    if (R.demo) { // DEMO: o carro de baixo também é uma IA (a mesma regra da barra que o adversário)
      const tg2 = R.driver2.burnTarget;
      if (R.clock >= P.botStartSec * 0.6 && R.phase !== 'go') {
        if (pl.temp < tg2 - P.botBand) R.plGas = true; else if (pl.temp > tg2 + P.botBand) R.plGas = false;
        R.plNear = Math.abs(pl.temp - tg2) <= 0.03 ? R.plNear + dt : 0;
        if (pl.pre === 'ready' && R.plNear >= P.botHoldSec) pl.pre = 'staged';
      }
      gasIn = R.clock >= P.botStartSec * 0.6 && R.plGas;
    } else gasIn = !R.result && game.gas();
    // jogador, na linha de partida: controla a barra (segurar sobe, soltar desce) até à luz verde; READY = pronto
    if (R.phase !== 'go' && !R.foul) {
      if (bt.pre === 'staged' && R.stageLeft === null) R.stageLeft = P.stageLimitSec; // o rival já está pronto: tempo para o jogador
      if (R.stageLeft !== null && pl.pre !== 'staged') R.stageLeft = Math.max(0, R.stageLeft - dt);
      if (gasIn && R.startedAt === null) { R.startedAt = R.clock; game.blip('move'); }
      if (pl.pre === 'ready' && (pl.ready || R.stageLeft === 0)) pl.pre = 'staged';
      if (pl.ready && !R.readyBlip) { R.readyBlip = true; game.blip('ok'); } // ficou VERDE (READY)
    }
    // adversário: a mesma barra; acelera/solta à volta da temperatura do seu plano (state/ai.js) até à luz verde
    const tg = R.driver.burnTarget;
    if (R.clock >= P.botStartSec && R.phase !== 'go') {
      if (bt.temp < tg - P.botBand) R.botGas = true; else if (bt.temp > tg + P.botBand) R.botGas = false;
      R.botNear = Math.abs(bt.temp - tg) <= 0.03 ? R.botNear + dt : 0;
      if (bt.pre === 'ready' && (bt.ready || R.botNear >= P.botHoldSec)) bt.pre = 'staged';
    }
    // contagem com os dois alinhados: (espera) → Amarelo → Amarelo → Verde
    if (R.phase === 'pre' && (pl.pre === 'staged' || R.foul) && bt.pre === 'staged') { R.phase = 'countdown'; R.cdT = 0; }
    if (R.phase === 'countdown') {
      const prev = R.cdT; R.cdT += dt; const a1 = P.stageHoldSec; const a2 = a1 + P.lightSec;
      if ((prev < a1 && R.cdT >= a1) || (prev < a2 && R.cdT >= a2)) game.sfx('horn'); // buzina em cada amarelo
      if (R.cdT >= a2 + P.lightSec) { // LUZ VERDE: a barra de cada carro neste instante decide a penalização
        R.phase = 'go'; game.sfx('hornGo'); // buzina do verde (distinta)
        if (!R.foul) pl.penalty = launchPenaltyOf(pl, P);
        bt.penalty = launchPenaltyOf(bt, P);
      }
    }
    const n = Math.max(1, Math.ceil(dt / STEP)); const h = dt / n;
    for (let i = 0; i < n; i++) {
      if (R.phase === 'go') R.t += h;
      const go = R.phase === 'go';
      const plPhase = go || R.foul ? 'go' : physPhase(pl);
      if (R.demo && go) { // DEMO: a 2.ª IA conduz depois do seu tempo de reação
        if (R.t >= R.driver2.reaction) { const o = R.driver2.control(pl, h); stepCar(pl, h, { phase: 'go', gas: o.gas, nitro: o.nitro, t: R.t }); } else stepCar(pl, h, { phase: 'hold', gas: 0, t: R.t });
      } else {
        // N2O: só com a tecla premida, depósito > 0, a acelerar, engatado e já a andar (depois da penalização do arranque)
        const want = plPhase === 'go' && !R.demo && gasIn && game.n2oHeld() && pl.finish === null && pl.gear >= 1 && pl.goT > (pl.penalty || 0);
        R.nitro.update(h, want);
        stepCar(pl, h, { phase: plPhase, gas: gasIn, nitro: R.nitro.power, t: R.t, ...ramp(pl) });
      }
      let btPhase = 'burnout'; let btGas = R.clock >= P.botStartSec && R.botGas ? 1 : 0; let btN2o = false;
      if (go) { // depois do verde: parado até ao tempo de reação, depois conduz
        if (R.t >= R.driver.reaction) { const o = R.driver.control(bt, h); btPhase = 'go'; btGas = o.gas; btN2o = o.nitro; } else { btPhase = 'hold'; btGas = 0; }
      }
      stepCar(bt, h, { phase: btPhase, gas: btGas, nitro: btN2o, t: R.t, ...ramp(bt) });
    }
    // som do motor: rotação a subir devagar no burnout até ao corte (Zona B) e na corrida pitch pela rotação (Zona A)
    // (gatilho do nitro: R.nitro.active — o mesmo estado que dá o impulso N2O na física, logo a seguir ao verde)
    if (!R.demo) updateCarSound({ rpm: pl.rpm, idle: IDLE, redline: REDLINE, gas: gasIn ? 1 : 0, limiter: !!pl.limiter, shifting: pl.shift > 0,
      burnout: R.phase !== 'go' && !R.foul && pl.pre !== 'go' && gasIn, // burnout na linha: o motor dispara para o corte
      boost: pl.boost, nitro: R.nitro.active,
      speedFrac: pl.v / pl.spec.vtop[pl.spec.gears - 1] }, dt);
    // efeitos do burnout: tremor da câmara (jogador) e oscilação da traseira (cada carro)
    const burnI = (c) => (c.pre !== 'go' && c.spin ? c.xe : 0);
    R.shake += (burnI(pl) - R.shake) * Math.min(1, dt * 6);
    LANES.forEach((w) => { R.wob[w] += (burnI(R[w]) - R.wob[w]) * Math.min(1, dt * 7); });
    if (R.demo) { // DEMO: vencedor no ecrã e, pouco depois, outra corrida (com outras duas IAs)
      if ((pl.finish !== null && bt.finish !== null) || ((pl.finish !== null || bt.finish !== null) && R.endT > 0) || R.t > 40) R.endT += dt;
      if (R.endT > 3.2) { newDemo(); return; }
    } else if (R.player.finish !== null && !R.result) finishPlayer();
    if (R.result) R.doneT += dt;
    LANES.forEach((which) => { // ângulo visual das jantes (de trás, da frente)
      const c = R[which]; const a = R.rims[which];
      a[0] += rimRate(c.rearSpin, c.spin ? RIM_MAX * 1.3 : RIM_MAX) * dt; a[1] += rimRate(c.v / 0.33) * dt;
    });
    effects(dt);
  }

  // marcas de pneu e fumo (coordenadas da faixa)
  function effects(dt) {
    LANES.forEach((which) => {
      const car = R[which]; const id = which === 'bot' ? R.botId : R.id; const L = lane(which);
      const wl = wheelsOf(id)[0]; const ms = modelSize(id);
      const front = L.start + car.dist * PXM; const rx = front - (ms.w - wl.x) * L.kref; const tr = wl.r * L.kref;
      if (car.spin && car.rearSpin > 8) {
        let m = R.cur[which];
        if (!m) { m = { x0: rx - tr * 0.9, x1: rx + tr * 0.4, a: 0.05 }; R.marks[which].push(m); R.cur[which] = m; }
        m.x0 = Math.min(m.x0, rx - tr * 0.9); m.x1 = Math.max(m.x1, rx + tr * 0.4); m.a = Math.min(0.62, m.a + dt * (0.3 + 0.4 * car.temp));
        R.emit[which] += dt * (car.v < 1 ? 34 * (0.35 + 0.65 * car.xe) : 24) * (0.6 + 0.8 * car.temp); // patinagem × temperatura
        while (R.emit[which] >= 1) {
          R.emit[which] -= 1;
          R.smoke.push({
            lane: which, x: rx - tr * (0.2 + Math.random() * 0.7), y: L.ground - tr * (0.1 + Math.random() * 0.3),
            vx: -(40 + Math.random() * 90) * L.sc, vy: -(25 + Math.random() * 40) * L.sc,
            r: tr * (0.35 + Math.random() * 0.25), grow: tr * (1.1 + Math.random() * 0.8), age: 0, life: 1.3 + Math.random() * 0.9,
          });
        }
      } else R.cur[which] = null;
    });
    R.smoke.forEach((p) => { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.exp(-dt * 1.4); p.vy *= Math.exp(-dt * 0.8); });
    R.smoke = R.smoke.filter((p) => p.age < p.life).slice(-220);
  }

  function drawMarks(ctx, camX) {
    LANES.forEach((which) => {
      const L = lane(which); const hgt = 13 * L.sc;
      R.marks[which].forEach((m) => {
        const x0 = (m.x0 - camX) * SCALE; const x1 = (m.x1 - camX) * SCALE; if (x1 < 0 || x0 > 960) return;
        const y = (L.ground - hgt * 0.75) * SCALE; const hh = hgt * SCALE;
        const g = ctx.createLinearGradient(0, y, 0, y + hh);
        g.addColorStop(0, `rgba(12,12,14,0)`); g.addColorStop(0.35, `rgba(12,12,14,${m.a})`); g.addColorStop(1, `rgba(12,12,14,${m.a * 0.6})`);
        ctx.fillStyle = g; roundRect(ctx, x0, y, Math.max(2, x1 - x0), hh, hh / 2); ctx.fill();
      });
    });
  }
  function drawSmoke(ctx, camX, which) {
    const sp = puffSprite();
    R.smoke.forEach((p) => {
      if (p.lane !== which) return;
      const k = p.age / p.life; const a = 0.3 * (1 - k) ** 1.5; const r = (p.r + p.grow * p.age) * SCALE;
      const x = (p.x - camX) * SCALE; const y = p.y * SCALE; if (x + r < 0 || x - r > 960) return;
      ctx.globalAlpha = a; ctx.drawImage(sp, x - r, y - r, r * 2, r * 2);
    });
    ctx.globalAlpha = 1;
  }
  function drawCar(ctx, which, camX) {
    const car = R[which]; const id = which === 'bot' ? R.botId : R.id; const cu = which === 'bot' ? R.botLook : R.cu;
    const L = lane(which); const front = L.start + car.dist * PXM;
    const w = L.w; const cw = carWidth(id, w); const fx = (front - camX) * SCALE;
    if (fx < -20 || fx - cw > 980) return;
    const a = R.rims[which]; const wb = R.wob[which];
    const tilt = wb > 0.002 ? ((-PRE_RACE.squatDeg + PRE_RACE.wobbleDeg * osc(R.clock, 17, 29, which === 'bot' ? 1.1 : 0)) * wb * Math.PI) / 180 : 0;
    drawRaceCar(ctx, cu, fx - w / 2 - cw / 2, L.ground * SCALE - (GROUND * w) / CAR_W, w, {
      car: id, shadow: 0.55, tilt,
      rims: [{ a: a[0], rate: rimRate(car.rearSpin, car.spin ? RIM_MAX * 1.3 : RIM_MAX) }, { a: a[1], rate: rimRate(car.v / 0.33) }],
    });
  }

  // DEMO: nomes das duas IAs e, no fim, o vencedor
  function drawDemoHud(ctx) {
    const pl = R.player; const bt = R.bot;
    ctx.save(); ctx.font = `800 13px ${LABEL}`; spacing(ctx, 1.6); ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    const tag = `DEMO · ${R.names[0]} vs ${R.names[1]}`; const w = ctx.measureText(tag).width + 24;
    ctx.fillStyle = 'rgba(10,10,12,0.72)'; roundRect(ctx, 16, 16, w, 28, 14); ctx.fill();
    ctx.fillStyle = '#f5873e'; ctx.fillText(tag, 28, 31); spacing(ctx, 0); ctx.restore();
    const done = pl.finish !== null || bt.finish !== null;
    if (done) {
      const plWin = bt.finish === null || (pl.finish !== null && pl.finish <= bt.finish);
      const t = plWin ? pl.finish : bt.finish;
      drawBanner(ctx, `WINNER: ${plWin ? R.names[0] : R.names[1]} · ${fmtTime(t)}`, '#1f9d4f');
    }
  }

  function drawPanel(ctx, t) {
    const res = R.result; const p = R.player; const b = R.bot;
    const win = res.win;
    const a = Math.min(1, (R.doneT - 0.8) / 0.25);
    ctx.save(); ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, 0, 960, 540);
    ctx.fillStyle = 'rgba(16,17,21,0.95)'; roundRect(ctx, 290, 72, 380, 354, 12); ctx.fill();
    ctx.strokeStyle = '#e2511d'; ctx.lineWidth = 2; ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = capFont(ctx, 400, DISPLAY, 30, 'italic'); ctx.fillStyle = win ? '#29d369' : '#ff4b4b';
    ctx.fillText(R.foul ? 'FALSE START' : win ? 'YOU WIN!' : 'YOU LOSE', 480, 114);
    ctx.font = `700 12px ${LABEL}`; spacing(ctx, 1.5); ctx.fillStyle = '#a9b0ba';
    ctx.fillText(`WINNER: ${win ? 'YOU' : 'BOT'}`, 480, 134);
    if (res.bet.text) { // resultado da aposta
      ctx.font = capFont(ctx, 400, DISPLAY, 13); spacing(ctx, 1.2); ctx.fillStyle = res.bet.good ? '#29d369' : '#ff4b4b';
      ctx.fillText(res.bet.text, 480, 158);
    }
    // tempos desta corrida
    const col = (x, label, val, hl) => {
      ctx.font = `700 11px ${LABEL}`; spacing(ctx, 1.4); ctx.fillStyle = '#a9b0ba'; ctx.fillText(label, x, 184);
      spacing(ctx, 0.5); ctx.font = capFont(ctx, 700, COND, 22); ctx.fillStyle = hl ? '#f5873e' : '#ffffff'; ctx.fillText(val, x, 212);
    };
    col(400, 'YOUR TIME', R.foul ? 'FOUL' : fmtTime(p.finish), true);
    col(560, 'BOT', b.finish === null ? '--.---' : fmtTime(b.finish), false);
    ctx.fillStyle = '#2a2d35'; ctx.fillRect(316, 228, 328, 1);
    // Top 3 da categoria
    ctx.font = `700 11px ${LABEL}`; spacing(ctx, 1.4); ctx.fillStyle = '#a9b0ba'; ctx.fillText('BEST TIMES', 480, 250);
    ctx.font = `700 12px ${LABEL}`; spacing(ctx, 1); ctx.fillStyle = '#f5873e'; ctx.fillText(res.label, 480, 268);
    ['1.º', '2.º', '3.º'].forEach((lbl, i) => {
      const y = 296 + i * 24; const v = res.list[i]; const mine = i === res.place;
      if (mine) { ctx.fillStyle = 'rgba(245,135,62,0.14)'; roundRect(ctx, 352, y - 17, 256, 22, 5); ctx.fill(); }
      ctx.textAlign = 'left'; ctx.font = `700 13px ${LABEL}`; spacing(ctx, 0.6); ctx.fillStyle = '#a9b0ba'; ctx.fillText(lbl, 366, y);
      ctx.textAlign = 'right'; ctx.font = capFont(ctx, 700, COND, 14); ctx.fillStyle = mine ? '#f5873e' : '#ffffff';
      ctx.fillText(v === undefined ? '--.---' : fmtTime(v), 560, y);
      if (mine) { ctx.textAlign = 'left'; ctx.font = `800 10px ${LABEL}`; spacing(ctx, 1); ctx.fillStyle = '#f5873e'; ctx.fillText('NEW', 568, y - 1); }
      ctx.textAlign = 'center';
    });
    spacing(ctx, 0);
    // botões
    [BTN.again, BTN.garage].forEach((bt, i) => {
      const f = panelMenu.focus === i;
      ctx.fillStyle = i === 0 ? '#1f9d4f' : '#93212a'; roundRect(ctx, bt.x, bt.y, bt.w, bt.h, 7); ctx.fill();
      if (f) { ctx.strokeStyle = FOCUS; ctx.lineWidth = 3; roundRect(ctx, bt.x - 3, bt.y - 3, bt.w + 6, bt.h + 6, 9); ctx.stroke(); }
      ctx.fillStyle = '#ffffff'; ctx.font = `800 14px ${LABEL}`; spacing(ctx, 1.4); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(i === 0 ? 'RACE AGAIN' : 'GARAGE', bt.x + bt.w / 2, bt.y + bt.h / 2 + 1);
      ctx.textBaseline = 'alphabetic'; spacing(ctx, 0);
    });
    ctx.restore();
  }

  return {
    menu: panelMenu,
    enter() { preloadTrack(); newRace(); },
    action(act) {
      if (!R) newRace();
      if (panelOpen()) {
        if (act === 'left' || act === 'right') { if (panelMenu.move(act)) game.blip('move'); return true; }
        if (act === 'plus') { choose(panelMenu.current().id); return true; }
        if (act === 'minus') { choose('GARAGE'); return true; }
        return true;
      }
      if (R.result) return true;
      if (R.phase !== 'go' && !R.foul && act === 'plus') { // + antes do verde
        if (R.mode === 'MANUAL' && R.player.pre === 'staged') falseStart(); else game.blip('deny');
        return true;
      }
      if ((R.phase === 'go' || R.foul) && R.mode === 'MANUAL' && (act === 'plus' || act === 'minus')) {
        game.blip(shiftGear(R.player, act === 'plus' ? 1 : -1) ? 'move' : 'deny'); return true;
      }
      if (act === 'n2o' && !R.nitro.enabled) { game.blip('deny'); game.say('NO NITRO · UPGRADE N2O'); return true; } // N2O: segurar (lido em cada passo)
      return true;
    },
    pointerDown() {},
    click(p) {
      if (!R || !panelOpen()) return;
      const i = panelMenu.hit(p); if (i >= 0) { panelMenu.focus = i; choose(panelMenu.current().id); }
    },
    draw(ctx, t, dev = 1) {
      if (!R) newRace();
      const dt = last === null ? 0 : Math.max(0, Math.min(0.05, t - last)); last = t;
      update(dt);
      const P = PRE_RACE; const pl = R.player; const bt = R.bot;
      const front = TRACK.start.player + pl.dist * PXM;
      // câmara presa à grelha de píxeis do ecrã (pista, carros, fumo e marcas andam juntos, sem tremer); no burnout treme
      const q = SCALE * dev;
      const sx = P.shakePx * R.shake * osc(R.clock, 41, 67, 0); const sy = P.shakePx * 0.7 * R.shake * osc(R.clock, 53, 79, 2.1);
      const camRaw = Math.max(0, Math.min(TRACK.w - VIEW_W, front - (TRACK.start.player - CAM0)));
      const camX = Math.round((camRaw - sx / SCALE) * q) / q;
      if (dt > 0 && R.cam !== null) R.camV += (((camRaw - R.cam) * SCALE) / dt - R.camV) * Math.min(1, dt * 8);
      R.cam = camRaw;
      R.blur += (BLUR_MAX * smooth01(BLUR_V0, BLUR_V1, R.camV / (PXM * SCALE)) - R.blur) * Math.min(1, dt * 4);
      const oy = Math.round(sy * dev) / dev;
      drawTrack(ctx, camX, R.blur, dev, oy);
      prepareBlurStep(); // fundo desfocado: um bloco por frame (feito enquanto os carros estão na partida)
      ctx.save(); ctx.translate(0, oy);
      drawMarks(ctx, camX);
      drawCar(ctx, 'bot', camX); drawSmoke(ctx, camX, 'bot');
      drawCar(ctx, 'player', camX); drawSmoke(ctx, camX, 'player');
      ctx.restore();
      // luzes: amarelos na contagem, verde no arranque, vermelho na queima; PRE-STAGE / STAGE de cada carro
      const a1 = P.stageHoldSec; const a2 = a1 + P.lightSec;
      const amber = R.phase === 'countdown' && R.cdT >= a1 ? (R.cdT < a2 ? 1 : 2) : 0;
      const bulbs = (c) => [c.dist <= 0.5, c.dist <= 0.3 && (c.pre === 'staged' || c.pre === 'go')]; // PRE-STAGE: na linha · STAGE: pronto
      drawLights(ctx, { amber, green: R.phase === 'go', red: R.foul, stage: { player: bulbs(pl), bot: bulbs(bt) } });
      drawTimer(ctx, fmtTime(pl.finish ?? R.t));
      drawMinimap(ctx, 101, 438, 148, pl.dist / RACE_M, bt.dist / RACE_M);
      drawGaugeAt(ctx, R.cu.gaugeStyle, 845, 438, 92, {
        rpm: pl.rpm / 1000, gear: R.phase === 'go' || R.foul ? pl.gear : 'N', speed: pl.v * 3.6,
        turbo: pl.boost, turboOff: !pl.spec.turbo, nitro: R.nitro.fraction, nitroOff: !R.nitro.enabled, nitroOn: R.nitro.power,
      }, R.cu);
      // temperatura dos pneus: só antes do verde (desaparece depois)
      const fade = (x) => Math.max(0, 1 - x / P.tempBarFadeSec);
      const pen = R.phase === 'go' ? pl.penalty : null; const fadeT = pen ? fade(Math.max(0, R.t - 1.4)) : fade(R.t);
      if (R.demo) { drawDemoHud(ctx); return; }
      drawTyreTemp(ctx, pl.temp, R.phase === 'go' ? fadeT : R.foul ? fade(R.foulT) : 1, { ready: pl.ready, prog: Math.min(1, pl.idealT / P.readySec), penalty: pen });
      if (R.foul) { if (!R.result) drawBanner(ctx, 'FALSE START'); } else if (R.phase !== 'go') {
        const manual = R.mode === 'MANUAL';
        const left = R.stageLeft !== null && pl.pre !== 'staged' ? ` · ${Math.ceil(R.stageLeft)}s` : '';
        const hint = pl.pre === 'ready' ? `HOLD ▲ = HEAT · RELEASE = COOL · KEEP IN IDEAL${left}`
            : manual ? 'READY · KEEP IN IDEAL UNTIL GREEN · + BEFORE GREEN = FALSE START' : 'READY · KEEP IN IDEAL UNTIL GREEN';
        drawHint(ctx, t, hint);
      }
      if (panelOpen()) drawPanel(ctx, t);
    },
    /** só para testes: estado da corrida */
    get state() { return R; },
  };
}

