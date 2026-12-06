// AtonicDrag — som dinâmico do motor a partir de UM ficheiro base por carro (sintetizado, ver abaixo), no canal dos carros.
//
// Ficheiros dos motores: ORIGINAIS, sintetizados do zero (scripts/engine-gen.py — sem gravações de terceiros). Cada carro tem o
// seu tipo de motor: impulsos de combustão no ritmo de ignição desse motor (V8 cruzado irregular, V8 de cambota plana, V10, V6,
// seis em linha, rotativo), passados pelas ressonâncias do escape do carro, com admissão, compressor ou turbo e saturação.
// Cada ficheiro tem: ralenti a frio (falhas e irregularidade), 8 patamares de rotação em carga e um corte de giro (Zona B).
//   Os pontos de loop não são cortes secos: cada zona toca em grãos curtos sobrepostos com rampas de entrada/saída
//   (crossfade contínuo), por isso não há cliques nem saltos de tom quando a leitura dá a volta.
//
// Máquina de estados:  A (corrida: pitch pela rotação)  ⇄  B (burnout / limitador: loop agressivo na Zona B)
//   - o burnout na linha sobe de rotação devagar (Zona A) até chegar ao máximo; aí entra em B (XF_IN, rápido);
//   - em burnout prolongado B nunca acaba nem recomeça do zero: os grãos continuam sempre, com crossfade;
//   - ao soltar ou ganhar tração volta a A com crossfade mais lento (XF_OUT), com o pitch já na rotação atual;
//   - nas passagens de caixa o volume baixa um pouco (pé levantado).
//
//   createEngineSound(bus, buffer, profile) -> { update(state, dt), stop() }
//   state = { rpm, idle, redline, gas (0..1), limiter (bool), shifting (bool) };  .duck = ganho para o ducking do nitro

import { TUNING } from './audioTuning';

const LOOK = 0.12; // s agendados à frente
const GRAIN = 0.11; // tamanho de cada grão (s, no tempo do ficheiro); entram a cada meio grão (crossfade)
const XF_IN = 0.06; // A → B (rápido)
const XF_OUT = 0.25; // B → A (suave)

/** NIGHT BLOWER — motor original sintetizado (engine_blower.mp3, sem gravações): V8 cruzado com compressor (rugido grave e irregular + assobio do compressor).
 *  Ralenti a frio + 8 patamares de rotação em carga + corte de giro gerado; f = frequência de ignição de cada troço. */
export const BLOWER_PROFILE = {
  layers: [{ t0: 0.03, t1: 1.97, f: 50.0 }, { t0: 2.08, t1: 2.82, f: 80.13 }, { t0: 2.93, t1: 3.67, f: 114.03 }, { t0: 3.78, t1: 4.52, f: 155.47 }, { t0: 4.63, t1: 5.37, f: 200.67 }, { t0: 5.48, t1: 6.22, f: 257.17 }, { t0: 6.33, t1: 7.07, f: 313.67 }, { t0: 7.18, t1: 7.92, f: 370.17 }, { t0: 8.03, t1: 8.77, f: 420.27 }],
  fIdle: 50.0, fMax: 426.67,
  lim: { t0: 8.88, t1: 10.22, f: 426.67 },
  lope: { hz: 2.2, depth: 0.15 },
};
/** ROTOR 7 — motor original sintetizado (engine_rotor.mp3, sem gravações): rotativo de 2 rotores (zumbido áspero, "brap" irregular ao ralenti).
 *  Ralenti a frio + 8 patamares de rotação em carga + corte de giro gerado; f = frequência de ignição de cada troço. */
export const ROTOR_PROFILE = {
  layers: [{ t0: 0.03, t1: 1.97, f: 33.33 }, { t0: 2.08, t1: 2.82, f: 54.67 }, { t0: 2.93, t1: 3.67, f: 78.67 }, { t0: 3.78, t1: 4.52, f: 108.0 }, { t0: 4.63, t1: 5.37, f: 140.0 }, { t0: 5.48, t1: 6.22, f: 180.0 }, { t0: 6.33, t1: 7.07, f: 220.0 }, { t0: 7.18, t1: 7.92, f: 260.0 }, { t0: 8.03, t1: 8.77, f: 295.5 }],
  fIdle: 33.33, fMax: 300.0,
  lim: { t0: 8.88, t1: 10.22, f: 300.0 },
  lope: { hz: 3.4, depth: 0.3 },
};

/** STORM R — motor original sintetizado (engine_storm.mp3, sem gravações): seis em linha biturbo (som liso e regular + sopro do turbo).
 *  Ralenti a frio + 8 patamares de rotação em carga + corte de giro gerado; f = frequência de ignição de cada troço. */
