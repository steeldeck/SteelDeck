// IronWave — Radio System (1923 AM). Motor de áudio da estação, numa só emissão contínua:
//  · playlist.json (gravações livres do archive.org ou ficheiros locais; sem ficheiro → música original gerada)
//  · crossfade de 4 s entre faixas (dois leitores alternados)
//  · efeito AM: passa-banda 300–3200 Hz + saturação analógica quente (pode desligar-se)
//  · estática procedural opcional: chiado, estalidos e assobios de interferência
//  · vinheta a cada 3 faixas: música mais baixa, estática curta e anúncio da estação
//  · locutor pt-PT (Web Speech API ou ficheiros gravados) com "ducking" da música
//  · sinal horário (Europe/Lisbon) e comunicados de alerta com bip
// O AudioContext vem do sintonizador, que só o cria depois de um toque (regras de autoplay).
import { createSynth } from './synth';
import { MUSIC_CACHE } from './offline';
import { IRONWAVE_PLAYLIST, IRONWAVE_VIGNETTES } from './playlist';
import VOZ from './voz.json';

const DUCK = 0.18; // volume da música enquanto o locutor fala (18%)
const XF = 4; // segundos de crossfade entre faixas
const FILE_GAIN = 1; // ganho das faixas de ficheiro (cada faixa pode ter o seu: campo "gain" na playlist.json)
const PREF = 'iw_fx'; // preferências guardadas: efeito AM e estática
const loadFx = () => { try { return { am: true, static: false, ...JSON.parse(localStorage.getItem(PREF) || '{}') }; } catch (e) { return { am: true, static: false }; } };
const saveFx = (fx) => { try { localStorage.setItem(PREF, JSON.stringify(fx)); } catch (e) { /* sem armazenamento */ } };
const TZ = 'Europe/Lisbon';
const TTS_URL = 'https://steeldeck.onrender.com/tts/preview'; // voz Duarte (pt-PT) do servidor da app
const VOICE_CACHE = 'ironwave-voz';
// frases separadas por . ou ? (o ! fica junto: "Atenção! Interrompemos…" é uma gravação só)
const sentences = (t) => (String(t).match(/[^.?]+[.?]*/g) || []).map((x) => x.trim()).filter(Boolean);

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const lisbonHour = () => {
  const p = new Intl.DateTimeFormat('pt-PT', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  return { hh: p.find((x) => x.type === 'hour').value, mm: p.find((x) => x.type === 'minute').value };
};

// voz pt-PT, de preferência masculina/grave
function pickVoice() {
  const ss = window.speechSynthesis; if (!ss) return null;
  const vs = ss.getVoices() || [];
  const male = (l) => l.find((v) => /duarte|joaquim|antonio|antónio|male|homem|masculin/i.test(v.name)) || l[0] || null;
  return male(vs.filter((v) => /^pt[-_]PT/i.test(v.lang))) || male(vs.filter((v) => /^pt[-_]BR/i.test(v.lang))) || male(vs.filter((v) => /^pt/i.test(v.lang)));
}
if (typeof window !== 'undefined' && window.speechSynthesis) { try { window.speechSynthesis.getVoices(); } catch (e) { /* carrega a lista */ } }

/**
 * @param {AudioContext} ctx
 * @param {AudioNode} dest
 * @param {{ onTrack?: (t: {title: string, artist: string, category: string}) => void, onSay?: (text: string|null) => void }} [opts]
 */
export function createIronWave(ctx, dest, opts = {}) {
  // cadeia: música → duck → passa-altos 300 → passa-baixos 3200 → saturação → volume → saída
  const duck = ctx.createGain(); duck.gain.value = 1;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 300; hp.Q.value = 0.7;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200; lp.Q.value = 0.9;
  const sat = ctx.createWaveShaper();
  const warm = new Float32Array(1024); const flat = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; warm[i] = Math.tanh(x * 1.6) / Math.tanh(1.6); flat[i] = x; }
  const fx = loadFx();
  function applyFx() {
    const t = ctx.currentTime;
    hp.frequency.setTargetAtTime(fx.am ? 300 : 20, t, 0.08);
    lp.frequency.setTargetAtTime(fx.am ? 3200 : 20000, t, 0.08);
    sat.curve = fx.am ? warm : flat;
    staticGain.gain.setTargetAtTime(fx.static ? 1 : 0, t, 0.2);
  }
  const out = ctx.createGain(); out.gain.value = 0;
  const pre = ctx.createGain(); pre.gain.value = 1.4; // a síntese sai baixa: compensa
  duck.connect(hp).connect(lp).connect(sat).connect(out).connect(dest);

  const synth = createSynth(ctx, pre); pre.connect(duck);

  // Dois leitores de ficheiros alternados (para o crossfade), ligados ao mesmo filtro
  const players = [0, 1].map(() => {
    const a = new Audio(); a.preload = 'auto'; a.crossOrigin = 'anonymous';
    const g = ctx.createGain(); g.gain.value = 0; g.connect(duck);
    let node = null;
    return { a, g, wire() { if (!node) node = ctx.createMediaElementSource(a); node.connect(g); } };
  });
  let turn = 0;

  // estática procedural (opcional): ruído rosa com respiração lenta, estalidos e assobios de interferência
  const staticGain = ctx.createGain(); staticGain.gain.value = 0; staticGain.connect(hp);
  const stb = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate); const sd = stb.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < sd.length; i++) {
    const w = Math.random() * 2 - 1; b0 = 0.997 * b0 + w * 0.029; b1 = 0.985 * b1 + w * 0.032; b2 = 0.95 * b2 + w * 0.048;
    const breath = 0.6 + 0.4 * Math.sin((i / sd.length) * Math.PI * 2 * 3);
    sd[i] = (b0 + b1 + b2 + w * 0.02) * 0.09 * breath + (Math.random() < 0.0007 ? (Math.random() * 2 - 1) * 0.35 : 0);
  }
  const stSrc = ctx.createBufferSource(); stSrc.buffer = stb; stSrc.loop = true; stSrc.connect(staticGain); stSrc.start();
  let whistleTimer = null;
  function whistle() { // assobio de heterodino a deslizar, de vez em quando
    if (fx.static && running) {
      const t = ctx.currentTime; const o = ctx.createOscillator(); o.type = 'sine';
      const f0 = 900 + Math.random() * 1800; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 + (Math.random() - 0.5) * 900, t + 2.5);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.012, t + 0.8); g.gain.linearRampToValueAtTime(0.0001, t + 2.6);
      o.connect(g).connect(staticGain); o.start(t); o.stop(t + 2.7);
    }
    whistleTimer = setTimeout(whistle, 9000 + Math.random() * 14000);
  }
  applyFx();

  let running = false; let order = [];
  // baralha sem repetir a última faixa da volta anterior no início da seguinte
  let lastTr = null;
  function shuffled() {
    const a = IRONWAVE_PLAYLIST.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    if (a.length > 1 && a[0] === lastTr) a.push(a.shift());
    lastTr = a[a.length - 1];
    return a;
  }
  let hourTimer = null; let lastHour = null; let vol = 0;

  // ---------- Ducking ----------
  let ducks = 0;
  const duckDown = () => { ducks++; duck.gain.cancelScheduledValues(ctx.currentTime); duck.gain.setTargetAtTime(DUCK, ctx.currentTime, 0.15); };
  const duckUp = () => { ducks = Math.max(0, ducks - 1); if (!ducks) { duck.gain.cancelScheduledValues(ctx.currentTime); duck.gain.setTargetAtTime(1, ctx.currentTime, 0.35); } };

  // ---------- Locutor (uma fala de cada vez, por ordem) ----------
  let queue = Promise.resolve(); let speaking = false;
  // voz: buffers tocados pelo filtro de rádio (não passam pelo ducking)
  const voiceGain = ctx.createGain(); voiceGain.gain.value = 1.5; voiceGain.connect(hp);
  let voiceSrc = null;
  async function fileBuffer(path) {
    const url = new URL(path, location.href).href;
    let r = null;
    try { const c = await caches.open(VOICE_CACHE); r = await c.match(url); if (!r) { r = await fetch(url); if (r.ok) await c.put(url, r.clone()); } } catch (e) { try { r = await fetch(url); } catch (e2) { r = null; } }
    if (!r || !r.ok) return null;
    return ctx.decodeAudioData(await r.arrayBuffer()).catch(() => null);
  }
  async function serverBuffer(text) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
    const key = `${TTS_URL}?t=${encodeURIComponent(text)}`;
    try {
      const c = typeof caches !== 'undefined' ? await caches.open(VOICE_CACHE) : null;
      let r = c ? await c.match(key) : null;
      if (!r) {
        const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 15000);
        r = await fetch(TTS_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, voice: 'duarte', speed: 1 }), signal: ctl.signal }).finally(() => clearTimeout(tm));
        if (!r.ok) return null;
        if (c) await c.put(key, r.clone());
      }
      return ctx.decodeAudioData(await r.arrayBuffer()).catch(() => null);
    } catch (e) { return null; }
  }
  function playBuffer(buf) {
    return new Promise((resolve) => {
      const s2 = ctx.createBufferSource(); s2.buffer = buf; s2.connect(voiceGain); voiceSrc = s2;
      s2.onended = () => { voiceSrc = null; resolve(true); };
      s2.start();
    });
  }
  function speak(text) {
    return new Promise((resolve) => {
      const ss = window.speechSynthesis;
      if (!ss || !window.SpeechSynthesisUtterance) { setTimeout(resolve, 800); return; }
      let done = false; const fin = () => { if (done) return; done = true; clearTimeout(guard); resolve(); };
      const guard = setTimeout(fin, Math.max(5000, text.length * 95)); // há telemóveis que não avisam o fim
      try {
        if (ss.paused) ss.resume();
        const u = new SpeechSynthesisUtterance(text);
        const v = pickVoice(); if (v) u.voice = v;
        u.lang = v ? v.lang : 'pt-PT'; u.rate = 0.95; u.pitch = 0.85; u.volume = 1;
        u.onend = fin; u.onerror = fin;
        ss.speak(u);
      } catch (e) { fin(); }
    });
  }
  /** Uma frase: ficheiro gravado (voz.json) → voz Duarte do servidor → voz do aparelho (pt-PT/pt-BR). */
  async function sayOne(text) {
    const file = VOZ.frases[text];
    let buf = file ? await fileBuffer(file) : null;
    if (!buf && running) buf = await serverBuffer(text);
    if (!running) return;
    if (buf) await playBuffer(buf); else await speak(text);
  }
  /** Fala (frase a frase) com a música em fundo a 18%. Os buffers da frase seguinte pedem-se enquanto a anterior toca. */
  function say(text, { before = null } = {}) {
    const job = queue.then(async () => {
      if (!running) return;
      speaking = true; duckDown(); if (opts.onSay) opts.onSay(text);
      await new Promise((r) => setTimeout(r, 450));
      if (before) await before();
      const parts = VOZ.frases[text] ? [text] : sentences(text); // texto inteiro gravado? senão, frase a frase
      for (const s1 of parts) { if (!running) break; await sayOne(s1); }
      speaking = false; if (opts.onSay) opts.onSay(null);
      await new Promise((r) => setTimeout(r, 250));
      duckUp();
    });
    queue = job.catch(() => {});
    return job;
  }

  // bip retro de alerta (não passa pelo ducking, passa pelo filtro de rádio)
  function beep(level) {
    const t = ctx.currentTime + 0.05;
    const tones = level === 'red' ? [880, 660, 880, 660, 880] : [740, 990, 740];
    tones.forEach((f, i) => {
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f;
      const g = ctx.createGain(); const s = t + i * 0.22;
      g.gain.setValueAtTime(0.0001, s); g.gain.linearRampToValueAtTime(0.12, s + 0.01); g.gain.setValueAtTime(0.12, s + 0.16); g.gain.linearRampToValueAtTime(0.0001, s + 0.19);
      o.connect(g).connect(hp); o.start(s); o.stop(s + 0.2);
    });
    // rajada de estática antes da voz
    const n = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate); const d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const s = ctx.createBufferSource(); s.buffer = n; const g = ctx.createGain(); g.gain.value = 0.18;
    s.connect(g).connect(hp); s.start(t + tones.length * 0.22);
    return new Promise((r) => setTimeout(r, (tones.length * 0.22 + 0.5) * 1000));
  }

  // ---------- Playlist (uma emissão contínua, com crossfade) ----------
  // Ficheiros da própria app (audio/ironwave/...) ficam guardados no aparelho (Cache API) e tocam sem internet.
  // O service worker não toca em pedidos de áudio, por isso a cache é feita aqui, à parte.
  async function resolveSrc(src) {
    if (/^(https?:|blob:|data:)/.test(src) || typeof caches === 'undefined') return { url: src, blob: false };
    const abs = new URL(src, location.href).href;
    try {
      const c = await caches.open(MUSIC_CACHE);
      let r = await c.match(abs);
      if (!r) { r = await fetch(abs); if (!r.ok) return null; await c.put(abs, r.clone()); }
      return { url: URL.createObjectURL(await r.blob()), blob: true };
    } catch (e) { return null; } // sem rede e sem cópia: a faixa passa a ser gerada
  }
  // Cada faixa devolve { cue, fadeOut }: cue resolve quando é altura de entrar a seguinte.
  async function startFile(src0, fadeIn, gain = FILE_GAIN) {
    const res = await resolveSrc(src0);
    if (!res || !running) return null;
    const src = res.url;
    const free = () => { if (res.blob) setTimeout(() => URL.revokeObjectURL(src), 1000); };
    return new Promise((resolve) => {
      const p = players[turn]; turn = 1 - turn;
      try { p.wire(); } catch (e) { resolve(null); return; }
      const a = p.a; let started = false; let cueFn = null; let last = 0; let lastMove = Date.now();
      const cue = new Promise((r) => { cueFn = r; });
      const off = () => { a.ontimeupdate = null; a.onended = null; a.onerror = null; a.onplaying = null; clearInterval(watch); clearTimeout(loadT); };
      const offFree = () => { off(); free(); };
      const fail = () => { offFree(); if (!started) resolve(null); else cueFn(); };
      a.onerror = fail;
      a.onended = () => { offFree(); cueFn(); };
      a.ontimeupdate = () => {
        if (a.currentTime !== last) { last = a.currentTime; lastMove = Date.now(); }
        if (a.duration && a.duration - a.currentTime <= XF) { a.ontimeupdate = null; cueFn(); }
      };
      a.onplaying = () => {
        if (started) return; started = true; clearTimeout(loadT);
        const t = ctx.currentTime; p.g.gain.cancelScheduledValues(t); p.g.gain.setValueAtTime(0.0001, t); p.g.gain.linearRampToValueAtTime(gain, t + fadeIn);
        resolve({
          cue,
          fadeOut(sec) {
            const t2 = ctx.currentTime; p.g.gain.cancelScheduledValues(t2); p.g.gain.setValueAtTime(p.g.gain.value, t2); p.g.gain.linearRampToValueAtTime(0, t2 + sec);
            setTimeout(() => { if (p.g.gain.value < 0.01) { offFree(); a.pause(); } }, sec * 1000 + 200);
          },
          stop() { offFree(); a.pause(); p.g.gain.cancelScheduledValues(ctx.currentTime); p.g.gain.value = 0; },
        });
      };
      // rede lenta: 12 s para começar; depois, se parar 15 s, passa à seguinte
      const loadT = setTimeout(fail, 12000);
      const watch = setInterval(() => { if (started && !a.paused && Date.now() - lastMove > 15000) fail(); }, 3000);
      a.src = src;
      a.play().catch(fail);
    });
  }
  function startGen(category) {
    const done = synth.play(category || 'swing');
    return { cue: done, fadeOut() {}, stop() { synth.stop(); } };
  }
  let current = null;
  async function loop() {
    let n = 0;
    while (running) {
      if (!order.length) order = shuffled(); // ordem aleatória, nova a cada volta
      const tr = order.shift(); n++;
      // vinheta: ao ligar e a cada 3 faixas (estática curta + anúncio, com a música mais baixa)
      if (n === 1 || (n - 1) % 3 === 0) {
        say(pick(IRONWAVE_VIGNETTES), { before: () => burst() });
      }
      const prev = current;
      let h = tr.src ? await startFile(tr.src, prev ? XF : 0.4, tr.gain || FILE_GAIN) : null;
      if (!running) { if (h) h.stop(); break; }
      if (!h) h = startGen(tr.category); // sem ficheiro (ou sem rede): versão gerada do mesmo estilo
      if (prev) prev.fadeOut(XF);
      current = h;
      if (opts.onTrack) opts.onTrack(tr);
      await h.cue;
    }
  }
  // estática curta antes do anúncio
  function burst() {
    const t = ctx.currentTime + 0.02;
    const n = ctx.createBuffer(1, ctx.sampleRate * 0.7, ctx.sampleRate); const d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((i / d.length) * Math.PI);
    const s2 = ctx.createBufferSource(); s2.buffer = n; const g = ctx.createGain(); g.gain.value = 0.16;
    s2.connect(g).connect(hp); s2.start(t);
    return new Promise((r) => setTimeout(r, 750));
  }

  // ---------- Sinal horário ----------
  function checkHour() {
    if (!running) return;
    const { hh, mm } = lisbonHour();
    if (mm !== '00' || hh === lastHour) return;
    lastHour = hh;
    announceHour(hh);
  }
  function announceHour(hh = lisbonHour().hh) {
    return say(`São ${hh}:00 em Portugal. Estás a ouvir a IronWave, 1923 AM.`, { before: () => pip() });
  }
  // sinal horário: três pips curtos e um longo
  function pip() {
    const t = ctx.currentTime + 0.05;
    [0, 1, 2, 3].forEach((i) => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 1000;
      const g = ctx.createGain(); const s = t + i * 0.5; const len = i === 3 ? 0.5 : 0.1;
      g.gain.setValueAtTime(0.0001, s); g.gain.linearRampToValueAtTime(0.2, s + 0.005); g.gain.setValueAtTime(0.2, s + len - 0.01); g.gain.linearRampToValueAtTime(0.0001, s + len);
      o.connect(g).connect(hp); o.start(s); o.stop(s + len + 0.02);
    });
    return new Promise((r) => setTimeout(r, 2200));
  }

  // ---------- Comunicados de alerta ----------
  const LEVELS = { yellow: 'amarelo', orange: 'laranja', red: 'vermelho', amarelo: 'amarelo', laranja: 'laranja', vermelho: 'vermelho' };
  /**
   * Interrompe a emissão com um comunicado.
   * @param {'yellow'|'orange'|'red'|'amarelo'|'laranja'|'vermelho'} level
   * @param {string} district  ex.: 'Braga'
   * @param {string} [message] ex.: 'Fortes chuvas das 18h até às 20h.'
   * @returns {boolean} false se a IronWave não estiver a tocar
   */
  function triggerAlert(level, district, message = '') {
    if (!running) return false;
    const lv = LEVELS[String(level).toLowerCase()] || 'amarelo';
    const msg = message ? ` ${String(message).trim().replace(/([^.!?])$/, '$1.')}` : '';
    const text = lv === 'vermelho'
      ? `Atenção! Interrompemos a emissão da IronWave para um comunicado urgente. Foi acionado alerta vermelho para ${district}.${msg} Procure abrigo imediatamente.`
      : `Interrompemos a emissão para avisar que foi acionado alerta ${lv} para ${district}.${msg} Mantenha-se em segurança.`;
    say(text, { before: () => beep(lv === 'vermelho' ? 'red' : 'yellow') });
    return true;
  }

  return {
    start() {
      if (running) return;
      running = true; ducks = 0; duck.gain.value = 1;
      lastHour = lisbonHour().mm === '00' ? lisbonHour().hh : null;
      hourTimer = setInterval(checkHour, 10000);
      clearTimeout(whistleTimer); whistleTimer = setTimeout(whistle, 6000);
      applyFx();
      loop();
    },
    stop() {
      if (!running) return;
      running = false;
      clearInterval(hourTimer); hourTimer = null;
      clearTimeout(whistleTimer);
      synth.stop();
      if (current) { current.stop(); current = null; }
      players.forEach((p) => { p.a.pause(); p.g.gain.value = 0; });
      if (voiceSrc) { try { voiceSrc.stop(); } catch (e) { /* já parou */ } voiceSrc = null; }
      if (speaking && window.speechSynthesis) { try { window.speechSynthesis.cancel(); } catch (e) { /* nada */ } }
      speaking = false; queue = Promise.resolve(); ducks = 0;
      if (opts.onSay) opts.onSay(null);
      out.gain.cancelScheduledValues(ctx.currentTime); out.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
    },
    /** volume da estação (0–1): botão de volume × sintonia */
    setVolume(v) { vol = Math.max(0, Math.min(1, v)); out.gain.setTargetAtTime(vol, ctx.currentTime, 0.05); },
    get running() { return running; },
    triggerAlert,
    /** efeito AM e estática (guardados no aparelho) */
    get fx() { return { ...fx }; },
    setFx(next) { Object.assign(fx, next); saveFx(fx); applyFx(); },
    testHour: () => (running ? announceHour() : null),
    destroy() {
      this.stop(); synth.destroy();
      try { stSrc.stop(); } catch (e) { /* nada */ }
      try { out.disconnect(); } catch (e) { /* nada */ }
      players.forEach((p) => p.a.removeAttribute('src'));
    },
  };
}
