// AtomicDrag — CarAudioEngine: som do motor por síntese física de ordem de ignição, sem ficheiros.
// Receitas dos 8 carros: engine/carAudioProfiles.js. Gerador (cambota, ignições, pulsos, pente do escape, corte de giro):
// AudioWorkletProcessor em engine/engineWorklet.js, carregado por Blob URL (ou data: URL). Se o browser não o deixar carregar, usa o
// motor alternativo (engine/carAudioFallback.js) com as mesmas receitas.
//
// Cadeia depois do worklet:
//   saída 0 Troço Low/Mid ─┐ crossfade de potência igual pela rotação
//   saída 1 Troço High ────┴→ 3 formantes fixos em paralelo (+ sinal direto) → lowpass do acelerador (700 Hz → 16 kHz)
//   → saturação assimétrica (tipo válvula; mais forte com o acelerador) → highpass → mudança (ducking) → volume
//   → compressor/limiter → (ducking do nitro) → canal dos carros
//   + turbo (assobio e sopro, flutter / blow-off), compressor volumétrico (assobio linear 600 → 4800 Hz), guincho dos pneus
//
// Estados:
//   Zona A    rotação → tom (a cambota do worklet) e mistura Low/Mid ↔ High; acelerador → filtro, saturação e volume
//   Mudança   (subida de isShifting) volume −40 % durante ~160 ms e filtro fecha; turbo: flutter / blow-off;
//             escape aberto: 1–2 estalos
//   Zona B    isBurnout: a rotação dispara para o corte e o worklet corta a ignição à cadência do carro, em loop contínuo
//             na fase da cambota (nunca recomeça); guincho dos pneus por cima
//   B → A     o corte desliga e tudo volta em ~100 ms (setTargetAtTime); a cambota nunca para, por isso a Zona A entra
//             já no tom e na mistura da rotação atual
//
//   createCarAudioEngine(bus, carId, { turbo }) -> { update(state, dt), stop(), kind }
//   state = { rpm, idle, redline, throttle (0..1), isShifting, isBurnout, limiter, boost (-30..30, peça TURBO) }
import { TUNING } from './audioTuning';
import { CAR_AUDIO_PROFILES, UPGRADE_TURBO } from './carAudioProfiles';
import { ENGINE_WORKLET } from './engineWorklet';
import { createFallbackEngine } from './carAudioFallback';

const loaded = new WeakMap(); // AudioContext -> Promise (o módulo carrega uma vez por contexto)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function loadEngineWorklet(ctx) {
  if (!ctx.audioWorklet || typeof AudioWorkletNode === 'undefined') return Promise.reject(new Error('sem AudioWorklet'));
  if (!loaded.has(ctx)) {
    // Blob URL primeiro; numa página de origem nula (ex.: file://) o Blob falha e vai por data: URL
    const url = URL.createObjectURL(new Blob([ENGINE_WORKLET], { type: 'application/javascript' }));
    const p = ctx.audioWorklet.addModule(url)
      .catch(() => ctx.audioWorklet.addModule(`data:text/javascript;charset=utf-8,${encodeURIComponent(ENGINE_WORKLET)}`))
      .finally(() => URL.revokeObjectURL(url));
    loaded.set(ctx, p);
  }
  return loaded.get(ctx);
}

function noiseBuffer(ctx) {
  const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = b.getChannelData(0); let s = 424242;
  for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = (s / 2147483647) * 2 - 1; }
  return b;
}
/** saturação assimétrica (tipo válvula): os positivos saturam antes dos negativos */
function tubeCurve() {
  const n = 2048; const c = new Float32Array(n); const k = 2.2; const b = 0.18; const off = Math.tanh(k * b);
  const norm = Math.max(Math.abs(Math.tanh(k * (1 + b)) - off), Math.abs(Math.tanh(k * (-1 + b)) - off));
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = (Math.tanh(k * (x + b)) - off) / norm; }
  return c;
}

