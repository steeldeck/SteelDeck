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
    close() { try { ctx?.close(); } catch { /* já fechado */ } },
  };
}
