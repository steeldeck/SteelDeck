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
    setEnabled(v) { on = v; if (master) master.gain.value = v ? 0.5 : 0; if (this._el) this._el.volume = v ? 0.5 : 0; },
    powerOn() { tone(55, 0.9, { type: 'sawtooth', vol: 0.05, slide: 110 }); tone(880, 0.25, { type: 'sine', vol: 0.03, at: 0.05, slide: 2400 }); noise(0.6, 0.04, 0.1); },
    click() { tone(1800 + Math.random() * 600, 0.018, { vol: 0.025 }); },
    tick(step) { tone(440 + step * 22, 0.03, { type: 'square', vol: 0.02 }); },
    done() { [523.25, 659.25, 783.99].forEach((f, i) => tone(f, 0.22, { type: 'triangle', vol: 0.06, at: i * 0.09 })); tone(1046.5, 0.4, { type: 'sine', vol: 0.05, at: 0.27 }); },
    // 1) terminal clássico (~1 s): modem a marcar (tons duplos agudos) + impressora matricial rítmica
    dial() {
      if (!ready()) return;
      const pairs = [[697, 1209], [770, 1336], [852, 1477], [941, 1633], [697, 1477], [852, 1209]];
      pairs.forEach(([a, b], i) => { tone(a, 0.06, { type: 'sine', vol: 0.035, at: i * 0.085 }); tone(b, 0.06, { type: 'sine', vol: 0.035, at: i * 0.085 }); });
      tone(2100, 0.18, { type: 'sawtooth', vol: 0.012, at: 0.55, slide: 1300 }); // guincho curto da ligação
      for (let i = 0; i < 16; i++) { const at = 0.05 + i * 0.058; noise(0.014, i % 4 === 3 ? 0.09 : 0.055, at, 2600); tone(180, 0.012, { type: 'square', vol: 0.02, at }); }
    },
    // 2) dados a passar (contínuo, granulado e oscilante, como fita de dados a ser lida); acelera até parar; devolve stop()
    tape(dur = 3) {
      if (!ready()) return () => {};
      const t = ctx.currentTime; const end = t + dur + 0.5;
      const len = Math.floor(ctx.sampleRate * (dur + 0.6)); const buf = ctx.createBuffer(1, len, ctx.sampleRate); const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource(); src.buffer = buf;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 6; bp.frequency.value = 1800;
      const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.setValueAtTime(7, t); lfo.frequency.linearRampToValueAtTime(22, t + dur);
      const lfoG = ctx.createGain(); lfoG.gain.value = 900; lfo.connect(lfoG); lfoG.connect(bp.frequency);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.11, t + 0.15); g.gain.linearRampToValueAtTime(0.16, t + dur);
      src.connect(bp); bp.connect(g); g.connect(master);
      const fsk = ctx.createOscillator(); fsk.type = 'square'; fsk.frequency.value = 1200; // chilreio dos dados (alterna 1200/2400 Hz)
      const fm = ctx.createOscillator(); fm.type = 'square'; fm.frequency.setValueAtTime(9, t); fm.frequency.linearRampToValueAtTime(30, t + dur);
      const fmG = ctx.createGain(); fmG.gain.value = 600; fm.connect(fmG); fmG.connect(fsk.frequency);
      const fg = ctx.createGain(); fg.gain.setValueAtTime(0.0001, t); fg.gain.exponentialRampToValueAtTime(0.014, t + 0.2);
      fsk.connect(fg); fg.connect(master);
      [src, lfo, fsk, fm].forEach((n) => { n.start(t); n.stop(end); });
      let stopped = false;
      return () => { if (stopped) return; stopped = true; const n = ctx.currentTime; [g, fg].forEach((x) => { x.gain.cancelScheduledValues(n); x.gain.setValueAtTime(x.gain.value, n); x.gain.exponentialRampToValueAtTime(0.0001, n + 0.06); }); [src, lfo, fsk, fm].forEach((x) => { try { x.stop(n + 0.08); } catch { /* já parado */ } }); };
    },
    tick() { tone(3200, 0.01, { type: 'square', vol: 0.012 }); }, // tique de cada linha (por cima da fita)
    // 3) conclusão: grave e ressonante com chiado estático, a acabar num bip distinto
    conclude() {
      tone(62, 1.0, { type: 'sine', vol: 0.16, slide: 38 }); tone(124, 0.7, { type: 'triangle', vol: 0.05, slide: 80 }); tone(93, 0.8, { type: 'sine', vol: 0.05 });
      noise(0.75, 0.06, 0, 500); noise(0.4, 0.03, 0.1, 3500);
      tone(1180, 0.14, { type: 'square', vol: 0.05, at: 0.5 }); // bip final
    },
    // 4) loading: ping eletrónico grave que sobe de tom a cada bloco + tique de relógio digital
    ping(step) { tone(170 + step * 18, 0.16, { type: 'sine', vol: 0.09 }); tone((170 + step * 18) * 2, 0.06, { type: 'triangle', vol: 0.02 }); tone(2600, 0.008, { type: 'square', vol: 0.01, at: 0.075 }); },
    // faixa de áudio do vídeo de arranque (public/boot/boot.mp3), num elemento <audio> para poder acelerar/abrandar sem mudar o tom
    // (preservesPitch): assim acompanha as partes do arranque mesmo com outras durações. Fica num blob para se poder saltar no tempo.
    async loadTrack(url) {
      try {
        const r = await fetch(url); if (!r.ok) return false;
        const el = new Audio(); el.preload = 'auto'; el.src = URL.createObjectURL(await r.blob());
        el.preservesPitch = true; el.webkitPreservesPitch = true; el.mozPreservesPitch = true; el.volume = on ? 0.5 * this._tv : 0;
        await new Promise((ok, ko) => { el.oncanplaythrough = ok; el.onloadedmetadata = () => setTimeout(ok, 400); el.onerror = ko; setTimeout(ok, 2500); });
        this._el = el; return true;
      } catch { return false; }
    },
    /** toca (ou acerta) a faixa no ponto `media` (s) à velocidade `rate`; devolve false se o browser ainda não deixar tocar */
    playTrack(media = 0, rate = 1) {
      const el = this._el; if (!el || !on) return false;
      if (Number.isFinite(el.duration) && media >= el.duration - 0.05) return false;
      el.playbackRate = rate;
      if (Math.abs(el.currentTime - media) > 0.12) { try { el.currentTime = Math.max(0, media); } catch { /* ainda sem dados */ } }
      if (el.paused) { el.play().then(() => { this.trackBlocked = false; }).catch(() => { this.trackBlocked = true; }); }
      return true;
    },
    trackBlocked: false,
    _tv: 1,
    /** volume relativo da faixa (0..1): baixa a faixa enquanto o texto é escrito à máquina */
    setTrackVolume(v) { this._tv = v; if (this._el) this._el.volume = on ? 0.5 * v : 0; },
    // texto a ser escrito num terminal antigo (sintetizado, sem ficheiros): cada tecla é um clique curto e seco
    // (estalo de ruído agudo + bip quadrado muito curto + "toc" grave da tecla), com o tom a variar um pouco
    key() {
      if (!ready()) return;
      const f = 1050 + Math.random() * 420;
      noise(0.006, 0.05, 0, 3200);
      tone(f, 0.014, { type: 'square', vol: 0.022 });
      tone(170 + Math.random() * 40, 0.018, { type: 'triangle', vol: 0.05 });
    },
    /** [ OK ]: bip positivo de confirmação (dois tons a subir, limpo) */
    ok() {
      tone(1046.5, 0.07, { type: 'square', vol: 0.03 }); tone(1046.5, 0.07, { type: 'sine', vol: 0.05 });
      tone(1568, 0.12, { type: 'square', vol: 0.028, at: 0.075 }); tone(1568, 0.12, { type: 'sine', vol: 0.05, at: 0.075 });
    },
    close() { try { ctx?.close(); } catch { /* já fechado */ } if (this._el) { this._el.pause(); URL.revokeObjectURL(this._el.src); this._el = null; } },
  };
}