export const STORM_PROFILE = {
  layers: [{ t0: 0.03, t1: 1.97, f: 47.5 }, { t0: 2.08, t1: 2.82, f: 75.7 }, { t0: 2.93, t1: 3.67, f: 107.42 }, { t0: 3.78, t1: 4.52, f: 146.2 }, { t0: 4.63, t1: 5.37, f: 188.5 }, { t0: 5.48, t1: 6.22, f: 241.38 }, { t0: 6.33, t1: 7.07, f: 294.25 }, { t0: 7.18, t1: 7.92, f: 347.12 }, { t0: 8.03, t1: 8.77, f: 394.0 }],
  fIdle: 47.5, fMax: 400.0,
  lim: { t0: 8.88, t1: 10.22, f: 400.0 },
  lope: { hz: 2, depth: 0.1 },
};

/** VOLT S — motor original sintetizado (engine_volt.mp3, sem gravações): V8 cruzado atmosférico (borbulhar grave).
 *  Ralenti a frio + 8 patamares de rotação em carga + corte de giro gerado; f = frequência de ignição de cada troço. */
export const VOLT_PROFILE = {
  layers: [{ t0: 0.03, t1: 1.97, f: 46.67 }, { t0: 2.08, t1: 2.82, f: 77.6 }, { t0: 2.93, t1: 3.67, f: 112.4 }, { t0: 3.78, t1: 4.52, f: 154.93 }, { t0: 4.63, t1: 5.37, f: 201.33 }, { t0: 5.48, t1: 6.22, f: 259.33 }, { t0: 6.33, t1: 7.07, f: 317.33 }, { t0: 7.18, t1: 7.92, f: 375.33 }, { t0: 8.03, t1: 8.77, f: 426.83 }],
  fIdle: 46.67, fMax: 433.33,
  lim: { t0: 8.88, t1: 10.22, f: 433.33 },
  lope: { hz: 1.6, depth: 0.08 },
};

/** STREET Z — motor original sintetizado (engine_z.mp3, sem gravações): V6 atmosférico (rouco e médio).
 *  Ralenti a frio + 8 patamares de rotação em carga + corte de giro gerado; f = frequência de ignição de cada troço. */
export const Z_PROFILE = {
  layers: [{ t0: 0.03, t1: 1.97, f: 37.5 }, { t0: 2.08, t1: 2.82, f: 64.5 }, { t0: 2.93, t1: 3.67, f: 94.88 }, { t0: 3.78, t1: 4.52, f: 132.0 }, { t0: 4.63, t1: 5.37, f: 172.5 }, { t0: 5.48, t1: 6.22, f: 223.12 }, { t0: 6.33, t1: 7.07, f: 273.75 }, { t0: 7.18, t1: 7.92, f: 324.38 }, { t0: 8.03, t1: 8.77, f: 369.38 }],
  fIdle: 37.5, fMax: 375.0,
  lim: { t0: 8.88, t1: 10.22, f: 375.0 },
  lope: { hz: 1.8, depth: 0.1 },
};
/** VERDE V10 — motor original sintetizado (engine_verde.mp3, sem gravações): V10 (agudo e "rasgado").
 *  Ralenti a frio + 8 patamares de rotação em carga + corte de giro gerado; f = frequência de ignição de cada troço. */
export const VERDE_PROFILE = {
  layers: [{ t0: 0.03, t1: 1.97, f: 83.33 }, { t0: 2.08, t1: 2.82, f: 133.33 }, { t0: 2.93, t1: 3.67, f: 189.58 }, { t0: 3.78, t1: 4.52, f: 258.33 }, { t0: 4.63, t1: 5.37, f: 333.33 }, { t0: 5.48, t1: 6.22, f: 427.08 }, { t0: 6.33, t1: 7.07, f: 520.83 }, { t0: 7.18, t1: 7.92, f: 614.58 }, { t0: 8.03, t1: 8.77, f: 697.71 }],
  fIdle: 83.33, fMax: 708.33,
  lim: { t0: 8.88, t1: 10.22, f: 708.33 },
  lope: { hz: 2.4, depth: 0.08 },
};
/** ROSSO 8 — motor original sintetizado (engine_rosso.mp3, sem gravações): V8 de cambota plana (grito agudo e liso).
 *  Ralenti a frio + 8 patamares de rotação em carga + corte de giro gerado; f = frequência de ignição de cada troço. */
