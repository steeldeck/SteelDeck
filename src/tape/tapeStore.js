// TAPE-pB — estado central (isPlaying, velocidade, voz, LEDs, trabalho em curso) + motores + leitor.
// Motores, por esta ordem (modo AUTO):
//   1. PC de casa  — servidor Alloy-C no PC (túnel HTTPS descoberto pelo Gist): Piper offline, texto privado.
//   2. Render      — servidor por omissão: edge-tts (online; a UI avisa que o texto sai para a internet) ou Piper.
//   3. Browser     — sem servidor: voz do próprio aparelho (Web Speech API, pt-PT), 100% offline.
import { useSyncExternalStore } from 'react';
import { backendUrl, findHome } from '@/alloy/backend';
import { saveBook, getAudio, savePos, persist } from './tapeDb';
import { t } from '@/i18n';

const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } };
export const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];
export const VOICES = [['tugao', 'Tugão'], ['raquel', 'Raquel'], ['duarte', 'Duarte']];
const ONLINE_VOICES = ['raquel', 'duarte']; // edge-tts: o texto vai para a Microsoft

let state = {
  isPlaying: false, speed: load('tape_speed', 1), vol: load('tape_vol', 80), voice: load('tape_voice', 'tugao'),
  quality: load('tape_quality', 'bunker'), format: load('tape_format', 'mp3'), stereo: load('tape_stereo', false),
  mode: load('tape_mode', 'auto'), // auto | pc | render | browser
  servers: { pc: null, render: null, checking: false }, // { url, health } | null
  engine: '', // pc | render | browser (último usado)
  leds: { extract: 'off', synth: 'off', ready: 'off' }, // off | on | done | error
  job: null, msg: null, // job: { id, base, pct, phase } · msg: { text, err }
  book: null, ch: 0, time: 0, preview: false, src: '', lib: false,
};
const subs = new Set();
const set = (p) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
export const getTape = () => state;
export const useTape = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state);
export const say = (text, err = false) => { set({ msg: { text, err } }); clearTimeout(say.t); say.t = setTimeout(() => set({ msg: null }), err ? 7000 : 4000); };
const led = (k, v) => set({ leds: { ...state.leds, [k]: v } });

export const setSpeed = (v) => { save('tape_speed', v); set({ speed: v }); audio && (audio.playbackRate = v); if (speech.active) speech.restart(); };
export const setVol = (v) => { const x = Math.max(0, Math.min(100, Math.round(v))); save('tape_vol', x); set({ vol: x }); audio && (audio.volume = x / 100); };
export const setVoice = (v) => { save('tape_voice', v); set({ voice: v }); };
export const setQuality = (q) => { save('tape_quality', q); set({ quality: q }); };
export const setFormat = (f) => { save('tape_format', f); set({ format: f }); };
export const setStereo = (b) => { save('tape_stereo', b); set({ stereo: b }); };
export const setMode = (m) => { save('tape_mode', m); set({ mode: m }); };
export const isOnlineVoice = (v = state.voice) => ONLINE_VOICES.includes(v);
const token = () => load('tape_token', '');
export const setToken = (v) => save('tape_token', String(v || '').trim());
const hdrs = () => ({ 'content-type': 'application/json', ...(token() ? { 'X-Api-Token': token() } : {}) });

// ---------- motores ----------
async function ttsHealth(base) {
  try { const r = await fetch(`${base}/tts/health`, { cache: 'no-store', signal: AbortSignal.timeout(7000) }); return r.ok ? await r.json() : null; } catch { return null; }
}
export async function probeServers() {
  set({ servers: { ...state.servers, checking: true } });
  const [home, rh] = await Promise.all([findHome().catch(() => ''), backendUrl() ? ttsHealth(backendUrl()) : null]);
  const ph = home ? await ttsHealth(home) : null;
  set({ servers: { pc: ph ? { url: home, health: ph } : null, render: rh ? { url: backendUrl(), health: rh } : null, checking: false } });
  return state.servers;
}
/** Motor para a voz atual: { kind: 'pc'|'render'|'browser', base? } */
export async function pickEngine() {
  if (state.mode === 'browser' || !navigator.onLine) return { kind: 'browser' };
  const s = state.servers.pc || state.servers.render ? state.servers : await probeServers();
  const can = (srv) => srv?.health?.voices?.includes(state.voice);
  if ((state.mode === 'auto' || state.mode === 'pc') && can(s.pc)) return { kind: 'pc', base: s.pc.url };
  if ((state.mode === 'auto' || state.mode === 'render') && can(s.render)) return { kind: 'render', base: s.render.url };
  return { kind: 'browser' };
}
export const engineLabel = (k) => ({ pc: t('PC local'), render: 'Render', browser: t('Browser offline') }[k] || '—');

