// Rádio Ermo — estação original do SteelDeck, gerada no aparelho (sem rede, sem ficheiros de música).
// Swing/blues dos anos 40 tocado por síntese: piano, contrabaixo, escovas, prato e um sopro com vibrato,
// tudo filtrado como um rádio AM velho. Entre canções, o locutor (voz do aparelho) lê notícias do deserto.
// JavaScript puro, sem dependências (também corre no rádio autónomo).

const NOTES = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
const KEYS = ['C', 'F', 'Bb', 'Eb', 'G', 'D'];
// acordes: [grau em meios-tons a partir da tónica, tipo]; tipos = intervalos do acorde
const TYPES = { M6: [0, 4, 7, 9], m7: [0, 3, 7, 10], d7: [0, 4, 7, 10], M7: [0, 4, 7, 11], dim: [0, 3, 6, 9] };
// progressões genéricas de swing (8 compassos cada; um acorde por compasso ou dois por compasso)
const PROGS = [
  [[[0, 'M6']], [[9, 'm7']], [[2, 'm7']], [[7, 'd7']], [[0, 'M6']], [[9, 'm7']], [[2, 'm7'], [7, 'd7']], [[0, 'M6']]],
  [[[0, 'M7']], [[0, 'd7']], [[5, 'M6']], [[6, 'dim']], [[0, 'M6'], [9, 'd7']], [[2, 'm7'], [7, 'd7']], [[0, 'M6'], [9, 'm7']], [[2, 'm7'], [7, 'd7']]],
  [[[0, 'd7']], [[5, 'd7']], [[0, 'd7']], [[0, 'd7']], [[5, 'd7']], [[5, 'd7']], [[0, 'd7']], [[7, 'd7'], [5, 'd7']]],
  [[[2, 'm7']], [[7, 'd7']], [[0, 'M7']], [[0, 'M6']], [[2, 'm7']], [[7, 'd7']], [[0, 'M6'], [4, 'd7']], [[9, 'm7'], [7, 'd7']]],
];
const BRIDGE = [[[4, 'd7']], [[4, 'd7']], [[9, 'd7']], [[9, 'd7']], [[2, 'd7']], [[2, 'd7']], [[7, 'd7']], [[7, 'd7']]];

const W1 = ['Valsa', 'Blues', 'Balada', 'Swing', 'Canção', 'Serenata', 'Foxtrot', 'Marcha lenta'];
const W2 = ['da Poeira', 'do Abrigo', 'da Estrada Velha', 'do Último Posto', 'das Antenas', 'do Deserto', 'da Lata Vazia', 'do Céu Laranja', 'da Bomba de Gasolina', 'do Comboio Parado', 'das Dunas', 'do Rádio a Pilhas'];
const HOST = 'o Zé da Torre';
const LINES = [
  'Boa noite, ermo! Aqui fala {h}, da torre de sempre, com o sinal que resta.',
  'Previsão do tempo: vento de leste com poeira fina. Fechem as janelas e guardem a água.',
  'Notícias do deserto: a caravana do Norte chegou ao poço velho. Dizem que trazem sal e pilhas.',
  'Aviso aos viajantes: a ponte do rio seco continua de pé, mas só passa um de cada vez.',
  'Se estão a ouvir isto, a antena aguentou mais um dia. E vocês também. Parabéns.',
  'O mercado do cruzamento abre ao nascer do sol. Troca-se tudo, menos a paciência.',
  'Recado para quem anda sozinho: a fogueira da colina está acesa. Há sopa e lugar à roda.',
  'Hoje o céu está cor de laranja outra vez. Bonito, desde que não respirem muito fundo.',
  'Aqui ninguém pergunta de onde vens. Só se trouxeste música. Eu trouxe.',
  'Pedido de um ouvinte do posto de abastecimento: algo lento, para consertar o motor.',
  'Lembrem-se: bebam água, poupem as pilhas e nunca confiem num mapa desenhado à pressa.',
  'Sinal fraco a sul das dunas. Se me ouvem aos bocados, subam ao telhado.',
];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

export function songTitle() { return `${pick(W1)} ${pick(W2)}`; }

/**
 * @param {AudioContext} ctx
 * @param {AudioNode} dest
 * @param {{ onTrack?: (title: string) => void }} [opts]
 */
