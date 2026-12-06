// AtonicDrag — motor de áudio ALTERNATIVO (sem AudioWorklet): só é usado se o browser não deixar carregar o worklet
// do motor físico (engine/carAudioEngine.js). Usa as mesmas receitas (engine/carAudioProfiles.js), adaptadas aqui.
//
// Fonte: o ciclo do motor (2 voltas num 4 tempos, 1 volta do excêntrico no rotativo) é desenhado uma vez como forma de
// onda — um impulso por ignição, com o padrão de ignição de cada motor (V8 cruzado irregular, cambota plana, V10, V6,
// seis em linha, rotativo) — e transformado em PeriodicWave. Os osciladores tocam essa onda à frequência do ciclo, por
// isso o tom segue a rotação sem saltos e nunca há pontos de loop (sem cliques). Cada troço tem 2 osciladores
// (um desafinado, para espessura). Por cima: ruído da combustão modulado à frequência de ignição, saturação (waveShaper),
// ressonâncias do escape (peaking), lowpass/highpass, turbo e compressor.
//
// Estados (iguais aos de antes):
//   Zona A — corrida: dois troços em paralelo, Low/Mid e High; a rotação controla o tom dos dois e a mistura entre eles
//            (crossfade de potência igual). Acelerador: mais volume, lowpass mais aberto e mais saturação.
//   Mudanças — isShifting: o volume cai depressa e o filtro fecha um pouco (pé levantado); com turbo, flutter / blow-off.
//   Zona B — burnout / corte de giro: o tom fica no máximo e um LFO contínuo corta o som e faz cair o tom ao ritmo do
//            corte de cada carro (com estalos do escape). O LFO nunca para nem recomeça: o loop é perfeito.
//   B → A  — crossfade suave (XF_OUT) para a Zona A, que já está no tom e na mistura da rotação atual (os osciladores
//            são os mesmos, só muda o caminho).
// Todas as mudanças de ganho, filtro e frequência usam setTargetAtTime (sem cliques).
//
//   createFallbackEngine(bus, carId, { turbo }) -> { update(state, dt), stop() }
//   state = { rpm, idle, redline, throttle (0..1), isShifting, isBurnout, limiter, boost (-30..30, peça TURBO) }
import { TUNING } from './audioTuning';
import { CAR_AUDIO_PROFILES, UPGRADE_TURBO } from './carAudioProfiles';

const N = 4096; // amostras do ciclo desenhado
const H = 480; // harmónicos da PeriodicWave
const XF_IN = 0.03; // constante de tempo A → B (rápida)
const XF_OUT = 0.12; // B → A (suave, ~0,35 s)
const waves = new Map(); // `${carId}:${troço}` -> PeriodicWave (por contexto)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** um ciclo do motor: impulsos nas ignições, com a largura e a oscilação do troço; devolve { real, imag } */
export function cycleSpectrum(events, { width, ring }) {
  const s = new Float32Array(N); const iv = 1 / events.length; const tau = width * iv;
  for (const [ph, g] of events) {
    for (let i = 0; i < N; i++) {
      let x = i / N - ph; if (x < 0) x += 1; // dá a volta ao ciclo
      const u = x / tau; if (u > 12) continue;
      s[i] += g * u * Math.exp(1 - u) * (1 + ring * Math.sin((2 * Math.PI * u) / 0.85) * Math.exp(-u * 0.35));
    }
  }
  let m = 0; for (let i = 0; i < N; i++) m += s[i]; m /= N; for (let i = 0; i < N; i++) s[i] -= m;
  const real = new Float32Array(H + 1); const imag = new Float32Array(H + 1);
  for (let k = 1; k <= H; k++) {
    let re = 0; let im = 0; const w = (2 * Math.PI * k) / N;
    for (let i = 0; i < N; i++) { re += s[i] * Math.cos(w * i); im += s[i] * Math.sin(w * i); }
    real[k] = re / N; imag[k] = im / N;
  }
  return { real, imag };
}
function waveOf(ctx, id, which, p) {
  const key = `${id}:${which}`; const c = waves.get(key);
  if (c && c.ctx === ctx) return c.wave;
  const { real, imag } = cycleSpectrum(p.events, p[which]);
  const wave = ctx.createPeriodicWave(real, imag); waves.set(key, { ctx, wave });
  return wave;
}
function noiseBuffer(ctx) {
  const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = b.getChannelData(0); let s = 98765;
  for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = (s / 2147483647) * 2 - 1; }
  return b;
}
function shaperCurve(k = 2.4) {
  const n = 2048; const c = new Float32Array(n); const nk = Math.tanh(k);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(k * x) / nk; }
  return c;
}

