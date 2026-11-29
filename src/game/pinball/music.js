// Banda sonora original do FlipperScrap, gerada em tempo real (Web Audio), sem ficheiros nem músicas de terceiros.
// De dia: rock n' roll / jump blues dos anos 50 (blues de 12 compassos, baixo boogie-woogie, backbeat, piano e saxofone a buzinar),
// com um disco de vinil a estalar. De noite: tema misterioso com theremin. Composição original feita para a app.

const N = (n) => 440 * 2 ** ((n - 69) / 12); // nota MIDI -> Hz
// acordes por compasso (notas MIDI) — dia em Fá maior, noite em Ré menor
// blues de 12 compassos em Dó: I I I I IV IV I I V IV I V (raiz do acorde, nota MIDI)
const DAY = {
  rock: true, bpm: 168, swing: 0.64,
  roots: [48, 48, 48, 48, 53, 53, 48, 48, 55, 53, 48, 55],
  // riffs de saxofone (colcheias, intervalos a partir da raiz; null = pausa) — chamada e resposta
  riffs: [
    [12, null, 15, 12, null, 10, 7, null],
    [null, 7, 10, 12, 10, 7, 5, null],
    [12, 12, null, 15, 16, null, 15, 12],
    [19, null, 17, 15, 12, null, 10, 12],
  ],
};
const NIGHT = {
  bpm: 92, swing: 0.58,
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
  function drum(t, kind) {
    if (kind === 'kick') { const o = ctx.createOscillator(); const g = ctx.createGain(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12); o.connect(g).connect(bus); env(g, t, 0.003, 0.16, 0.7); o.start(t); o.stop(t + 0.2); return; }
    const len = kind === 'snare' ? 0.16 : 0.04; const b = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate); const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
    const src = ctx.createBufferSource(); src.buffer = b; const f = ctx.createBiquadFilter();
    f.type = kind === 'snare' ? 'bandpass' : 'highpass'; f.frequency.value = kind === 'snare' ? 1800 : 7000; f.Q.value = 0.7;
    const g = ctx.createGain(); g.gain.value = kind === 'snare' ? 0.45 : 0.12; src.connect(f).connect(g).connect(bus); src.start(t);
    if (kind === 'snare') voice('triangle', 190, t, 0.07, 0.15);
  }
  function sax(f, t, dur) { // saxofone "honk": dente de serra filtrado, ataque rápido e vibrato
    const o = ctx.createOscillator(); const o2 = ctx.createOscillator(); const fl = ctx.createBiquadFilter(); const g = ctx.createGain();
    o.type = 'sawtooth'; o2.type = 'square'; o.frequency.setValueAtTime(f * 0.97, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.04); o2.frequency.value = f; o2.detune.value = 7;
    const l = ctx.createOscillator(); const lg = ctx.createGain(); l.frequency.value = 6; lg.gain.value = f * 0.008; l.connect(lg).connect(o.frequency); l.start(t); l.stop(t + dur + 0.1);
    fl.type = 'lowpass'; fl.frequency.setValueAtTime(900, t); fl.frequency.exponentialRampToValueAtTime(2600, t + 0.05); fl.Q.value = 3;
    const m = ctx.createGain(); m.gain.value = 0.35; o2.connect(m).connect(fl); o.connect(fl); fl.connect(g).connect(bus);
    env(g, t, 0.02, dur, 0.13); o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }
  function startVinyl() { // estalidos de disco de vinil, em ciclo
    const len = ctx.sampleRate * 2; const b = ctx.createBuffer(1, len, ctx.sampleRate); const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() < 0.0009 ? (Math.random() * 2 - 1) * 0.9 : 0) + (Math.random() * 2 - 1) * 0.012;
    vinyl = ctx.createBufferSource(); vinyl.buffer = b; vinyl.loop = true; const g = ctx.createGain(); g.gain.value = 0.5; vinyl.connect(g).connect(bus); vinyl.start();
  }
  // escreve um passo (colcheia) da canção no tempo t
  function schedule(t) {
    const s = song; const bar = Math.floor(step / 8) % 8; const e = step % 8; const beat = Math.floor(e / 2);
    const ch = s.chords ? s.chords[bar] : null;
    if (s.rock) { // rock n' roll
      const bar12 = Math.floor(step / 8) % 12; const root = s.roots[bar12]; const chorus = Math.floor(step / 96) % 2;
      const boogie = [0, 4, 7, 9, 10, 9, 7, 4]; voice('triangle', N(root - 12 + boogie[e]), t, 0.2, 0.55, { filter: 1000 }); // baixo boogie-woogie
      voice('square', N(root - 12 + boogie[e]), t, 0.12, 0.05, { filter: 700 });
      if (e === 0 || e === 4) drum(t, 'kick'); if (e === 2 || e === 6) drum(t, 'snare'); drum(t, 'hat');
      if (e % 2 === 1) [0, 4, 7, 10].forEach((iv) => voice('square', N(root + iv), t, 0.07, 0.03, { filter: 2400 })); // piano em contratempo
      // saxofone: riffs em chamada e resposta; no 2.º coro "sola" uma oitava acima nos últimos compassos
      const riff = s.riffs[(Math.floor(bar12 / 2) + chorus * 2) % s.riffs.length]; const iv = riff[e];
      if (iv != null && (bar12 % 2 === 0 || chorus)) sax(N(root + iv + (chorus && bar12 >= 8 ? 12 : 0)), t, 0.16);
      if (bar12 === 11 && e === 6) voice('sawtooth', N(root + 7), t, 0.35, 0.06, { filter: 1500 }); // "turnaround"
      return;
    }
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