// ---------- leitor: <audio> (livros com áudio, pré-escuta do servidor) ----------
let audio = null; let actx = null; let analyser = null; let posT = 0;
function ensureAudio() {
  if (audio) return audio;
  audio = new Audio(); audio.preload = 'auto'; audio.volume = state.vol / 100;
  audio.addEventListener('play', () => set({ isPlaying: true, src: 'audio' }));
  audio.addEventListener('pause', () => { set({ isPlaying: false }); storePos(); });
  audio.addEventListener('ended', () => { set({ isPlaying: false, preview: false }); storePos(); });
  audio.addEventListener('error', () => { if (audio.src) { set({ isPlaying: false }); say(t('Não foi possível tocar este áudio.'), true); } });
  audio.addEventListener('timeupdate', () => {
    const b = state.book; const tt = audio.currentTime;
    const ch = b?.kind === 'audio' && !state.preview ? Math.max(0, b.chapters.findLastIndex((c) => (c.start || 0) <= tt + 0.25)) : state.ch;
    set({ time: tt, ch });
    if (Date.now() - posT > 5000) storePos();
  });
  return audio;
}
// analisador (VU, onda CRT): ligado ao <audio> na primeira reprodução (precisa de um gesto do utilizador)
export function getAnalyser() {
  if (analyser || !audio) return analyser;
  try {
    const AC = window.AudioContext || window.webkitAudioContext; actx = new AC();
    const src = actx.createMediaElementSource(audio); analyser = actx.createAnalyser(); analyser.fftSize = 1024;
    src.connect(analyser); analyser.connect(actx.destination);
  } catch { analyser = null; }
  return analyser;
}
const resumeCtx = () => actx?.state === 'suspended' && actx.resume().catch(() => {});
function storePos() {
  posT = Date.now(); const b = state.book; if (!b || state.preview) return;
  savePos(b.id, b.kind === 'audio' ? { ch: state.ch, t: audio?.currentTime || 0 } : { ch: state.ch, sent: speech.sent });
}