export const ROSSO_PROFILE = {
  layers: [{ t0: 0.03, t1: 1.97, f: 66.67 }, { t0: 2.08, t1: 2.82, f: 109.33 }, { t0: 2.93, t1: 3.67, f: 157.33 }, { t0: 3.78, t1: 4.52, f: 216.0 }, { t0: 4.63, t1: 5.37, f: 280.0 }, { t0: 5.48, t1: 6.22, f: 360.0 }, { t0: 6.33, t1: 7.07, f: 440.0 }, { t0: 7.18, t1: 7.92, f: 520.0 }, { t0: 8.03, t1: 8.77, f: 591.0 }],
  fIdle: 66.67, fMax: 600.0,
  lim: { t0: 8.88, t1: 10.22, f: 600.0 },
  lope: { hz: 2.2, depth: 0.1 },
};
/** STALLION GT — motor original sintetizado (engine_stallion.mp3, sem gravações): V8 cruzado com compressor (mais aberto que o NIGHT BLOWER).
 *  Ralenti a frio + 8 patamares de rotação em carga + corte de giro gerado; f = frequência de ignição de cada troço. */
export const STALLION_PROFILE = {
  layers: [{ t0: 0.03, t1: 1.97, f: 53.33 }, { t0: 2.08, t1: 2.82, f: 87.47 }, { t0: 2.93, t1: 3.67, f: 125.87 }, { t0: 3.78, t1: 4.52, f: 172.8 }, { t0: 4.63, t1: 5.37, f: 224.0 }, { t0: 5.48, t1: 6.22, f: 288.0 }, { t0: 6.33, t1: 7.07, f: 352.0 }, { t0: 7.18, t1: 7.92, f: 416.0 }, { t0: 8.03, t1: 8.77, f: 472.8 }],
  fIdle: 53.33, fMax: 480.0,
  lim: { t0: 8.88, t1: 10.22, f: 480.0 },
  lope: { hz: 2, depth: 0.12 },
};

// procura um cruzamento por zero a subir perto de t (para os grãos começarem/acabarem em silêncio)
function zeroNear(buf, t) {
  const d = buf.getChannelData(0); const sr = buf.sampleRate; const i0 = Math.round(t * sr); const W = Math.round(sr * 0.01);
  for (let k = 0; k < W; k++) {
    for (const i of [i0 + k, i0 - k]) if (i > 0 && i < d.length && d[i - 1] <= 0 && d[i] > 0) return i / sr;
  }
  return t;
}

/** uma zona em loop por grãos curtos sobrepostos (síntese granular): o pitch muda a cada grão, sem cliques
 *  (janelas triangulares a 50 % somam sempre 1) e a leitura percorre a zona e dá a volta sem nunca recomeçar seco */
function grainLoop(ctx, buf, zone, out) {
  const t0 = zeroNear(buf, zone.t0); const t1 = zeroNear(buf, zone.t1);
  const g = ctx.createGain(); g.gain.value = 0; g.connect(out);
  let rate = 1; let pos = t0; let next = 0; let on = false;
  function grain(at) {
    const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate;
    const env = ctx.createGain(); const dur = GRAIN / rate;
    env.gain.setValueAtTime(0, at); env.gain.linearRampToValueAtTime(1, at + dur / 2); env.gain.linearRampToValueAtTime(0, at + dur);
    src.connect(env); env.connect(g); src.start(at, pos, GRAIN); src.stop(at + dur + 0.01);
    pos += GRAIN / 2; if (pos + GRAIN > t1) pos = t0 + (pos + GRAIN - t1) % Math.max(0.01, t1 - t0 - GRAIN); // dá a volta
    return at + dur / 2;
  }
  return {
    gain: g.gain,
    setRate(r) { rate = Math.max(0.5, Math.min(2.2, r)); },
    /** só gera grãos enquanto a zona se ouve (poupa trabalho) */
    setOn(v) { on = v; },
    tick() {
      if (!on) { next = 0; return; }
      if (next < ctx.currentTime) next = ctx.currentTime + 0.02;
      while (next < ctx.currentTime + LOOK) next = grain(next);
    },
    stop() { on = false; g.disconnect(); },
  };
}

