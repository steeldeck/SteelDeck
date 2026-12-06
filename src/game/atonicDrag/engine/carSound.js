// AtonicDrag — sons dos carros, um a um. Motor: todos os 8 carros (NIGHT BLOWER, ROTOR 7, STORM R, VOLT S, STREET Z, STALLION GT, VERDE V10, ROSSO 8) (ficheiros originais sintetizados, scripts/engine-gen.py). TURBO e NITRO:
// em qualquer carro que tenha a peça equipada (gerados em código, engine/carFx.js). Tudo no canal dos carros
// (barra SOM DE CARRO e pausa). Afinação em engine/audioTuning.js.
//   startCarSound(id, { turbo, nitro })  ao entrar na corrida
//   updateCarSound(state, dt)            a cada frame: { rpm, idle, redline, gas, limiter, shifting, boost, nitro, speedFrac }
//   stopCarSound()                       ao sair
import { carsBus, loadBuffer } from './audio';
import { createEngineSound, BLOWER_PROFILE, ROTOR_PROFILE, STORM_PROFILE, VOLT_PROFILE, Z_PROFILE, VERDE_PROFILE, ROSSO_PROFILE, STALLION_PROFILE } from './engineSound';
import { createNitroFx, createTurboFx } from './carFx';
import blowerUrl from '../assets/engine_blower.mp3';
import rotorUrl from '../assets/engine_rotor.mp3';
import stormUrl from '../assets/engine_storm.mp3';
import voltUrl from '../assets/engine_volt.mp3';
import zUrl from '../assets/engine_z.mp3';
import verdeUrl from '../assets/engine_verde.mp3';
import rossoUrl from '../assets/engine_rosso.mp3';
import stallionUrl from '../assets/engine_stallion.mp3';

const CARS = { blower: { url: blowerUrl, profile: BLOWER_PROFILE }, rotor: { url: rotorUrl, profile: ROTOR_PROFILE }, storm: { url: stormUrl, profile: STORM_PROFILE }, volt: { url: voltUrl, profile: VOLT_PROFILE },
  z: { url: zUrl, profile: Z_PROFILE }, verde: { url: verdeUrl, profile: VERDE_PROFILE }, rosso: { url: rossoUrl, profile: ROSSO_PROFILE }, stallion: { url: stallionUrl, profile: STALLION_PROFILE } };
const buffers = {}; // id -> Promise<AudioBuffer>
let eng = null; let want = null; let turbo = null; let nitro = null; let duck = null;
let prev = { shifting: false, gas: 0, boost: -30 };

export function startCarSound(id, kit = {}) {
  stopCarSound(); want = id; const bus = carsBus(); if (!bus) return;
  // ducking do motor: um ganho partilhado (o motor liga-se a ele quando o ficheiro carregar)
  duck = bus.ctx.createGain(); duck.connect(bus.out);
  const eb = { ctx: bus.ctx, out: duck };
  if (kit.turbo) turbo = createTurboFx(bus);
  if (kit.nitro) nitro = createNitroFx(bus, duck.gain);
  const def = CARS[id]; if (!def) return;
  buffers[id] = buffers[id] || loadBuffer(def.url).catch(() => { delete buffers[id]; return null; });
  buffers[id].then((buf) => { if (buf && want === id && !eng) eng = createEngineSound(eb, buf, def.profile); });
}

export function updateCarSound(st, dt) {
  if (eng) eng.update(st, dt);
  if (turbo) {
    turbo.update(st.boost);
    // o grilo: ao levantar o pé ou ao entrar numa passagem de caixa, se havia pressão no turbo
    const lift = (prev.gas > 0.5 && st.gas < 0.5) || (!prev.shifting && st.shifting);
    if (lift && prev.boost > 4) turbo.chirp(Math.min(1, prev.boost / 30));
  }
  if (nitro) { if (st.nitro && !nitro.on) nitro.start(); else if (!st.nitro && nitro.on) nitro.stop(); nitro.update(st.speedFrac || 0); }
  prev = { shifting: !!st.shifting, gas: st.gas, boost: st.boost ?? -30 };
}

export function stopCarSound() {
  want = null;
  if (eng) { eng.stop(); eng = null; }
  if (nitro) { nitro.destroy(); nitro = null; }
  if (turbo) { turbo.destroy(); turbo = null; }
  if (duck) { const d = duck; duck = null; setTimeout(() => d.disconnect(), 500); }
  prev = { shifting: false, gas: 0, boost: -30 };
}
