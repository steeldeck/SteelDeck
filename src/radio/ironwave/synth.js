// IronWave — música original gerada no aparelho (sem ficheiros, sem rede, sem direitos de terceiros).
// Cinco estilos à maneira dos anos 1930–1950: swing, jazz (balada), doo-wop, country antigo e ambiente.
// Cada canção é composta na hora com progressões genéricas (ii–V–I, I–vi–IV–V, I–IV–V…), que não pertencem a ninguém.
// JavaScript puro, sem dependências (também corre no rádio autónomo).

const NOTES = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
const KEYS = ['C', 'F', 'Bb', 'Eb', 'G', 'D'];
const TYPES = { M: [0, 4, 7, 12], M6: [0, 4, 7, 9], m7: [0, 3, 7, 10], m: [0, 3, 7, 12], d7: [0, 4, 7, 10], M7: [0, 4, 7, 11], dim: [0, 3, 6, 9] };
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
const pc = (n) => ((n % 12) + 12) % 12;

// 8 compassos por linha; cada compasso tem 1 ou 2 acordes [grau, tipo]
const SWING = [
  [[[0, 'M6']], [[9, 'm7']], [[2, 'm7']], [[7, 'd7']], [[0, 'M6']], [[9, 'm7']], [[2, 'm7'], [7, 'd7']], [[0, 'M6']]],
  [[[0, 'M7']], [[0, 'd7']], [[5, 'M6']], [[6, 'dim']], [[0, 'M6'], [9, 'd7']], [[2, 'm7'], [7, 'd7']], [[0, 'M6'], [9, 'm7']], [[2, 'm7'], [7, 'd7']]],
  [[[0, 'd7']], [[5, 'd7']], [[0, 'd7']], [[0, 'd7']], [[5, 'd7']], [[5, 'd7']], [[0, 'd7']], [[7, 'd7'], [5, 'd7']]],
  [[[2, 'm7']], [[7, 'd7']], [[0, 'M7']], [[0, 'M6']], [[2, 'm7']], [[7, 'd7']], [[0, 'M6'], [4, 'd7']], [[9, 'm7'], [7, 'd7']]],
];
const BRIDGE = [[[4, 'd7']], [[4, 'd7']], [[9, 'd7']], [[9, 'd7']], [[2, 'd7']], [[2, 'd7']], [[7, 'd7']], [[7, 'd7']]];
const DOOWOP = [[[0, 'M']], [[9, 'm']], [[5, 'M']], [[7, 'd7']]];
const COUNTRY = [
  [[[0, 'M']], [[0, 'M']], [[5, 'M']], [[0, 'M']], [[0, 'M']], [[7, 'd7']], [[7, 'd7']], [[0, 'M']]],
  [[[0, 'M']], [[5, 'M']], [[0, 'M']], [[7, 'd7']], [[0, 'M']], [[5, 'M']], [[7, 'd7']], [[0, 'M']]],
];

/**
 * @param {AudioContext} ctx
 * @param {AudioNode} dest  onde liga a música (o motor IronWave trata do filtro de rádio antigo)
 */