export function createEngineSound(bus, buffer, profile = BLOWER_PROFILE) {
  const { ctx, out } = bus; const P = profile; const T = TUNING;
  const master = ctx.createGain(); master.gain.value = 0; master.connect(out);
  const duck = ctx.createGain(); duck.connect(master); // ducking do nitro (controlado de fora)
  const lopeG = ctx.createGain(); lopeG.connect(duck); // lope do ralenti (motor frio a carburar)
  const lfo = ctx.createOscillator(); lfo.frequency.value = P.lope?.hz || 2; const lfoAmt = ctx.createGain(); lfoAmt.gain.value = 0;
  lfo.connect(lfoAmt); lfoAmt.connect(lopeG.gain); lfo.start();
  const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 1400; tone.Q.value = 0.5; tone.connect(lopeG);
  const layers = P.layers.map((z) => ({ f: z.f, g: grainLoop(ctx, buffer, z, tone) }));
  // Zona B: troço gravado, ou a camada mais aguda no máximo passada por um gate (corte de combustível a gateHz)
  const limZ = P.lim || P.layers[P.layers.length - 1];
  let limOut = tone; let gateOsc = null;
  if (!P.lim) {
    const gate = ctx.createGain(); gate.gain.value = 0.62; gate.connect(tone); limOut = gate;
    gateOsc = ctx.createOscillator(); gateOsc.type = 'square'; gateOsc.frequency.value = P.gateHz || 14;
    const ga = ctx.createGain(); ga.gain.value = 0.38; gateOsc.connect(ga); ga.connect(gate.gain); gateOsc.start();
  }
  const lim = grainLoop(ctx, buffer, limZ, limOut);
  master.gain.setValueAtTime(0, ctx.currentTime); master.gain.linearRampToValueAtTime(T.engineVolume, ctx.currentTime + T.engineFadeInSec); // entra baixo
  let mode = 'A'; let offA = -1; let offB = 0;
  const all = () => { layers.forEach((l) => l.g.tick()); lim.tick(); };
  layers.forEach((l) => l.g.setOn(true)); all(); let timer = setInterval(all, 25);

  return {
    duck: duck.gain,
    get mode() { return mode; },
    update({ rpm, idle, redline, gas = 0, limiter = false, shifting = false }, dt = 1 / 60) {
      const now = ctx.currentTime;
      const x = Math.max(0, Math.min(1.03, (rpm - idle) / (redline - idle))); // 0 = ralenti, 1 = corte
      const f = P.fIdle + (P.fMax - P.fIdle) * x; // frequência do motor nesta rotação
      const want = limiter ? 'B' : 'A';
      if (want !== mode) { // troca de zona: a nova começa já a soar, a antiga apaga-se com a rampa e depois cala-se
        mode = want;
        if (mode === 'B') { lim.setOn(true); offA = 0; offB = -1; } else { layers.forEach((l) => l.g.setOn(true)); offB = 0; offA = -1; }
      }
      const k = mode === 'B' ? XF_IN / 3 : XF_OUT / 3; // constante de tempo das rampas
      // Zona A: cada camada com o seu pitch; mistura de potência constante entre as duas vizinhas da frequência atual
      const loud = (T.engineIdleLevel + (1 - T.engineIdleLevel) * Math.min(1, x)) * (0.7 + 0.3 * gas) * (shifting ? 0.6 : 1);
      const aOn = mode === 'A' ? 1 : 0;
      layers.forEach((l, i) => {
        l.g.setRate(f / l.f);
        const lo = layers[i - 1]; const hi = layers[i + 1]; let w = 0;
        if (hi && f >= l.f && f <= hi.f) w = Math.cos(((f - l.f) / (hi.f - l.f)) * Math.PI / 2);
        else if (lo && f <= l.f && f >= lo.f) w = Math.sin(((f - lo.f) / (l.f - lo.f)) * Math.PI / 2);
        else if (!hi && f > l.f) w = 1; else if (!lo && f < l.f) w = 1;
        l.g.gain.setTargetAtTime(aOn * w * loud, now, k);
      });
      // lope: só perto do ralenti e sem acelerar
      const lope = (P.lope?.depth || 0) * Math.max(0, 1 - x / 0.18) * (1 - gas);
      lfoAmt.gain.setTargetAtTime(lope, now, 0.1); lopeG.gain.setTargetAtTime(1 - lope, now, 0.1);
      // Zona B: corte de giro (gravado a tom fixo, ou gerado no tom do máximo)
      lim.setRate(P.lim ? 1 : P.fMax / limZ.f); lim.gain.setTargetAtTime(mode === 'B' ? 1.05 : 0, now, k);
      // as zonas que ficam caladas param de gerar grãos depois da rampa; B nunca para enquanto o corte durar
      if (offB >= 0 && (offB += dt) > XF_OUT * 3) lim.setOn(false);
      if (offA >= 0 && (offA += dt) > XF_IN * 6) layers.forEach((l) => l.g.setOn(false));
      tone.frequency.setTargetAtTime(mode === 'B' ? 5000 : 1200 + 1800 * x + 1500 * gas, now, 0.05);
    },
    stop() {
      clearInterval(timer); timer = null;
      master.gain.cancelScheduledValues(ctx.currentTime); master.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
      setTimeout(() => { layers.forEach((l) => l.g.stop()); lim.stop(); try { lfo.stop(); gateOsc?.stop(); } catch { /* já parou */ } master.disconnect(); }, 400);
    },
  };
}
