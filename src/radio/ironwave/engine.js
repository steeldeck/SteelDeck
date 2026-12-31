// IronWave — Radio System (1923 AM). Motor de áudio da estação, numa só emissão contínua:
//  · músicas de lista.json, a partir da pasta do PC (sem ficheiro → música original gerada)
//  · crossfade de 4 s entre faixas (dois leitores alternados)
//  · efeito AM: passa-banda 300–3200 Hz + saturação analógica quente (pode desligar-se)
//  · estática procedural opcional: chiado, estalidos e assobios de interferência
//  · vinheta a cada 3 faixas: música mais baixa, estática curta e anúncio da estação
//  · locutor pt-PT (Web Speech API ou ficheiros gravados) com "ducking" da música
//  · sinal horário (Europe/Lisbon), noticiário a duas vozes (noticiario.js) e comunicados de alerta com bip
// O AudioContext vem do sintonizador, que só o cria depois de um toque (regras de autoplay).
import { createSynth } from './synth';
import { MUSIC_CACHE } from './offline';
import { faixas, atualizaLista, IRONWAVE_VIGNETTES } from './playlist';
import VOZ from './voz.json';
import { preparaEdicao, marcaLida } from './news';
import { dizHoras, horaFalada } from './noticiario';
import { proximo, inicio, ocupado, festa, vespera, acertaRelogio, MOMENTOS } from './anoNovo';

