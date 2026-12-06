// AtonicDrag — efeito NITRO (N2O) gerado em código (Web Audio, sem ficheiros).
// Só tocam nos carros com a peça equipada. Todos vão para o canal dos carros (barra SOM DE CARRO).
//
// NITRO — canal próprio: fontes → HPF (TUNING.nitroHighPassFreq, ~700 Hz) → volume → canal dos carros.
//   O motor fica com os graves e médios-graves (80–600 Hz); o nitro vive nos médios-altos e agudos.
//   3 fases:  ignição (0–200 ms: estalo seco de válvula + rajada de pressão)
//             sustentação (loop: sopro de alta pressão + assobio que sobe com a velocidade)
//             fim (blow-off "tsssh" curto ao acabar ou ao soltar)
//   Ducking: ao disparar, o motor leva um corte rápido (engineDuckPunchDb durante engineDuckPunchSec) e depois fica
//   só engineDuckAmount dB abaixo enquanto o nitro sopra; ao acabar volta ao normal. Ouve-se sempre o corte de giro.
//
// (O TURBO é feito pelo motor de áudio: engine/carAudioEngine.js.)
import { TUNING } from './audioTuning';

const dbToGain = (db) => 10 ** (db / 20);
function noiseBuf(ctx) {
  const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = b.getChannelData(0); let s = 12345;
  for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = (s / 2147483647) * 2 - 1; }
  return b;
}
function noise(ctx, buf, out, { loop = false } = {}) { const n = ctx.createBufferSource(); n.buffer = buf; n.loop = loop; n.connect(out); return n; }

export function createNitroFx(bus, duck) {
  const { ctx, out } = bus; const T = TUNING; const nb = noiseBuf(ctx);
  const hpf = ctx.createBiquadFilter(); hpf.type = 'highpass'; hpf.frequency.value = T.nitroHighPassFreq; hpf.Q.value = 0.7;
  const vol = ctx.createGain(); vol.gain.value = T.nitroVolume; hpf.connect(vol); vol.connect(out);
  let sus = null; // nós da sustentação enquanto o nitro sopra

  function ignition(t) {
    // estalo da válvula: ruído muito curto em banda média-alta
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2200; bp.Q.value = 1.2;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1.4, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    const n = noise(ctx, nb, bp); bp.connect(g); g.connect(hpf); n.start(t, 0.3); n.stop(t + 0.12);
    // rajada de pressão (abre de grave para agudo em 200 ms)
    const sw = ctx.createBiquadFilter(); sw.type = 'bandpass'; sw.Q.value = 0.9;
    sw.frequency.setValueAtTime(900, t); sw.frequency.exponentialRampToValueAtTime(5200, t + 0.2);
    const g2 = ctx.createGain(); g2.gain.setValueAtTime(0, t); g2.gain.linearRampToValueAtTime(0.9, t + 0.02); g2.gain.linearRampToValueAtTime(0.55, t + 0.2);
    const n2 = noise(ctx, nb, sw); sw.connect(g2); g2.connect(hpf); n2.start(t, 0.9); n2.stop(t + 0.25);
  }
  function sustain(t) {
    const air = ctx.createBiquadFilter(); air.type = 'bandpass'; air.frequency.value = 4200; air.Q.value = 0.6;
    const ga = ctx.createGain(); ga.gain.setValueAtTime(0, t); ga.gain.linearRampToValueAtTime(0.5, t + 0.18);
    const n = noise(ctx, nb, air, { loop: true }); air.connect(ga); ga.connect(hpf); n.start(t);
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = T.nitroWhistleHz;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 7; const lg = ctx.createGain(); lg.gain.value = 18; lfo.connect(lg); lg.connect(o.frequency);
    const gw = ctx.createGain(); gw.gain.setValueAtTime(0, t); gw.gain.linearRampToValueAtTime(0.08, t + 0.25);
    o.connect(gw); gw.connect(hpf); o.start(t); lfo.start(t);
    return { n, o, lfo, ga, gw, air };
  }
  function blowoff(t) {
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.setValueAtTime(2600, t); hp.frequency.linearRampToValueAtTime(4200, t + T.nitroBlowoffSec);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.75, t); g.gain.exponentialRampToValueAtTime(0.001, t + T.nitroBlowoffSec);
    const n = noise(ctx, nb, hp); hp.connect(g); g.connect(hpf); n.start(t, 1.3); n.stop(t + T.nitroBlowoffSec + 0.05);
  }
  const duckTo = (db, t, k) => { if (duck) duck.setTargetAtTime(dbToGain(-db), t, k); };

  return {
    get on() { return !!sus; },
    start() {
      if (sus) return; const t = ctx.currentTime + 0.005;
      ignition(t); sus = sustain(t + 0.12);
      if (duck) { duck.cancelScheduledValues(t); duck.setValueAtTime(duck.value, t); duck.linearRampToValueAtTime(dbToGain(-T.engineDuckPunchDb), t + 0.01); }
      duckTo(T.engineDuckAmount, t + T.engineDuckPunchSec, 0.05); // recupera para o ducking leve
    },
    /** speedFrac 0..1: o assobio e o sopro sobem um pouco com a velocidade */
    update(speedFrac) {
      if (!sus) return; const k = Math.max(0, Math.min(1, speedFrac)); const t = ctx.currentTime;
      sus.o.frequency.setTargetAtTime(T.nitroWhistleHz * (1 + 0.25 * k), t, 0.1);
      sus.air.frequency.setTargetAtTime(4200 * (1 + 0.2 * k), t, 0.1);
    },
    stop() {
      if (!sus) return; const t = ctx.currentTime; const s = sus; sus = null;
      s.ga.gain.setTargetAtTime(0, t, 0.03); s.gw.gain.setTargetAtTime(0, t, 0.03);
      setTimeout(() => { try { s.n.stop(); s.o.stop(); s.lfo.stop(); } catch { /* já parou */ } }, 300);
      blowoff(t); duckTo(0, t, 0.12);
    },
    destroy() { if (sus) { try { sus.n.stop(); sus.o.stop(); sus.lfo.stop(); } catch { /* já parou */ } sus = null; } vol.disconnect(); duckTo(0, ctx.currentTime, 0.05); },
  };
}
