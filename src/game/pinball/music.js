// Banda sonora original do FlipperScrap, gerada em tempo real (Web Audio), sem ficheiros nem músicas de terceiros.
// Ambiente "era atómica" dos anos 40/50: swing com contrabaixo, piano, vibrafone e escovas, e um disco de vinil a estalar.
// De noite muda para um tema lento e misterioso com theremin. Composição feita para a app.

const N = (n) => 440 * 2 ** ((n - 69) / 12); // nota MIDI -> Hz
// acordes por compasso (notas MIDI) — dia em Fá maior, noite em Ré menor
const DAY = {
  bpm: 112, swing: 0.62,
  chords: [[53, 57, 60, 64], [50, 54, 57, 60], [55, 58, 62, 65], [48, 52, 55, 58], [57, 60, 64, 67], [50, 54, 57, 60], [55, 58, 62, 65], [53, 57, 62, 65]],
  bass: [[41, 45, 48, 50], [38, 42, 45, 47], [43, 46, 50, 48], [36, 40, 43, 46], [45, 48, 52, 50], [38, 42, 45, 43], [43, 46, 48, 43], [41, 45, 48, 41]],
  // melodia (colcheias: nota MIDI ou 0 = pausa), 8 compassos x 8
  lead: [
    72, 0, 74, 76, 0, 72, 69, 0, 74, 0, 72, 70, 69, 0, 66, 0, 67, 0, 70, 74, 0, 77, 76, 74, 72, 0, 0, 70, 69, 67, 0, 0,
    69, 0, 72, 76, 0, 79, 77, 76, 74, 0, 72, 0, 70, 0, 69, 0, 70, 74, 77, 0, 76, 74, 72, 70, 69, 0, 0, 0, 0, 72, 69, 65,
  ],
};
const NIGHT = {
  bpm: 76, swing: 0.58,
  chords: [[50, 53, 57, 60], [48, 53, 57, 60], [46, 50, 53, 56], [45, 49, 52, 55], [50, 53, 57, 60], [43, 46, 50, 53], [45, 49, 52, 55], [50, 53, 57, 62]],
  bass: [[38, 0, 45, 0], [36, 0, 45, 0], [34, 0, 41, 0], [33, 0, 40, 0], [38, 0, 45, 0], [31, 0, 38, 0], [33, 0, 40, 44], [38, 0, 0, 0]],
  // theremin: notas longas (semínimas), 0 = continua/pausa
  lead: [74, 0, 77, 76, 74, 0, 0, 0, 72, 0, 70, 69, 70, 0, 0, 0, 69, 0, 73, 0, 76, 0, 74, 73, 74, 0, 0, 0, 0, 0, 0, 0],
};