const DUCK = 0.07; // volume da música enquanto o locutor fala (7%: só de fundo)
const XF = 4; // segundos de crossfade entre faixas
const FILE_GAIN = 1; // ganho das faixas de ficheiro (cada faixa pode ter o seu: campo "gain" na playlist.json)
const PREF = 'iw_fx'; // preferências guardadas: efeito AM e estática
const loadFx = () => ({ am: true, static: false }); // fixo: efeito AM ligado, sem estática (os botões foram retirados)
try { localStorage.removeItem(PREF); } catch (e) { /* sem armazenamento */ }
const saveFx = (fx) => { try { localStorage.setItem(PREF, JSON.stringify(fx)); } catch (e) { /* sem armazenamento */ } };
const TZ = 'Europe/Lisbon';
const TTS_URL = 'https://steeldeck.onrender.com/tts/preview'; // voz Duarte (pt-PT) do servidor da app
const VOICE_CACHE = 'ironwave-voz';
// frases separadas por . ou ? (o ! fica junto: "Atenção! Interrompemos…" é uma gravação só)
const sentences = (t) => String(t).split(/\n+/).flatMap((line) => line.match(/[^.?]+[.?]*/g) || []).map((x) => x.trim()).filter(Boolean);

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const lisbonHour = () => {
  const p = new Intl.DateTimeFormat('pt-PT', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  return { hh: p.find((x) => x.type === 'hour').value, mm: p.find((x) => x.type === 'minute').value };
};

// voz pt-PT do aparelho: masculina/grave por omissão, feminina para as falas da Raquel
function pickVoice(voz = 'duarte') {
  const ss = window.speechSynthesis; if (!ss) return null;
  const vs = ss.getVoices() || [];
  const quer = voz === 'raquel' ? /raquel|joana|fernanda|catarina|maria|\bfemale|mulher|feminin/i : /duarte|joaquim|antonio|antónio|\bmale|homem|masculin/i;
  const male = (l) => l.find((v) => quer.test(v.name)) || l[0] || null;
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
  const baralha = (l) => { const a = l.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // partes da mesma gravação ("serie") ficam por ordem, nos lugares que lhes calharam
  const porOrdem = (l) => { const s = {}; l.forEach((x) => { if (x.serie) (s[x.serie] ||= []).push(x); }); Object.values(s).forEach((v) => v.sort((x, y) => x.src.localeCompare(y.src))); return l.map((x) => (x.serie ? s[x.serie].shift() : x)); };
  // ordem ao acaso em que cada pasta (estilo) tem a mesma vez; não repete a última faixa da volta anterior
  let lastTr = null;
  function shuffled() {
    const g = {}; faixas().forEach((x) => { (g[x.category] ||= []).push(x); });
    // pasta com música a prazo ("ate", ex.: Natal) tem prioridade enquanto durar: duas dela por cada uma das outras, e abre a emissão
    const todos = Object.values(g); const esp = todos.filter((l) => l.some((x) => x.ate)).flat();
    const grupos = esp.length < faixas().length ? todos.filter((l) => !esp.includes(l[0])) : todos; const voltas = Math.max(...grupos.map((l) => l.length));
    const filas = grupos.map((l) => { const f = []; while (f.length < voltas) f.push(...porOrdem(baralha(l))); return f; });
    const a = [];
    for (let i = 0; i < voltas; i++) for (const f of baralha(filas)) if (!a.length || a[a.length - 1].src !== f[i].src || !f[i].src) a.push(f[i]);
    if (esp.length && grupos !== todos) {
      const f = []; while (f.length < a.length * 2) f.push(...porOrdem(baralha(esp)));
      const m = [];
      for (const x of a) { for (const y of f.splice(0, 2)) if (!m.length || m[m.length - 1].src !== y.src) m.push(y); m.push(x); }
      a.splice(0, a.length, ...m);
    }
    if (a.length > 1 && lastTr && a[0].src === lastTr.src) a.push(a.shift());
    lastTr = a[a.length - 1];
    return a;
  }
  let hourTimer = null; let lastHour = null; let vol = 0;
  let horaDita = null; // quando se ouviram as horas pela última vez (sinal gravado ou IA)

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
  function speak(text, voz, ritmo = 1) {
    return new Promise((resolve) => {
      const ss = window.speechSynthesis;
      if (!ss || !window.SpeechSynthesisUtterance) { setTimeout(resolve, 800); return; }
      let done = false; const fin = () => { if (done) return; done = true; clearTimeout(guard); resolve(); };
      const guard = setTimeout(fin, Math.max(5000, text.length * 95)); // há telemóveis que não avisam o fim
      try {
        if (ss.paused) ss.resume();
        const u = new SpeechSynthesisUtterance(text);
        const v = pickVoice(voz); if (v) u.voice = v;
        u.lang = v ? v.lang : 'pt-PT'; u.rate = 0.95 * ritmo; u.pitch = voz === 'raquel' ? 1 : 0.85; u.volume = 1;
        u.onend = fin; u.onerror = fin;
        ss.speak(u);
      } catch (e) { fin(); }
    });
  }
  /** Uma frase: ficheiro gravado (voz.json) → voz Duarte do servidor → voz do aparelho (pt-PT/pt-BR). */
  /** Carrega o áudio de uma peça { text, file, audio }: já gravada → ficheiro → frase gravada (voz.json) → voz Duarte do servidor. */
  async function loadPart(part) {
    const p = typeof part === 'string' ? { text: part } : part;
    if (p.audio) return ctx.decodeAudioData(p.audio.slice(0)).catch(() => null); // já gravada
    const file = p.file || VOZ.frases[p.text];
    let buf = null;
    if (file) buf = await fileBuffer(file);
    if (!buf && running && p.text && !p.voz) buf = await serverBuffer(p.text);
    return buf;
  }
  // texto livre → peças (texto inteiro gravado? senão, frase a frase)
  const toParts = (text) => (VOZ.frases[text] ? [{ text }] : sentences(text).map((t) => ({ text: t })));
  /** Fala com a música em fundo a 18%. Aceita texto ou uma lista de peças { text, file }. */
  function say(what, { before = null } = {}) {
    const parts = Array.isArray(what) ? what : toParts(what);
    const all = parts.map((p) => p.text).filter(Boolean).join(' ');
    const shown = all.length > 260 ? `${all.slice(0, 250).replace(/\s+\S*$/, '')}…` : all; // no ecrã só o início
    const job = queue.then(async () => {
      for (let w = ocupado(agora()); running && w; w = ocupado(agora())) await new Promise((r) => { setTimeout(r, Math.min(w, 5) * 1000); }); // passagem de ano em antena
      if (!running) return;
      speaking = true; duckDown(); if (opts.onSay) opts.onSay(shown);
      await new Promise((r) => setTimeout(r, 450));
      if (before) await before();
      // pede o áudio da peça seguinte enquanto a atual toca (sem silêncios em textos longos)
      let next = parts.length ? loadPart(parts[0]) : null;
      for (let i = 0; i < parts.length; i++) {
        const buf = await next;
        next = i + 1 < parts.length ? loadPart(parts[i + 1]) : null;
        if (!running || noAr) break;
        const p = typeof parts[i] === 'string' ? { text: parts[i] } : parts[i];
        if (p.hora && (buf || window.speechSynthesis)) horaDita = Date.now();
        if (buf) await playBuffer(buf); else if (p.text && (!p.file || p.hora)) await speak(p.text, p.voz, p.ritmo);
        if (running && p.feita) p.feita();
        if (running && p.pausa) await new Promise((r) => setTimeout(r, p.pausa));
      }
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
    let n = 0; let vista = Date.now(); let usada = null;
    await Promise.race([atualizaLista(), new Promise((ok) => { setTimeout(ok, 2500); })]);
    while (running) {
      if (Date.now() - vista > 5 * 60 * 1000) { vista = Date.now(); atualizaLista(); } // músicas novas ou retiradas entram com a rádio ligada
      if (usada !== faixas()) { usada = faixas(); order = []; }
      if (!order.length) order = shuffled(); // ordem aleatória, nova a cada volta
      const tr = order.shift(); n++;
      // vinheta: ao ligar e a cada 3 faixas (estática curta + anúncio, com a música mais baixa)
      if (n === 1 || (n - 1) % 3 === 0) {
        const h = Number(lisbonHour().hh);
        const intro = n === 1 && (h >= 20 || h < 6) && VOZ.apresentacao ? [{ text: VOZ.apresentacao.texto, file: VOZ.apresentacao.ficheiro }] : [];
        say([...intro, ...toParts(pick(IRONWAVE_VIGNETTES))], { before: () => burst() });
      }
      const prev = current;
      let h = tr.src ? await startFile(tr.src, prev ? XF : 0.4, tr.gain || FILE_GAIN) : null;
      if (!running) { if (h) h.stop(); break; }
      if (!h) h = startGen(['jazz', 'swing', 'doowop', 'country', 'ambient'].includes(tr.category) ? tr.category : 'swing'); // sem ficheiro (ou sem rede): versão gerada do mesmo estilo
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

  // ---------- Passagem de ano (anoNovo.js) ----------
  // A gravação é marcada no relógio do áudio com antecedência: sai ao segundo mesmo que os temporizadores do telemóvel se atrasem.
  let desvio = 0; let acertado = 0; let hora = null; const agora = () => Date.now() + desvio; // hora real (servidor), não a do aparelho
  function acerta() {
    if (!vespera(agora()) || Date.now() - acertado < 4 * 60000) return;
    acertado = Date.now(); hora = acertaRelogio().then((d) => { if (d !== null) desvio = d; if (running) passagemDeAno(); });
  }
  let feitos = new Set(); let marcado = null; let noAr = false; let aCarregar = false;
  const larga = () => { if (!marcado) return; marcado.timers.forEach(clearTimeout); marcado.src.onended = null; try { marcado.src.stop(); } catch (e) { /* ainda não tocava */ } if (noAr) duckUp(); marcado = null; noAr = false; };
  async function passagemDeAno() {
    if (hora) await Promise.race([hora, new Promise((ok) => { setTimeout(ok, 5000); })]); // nada vai para o ar antes de saber a hora real
    if (!running || aCarregar) return; // um de cada vez: nunca marca a mesma gravação duas vezes
    if (marcado) { // o áudio parou entretanto (chamada, ecrã)? volta a acertar com o relógio
      const falta = (marcado.quando - agora()) / 1000;
      if (falta < 1.5 || Math.abs(marcado.t - ctx.currentTime - falta) < 0.15) return;
      feitos.delete(marcado.id); larga();
    }
    const p = proximo(agora(), feitos); if (!p) return;
    const l = ligacao; const { m } = p; feitos.add(m.id);
    aCarregar = true; const buf = await fileBuffer(m.file); aCarregar = false;
    if (!running || l !== ligacao) return;
    if (!buf) { feitos.delete(m.id); return; } // sem rede: tenta outra vez daqui a 10 s
    const quando = inicio(m); const falta = (quando - agora()) / 1000; const t = ctx.currentTime + Math.max(0, falta);
    const src = ctx.createBufferSource(); src.buffer = buf; src.connect(voiceGain);
    src.start(t, m.meio && falta < 0 ? -falta : 0);
    const abre = () => { noAr = true; if (voiceSrc) { try { voiceSrc.stop(); } catch (e) { /* já parou */ } } if (window.speechSynthesis) window.speechSynthesis.cancel(); duckDown(); if (opts.onSay) opts.onSay(m.text); };
    marcado = { id: m.id, src, t, quando, timers: [setTimeout(abre, Math.max(0, falta - 0.6) * 1000)] };
    src.onended = () => { marcado = null; if (noAr) duckUp(); noAr = false; if (opts.onSay) opts.onSay(null); };
    if (falta > 1.5) { feitos.delete(m.id); marcado.timers.push(setTimeout(() => feitos.add(m.id), (falta - 1) * 1000)); } // só conta como feito quando for mesmo para o ar
  }

  // ---------- Sinal horário ----------
  function checkHour() {
    if (!running) return;
    acerta(); passagemDeAno();
    const { hh, mm } = lisbonHour();
    // a edição fica pronta antes da hora: o servidor de voz pode demorar um minuto a acordar
    if (Number(mm) >= 53) edicaoPara(String((Number(hh) + 1) % 24).padStart(2, '0'));
    if (mm !== '00' || hh === lastHour) return;
    lastHour = hh;
    if (festa(agora())) return;
    announceHour(hh);
    newsSummary({ hh });
  }
  function announceHour(hh = lisbonHour().hh) {
    return say([{ text: `São ${hh}:00 em Portugal. Estás a ouvir a IronWave.`, file: VOZ.horas[hh], hora: true }], { before: () => pip() });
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
  const LEVELS = { yellow: 'amarelo', orange: 'laranja', red: 'vermelho', amarelo: 'amarelo', laranja: 'laranja', vermelho: 'vermelho', green: 'fim', fim: 'fim', vigilancia: 'vigilancia' };
  const A = VOZ.alerta;
  const norm = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  // distrito (nome do IPMA ou da app) → peça gravada
  function districtPart(d) {
    const n = norm(d);
    const key = /porto santo/.test(n) ? 'porto-santo' : /madeira/.test(n) ? 'madeira' : /ocidental/.test(n) ? 'acores-oc' : /central/.test(n) ? 'acores-ce'
      : /oriental/.test(n) ? 'acores-or' : /viana/.test(n) ? 'viana' : /vila real/.test(n) ? 'vila-real' : /castelo branco/.test(n) ? 'castelo-branco'
      : n.replace(/\s+/g, '-');
    const g = A.distritos[key];
    return g ? { text: `${g.texto}.`, file: g.ficheiro } : { text: `${String(d || '').trim()}.` };
  }
  // tipo de aviso (nome do IPMA ou chave) → peça gravada; níveis altos usam a versão mais forte
  function typeKey(t, lv) {
    const n = norm(t); const hi = lv === 'vermelho'; const mid = lv !== 'amarelo';
    if (!n) return null;
    const direct = A.tipos[n.replace(/\s+/g, '-')] && !['vento', 'mar', 'calor', 'frio'].includes(n) ? n.replace(/\s+/g, '-') : null;
    if (direct) return direct;
    if (/maritim|mar\b/.test(n)) return hi ? 'mar-extrema' : 'mar';
    if (/precipit|chuva/.test(n)) return 'chuva';
    if (/vento/.test(n)) return hi ? 'rajadas' : 'vento';
    if (/neve/.test(n)) return 'neve';
    if (/trovoad/.test(n)) return 'trovoada';
    if (/nevoeiro/.test(n)) return 'nevoeiro';
    if (/quente|calor/.test(n)) return mid ? 'onda-calor' : 'calor';
    if (/frio/.test(n)) return mid ? 'onda-frio' : 'frio';
    if (/poeira/.test(n)) return 'poeiras';
    if (/costeir/.test(n)) return 'costeiro';
    return null;
  }
  const ADVICE = { mar: 'costa', 'mar-extrema': 'costa', costeiro: 'costa', chuva: 'estradas', 'chuva-persistente': 'estradas', vento: 'reduza', rajadas: 'reduza', neve: 'estradas', nevoeiro: 'reduza', 'nevoeiro-gelado': 'reduza' };
  const fecho = (k) => { const g = A.fechos[k]; return g ? { text: g.texto, file: g.ficheiro } : null; };
  /**
   * Interrompe a emissão com um comunicado, montado com as falas gravadas do locutor.
   * @param {'yellow'|'orange'|'red'|'amarelo'|'laranja'|'vermelho'|'fim'|'vigilancia'} level  ('fim' = situação normalizada)
   * @param {string} district  ex.: 'Braga'
   * @param {string} [message] pormenor do IPMA (lido pela voz Duarte), ex.: 'Fortes chuvas das 18h até às 20h.'
   * @param {string} [type]    tipo de aviso do IPMA, ex.: 'Precipitação', 'Vento', 'Agitação Marítima'
   * @returns {boolean} false se a IronWave não estiver a tocar
   */
  function triggerAlert(level, district, message = '', type = '') {
    if (!running) return false;
    const lv = LEVELS[norm(level)] || 'amarelo';
    if (lv === 'fim') { say([fecho('normalidade'), fecho('prossegue')].filter(Boolean)); return true; }
    if (lv === 'vigilancia') { say([fecho('vigilancia'), fecho('novidades')].filter(Boolean)); return true; }
    const abre = A.abre[lv].map((file, i) => ({ file, text: lv === 'vermelho' ? (i ? 'Foi acionado alerta vermelho para' : 'Atenção! Interrompemos a emissão da IronWave para um comunicado urgente.') : `Interrompemos a emissão para avisar que foi acionado alerta ${lv} para` }));
    const tk = typeKey(type, lv); const tp = tk && A.tipos[tk];
    const msg = String(message || '').trim();
    const parts = [...abre, districtPart(district)];
    if (tp) parts.push({ text: `${tp.texto}.`, file: tp.ficheiro });
    if (msg) parts.push(...sentences(msg.replace(/([^.!?])$/, '$1.')).map((t) => ({ text: t })));
    if (lv === 'vermelho') parts.push(fecho('protecao-civil'), fecho('vermelho'));
    else { if (tk && ADVICE[tk]) parts.push(fecho(ADVICE[tk])); parts.push(fecho(lv === 'laranja' ? 'laranja' : 'amarelo')); }
    say(parts.filter(Boolean), { before: () => beep(lv === 'vermelho' ? 'red' : 'yellow') });
    return true;
  }

  // ---------- Noticiário de hora a hora (a seguir ao sinal horário) ----------
  // As falas chegam todas gravadas (news.js). Sem notícias ou sem voz, a música segue como se nada fosse.
  let edicao = null; let newsBusy = false; let ligacao = 0;
  // a voz do aparelho só serve com a app à vista: em segundo plano muitos telemóveis calam-na
  const vozDoAparelho = () => document.visibilityState === 'visible' && !!window.speechSynthesis && (window.speechSynthesis.getVoices() || []).some((v) => /^pt/i.test(v.lang));
  function edicaoPara(hh, ia = true) {
    if (edicao?.hh === hh) return edicao.pronta;
    const l = ligacao;
    edicao = { hh, pronta: preparaEdicao({ hh, ia, vivo: () => running && l === ligacao, aparelho: vozDoAparelho }).catch(() => null) };
    return edicao.pronta;
  }
  const mostra = (text, ms) => { if (!opts.onSay || speaking) return; opts.onSay(text); if (ms) setTimeout(() => { if (!speaking) opts.onSay(null); }, ms); };
  /** Edição à hora certa ({ hh }) ou pedida no botão (sem hh). */
  async function newsSummary({ hh = null } = {}) {
    if (!running || newsBusy) return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false; // sem internet: só música, horas e vinhetas
    newsBusy = true; const l = ligacao; const pedida = Date.now();
    try {
      if (!hh) mostra('A preparar as notícias…');
      const e = await edicaoPara(hh || lisbonHour().hh, !!hh);
      edicao = null;
      if (!running || l !== ligacao) return false;
      if (!e || (hh && Date.now() - pedida > 10 * 60000)) { if (!hh) mostra('Sem notícias novas por agora.', 4000); return false; }
      // a hora só entra se ninguém a disse há pouco; decide-se quando chega a vez de falar
      const falas = e.falas.map((f) => ({ ...f, feita: f.noticia ? () => marcaLida(f.noticia.id) : null }));
      await say(falas, { before: async () => { if (dizHoras(horaDita)) await dizHora(); await burst(); } });
      return true;
    } finally { newsBusy = false; }
  }
  async function dizHora() { // voz do Duarte: a edição abre com a Raquel
    const { hh, mm } = lisbonHour(); const text = horaFalada(hh, mm);
    const buf = await serverBuffer(text);
    if (!running) return;
    horaDita = Date.now();
    if (buf) await playBuffer(buf); else if (vozDoAparelho()) await speak(text);
  }

  // ---------- Boletins: notificações da app lidas em antena (sem spam) ----------
  // Cada aviso só é lido uma vez (memória de 24 h), no mínimo 10 min entre interrupções; o que chega entretanto
  // junta-se no boletim seguinte (máx. 3 avisos); avisos com mais de 30 min já não se leem.
  const SEEN_KEY = 'iw_avisos_lidos'; const GAP = 10 * 60 * 1000; const MAX_AGE = 30 * 60 * 1000;
  const seen = (() => { try { const o = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}'); const t = Date.now(); return Object.fromEntries(Object.entries(o).filter(([, v]) => t - v < 864e5)); } catch { return {}; } })();
  let pending = []; let lastBulletin = 0; let bulletinTimer = null;
  const clean = (x) => String(x || '').replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '').replace(/^\s*ALERTA\s*[—–-]\s*/i, '').replace(/\s*[·•|]\s*/g, ', ').replace(/\s+/g, ' ').trim();
  function bulletin(title, body, tag) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false; // sem internet não há avisos
    const tt = clean(title); const bb = clean(body);
    const id = `${tag || ''}|${tt}|${bb}`.slice(0, 300);
    if (!tt && !bb) return false;
    if (seen[id] || pending.some((p) => p.id === id)) return false;
    seen[id] = Date.now(); try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch { /* sem armazenamento */ }
    pending.push({ id, tt, bb, at: Date.now() });
    scheduleBulletin();
    return true;
  }
  function scheduleBulletin() {
    clearTimeout(bulletinTimer);
    const wait = Math.max(1500, lastBulletin + GAP - Date.now()); // pequena espera: junta avisos que chegam em rajada
    bulletinTimer = setTimeout(flushBulletin, wait);
  }
  function flushBulletin() {
    if (!running) return;
    const now = Date.now();
    const items = pending.filter((p) => now - p.at < MAX_AGE).slice(-3); pending = [];
    if (!items.length) return;
    lastBulletin = now;
    const parts = [{ text: 'Interrompemos a emissão para avisar que', file: A.abre.aviso && A.abre.aviso[0] }];
    items.forEach((it, i) => {
      if (i) parts.push({ text: 'E ainda.' });
      const txt = [it.tt, it.bb].filter(Boolean).join('. ').replace(/([^.!?])$/, '$1.');
      parts.push(...sentences(txt).map((t) => ({ text: t })));
    });
    parts.push(fecho('prossegue'));
    say(parts.filter(Boolean), { before: () => burst() });
  }

  return {
    start() {
      if (running) return;
      running = true; ligacao++; edicao = null; horaDita = null; ducks = 0; duck.gain.value = 1;
      lastHour = lisbonHour().mm === '00' ? lisbonHour().hh : null;
      hourTimer = setInterval(checkHour, 10000);
      clearTimeout(whistleTimer); whistleTimer = setTimeout(whistle, 6000);
      applyFx();
      loop();
      acerta();
      if (vespera(Date.now())) MOMENTOS.forEach((m) => fileBuffer(m.file)); // guarda já no aparelho
      passagemDeAno();
    },
    stop() {
      if (!running) return;
      running = false; larga(); feitos = new Set();
      clearInterval(hourTimer); hourTimer = null;
      clearTimeout(whistleTimer); clearTimeout(bulletinTimer); pending = [];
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
    bulletin,
    newsSummary,
    /** efeito AM e estática (guardados no aparelho) */
    get fx() { return { ...fx }; },
    setFx(next) { Object.assign(fx, next); saveFx(fx); applyFx(); },
    testAnoNovo: () => (running ? say(MOMENTOS.map((m) => ({ text: m.text, file: m.file }))) : null),
    testHour: () => (running ? announceHour() : null),
    destroy() {
      this.stop(); synth.destroy();
      try { stSrc.stop(); } catch (e) { /* nada */ }
      try { out.disconnect(); } catch (e) { /* nada */ }
      players.forEach((p) => p.a.removeAttribute('src'));
    },
  };
}