export function createErmo(ctx, dest, opts = {}) {
  // Rádio AM: corta graves e agudos, satura um pouco, junta chiado e estalidos de disco velho
  const out = ctx.createGain(); out.gain.value = 0;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 260;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3400; lp.Q.value = 0.9;
  const sat = ctx.createWaveShaper();
  const curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) { const x = (i / 512) - 1; curve[i] = Math.tanh(x * 1.8) / Math.tanh(1.8); }
  sat.curve = curve;
  const bus = ctx.createGain(); bus.gain.value = 1.4;
  bus.connect(hp).connect(lp).connect(sat).connect(out).connect(dest);
  // reverberação curta de sala (eco simples)
  const dl = ctx.createDelay(1); dl.delayTime.value = 0.11;
  const fb = ctx.createGain(); fb.gain.value = 0.22;
  bus.connect(dl).connect(fb).connect(dl); fb.connect(hp);

  const crackle = (() => {
    const len = ctx.sampleRate * 3; const buf = ctx.createBuffer(1, len, ctx.sampleRate); const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.018 + (Math.random() < 0.0006 ? (Math.random() * 2 - 1) * 0.7 : 0);
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true;
    const g = ctx.createGain(); g.gain.value = 0.6; s.connect(g).connect(lp); s.start();
    return s;
  })();

  let noiseBuf = null;
  const noise = () => {
    if (noiseBuf) return noiseBuf;
    const len = ctx.sampleRate; noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  };
  const env = (g, t, a, peak, dec) => { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); };

  function piano(t, midi, vel, dur) {
    const g = ctx.createGain(); env(g, t, 0.006, vel * 0.16, dur);
    const f = mtof(midi);
    for (const [type, mul, amp] of [['triangle', 1, 1], ['sine', 2, 0.35], ['sine', 3.01, 0.12]]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f * mul;
      const a = ctx.createGain(); a.gain.value = amp; o.connect(a).connect(g);
      o.start(t); o.stop(t + dur + 0.05);
    }
    g.connect(bus);
  }
  function bass(t, midi, dur) {
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = mtof(midi);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700;
    const g = ctx.createGain(); env(g, t, 0.012, 0.5, dur);
    o.connect(f).connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.05);
  }
  function hit(t, freq, q, peak, dec, type = 'bandpass') {
    const s = ctx.createBufferSource(); s.buffer = noise();
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); env(g, t, 0.004, peak, dec);
    s.connect(f).connect(g).connect(bus); s.start(t, Math.random() * 0.5); s.stop(t + dec + 0.05);
  }
  function horn(t, midi, dur, vel) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(midi);
    const vib = ctx.createOscillator(); vib.frequency.value = 5.2;
    const vg = ctx.createGain(); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(mtof(midi) * 0.012, t + Math.min(0.35, dur));
    vib.connect(vg).connect(o.frequency);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 2;
    f.frequency.setValueAtTime(700, t); f.frequency.linearRampToValueAtTime(1900, t + 0.08); f.frequency.linearRampToValueAtTime(1300, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.085 * vel, t + 0.05); g.gain.setValueAtTime(0.085 * vel, t + Math.max(0.06, dur - 0.08));
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(bus);
    o.start(t); vib.start(t); o.stop(t + dur + 0.05); vib.stop(t + dur + 0.05);
  }

  // ---------- Composição de uma canção (AABA, 32 compassos, 2 voltas) ----------
  function compose() {
    const key = NOTES[pick(KEYS)];
    const bpm = 96 + Math.floor(Math.random() * 44);
    const A = pick(PROGS);
    const form = [...A, ...A, ...BRIDGE, ...A]; // 32 compassos
    const bars = [...form, ...form, [[0, 'M6']]];
    // motivo da melodia: 2 compassos de notas do acorde, repetido com variações
    const rhythm = () => {
      const pats = [[0, 1.5, 2, 3], [0, 0.5, 1, 2.5], [0.5, 1, 1.5, 3], [0, 2], [0, 1, 1.5, 2, 3], [1, 1.5, 2.5]];
      return [pick(pats), pick(pats)];
    };
    const motifA = rhythm(); const motifB = rhythm();
    const degA = Array.from({ length: 12 }, () => Math.floor(Math.random() * 5));
    return { key, bpm, bars, motifA, motifB, degA, title: songTitle() };
  }

  let song = null; let barIdx = 0; let nextBar = 0; let timer = null; let running = false; let mode = 'idle';
  let speaking = false; let speakTimer = null;

  function scheduleBar(t0) {
    const spb = 60 / song.bpm; const bar = song.bars[barIdx];
    const sw = spb * 0.66; // colcheia em swing
    const chordAt = (beat) => (bar.length === 2 && beat >= 2 ? bar[1] : bar[0]);
    const last = barIdx === song.bars.length - 1;
    for (let beat = 0; beat < 4; beat++) {
      const t = t0 + beat * spb;
      const [deg, type] = chordAt(beat); const root = 36 + ((song.key + deg) % 12);
      const tones = TYPES[type];
      // contrabaixo a andar
      if (!last || beat === 0) {
        const step = beat === 3 ? root + (Math.random() < 0.5 ? -1 : 1) + 12 * 0 : root + tones[beat % tones.length] + (beat === 2 ? 0 : 0);
        bass(t, beat === 0 ? root : step, last ? spb * 3 : spb * 0.9);
      }
      // piano nos tempos 2 e 4 (e um empurrão de vez em quando)
      if (beat === 1 || beat === 3 || (beat === 0 && last)) {
        const vel = 0.7 + Math.random() * 0.3;
        for (const iv of tones) piano(t, 60 + ((song.key + deg + iv) % 12) - (((song.key + deg + iv) % 12) > 7 ? 12 : 0), vel, last ? 2.5 : spb * 0.7);
      }
      if (!last) {
        // escovas no 2 e 4, prato em swing
        if (beat % 2 === 1) hit(t, 2400, 0.6, 0.12, 0.16);
        hit(t, 7800, 1.2, 0.05, 0.09, 'highpass');
        if (beat % 2 === 1) hit(t + sw, 7800, 1.2, 0.03, 0.06, 'highpass');
        if (beat === 0) hit(t, 120, 1, 0.16, 0.12, 'lowpass');
      }
    }
    // melodia: secções A com o motivo A, ponte com o motivo B; 2.ª volta com mais improviso
    const inBridge = (barIdx % 32) >= 16 && (barIdx % 32) < 24;
    const chorus2 = barIdx >= 32;
    if (!last && !(barIdx % 32 === 15 || barIdx % 32 === 31)) {
      const motif = inBridge ? song.motifB : song.motifA;
      const pat = motif[barIdx % 2];
      pat.forEach((b, i) => {
        const [deg, type] = chordAt(b); const tones = TYPES[type];
        const d = chorus2 && Math.random() < 0.4 ? Math.floor(Math.random() * 4) : song.degA[(barIdx % 2) * 6 + i] % tones.length;
        const midi = 67 + ((song.key + deg + tones[d]) % 12) - (((song.key + deg + tones[d]) % 12) > 9 ? 12 : 0);
        const next = pat[i + 1] != null ? pat[i + 1] : 4;
        const tt = t0 + (Math.floor(b) + (b % 1 ? 0.66 : 0)) * spb;
        horn(tt, midi, Math.max(0.15, (next - b) * spb * 0.9), 0.8 + Math.random() * 0.2);
      });
    } else if (last) {
      horn(t0, 72 + (song.key % 12) - (song.key % 12 > 9 ? 12 : 0), spb * 3, 0.9);
    }
    return t0 + 4 * spb;
  }

  function startSong() {
    song = compose(); barIdx = 0; mode = 'song';
    nextBar = ctx.currentTime + 0.25;
    if (opts.onTrack) opts.onTrack(song.title);
  }
  function talk() {
    mode = 'talk';
    if (opts.onTrack) opts.onTrack(`${HOST.replace(/^o /, '')} ao microfone`);
    const text = `${pick(LINES).replace('{h}', HOST)} A seguir: ${song ? songTitle() : songTitle()}.`;
    const done = () => { clearTimeout(speakTimer); speaking = false; if (running && mode === 'talk') startSong(); };
    const ss = typeof window !== 'undefined' && window.speechSynthesis;
    if (!ss || !window.SpeechSynthesisUtterance || out.gain.value < 0.02) { speakTimer = setTimeout(done, 2500); return; }
    try {
      const u = new SpeechSynthesisUtterance(text);
      const vs = ss.getVoices(); const v = vs.find((x) => /^pt-PT/i.test(x.lang)) || vs.find((x) => /^pt/i.test(x.lang));
      if (v) u.voice = v; u.lang = v ? v.lang : 'pt-PT';
      u.rate = 0.98; u.pitch = 0.8; u.volume = Math.min(1, out.gain.value * 1.6);
      u.onend = done; u.onerror = done;
      speaking = true; ss.speak(u);
      speakTimer = setTimeout(done, 20000);
    } catch (e) { speakTimer = setTimeout(done, 2500); }
  }
  function tick() {
    if (!running || mode !== 'song') return;
    const ahead = ctx.currentTime + 1.6; // à frente: aguenta o ecrã desligado (relógios mais lentos)
    while (song && nextBar < ahead) {
      nextBar = scheduleBar(nextBar);
      barIdx++;
      if (barIdx >= song.bars.length) {
        const wait = Math.max(0, (nextBar - ctx.currentTime) * 1000) + 900;
        mode = 'gap';
        clearTimeout(speakTimer);
        speakTimer = setTimeout(() => { if (running) (Math.random() < 0.7 ? talk() : startSong()); }, wait);
        break;
      }
    }
  }

  return {
    start() {
      if (running) return;
      running = true;
      if (opts.onTrack) opts.onTrack('Rádio Ermo');
      talkFirst();
      timer = setInterval(tick, 250);
    },
    stop() {
      running = false; mode = 'idle';
      clearInterval(timer); timer = null; clearTimeout(speakTimer);
      if (speaking && window.speechSynthesis) { try { window.speechSynthesis.cancel(); } catch (e) { /* nada */ } }
      speaking = false;
      out.gain.cancelScheduledValues(ctx.currentTime); out.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
    },
    setVolume(v) { out.gain.setTargetAtTime(Math.max(0, Math.min(1, v)), ctx.currentTime, 0.05); },
    destroy() { this.stop(); try { crackle.stop(); } catch (e) { /* nada */ } out.disconnect(); },
  };
  // primeira entrada: identificação da estação e logo a seguir a primeira canção
  function talkFirst() { song = null; startSong(); }
}