/** receita do motor físico → parâmetros deste motor (PeriodicWave) */
function adapt(q) {
  const n = q.fires.length; const w = clamp(q.low.decDeg / (720 / n), 0.1, 0.6);
  return {
    rpm: { idle: q.idle, red: q.red }, cycle: 'four', events: q.fires.map(([a, g]) => [(((a % 720) + 720) % 720) / 720, g]),
    low: { width: w, ring: 0.2, detune: 6 }, high: { width: w * 0.4, ring: q.high.ring, detune: 9 }, xfade: q.xfade,
    res: q.formants.map(([hz, qq, g]) => [hz, qq, 6 * g]), lp: [q.lp[0] * 2.5, q.lp[1] * 0.65], hp: q.hp, drive: q.drive,
    noise: q.noiseMix * 0.6, noiseHz: 2000, lope: q.lope, lim: { hz: q.lim.hz, depth: 0.85, drop: q.lim.dip * 1700, crackle: q.lim.pops },
    turbo: q.turbo, blower: q.blower && { ratio: q.blower.f1 / (q.red / 60), vol: q.blower.vol }, gain: q.gain,
  };
}

export function createFallbackEngine(bus, carId, kit = {}) {
  const p = adapt(CAR_AUDIO_PROFILES[carId] || CAR_AUDIO_PROFILES.z);
  const { ctx, out } = bus; const t0 = ctx.currentTime; const nb = noiseBuffer(ctx);
  const turbo = p.turbo || (kit.turbo ? UPGRADE_TURBO : null); // { spool, whistle, flutter, bov }
  const perCycle = p.cycle === 'rotary' ? 60 : 120;
  const fireMul = p.events.length;
  const sources = [];
  const gain = (v) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const osc = (type, f) => { const o = ctx.createOscillator(); if (type) o.type = type; o.frequency.value = f; sources.push(o); return o; };
  const set = (param, v, tau = 0.03) => param.setTargetAtTime(v, ctx.currentTime, tau);
  const f0 = p.rpm.idle / perCycle;

  // saída: lope → mudança → master → (ducking do nitro) → canal dos carros
  const master = gain(0); master.connect(out);
  master.gain.setValueAtTime(0, t0); master.gain.linearRampToValueAtTime(0.0001, t0 + 0.01);
  const shiftG = gain(1); shiftG.connect(master);
  const lopeG = gain(1); lopeG.connect(shiftG);

  // dois troços (Low/Mid e High), cada um com 2 osciladores (o 2.º desafinado)
  const layer = (which) => {
    const g = gain(0); const wv = waveOf(ctx, carId, which, p);
    const a = osc(null, f0); a.setPeriodicWave(wv);
    const b = osc(null, f0); b.setPeriodicWave(wv); b.detune.value = p[which].detune;
    const gb = gain(0.55); a.connect(g); b.connect(gb); gb.connect(g);
    return { g, oscs: [a, b] };
  };
  const low = layer('low'); const high = layer('high');
  const sum = gain(1); low.g.connect(sum); high.g.connect(sum);
  // ruído da combustão modulado pela ignição
  const nSrc = ctx.createBufferSource(); nSrc.buffer = nb; nSrc.loop = true; sources.push(nSrc);
  const nBp = ctx.createBiquadFilter(); nBp.type = 'bandpass'; nBp.frequency.value = p.noiseHz; nBp.Q.value = 0.8;
  const nAm = gain(0.5); const nMod = osc('sine', f0 * fireMul); const nModG = gain(0.5); nMod.connect(nModG); nModG.connect(nAm.gain);
  const nLvl = gain(0); nSrc.connect(nBp); nBp.connect(nAm); nAm.connect(nLvl); nLvl.connect(sum);
  // carga: saturação → ressonâncias do escape → lowpass → highpass
  const pre = gain(0.4); sum.connect(pre);
  const shaper = ctx.createWaveShaper(); shaper.curve = shaperCurve(); shaper.oversample = '2x'; pre.connect(shaper);
  const make = gain(0.75); shaper.connect(make);
  let last = make;
  for (const [hz, q, db] of p.res) {
    const f = ctx.createBiquadFilter(); f.type = 'peaking'; f.frequency.value = hz; f.Q.value = q; f.gain.value = db;
    last.connect(f); last = f;
  }
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = p.lp[0]; lp.Q.value = 0.6; last.connect(lp);
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = p.hp; hp.Q.value = 0.7; lp.connect(hp);
  // Zona A (limpo) e Zona B (corte de giro): os mesmos osciladores, dois caminhos com crossfade
  const aG = gain(1); hp.connect(aG); aG.connect(lopeG);
  const chop = gain(1); const bG = gain(0); hp.connect(chop); chop.connect(bG); bG.connect(lopeG);
  // LFO do corte (contínuo: nunca recomeça) → suavizado → corte do volume, queda do tom e estalos
  const lfo = osc('square', p.lim.hz); const lfoLp = ctx.createBiquadFilter(); lfoLp.type = 'lowpass'; lfoLp.frequency.value = 90; lfo.connect(lfoLp);
  chop.gain.value = 1 - p.lim.depth / 2; const chopD = gain(-p.lim.depth / 2); lfoLp.connect(chopD); chopD.connect(chop.gain);
  const dropD = gain(0); lfoLp.connect(dropD); [...low.oscs, ...high.oscs].forEach((o) => dropD.connect(o.detune));
  const cSrc = ctx.createBufferSource(); cSrc.buffer = nb; cSrc.loop = true; sources.push(cSrc);
  const cBp = ctx.createBiquadFilter(); cBp.type = 'bandpass'; cBp.frequency.value = 1700; cBp.Q.value = 1.1;
  const cAm = gain(p.lim.crackle / 2); const cD = gain(p.lim.crackle / 2); lfoLp.connect(cD); cD.connect(cAm.gain);
  cSrc.connect(cBp); cBp.connect(cAm); cAm.connect(bG);
  // irregularidade ao ralenti
  const lopeLfo = osc('sine', p.lope.hz || 1); const lopeD = gain(0); lopeLfo.connect(lopeD); lopeD.connect(lopeG.gain);
  // compressor volumétrico: assobio mecânico (fundamental + 2.º harmónico)
  let whine = null;
  if (p.blower) {
    const w1 = osc('triangle', 1000); const w2 = osc('sine', 2000); const g2 = gain(0.3); const wg = gain(0);
    const wbp = ctx.createBiquadFilter(); wbp.type = 'lowpass'; wbp.frequency.value = 7000;
    w1.connect(wg); w2.connect(g2); g2.connect(wg); wg.connect(wbp); wbp.connect(shiftG);
    whine = { w1, w2, wg };
  }
  // turbo: assobio + sopro ao encher
  let tw = null;
  if (turbo) {
    const o = osc('sine', turbo.spool[0]); const og = gain(0);
    const hs = ctx.createBufferSource(); hs.buffer = nb; hs.loop = true; sources.push(hs);
    const hbp = ctx.createBiquadFilter(); hbp.type = 'bandpass'; hbp.frequency.value = 5000; hbp.Q.value = 1.4; const hg = gain(0);
    o.connect(og); og.connect(shiftG); hs.connect(hbp); hbp.connect(hg); hg.connect(shiftG);
    tw = { o, og, hg, hbp };
  }
  sources.forEach((s) => s.start(t0));

  // flutter ("stututu") e blow-off ("pssh") ao levantar o pé / trocar de mudança com pressão
  let lastBlow = -1;
  function blowOff(amount) {
    const now = ctx.currentTime + 0.01; if (now - lastBlow < 0.35) return; lastBlow = now;
    const vol = TUNING.turboChirpVolume * (0.5 + 0.5 * amount);
    const n = Math.round(3 + 4 * turbo.flutter * amount);
    if (turbo.flutter > 0.05) {
      for (let i = 0; i < n; i++) {
        const t = now + i * 0.052; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 5;
        bp.frequency.setValueAtTime(2900 - i * 210, t); bp.frequency.exponentialRampToValueAtTime(1600 - i * 110, t + 0.045);
        const g = ctx.createGain(); const a = vol * turbo.flutter * (1 - i / (n + 1));
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + 0.006); g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
        const s = ctx.createBufferSource(); s.buffer = nb; s.connect(bp); bp.connect(g); g.connect(master); s.start(t, (i * 0.17) % 1.5); s.stop(t + 0.06);
      }
    }
    if (turbo.bov > 0.05) {
      const d = 0.28 + 0.2 * turbo.bov; const h = ctx.createBiquadFilter(); h.type = 'highpass'; h.Q.value = 0.8;
      h.frequency.setValueAtTime(1800, now); h.frequency.exponentialRampToValueAtTime(4800, now + d);
      const g = ctx.createGain(); g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(vol * turbo.bov * 0.9, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, now + d);
      const s = ctx.createBufferSource(); s.buffer = nb; s.connect(h); h.connect(g); g.connect(master); s.start(now, 0.7); s.stop(now + d + 0.05);
    }
  }

  let thrS = 0; let bLvl = 0; let spool = 0; let fade = 0; let prevShift = false; let prevThr = 0; let stopped = false;
  return {
    profile: p,
    update(st, dt) {
      if (stopped) return;
      const idle = st.idle ?? 900; const red = st.redline ?? 9000;
      const thr = clamp(st.throttle ?? st.gas ?? 0, 0, 1);
      const frac = clamp(((st.rpm ?? idle) - idle) / (red - idle), 0, 1.03);
      const inB = !!st.limiter || (!!st.isBurnout && thr > 0.5 && frac > 0.97);
      const fr = inB ? 1 : frac; // na Zona B o tom fica no máximo (o corte faz-se com o LFO)
      thrS += (thr - thrS) * Math.min(1, dt * (thr > thrS ? 14 : 8));
      bLvl += ((inB ? 1 : 0) - bLvl) * Math.min(1, dt / (inB ? XF_IN : XF_OUT));
      fade = Math.min(1, fade + dt / 0.6);
      const carRpm = p.rpm.idle + fr * (p.rpm.red - p.rpm.idle); const hz = carRpm / perCycle;
      [...low.oscs, ...high.oscs].forEach((o) => set(o.frequency, hz, 0.025));
      set(nMod.frequency, hz * fireMul, 0.025);
      // Zona A: crossfade de potência igual Low/Mid ↔ High pela rotação
      const x = smooth(p.xfade[0], p.xfade[1], fr) * Math.PI / 2;
      set(low.g.gain, Math.cos(x)); set(high.g.gain, Math.sin(x));
      // acelerador: volume, filtro e saturação de carga
      const shifting = !!st.isShifting;
      const idleLvl = TUNING.engineIdleLevel;
      const loud = (idleLvl + (1 - idleLvl) * (0.35 + 0.65 * thrS) * (0.45 + 0.55 * fr)) * TUNING.engineVolume * p.gain * fade;
      set(master.gain, loud, 0.04);
      set(pre.gain, 0.3 * (0.8 + p.drive * (0.2 + 0.8 * thrS) * (0.6 + 0.4 * fr)), 0.04);
      set(nLvl.gain, p.noise * (0.35 + 0.65 * thrS) * (0.5 + 0.5 * fr), 0.04);
      const cut = (p.lp[0] + (p.lp[1] - p.lp[0]) * (0.2 + 0.8 * thrS) * (0.4 + 0.6 * fr)) * (shifting ? 0.55 : 1);
      set(lp.frequency, cut, shifting ? 0.02 : 0.05);
      // mudança: queda rápida do volume e recuperação
      set(shiftG.gain, shifting ? 0.42 : 1, shifting ? 0.012 : 0.06);
      // Zona B ↔ A
      const xb = bLvl * Math.PI / 2;
      set(aG.gain, Math.cos(xb), 0.015); set(bG.gain, Math.sin(xb), 0.015);
      set(dropD.gain, (-p.lim.drop / 2) * bLvl, 0.015);
      // ralenti irregular (só em baixo)
      set(lopeD.gain, p.lope.depth * Math.max(0, 1 - fr * 4) * (1 - 0.6 * thrS), 0.1);
      if (whine) { // assobio do compressor: linear com a rotação e o acelerador
        const wf = (carRpm / 60) * p.blower.ratio;
        set(whine.w1.frequency, wf, 0.03); set(whine.w2.frequency, wf * 2, 0.03);
        set(whine.wg.gain, p.blower.vol * (0.15 + 0.85 * fr) * (0.25 + 0.75 * thrS) * fade, 0.05);
      }
      if (tw) { // turbo: enche com carga e rotação; a peça TURBO (boost do jogo) também conta
        const want = shifting ? 0 : thr * smooth(0.25, 0.8, fr);
        spool += (want - spool) * Math.min(1, dt * (want > spool ? 1.6 : 6));
        const boost = Math.max(spool, kit.turbo && st.boost !== undefined ? clamp(st.boost / 30, 0, 1) : 0);
        set(tw.o.frequency, turbo.spool[0] + (turbo.spool[1] - turbo.spool[0]) * boost, 0.06);
        set(tw.og.gain, turbo.whistle * boost * boost * fade, 0.06);
        set(tw.hg.gain, turbo.whistle * 0.5 * boost * fade, 0.06);
        const lift = (!prevShift && shifting) || (prevThr > 0.5 && thr < 0.3);
        if (lift && boost > 0.3) blowOff(boost);
        spool = lift ? spool * 0.3 : spool;
      }
      prevShift = shifting; prevThr = thr;
    },
    stop() {
      if (stopped) return; stopped = true; const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t); master.gain.linearRampToValueAtTime(0, t + 0.08);
      setTimeout(() => { sources.forEach((s) => { try { s.stop(); } catch { /* já parou */ } }); try { master.disconnect(); } catch { /* já desligado */ } }, 200);
    },
  };
}