// ---------- leitor: Web Speech (modo browser) ----------
const speech = {
  active: false, sent: 0, sents: [], gen: 0, startedAt: 0, base: 0,
  voice() { const vs = speechSynthesis.getVoices(); const pt = vs.filter((v) => /^pt[-_]PT/i.test(v.lang)); const want = { raquel: /raquel|joana|female|feminin/i, duarte: /duarte|male|mascul/i }[state.voice]; return (want && pt.find((v) => want.test(v.name))) || pt[0] || vs.find((v) => /^pt/i.test(v.lang)) || null; },
  load(text, sent = 0) { this.sents = text.match(/[^.!?…\n]+[.!?…]*[\s»"”)]*|\n+/g)?.map((s) => s.trim()).filter(Boolean) || [text]; this.sent = Math.min(sent, Math.max(0, this.sents.length - 1)); },
  play() {
    if (!('speechSynthesis' in window)) { say(t('Este browser não tem voz offline (Web Speech).'), true); return; }
    this.active = true; const g = ++this.gen; speechSynthesis.cancel();
    const next = () => {
      if (g !== this.gen) return;
      if (this.sent >= this.sents.length) { this.onEnd(); return; }
      const u = new SpeechSynthesisUtterance(this.sents[this.sent]);
      u.lang = 'pt-PT'; u.rate = state.speed; u.volume = state.vol / 100; const v = this.voice(); if (v) u.voice = v;
      u.onend = () => { if (g !== this.gen) return; this.sent++; storePos(); next(); };
      u.onerror = (e) => { if (g !== this.gen || e.error === 'interrupted' || e.error === 'canceled') return; this.sent++; next(); };
      speechSynthesis.speak(u);
    };
    this.startedAt = performance.now(); set({ isPlaying: true, src: 'speech' }); clock(true); next();
  },
  pause() { this.gen++; speechSynthesis.cancel(); this.active = false; clock(false); this.base = state.time; set({ isPlaying: false }); storePos(); }, // retoma na frase atual
  restart() { if (state.isPlaying) this.play(); },
  onEnd() {
    this.active = false; clock(false); set({ isPlaying: false });
    const b = state.book;
    if (state.preview || !b || b.kind !== 'voz') { set({ preview: false }); return; }
    if (state.ch + 1 < b.chapters.length) { set({ ch: state.ch + 1 }); this.load(b.chapters[state.ch].text, 0); this.play(); }
  },
};
// contador do modo voz (o Web Speech não diz o tempo: soma-se enquanto fala; o relógio só corre a tocar)
let clockT = 0;
const clock = (on) => { clearInterval(clockT); clockT = on ? setInterval(() => { if (speech.active && state.isPlaying) set({ time: state.time + 0.25 }); }, 250) : 0; };

// ---------- controlos ----------
export function play() {
  const b = state.book;
  if (!b && !state.preview) { say(t('Converte um texto ou abre um livro da audioteca.')); return; }
  if (b?.kind === 'voz' && !state.preview) { if (!speech.sents.length) speech.load(b.chapters[state.ch]?.text || '', b.pos?.sent || 0); speech.play(); return; }
  ensureAudio(); getAnalyser(); resumeCtx();
  audio.playbackRate = state.speed;
  audio.play().catch(() => say(t('Toca outra vez em PLAY para começar.'), true));
}
export function pause() { if (speech.active) speech.pause(); else audio?.pause(); }
export const toggle = () => (state.isPlaying ? pause() : play());
export function stopAll() { speech.gen++; speech.active = false; clock(false); try { speechSynthesis.cancel(); } catch { /* */ } audio?.pause(); set({ isPlaying: false, preview: false }); }
export function seek(delta) {
  const b = state.book; if (!b) return;
  if (b.kind === 'audio') { ensureAudio(); audio.currentTime = Math.max(0, Math.min((audio.duration || b.duration || 0) - 0.5, audio.currentTime + delta)); return; }
  const step = Math.max(1, Math.round(Math.abs(delta) / 5)); // modo voz: ~5 s por frase
  speech.sent = Math.max(0, Math.min(speech.sents.length - 1, speech.sent + Math.sign(delta) * step)); if (state.isPlaying) speech.play(); else storePos();
}
export function goChapter(i) {
  const b = state.book; if (!b) return; const k = Math.max(0, Math.min(b.chapters.length - 1, i));
  if (b.kind === 'audio') { ensureAudio(); audio.currentTime = b.chapters[k].start || 0; set({ ch: k }); if (!state.isPlaying) play(); return; }
  set({ ch: k, time: 0 }); speech.load(b.chapters[k].text, 0); speech.play();
}
export const prev = () => goChapter(state.ch - (state.book?.kind === 'audio' && state.time - (state.book.chapters[state.ch]?.start || 0) > 3 ? 0 : 1));
export const next = () => goChapter(state.ch + 1);

/** Abre um livro da audioteca (sem tocar). */
export async function openBook(book) {
  stopAll();
  set({ book, ch: book.pos?.ch || 0, time: book.pos?.t || 0, preview: false, leds: { ...state.leds, ready: 'done' } });
  if (book.kind === 'audio') {
    const blob = await getAudio(book.id); if (!blob) { say(t('O áudio deste livro já não está no aparelho.'), true); return; }
    ensureAudio(); if (audio.src?.startsWith('blob:')) URL.revokeObjectURL(audio.src);
    audio.src = URL.createObjectURL(blob); audio.currentTime = book.pos?.t || 0; audio.playbackRate = state.speed;
  } else speech.load(book.chapters[state.ch]?.text || '', book.pos?.sent || 0);
}

// ---------- pré-escuta ----------
export async function preview(text) {
  const txt = String(text || '').trim(); if (!txt) { say(t('Escreve um texto ou carrega um PDF primeiro.')); return; }
  stopAll(); const eng = await pickEngine(); set({ engine: eng.kind });
  if (eng.kind === 'browser') { set({ preview: true }); speech.load(txt.slice(0, 260), 0); speech.play(); return; }
  try {
    led('synth', 'on');
    const r = await fetch(`${eng.base}/tts/preview`, { method: 'POST', headers: hdrs(), body: JSON.stringify({ text: txt.slice(0, 400), voice: state.voice }), signal: AbortSignal.timeout(90000) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || `HTTP ${r.status}`);
    const blob = await r.blob(); ensureAudio(); if (audio.src?.startsWith('blob:')) URL.revokeObjectURL(audio.src);
    audio.src = URL.createObjectURL(blob); set({ preview: true, time: 0 }); led('synth', 'off'); play();
  } catch (e) {
    led('synth', 'error'); say(`${t('Pré-escuta no servidor falhou')}: ${e.message}. ${t('A usar a voz do aparelho.')}`, true);
    set({ engine: 'browser', preview: true }); speech.load(txt.slice(0, 260), 0); speech.play();
  }
}

// ---------- conversão ----------
let pollT = null;
export async function convert({ title, chapters }) {
  if (state.job) { say(t('Já há uma conversão em curso.')); return; }
  const chs = (chapters || []).filter((c) => c.text?.trim()); if (!chs.length) { say(t('Escreve um texto ou carrega um PDF primeiro.')); return; }
  stopAll(); persist();
  const name = (title || chs[0].title || 'Audiobook').slice(0, 120);
  const eng = await pickEngine(); set({ engine: eng.kind });
  const id = `b${Date.now().toString(36)}`;
  if (eng.kind === 'browser') { // sem servidor: guarda o texto e lê com a voz do aparelho
    const book = await saveBook({ id, title: name, created: Date.now(), kind: 'voz', engine: 'browser', voice: state.voice, chapters: chs, pos: { ch: 0, sent: 0 } });
    led('synth', 'done'); led('ready', 'done'); say(t('Guardado na audioteca. Vai ser lido pela voz do aparelho (offline).'));
    await openBook(book); return;
  }
  led('synth', 'on'); led('ready', 'off');
  try {
    const body = { title: name, voice: state.voice, format: state.format, bitrate: state.quality === 'hq' ? 128 : 64, channels: state.stereo ? 2 : 1, chapters: chs };
    const r = await fetch(`${eng.base}/tts/job`, { method: 'POST', headers: hdrs(), body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.detail || `HTTP ${r.status}`);
    set({ job: { id: j.job_id, base: eng.base, pct: 0, phase: t('A preparar…'), title: name, chapters: chs } });
    await new Promise((res, rej) => {
      const tick = async () => {
        if (!state.job) { rej(new Error('cancel')); return; }
        try {
          const s = await (await fetch(`${eng.base}/status/${j.job_id}`, { cache: 'no-store' })).json();
          if (s.status === 'error') { rej(new Error(s.error || 'erro')); return; }
          set({ job: { ...state.job, pct: s.pct || 0, phase: s.phase || '', detail: s.detail || '' } });
          if (s.status === 'done') { res(s); return; }
        } catch { /* rede a falhar: tenta outra vez */ }
        pollT = setTimeout(tick, 1200);
      };
      tick();
    }).then(async (s) => {
      set({ job: { ...state.job, pct: 99, phase: t('A descarregar…') } });
      const blob = await (await fetch(`${eng.base}/download/${j.job_id}`)).blob();
      const m = s.manifest || {};
      const book = await saveBook({ id, title: name, created: Date.now(), kind: 'audio', engine: eng.kind, voice: state.voice, format: m.format || state.format,
        chapters: m.chapters || [{ title: name, start: 0 }], duration: m.duration || 0, size: blob.size, pos: { ch: 0, t: 0 } }, blob);
      set({ job: null }); led('synth', 'done'); led('ready', 'done'); say(t('Audiobook pronto e guardado na audioteca.'));
      await openBook(book);
    });
  } catch (e) {
    clearTimeout(pollT); const was = state.job; set({ job: null });
    if (e.message === 'cancel') { led('synth', 'off'); return; }
    led('synth', 'error'); say(`${t('Conversão falhou')}: ${e.message}`, true);
    if (!was) { // o servidor recusou logo: guarda para a voz do aparelho
      const book = await saveBook({ id, title: name, created: Date.now(), kind: 'voz', engine: 'browser', voice: state.voice, chapters: chs, pos: { ch: 0, sent: 0 } });
      say(t('Servidor indisponível: guardado para ler com a voz do aparelho.'), true); led('ready', 'done'); await openBook(book);
    }
  }
}
export async function cancelJob() {
  const j = state.job; if (!j) return; clearTimeout(pollT); set({ job: null }); led('synth', 'off');
  try { await fetch(`${j.base}/cancel/${j.id}`, { method: 'POST' }); } catch { /* */ }
  say(t('Conversão cancelada.'));
}
export const setLed = led;
export const openLib = (v = true) => set({ lib: v });

// ---------- ao sair do ecrã ----------
export function teardown() { stopAll(); clearTimeout(pollT); }
// pausa em segundo plano? Não: o leitor continua (é um audiobook). Só os efeitos visuais param (ver TapeFx).
