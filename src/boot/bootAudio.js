// Sons do arranque gerados com Web Audio (sem ficheiros): zumbido de ligar + estática, cliques das linhas,
// bips da barra e um acorde de confirmação. Se o browser bloquear o som até haver um toque, unlock() liga-o.
export function createBootAudio({ enabled = true } = {}) {
  let ctx = null; let master = null; let on = enabled;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) { ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination); }
  } catch { ctx = null; }
  const ready = () => !!ctx && on && ctx.state === 'running';
  const tone = (freq, dur, { type = 'square', vol = 0.06, at = 0, slide = 0 } = {}) => {
    if (!ready()) return;
    const t = ctx.currentTime + at; const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  };
  const noise = (dur, vol = 0.05, at = 0, hp = 1200) => {
    if (!ready()) return;
    const len = Math.floor(ctx.sampleRate * dur); const buf = ctx.createBuffer(1, len, ctx.sampleRate); const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = ctx.createBufferSource(); const f = ctx.createBiquadFilter(); const g = ctx.createGain();
    s.buffer = buf; f.type = 'highpass'; f.frequency.value = hp; g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(master); s.start(ctx.currentTime + at);
  };
  return {
    /** true se o browser está a bloquear o som (falta um toque) */
    get blocked() { return !!ctx && on && ctx.state !== 'running'; },
    get enabled() { return on; },
    async unlock() { try { if (ctx && ctx.state !== 'running') await ctx.resume(); } catch { /* sem som */ } return ready(); },
    setEnabled(v) { on = v; },
    powerOn() { tone(55, 0.9, { type: 'sawtooth', vol: 0.05, slide: 110 }); tone(880, 0.25, { type: 'sine', vol: 0.03, at: 0.05, slide: 2400 }); noise(0.6, 0.04, 0.1); },
    click() { tone(1800 + Math.random() * 600, 0.018, { vol: 0.025 }); },
    tick(step) { tone(440 + step * 22, 0.03, { type: 'square', vol: 0.02 }); },
    done() { [523.25, 659.25, 783.99].forEach((f, i) => tone(f, 0.22, { type: 'triangle', vol: 0.06, at: i * 0.09 })); tone(1046.5, 0.4, { type: 'sine', vol: 0.05, at: 0.27 }); },
    // modem a marcar (tons duplos) + cliques de impressora matricial (0–1 s)
    dial() {
      const pairs = [[697, 1209], [770, 1336], [852, 1477], [941, 1336], [697, 1477], [770, 1209]];
      pairs.forEach(([a, b], i) => { tone(a, 0.07, { type: 'sine', vol: 0.03, at: i * 0.1 }); tone(b, 0.07, { type: 'sine', vol: 0.03, at: i * 0.1 }); });
      for (let i = 0; i < 14; i++) noise(0.012, 0.05, 0.05 + i * 0.065, 3000);
    },
    // leitura de cassete de dados: chilreio que acelera (dur s)
    tape(dur = 3.5) {
      if (!ready()) return;
      const n = Math.floor(dur * 14);
      for (let i = 0; i < n; i++) { const at = (i / n) ** 0.8 * dur; tone(i % 2 ? 1200 : 2400, 0.03, { type: 'square', vol: 0.012 + 0.01 * (i / n), at }); }
    },
    // conclusão: grave ressonante com chiado estático
    thud() { tone(70, 0.9, { type: 'sine', vol: 0.12, slide: 40 }); tone(140, 0.5, { type: 'triangle', vol: 0.04, slide: 90 }); noise(0.7, 0.05, 0, 600); },
    beep() { tone(1000, 0.12, { type: 'square', vol: 0.04 }); },
    ping(step) { tone(660 + step * 40, 0.08, { type: 'sine', vol: 0.05 }); },
    close() { try { ctx?.close(); } catch { /* já fechado */ } },
  };
}
