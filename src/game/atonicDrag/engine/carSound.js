// AtonicDrag — sons dos carros. MOTOR: síntese física por ordem de ignição (engine/carAudioEngine.js, receitas dos 8 carros
// em engine/carAudioProfiles.js) — sem ficheiros. NITRO: em qualquer carro com a peça (gerado em código, engine/carFx.js).
// O turbo (de série ou peça TURBO) é feito pelo motor. Tudo no canal dos carros (barra SOM DE CARRO e pausa).
//   startCarSound(id, { turbo, nitro })  ao entrar na corrida / no TEST
//   updateCarSound(state, dt)            a cada frame: { rpm, idle, redline, gas, limiter, shifting, burnout, boost, nitro, speedFrac }
//   stopCarSound()                       ao sair
import { carsBus } from './audio';
import { createCarAudioEngine } from './carAudioEngine';
import { createNitroFx } from './carFx';

let eng = null; let nitro = null; let duck = null;

export function startCarSound(id, kit = {}) {
  stopCarSound(); const bus = carsBus(); if (!bus) return;
  duck = bus.ctx.createGain(); duck.connect(bus.out); // ducking do motor pelo nitro
  eng = createCarAudioEngine({ ctx: bus.ctx, out: duck }, id, { turbo: !!kit.turbo });
  if (kit.nitro) nitro = createNitroFx(bus, duck.gain);
}

export function updateCarSound(st, dt) {
  if (eng) {
    eng.update({ rpm: st.rpm, idle: st.idle, redline: st.redline, throttle: st.gas, isShifting: !!st.shifting,
      isBurnout: !!st.burnout, limiter: !!st.limiter, boost: st.boost }, dt);
  }
  if (nitro) { if (st.nitro && !nitro.on) nitro.start(); else if (!st.nitro && nitro.on) nitro.stop(); nitro.update(st.speedFrac || 0); }
}

/** só para testes / painel de afinação: o motor em uso */
export const carEngine = () => eng;

export function stopCarSound() {
  if (eng) { eng.stop(); eng = null; }
  if (nitro) { nitro.destroy(); nitro = null; }
  if (duck) { const d = duck; duck = null; setTimeout(() => d.disconnect(), 500); }
}