function buildPhysical(bus, carId, kit) {
  const p = CAR_AUDIO_PROFILES[carId] || CAR_AUDIO_PROFILES.z;
  const { ctx, out } = bus; const t0 = ctx.currentTime; const nb = noiseBuffer(ctx);
  const turbo = p.turbo || (kit.turbo ? UPGRADE_TURBO : null);
  const sources = [];
  const gain = (v) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const biquad = (type, f, q = 0.7) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
  const osc = (type, f) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; sources.push(o); return o; };
  const noise = () => { const s = ctx.createBufferSource(); s.buffer = nb; s.loop = true; sources.push(s); return s; };
  const set = (param, v, tau = 0.03) => param.setTargetAtTime(v, ctx.currentTime, tau);

  const eng = new AudioWorkletNode(ctx, 'ad-engine', {
    numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2],
    processorOptions: { idle: p.idle, red: p.red, fires: p.fires, low: p.low, high: p.high, jitter: p.jitter, noiseMix: p.noiseMix, lope: p.lope, comb: p.comb, lim: p.lim },
  });
  const P = (name) => eng.parameters.get(name);
  P('rpm').value = p.idle;
  // saída: compressor → canal; volume com entrada suave
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.knee.value = 8; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.18;
  comp.connect(out);
  const master = gain(0); master.connect(comp);
  const shiftG = gain(1); shiftG.connect(master);
  // dois troços → crossfade
  const split = ctx.createChannelSplitter(2); eng.connect(split);
  const lowG = gain(1); const highG = gain(0); split.connect(lowG, 0); split.connect(highG, 1);
  const sum = gain(1); lowG.connect(sum); highG.connect(sum);
  // 3 formantes fixos em paralelo + sinal direto
  const fsum = gain(1); const dry = gain(0.5); sum.connect(dry); dry.connect(fsum);
  for (const [hz, q, g] of p.formants) { const bp = biquad('bandpass', hz, q); const bg = gain(g * 1.6); sum.connect(bp); bp.connect(bg); bg.connect(fsum); }
  // acelerador: lowpass → saturação → highpass
  const lp = biquad('lowpass', p.lp[0], 0.7); fsum.connect(lp);
  const pre = gain(0.6); lp.connect(pre);
  const shaper = ctx.createWaveShaper(); shaper.curve = tubeCurve(); shaper.oversample = '2x'; pre.connect(shaper);
  const post = gain(0.8); shaper.connect(post);
  const hp = biquad('highpass', p.hp, 0.7); post.connect(hp); hp.connect(shiftG);
  // turbo: assobio + sopro
  let tw = null;
  if (turbo) {
    const o = osc('sine', turbo.spool[0]); const og = gain(0); o.connect(og); og.connect(shiftG);
    const hs = noise(); const hbp = biquad('bandpass', turbo.spool[0], 3); const hg = gain(0); hs.connect(hbp); hbp.connect(hg); hg.connect(shiftG);
    tw = { o, og, hbp, hg };
  }
  // compressor volumétrico: triângulo + seno com leve FM → bandpass estreito que acompanha a frequência
  let wh = null;
  if (p.blower) {
    const w1 = osc('triangle', p.blower.f0); const w2 = osc('sine', p.blower.f0);
    const fm = osc('sine', 37); const fmG = gain(p.blower.f0 * 0.004); fm.connect(fmG); fmG.connect(w1.frequency); fmG.connect(w2.frequency);
    const mix = gain(1); const g2 = gain(0.5); w1.connect(mix); w2.connect(g2); g2.connect(mix);
    const bp = biquad('bandpass', p.blower.f0, 6); const wg = gain(0); mix.connect(bp); bp.connect(wg); wg.connect(shiftG);
    wh = { w1, w2, fmG, bp, wg };
  }
  // guincho dos pneus (burnout): 2 triângulos desafinados + ruído em banda estreita
  const scG = gain(0); scG.connect(master);
  const s1 = osc('triangle', 1960); const s2 = osc('triangle', 2085); const sw = osc('sine', 5.3); const swG = gain(35);
  sw.connect(swG); swG.connect(s1.detune); swG.connect(s2.detune);
  const sMix = gain(0.4); s1.connect(sMix); s2.connect(sMix); sMix.connect(scG);
  const sn = noise(); const sbp = biquad('bandpass', 2150, 14); const snG = gain(1.2); sn.connect(sbp); sbp.connect(snG); snG.connect(scG);
  sources.forEach((s) => s.start(t0));

  // flutter ("stututu": ruído em banda modulado por um LFO de 14–22 Hz) e blow-off ("psshh")
  let lastBlow = -1;
  function blowOff(amount) {
    const now = ctx.currentTime + 0.01; if (now - lastBlow < 0.35) return; lastBlow = now;
    const vol = TUNING.turboChirpVolume * (0.5 + 0.5 * amount); const end = [];
    if (turbo.flutter > 0.05) {
      const s = ctx.createBufferSource(); s.buffer = nb; const bp = biquad('bandpass', 2300, 4);
      bp.frequency.setValueAtTime(2700, now); bp.frequency.exponentialRampToValueAtTime(1500, now + 0.4);
      const g = gain(0); const am = gain(0.5); const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 14 + 8 * amount;
      const lg = gain(0.5); lfo.connect(lg); lg.connect(am.gain);
      g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(vol * turbo.flutter, now + 0.01); g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      s.connect(bp); bp.connect(am); am.connect(g); g.connect(master);
      s.start(now, 0.4); lfo.start(now); end.push(s, lfo);
    }
    if (turbo.bov > 0.05) {
      const d = 0.25 + 0.2 * turbo.bov; const s = ctx.createBufferSource(); s.buffer = nb; const h = biquad('highpass', 1600, 0.8);
      h.frequency.setValueAtTime(1600, now); h.frequency.exponentialRampToValueAtTime(5000, now + d);
      const g = gain(0); g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(vol * turbo.bov * 0.9, now + 0.012); g.gain.exponentialRampToValueAtTime(0.001, now + d);
      s.connect(h); h.connect(g); g.connect(master); s.start(now, 0.9); end.push(s);
    }
    end.forEach((n) => n.stop(now + 0.6));
  }

  let thrS = 0; let spool = 0; let fade = 0; let bLvl = 0; let prevShift = false; let prevThr = 0; let stopped = false;
  return {
    kind: 'physical', profile: p,
    update(st, dt) {
      if (stopped) return;
      const idle = st.idle ?? 900; const red = st.redline ?? 9000; const t = ctx.currentTime;
      const thr = clamp(st.throttle ?? st.gas ?? 0, 0, 1);
      const frac = clamp(((st.rpm ?? idle) - idle) / (red - idle), 0, 1.03);
      const burn = !!st.isBurnout && thr > 0.5;
      const lim = !!st.limiter || (burn && frac > 0.9);
      thrS += (thr - thrS) * Math.min(1, dt * (thr > thrS ? 14 : 8));
      fade = Math.min(1, fade + dt / 0.5);
      bLvl += ((burn ? 1 : 0) - bLvl) * Math.min(1, dt / 0.1);
      // cambota: rotação real do motor (no burnout dispara para o corte)
      const fr = lim || burn ? 1 : frac;
      set(P('rpm'), burn ? p.red : p.idle + clamp(frac, 0, 1.03) * (p.red - p.idle), 0.02);
      P('throttle').setTargetAtTime(thr, t, 0.02);
      P('limiter').setValueAtTime(lim ? 1 : 0, t);
      P('fast').setValueAtTime(burn ? 1 : 0, t);
      // Zona A: crossfade de potência igual pela rotação
      const x = smooth(p.xfade[0], p.xfade[1], fr) * Math.PI / 2;
      set(lowG.gain, Math.cos(x)); set(highG.gain, Math.sin(x));
      // acelerador: lowpass (700 Hz em desaceleração → 16 kHz a fundo), saturação e volume
      const e = 0.32 + 0.68 * thrS * (0.6 + 0.4 * fr);
      const shifting = !!st.isShifting;
      set(lp.frequency, p.lp[0] * (p.lp[1] / p.lp[0]) ** e * (shifting ? 0.5 : 1), shifting ? 0.015 : 0.05);
      set(pre.gain, 0.45 + p.drive * 0.4 * (0.25 + 0.75 * thrS), 0.04);
      const idleLvl = TUNING.engineIdleLevel;
      set(master.gain, TUNING.engineVolume * p.gain * fade * (idleLvl + (1 - idleLvl) * (0.35 + 0.65 * thrS) * (0.5 + 0.5 * fr)), 0.04);
      // mudança: ducking −40 % durante ~160 ms (envelope), estalos e turbo
      if (shifting && !prevShift) {
        shiftG.gain.cancelScheduledValues(t); shiftG.gain.setTargetAtTime(0.6, t, 0.015); shiftG.gain.setTargetAtTime(1, t + 0.16, 0.05);
        if (p.shiftPops && prevThr > 0.5) eng.port.postMessage({ pop: p.shiftPops, amp: 0.7 });
      }
      // guincho dos pneus no burnout (B → A: desce em ~100 ms)
      set(scG.gain, 0.03 * bLvl * fade, 0.05);
      if (wh) { // assobio do compressor: linear com a rotação, volume instantâneo com o acelerador
        const wf = p.blower.f0 + (p.blower.f1 - p.blower.f0) * clamp(fr, 0, 1.03);
        set(wh.w1.frequency, wf, 0.02); set(wh.w2.frequency, wf * 2, 0.02); set(wh.bp.frequency, wf, 0.02); set(wh.fmG.gain, wf * 0.004, 0.02);
        set(wh.wg.gain, p.blower.vol * (0.12 + 0.88 * thr) * (0.3 + 0.7 * fr) * fade, 0.01);
      }
      if (tw) { // turbo: enche com carga e rotação (a peça TURBO também conta)
        const want = shifting ? 0 : thr * smooth(0.25, 0.8, fr);
        spool += (want - spool) * Math.min(1, dt * (want > spool ? 1.6 : 6));
        const boost = Math.max(spool, kit.turbo && st.boost !== undefined ? clamp(st.boost / 30, 0, 1) : 0);
        const f = turbo.spool[0] + (turbo.spool[1] - turbo.spool[0]) * boost;
        set(tw.o.frequency, f, 0.06); set(tw.hbp.frequency, f, 0.06);
        set(tw.og.gain, turbo.whistle * boost * boost * fade, 0.06); set(tw.hg.gain, turbo.hiss * 4 * boost * fade, 0.06);
        const lift = (!prevShift && shifting) || (prevThr > 0.5 && thr < 0.3);
        if (lift && boost > 0.3) { blowOff(boost); spool *= 0.3; }
      }
      prevShift = shifting; prevThr = thr;
    },
    stop() {
      if (stopped) return; stopped = true; const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t); master.gain.linearRampToValueAtTime(0, t + 0.08);
      setTimeout(() => {
        sources.forEach((s) => { try { s.stop(); } catch { /* já parou */ } });
        eng.port.postMessage({ stop: 1 });
        try { eng.disconnect(); comp.disconnect(); } catch { /* já desligado */ }
      }, 200);
    },
  };
}

export function createCarAudioEngine(bus, carId, kit = {}) {
  let impl = null; let stopped = false;
  loadEngineWorklet(bus.ctx)
    .then(() => { if (!stopped) impl = buildPhysical(bus, carId, kit); })
    .catch((err) => { if (!stopped) { impl = createFallbackEngine(bus, carId, kit); console.warn('AtomicDrag: motor alternativo', err?.message || err); } });
  return {
    get kind() { return impl ? impl.kind || 'fallback' : 'loading'; },
    update(st, dt) { if (impl) impl.update(st, dt); },
    stop() { stopped = true; if (impl) impl.stop(); },
  };
}