export function createMusic(getCtx) {
  let ctx = null; let bus = null; let timer = 0; let step = 0; let nextT = 0; let song = DAY; let playing = false; let vinyl = null; let level = 0.16;
  function ensure() {
    ctx = getCtx(); if (!ctx) return false;
    if (!bus) {
      bus = ctx.createGain(); bus.gain.value = level;
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200; // som de rádio/gira-discos antigo
      bus.connect(lp).connect(comp).connect(ctx.destination);
    }
    return true;
  }
  const env = (node, t, a, d, peak) => { node.gain.setValueAtTime(0.0001, t); node.gain.exponentialRampToValueAtTime(peak, t + a); node.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
  function voice(type, f, t, dur, peak, { vib = 0, filter = 0, glide = 0 } = {}) {
    const o = ctx.createOscillator(); const g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(glide || f, t);
    if (glide) o.frequency.exponentialRampToValueAtTime(f, t + 0.12);
    let out = o;
    if (vib) { const l = ctx.createOscillator(); const lg = ctx.createGain(); l.frequency.value = 5.2; lg.gain.value = f * vib; l.connect(lg).connect(o.frequency); l.start(t); l.stop(t + dur + 0.1); }
    if (filter) { const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = filter; o.connect(fl); out = fl; }
    out.connect(g).connect(bus); env(g, t, 0.01, dur, peak); o.start(t); o.stop(t + dur + 0.05);
  }
  function brush(t, peak) {
    const b = ctx.createBuffer(1, ctx.sampleRate * 0.12, ctx.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const s = ctx.createBufferSource(); s.buffer = b; const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 5000;
    const g = ctx.createGain(); g.gain.value = peak; s.connect(f).connect(g).connect(bus); s.start(t);
  }
  function startVinyl() { // estalidos de disco de vinil, em ciclo
    const len = ctx.sampleRate * 2; const b = ctx.createBuffer(1, len, ctx.sampleRate); const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() < 0.0009 ? (Math.random() * 2 - 1) * 0.9 : 0) + (Math.random() * 2 - 1) * 0.012;
    vinyl = ctx.createBufferSource(); vinyl.buffer = b; vinyl.loop = true; const g = ctx.createGain(); g.gain.value = 0.5; vinyl.connect(g).connect(bus); vinyl.start();
  }
  // escreve um passo (colcheia) da canção no tempo t
  function schedule(t) {
    const s = song; const bar = Math.floor(step / 8) % 8; const e = step % 8; const beat = Math.floor(e / 2);
    const ch = s.chords[bar];
    if (s === DAY) {
      if (e % 2 === 0) { const bn = s.bass[bar][beat]; if (bn) voice('triangle', N(bn), t, 0.32, 0.5, { filter: 900 }); }
      if (e === 2 || e === 6) ch.forEach((n) => voice('square', N(n), t, 0.16, 0.035, { filter: 1800 })); // piano a "comping" nos tempos 2 e 4
      if (e % 2 === 1 || e === 0) brush(t, e % 2 ? 0.06 : 0.1);
      const ln = s.lead[(step % 64)]; if (ln) voice('sine', N(ln), t, 0.42, 0.16, { vib: 0.004 }); // vibrafone
      if (ln) voice('sine', N(ln + 12), t, 0.25, 0.04);
    } else {
      if (e % 2 === 0) { const bn = s.bass[bar][beat]; if (bn) voice('triangle', N(bn), t, 0.7, 0.45, { filter: 600 }); }
      if (e === 0) ch.forEach((n) => voice('triangle', N(n), t, 1.6, 0.035, { filter: 1200 })); // órgão suave
      if (e % 4 === 2) brush(t, 0.04);
      if (e % 2 === 0) { const ln = s.lead[(Math.floor(step / 2)) % 32]; if (ln) voice('sine', N(ln), t, 1.1, 0.14, { vib: 0.012, glide: N(ln) * 0.94 }); } // theremin
    }
  }
  function tick() {
    if (!playing || !ctx) return;
    const spb = 60 / song.bpm;
    while (nextT < ctx.currentTime + 0.25) {
      schedule(nextT);
      const sw = (step % 2 === 0 ? song.swing : 1 - song.swing) * spb; // colcheias com swing
      nextT += sw; step++;
    }
  }
  return {
    start() {
      if (playing || !ensure() || ctx.state !== 'running') return;
      playing = true; step = 0; nextT = ctx.currentTime + 0.1; bus.gain.cancelScheduledValues(ctx.currentTime); bus.gain.setTargetAtTime(level, ctx.currentTime, 0.4);
      if (!vinyl) startVinyl();
      timer = setInterval(tick, 60); tick();
    },
    stop() {
      playing = false; clearInterval(timer);
      if (bus && ctx) bus.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.15);
      setTimeout(() => { try { vinyl?.stop(); } catch { /* já parado */ } vinyl = null; }, 400);
    },
    setNight(on) { const want = on ? NIGHT : DAY; if (want !== song) { song = want; step = 0; if (ctx) nextT = Math.max(nextT, ctx.currentTime + 0.2); } },
    duck(on) { if (bus && ctx) bus.gain.setTargetAtTime(on ? level * 0.25 : level, ctx.currentTime, 0.08); }, // baixa a música durante sons especiais
    get playing() { return playing; },
  };
}