export function createSynth(ctx, dest) {
  const bus = ctx.createGain(); bus.gain.value = 1;
  const room = ctx.createDelay(1); room.delayTime.value = 0.11;
  const fb = ctx.createGain(); fb.gain.value = 0.2;
  bus.connect(dest); bus.connect(room).connect(fb).connect(room); fb.connect(dest);

  let tgt = bus; // ganho da canção atual: ao interromper, só essa se apaga
  let noiseBuf = null;
  const noise = () => {
    if (noiseBuf) return noiseBuf;
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  };
  const env = (g, t, a, peak, dec) => { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); };
  const osc = (type, f, t, end, to) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(t); o.stop(end); return o; };

  function piano(t, midi, vel, dur) {
    const g = ctx.createGain(); env(g, t, 0.006, vel * 0.16, dur); g.connect(tgt);
    const f = mtof(midi);
    for (const [type, mul, amp] of [['triangle', 1, 1], ['sine', 2, 0.35], ['sine', 3.01, 0.12]]) {
      const a = ctx.createGain(); a.gain.value = amp; a.connect(g); osc(type, f * mul, t, t + dur + 0.05, a);
    }
  }
  function bass(t, midi, dur, vel = 0.5) {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700;
    const g = ctx.createGain(); env(g, t, 0.012, vel, dur); f.connect(g).connect(tgt);
    osc('triangle', mtof(midi), t, t + dur + 0.05, f);
  }
  function hit(t, freq, q, peak, dec, type = 'bandpass') {
    const s = ctx.createBufferSource(); s.buffer = noise();
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); env(g, t, 0.004, peak, dec);
    s.connect(f).connect(g).connect(tgt); s.start(t, Math.random() * 0.5); s.stop(t + dec + 0.05);
  }
  // sopro (clarinete/trompete) ou violino: dente de serra com vibrato e filtro
  function lead(t, midi, dur, vel, kind = 'horn') {
    const f0 = mtof(midi);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = kind === 'fiddle' ? 4 : 2;
    const top = kind === 'fiddle' ? 2600 : 1900;
    f.frequency.setValueAtTime(700, t); f.frequency.linearRampToValueAtTime(top, t + 0.08); f.frequency.linearRampToValueAtTime(top * 0.7, t + dur);
    const g = ctx.createGain(); const peak = (kind === 'fiddle' ? 0.06 : 0.085) * vel;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + (kind === 'fiddle' ? 0.09 : 0.05));
    g.gain.setValueAtTime(peak, t + Math.max(0.06, dur - 0.08)); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    f.connect(g).connect(tgt);
    const o = osc('sawtooth', f0, t, t + dur + 0.05, f);
    const vib = ctx.createOscillator(); vib.frequency.value = kind === 'fiddle' ? 6 : 5.2;
    const vg = ctx.createGain(); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f0 * (kind === 'fiddle' ? 0.016 : 0.012), t + Math.min(0.35, dur));
    vib.connect(vg).connect(o.frequency); vib.start(t); vib.stop(t + dur + 0.05);
  }
  // coro "uuh" do doo-wop: senos com vibrato lento
  function choir(t, midis, dur) {
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05, t + 0.25);
    g.gain.setValueAtTime(0.05, t + dur - 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dur); g.connect(tgt);
    for (const m of midis) {
      for (const det of [-4, 4]) {
        const o = osc('triangle', mtof(m), t, t + dur + 0.05, g); o.detune.value = det;
        const v = ctx.createOscillator(); v.frequency.value = 4.6; const vg = ctx.createGain(); vg.gain.value = 5;
        v.connect(vg).connect(o.detune); v.start(t); v.stop(t + dur + 0.05);
      }
    }
  }
  // guitarra dedilhada (country): impulso curto filtrado
  function pluck(t, midi, vel) {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(3000, t); f.frequency.exponentialRampToValueAtTime(500, t + 0.25);
    const g = ctx.createGain(); env(g, t, 0.003, 0.07 * vel, 0.3); f.connect(g).connect(tgt);
    osc('sawtooth', mtof(midi), t, t + 0.4, f);
  }
  // ambiente: drone com filtro a respirar e vento
  function drone(t, midis, dur) {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 6;
    f.frequency.setValueAtTime(300, t); f.frequency.linearRampToValueAtTime(1200, t + dur / 2); f.frequency.linearRampToValueAtTime(350, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.06, t + 4); g.gain.setValueAtTime(0.06, t + dur - 4); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    f.connect(g).connect(tgt);
    for (const m of midis) for (const det of [-7, 0, 7]) { const o = osc('sawtooth', mtof(m), t, t + dur + 0.1, f); o.detune.value = det; }
    const s = ctx.createBufferSource(); s.buffer = noise(); s.loop = true;
    const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.Q.value = 1.5;
    wf.frequency.setValueAtTime(500, t); wf.frequency.linearRampToValueAtTime(1400, t + dur * 0.4); wf.frequency.linearRampToValueAtTime(600, t + dur);
    const wg = ctx.createGain(); wg.gain.setValueAtTime(0.0001, t); wg.gain.linearRampToValueAtTime(0.05, t + 5); wg.gain.linearRampToValueAtTime(0.0001, t + dur);
    s.connect(wf).connect(wg).connect(tgt); s.start(t); s.stop(t + dur + 0.1);
  }
  function bell(t, midi) {
    const g = ctx.createGain(); env(g, t, 0.01, 0.05, 3.5); g.connect(tgt);
    for (const [mul, a] of [[1, 1], [2.76, 0.4], [5.4, 0.2]]) { const ag = ctx.createGain(); ag.gain.value = a; ag.connect(g); osc('sine', mtof(midi) * mul, t, t + 3.6, ag); }
  }

  // ---------- Composição ----------
  function compose(style) {
    const key = NOTES[pick(KEYS)];
    const rhythms = [[0, 1.5, 2, 3], [0, 0.5, 1, 2.5], [0.5, 1, 1.5, 3], [0, 2], [0, 1, 1.5, 2, 3], [1, 1.5, 2.5]];
    const motif = () => [pick(rhythms), pick(rhythms)];
    const deg = Array.from({ length: 12 }, () => Math.floor(Math.random() * 5));
    if (style === 'ambient') return { style, key, bpm: 60, bars: Array(24).fill([[0, 'm']]), deg };
    if (style === 'doowop') {
      const form = [...DOOWOP, ...DOOWOP, ...DOOWOP, ...DOOWOP];
      return { style, key, bpm: 58 + Math.floor(Math.random() * 14), bars: [...form, ...form, [[0, 'M']]], motifA: motif(), motifB: motif(), deg };
    }
    if (style === 'country') {
      const A = pick(COUNTRY); const B = pick(COUNTRY);
      return { style, key, bpm: 100 + Math.floor(Math.random() * 24), bars: [...A, ...B, ...A, ...B, ...A, [[0, 'M']]], motifA: motif(), motifB: motif(), deg };
    }
    const A = pick(SWING); const form = [...A, ...A, ...BRIDGE, ...A];
    const jazz = style === 'jazz';
    return { style, key, bpm: jazz ? 70 + Math.floor(Math.random() * 24) : 118 + Math.floor(Math.random() * 30), bars: jazz ? [...form, [[0, 'M6']]] : [...form, ...form, [[0, 'M6']]], motifA: motif(), motifB: motif(), deg };
  }

  function scheduleBar(song, idx, t0) {
    const spb = 60 / song.bpm; const bar = song.bars[idx]; const last = idx === song.bars.length - 1;
    const chordAt = (beat) => (bar.length === 2 && beat >= 2 ? bar[1] : bar[0]);
    const { style } = song;
    if (style === 'ambient') {
      const [dg, ty] = chordAt(0); const root = 48 + pc(song.key + dg);
      if (idx % 4 === 0) drone(t0, [root - 12, root, root + TYPES[ty][2]], spb * 16 + 2);
      if (Math.random() < 0.45) bell(t0 + Math.random() * spb * 4, 72 + pc(song.key + pick([0, 3, 7, 10])));
      return t0 + 4 * spb;
    }
    const sw = style === 'country' ? 0.5 : 0.66;
    for (let beat = 0; beat < 4; beat++) {
      const t = t0 + beat * spb;
      const [dg, ty] = chordAt(beat); const tones = TYPES[ty]; const root = 36 + pc(song.key + dg);
      const voicing = tones.slice(0, 4).map((iv) => 60 + pc(song.key + dg + iv) - (pc(song.key + dg + iv) > 7 ? 12 : 0));
      if (style === 'doowop') {
        // 12/8: três colcheias por tempo no piano, contrabaixo no 1 e no 3, coro por cima
        if (!last) for (let k = 0; k < 3; k++) voicing.slice(0, 3).forEach((m) => piano(t + (k * spb) / 3, m + 12, k ? 0.45 : 0.7, spb / 3));
        if (beat === 0 || beat === 2 || last) bass(t, root, last ? spb * 3 : spb * 1.6);
        if (beat === 0 && !last) choir(t, voicing.slice(0, 3), spb * 4 - 0.05);
        if (!last && beat % 2 === 1) hit(t, 2400, 0.6, 0.1, 0.18);
        if (last && beat === 0) { voicing.forEach((m) => piano(t, m, 0.8, 3)); choir(t, voicing.slice(0, 3), spb * 3); }
        continue;
      }
      if (style === 'country') {
        // "boom-chick": baixo tónica/quinta nos tempos 1 e 3, guitarra nos 2 e 4
        if (beat % 2 === 0 || last) bass(t, beat === 2 ? root + 7 : root, last ? spb * 3 : spb * 0.8, 0.55);
        else if (!last) voicing.forEach((m) => pluck(t, m + 12, 0.8));
        if (!last) { hit(t, 1800, 0.7, beat % 2 ? 0.1 : 0.04, 0.1); }
        if (last && beat === 0) voicing.forEach((m) => pluck(t, m + 12, 1));
        continue;
      }
      // swing e jazz
      const jazz = style === 'jazz';
      if (!last || beat === 0) bass(t, beat === 0 ? root : (beat === 3 ? root + (Math.random() < 0.5 ? -1 : 1) : root + tones[beat % tones.length]), last ? spb * 3 : spb * 0.9);
      if (beat === 1 || beat === 3 || (beat === 0 && (last || jazz))) {
        const vel = (jazz ? 0.5 : 0.7) + Math.random() * 0.3;
        for (const m of voicing) piano(t, m, vel, last ? 2.5 : spb * (jazz ? 1.6 : 0.7));
      }
      if (!last) {
        if (beat % 2 === 1) hit(t, 2400, 0.6, jazz ? 0.07 : 0.12, jazz ? 0.3 : 0.16);
        hit(t, 7800, 1.2, jazz ? 0.03 : 0.05, 0.09, 'highpass');
        if (beat % 2 === 1 && !jazz) hit(t + sw * spb, 7800, 1.2, 0.03, 0.06, 'highpass');
        if (beat === 0 && !jazz) hit(t, 120, 1, 0.16, 0.12, 'lowpass');
      }
    }
    // melodia: secções com o motivo A; a ponte (ou a 2.ª metade) com o motivo B
    const inB = style === 'country' ? Math.floor(idx / 8) % 2 === 1 : ((idx % 32) >= 16 && (idx % 32) < 24);
    const kind = style === 'country' ? 'fiddle' : 'horn';
    const rest = style === 'doowop' ? idx % 4 === 3 : (idx % 8 === 7);
    if (!last && !rest && song.motifA) {
      const pat = (inB ? song.motifB : song.motifA)[idx % 2];
      const later = idx >= song.bars.length / 2;
      pat.forEach((b, i) => {
        if (style === 'doowop' && i % 2) return; // doo-wop: melodia mais lenta
        const [dg, ty] = chordAt(b); const tones = TYPES[ty];
        const d = later && Math.random() < 0.35 ? Math.floor(Math.random() * 4) : song.deg[(idx % 2) * 6 + i] % tones.length;
        const midi = 67 + pc(song.key + dg + tones[d]) - (pc(song.key + dg + tones[d]) > 9 ? 12 : 0);
        const next = pat[i + 1] != null ? pat[i + 1] : 4;
        const tt = t0 + (Math.floor(b) + (b % 1 ? sw : 0)) * spb;
        lead(tt, midi, Math.max(0.15, (next - b) * spb * 0.9), (style === 'jazz' ? 0.65 : 0.85) + Math.random() * 0.15, kind);
      });
    } else if (last) {
      lead(t0, 72 + pc(song.key) - (pc(song.key) > 9 ? 12 : 0), spb * 3, 0.9, kind);
    }
    return t0 + 4 * spb;
  }

  // ---------- Leitor: uma canção de cada vez ----------
  let cur = null; let timer = null;
  function tick() {
    if (!cur) return;
    const ahead = ctx.currentTime + 1.6; // à frente: aguenta o ecrã desligado (relógios mais lentos)
    while (cur.idx < cur.song.bars.length && cur.next < ahead) { cur.next = scheduleBar(cur.song, cur.idx, cur.next); cur.idx++; }
    if (cur.idx >= cur.song.bars.length && ctx.currentTime > cur.next + (cur.song.style === 'ambient' ? 2.5 : 1)) {
      const done = cur.resolve; cur = null; clearInterval(timer); timer = null; done(true);
    }
  }
  return {
    /** Toca uma canção nova do estilo pedido; resolve true no fim (false se for interrompida). */
    play(style) {
      this.stop();
      tgt = ctx.createGain(); tgt.gain.value = 1; tgt.connect(bus);
      return new Promise((resolve) => {
        cur = { song: compose(style), idx: 0, next: ctx.currentTime + 0.2, resolve };
        tick(); timer = setInterval(tick, 250);
      });
    },
    stop() {
      clearInterval(timer); timer = null;
      if (cur) { const r = cur.resolve; cur = null; r(false); }
      // o que já estava agendado (até 1,6 s) apaga-se depressa
      if (tgt !== bus) {
        const g = tgt; tgt = bus;
        g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setValueAtTime(g.gain.value, ctx.currentTime);
        g.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.15);
        setTimeout(() => { try { g.disconnect(); } catch (e) { /* nada */ } }, 2500);
      }
    },
    destroy() { this.stop(); try { bus.disconnect(); fb.disconnect(); } catch (e) { /* nada */ } },
  };
}
