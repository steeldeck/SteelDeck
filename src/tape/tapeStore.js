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
// Botão VOZ: senhora · homem · Tugão, escritos com o nome da voz do sotaque escolhido (Dora/Alex ou Raquel/Duarte). Cada papel resolve-se para uma voz real (voices.json no servidor):
//   senhora → Dora (Kokoro, offline, PT-BR) ou Raquel (edge, online, PT-PT) · homem → Alex (Kokoro) ou Duarte (edge)
//   tugão → Piper (offline, PT-PT). A ordem depende de "Sotaque" (menu ≡): offline PT-BR primeiro ou PT-PT online primeiro.
export const VOICES = ['female', 'male', 'tugao'];
export const VOICE_INFO = {
  dora: { label: 'Dora', lang: 'PT-BR', online: false }, alex: { label: 'Alex', lang: 'PT-BR', online: false },
  tugao: { label: 'Tugão', lang: 'PT-PT', online: false }, raquel: { label: 'Raquel', lang: 'PT-PT', online: true }, duarte: { label: 'Duarte', lang: 'PT-PT', online: true },
};
export const NARRATION_SPEED = 0.95; // ritmo de audiobook (ligeiramente mais calmo)
const migrateVoice = (v) => ({ raquel: 'female', duarte: 'male', dora: 'female', alex: 'male' }[v] || (['female', 'male', 'tugao'].includes(v) ? v : 'female'));
export function candidates(role = state.voice, accent = state.accent) {
  if (role === 'tugao') return ['tugao'];
  const off = role === 'male' ? 'alex' : 'dora'; const on = role === 'male' ? 'duarte' : 'raquel';
  return accent === 'ptpt' ? [on, off] : [off, on];
}
export const voiceName = (role, accent) => VOICE_INFO[candidates(role, accent)[0]].label;

let state = {
  isPlaying: false, speed: load('tape_speed', 1), vol: load('tape_vol', 80), voice: migrateVoice(load('tape_voice', 'female')), accent: load('tape_accent', 'offline'), sampleQ: [],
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
export const setAccent = (a) => { save('tape_accent', a); set({ accent: a }); };
export const setQuality = (q) => { save('tape_quality', q); set({ quality: q }); };
export const setFormat = (f) => { save('tape_format', f); set({ format: f }); };
export const setStereo = (b) => { save('tape_stereo', b); set({ stereo: b }); };
export const setMode = (m) => { save('tape_mode', m); set({ mode: m }); };
export const isOnlineVoice = (id) => !!VOICE_INFO[id]?.online;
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
/** Motor e voz real para o papel atual: { kind: 'pc'|'render'|'browser', base?, voiceId? } (sem rede → browser) */
export function resolveSync(st = state, role = st.voice) {
  if (st.mode === 'browser' || (typeof navigator !== 'undefined' && !navigator.onLine)) return { kind: 'browser' };
  const has = (srv, v) => srv?.health?.voices?.includes(v);
  for (const v of candidates(role, st.accent)) {
    if ((st.mode === 'auto' || st.mode === 'pc') && has(st.servers.pc, v)) return { kind: 'pc', base: st.servers.pc.url, voiceId: v };
    if ((st.mode === 'auto' || st.mode === 'render') && has(st.servers.render, v)) return { kind: 'render', base: st.servers.render.url, voiceId: v };
  }
  return { kind: 'browser' };
}
export async function pickEngine(role = state.voice) {
  if (state.mode !== 'browser' && navigator.onLine && !state.servers.pc && !state.servers.render) await probeServers();
  return resolveSync(state, role);
}
export const engineLabel = (k) => ({ pc: t('PC local'), render: 'Render', browser: t('Browser offline') }[k] || '—');

// ---------- painel "a tocar" + controlos do sistema (ecrã bloqueado / auscultadores) ----------
// Como a Música e o Rádio: o <audio> continua a tocar com o ecrã desligado e fora do ecrã do Tape-pB;
// o Painel mostra "Tape-pB on - <nome>" (evento 'pb-now-playing') e um toque lá faz play/pausa.
const nowName = () => (state.preview ? t('Pré-escuta') : state.book?.title || 'Tape-pB');
function announce() {
  try { window.dispatchEvent(new CustomEvent('pb-now-playing', { detail: { kind: 'tape', playing: state.isPlaying, track: nowName() } })); } catch { /* */ }
  const ms = navigator.mediaSession; if (!ms) return;
  try {
    ms.metadata = new window.MediaMetadata({ title: nowName(), artist: 'Tape-pB', album: state.book?.chapters?.[state.ch]?.title || 'Audiobook',
      artwork: [{ src: new URL('./alloy/covers/tape.webp', location.href).href, sizes: '240x240', type: 'image/webp' }] });
    ms.playbackState = state.isPlaying ? 'playing' : 'paused';
  } catch { /* browsers sem MediaMetadata */ }
}
let msReady = false;
function mediaSessionHandlers() {
  const ms = navigator.mediaSession; if (!ms || msReady) return; msReady = true;
  const h = { play: () => play(), pause: () => pause(), stop: () => pause(), seekbackward: () => seek(-15), seekforward: () => seek(30), previoustrack: () => prev(), nexttrack: () => next() };
  Object.entries(h).forEach(([k, f]) => { try { ms.setActionHandler(k, f); } catch { /* ação não suportada */ } });
}
if (typeof window !== 'undefined') window.addEventListener('steeldeck:tape-cmd', (e) => { if (e.detail === 'toggle') toggle(); });
let lastPlaying = null;
subs.add(() => { if (state.isPlaying !== lastPlaying) { lastPlaying = state.isPlaying; if (state.book || state.preview) { mediaSessionHandlers(); announce(); } } });

// ---------- leitor: <audio> (livros com áudio, pré-escuta do servidor) ----------
let audio = null; let actx = null; let analyser = null; let posT = 0;
function ensureAudio() {
  if (audio) return audio;
  audio = new Audio(); audio.preload = 'auto'; audio.volume = state.vol / 100;
  audio.addEventListener('play', () => set({ isPlaying: true, src: 'audio' }));
  audio.addEventListener('pause', () => { set({ isPlaying: false }); storePos(); });
  audio.addEventListener('ended', () => { const wasPrev = state.preview; set({ isPlaying: false, preview: false }); storePos(); if (wasPrev) nextSample(); });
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
  role: '',
  // voz do aparelho com o género pedido, quando o sistema a tem (os nomes variam por aparelho)
  voice() {
    const vs = speechSynthesis.getVoices(); const pt = vs.filter((v) => /^pt[-_]PT/i.test(v.lang)); const any = vs.filter((v) => /^pt/i.test(v.lang));
    const role = this.role || state.voice;
    const fem = /raquel|joana|catarina|fernanda|luciana|female|feminin|mulher|-x-.*#female|pt-pt-x-sfs|pt-pt-x-jfb/i; const mas = /duarte|ricardo|daniel|male|mascul|homem|-x-.*#male|pt-pt-x-jmn|pt-pt-x-pmj/i;
    const want = role === 'male' ? mas : role === 'female' ? fem : null;
    const pick = (list) => want && list.find((v) => want.test(`${v.name} ${v.voiceURI}`) && !(role === 'male' && /female|feminin/i.test(v.name)));
    return pick(pt) || pick(any) || pt[0] || any[0] || null;
  },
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
    if (state.preview || !b || b.kind !== 'voz') { const wasPrev = state.preview; set({ preview: false }); this.role = ''; if (wasPrev) nextSample(); return; }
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
  if (b?.kind === 'audio' && !state.preview && audio.dataset.book !== b.id) { openBook(b).then(() => audio.play().catch(() => {})); return; }
  audio.playbackRate = state.speed;
  audio.play().catch(() => say(t('Toca outra vez em PLAY para começar.'), true));
}
export function pause() { if (speech.active) speech.pause(); else audio?.pause(); }
export const toggle = () => (state.isPlaying ? pause() : play());
export function stopAll(keepQueue = false) { if (!keepQueue) state.sampleQ = []; speech.gen++; speech.active = false; clock(false); try { speechSynthesis.cancel(); } catch { /* */ } audio?.pause(); set({ isPlaying: false, preview: false }); }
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
    audio.src = URL.createObjectURL(blob); audio.dataset.book = book.id; audio.currentTime = book.pos?.t || 0; audio.playbackRate = state.speed;
  } else { speech.role = ({ dora: 'female', raquel: 'female', alex: 'male', duarte: 'male' })[book.voice] || book.voice; speech.load(book.chapters[state.ch]?.text || '', book.pos?.sent || 0); }
}

// ---------- pré-escuta ----------
export const SAMPLE_TEXT = 'Capítulo um. O Doutor Silva abriu a porta do bunker, devagar… Lá fora, o céu estava cinzento. — Será que a tempestade já passou? — perguntou a Ana. Às catorze e trinta, a rádio voltou a falar!';
export async function preview(text, role = state.voice, keepQueue = false) {
  const txt = String(text || '').trim(); if (!txt) { say(t('Escreve um texto ou carrega um PDF primeiro.')); return; }
  stopAll(keepQueue); const eng = await pickEngine(role); set({ engine: eng.kind, previewRole: role, previewVoice: eng.voiceId || '' });
  if (eng.kind === 'browser') { set({ preview: true }); speech.role = role; speech.load(txt.slice(0, 260), 0); speech.play(); return; }
  try {
    led('synth', 'on');
    const r = await fetch(`${eng.base}/tts/preview`, { method: 'POST', headers: hdrs(), body: JSON.stringify({ text: txt.slice(0, 420), voice: eng.voiceId, speed: NARRATION_SPEED }), signal: AbortSignal.timeout(90000) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || `HTTP ${r.status}`);
    const blob = await r.blob(); ensureAudio(); if (audio.src?.startsWith('blob:')) URL.revokeObjectURL(audio.src);
    audio.src = URL.createObjectURL(blob); audio.dataset.book = ''; set({ preview: true, time: 0 }); led('synth', 'off'); play();
  } catch (e) {
    led('synth', 'error'); say(`${t('Pré-escuta no servidor falhou')}: ${e.message}. ${t('A usar a voz do aparelho.')}`, true);
    set({ engine: 'browser', preview: true }); speech.role = role; speech.load(txt.slice(0, 260), 0); speech.play();
  }
}
// amostra: a mesma frase na voz de senhora e depois na de homem
export function sampleVoices() { set({ sampleQ: ['male'] }); preview(SAMPLE_TEXT, 'female', true); }
function nextSample() { const q = state.sampleQ; if (!q.length) return false; set({ sampleQ: q.slice(1) }); setTimeout(() => preview(SAMPLE_TEXT, q[0], true), 500); return true; }

// ---------- conversão ----------
let pollT = null;
export async function convert({ title, chapters }) {
  if (state.job) { say(t('Já há uma conversão em curso.')); return; }
  const chs = (chapters || []).filter((c) => c.text?.trim()); if (!chs.length) { say(t('Escreve um texto ou carrega um PDF primeiro.')); return; }
  stopAll(); persist();
  const name = (title || chs[0].title || 'Audiobook').slice(0, 120);
  const eng = await pickEngine(); set({ engine: eng.kind });
  const voice = eng.voiceId || state.voice;
  const id = `b${Date.now().toString(36)}`;
  if (eng.kind === 'browser') { // sem servidor: guarda o texto e lê com a voz do aparelho
    const book = await saveBook({ id, title: name, created: Date.now(), kind: 'voz', engine: 'browser', voice, chapters: chs, pos: { ch: 0, sent: 0 } });
    led('synth', 'done'); led('ready', 'done'); say(t('Guardado na audioteca. Vai ser lido pela voz do aparelho (offline).'));
    await openBook(book); return;
  }
  led('synth', 'on'); led('ready', 'off');
  try {
    const body = { title: name, voice: eng.voiceId, speed: NARRATION_SPEED, read_titles: true, format: state.format, bitrate: state.quality === 'hq' ? 128 : 64, channels: state.stereo ? 2 : 1, chapters: chs };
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
      const book = await saveBook({ id, title: name, created: Date.now(), kind: 'audio', engine: eng.kind, voice, format: m.format || state.format,
        chapters: m.chapters || [{ title: name, start: 0 }], duration: m.duration || 0, size: blob.size, pos: { ch: 0, t: 0 } }, blob);
      set({ job: null }); led('synth', 'done'); led('ready', 'done'); say(t('Audiobook pronto e guardado na audioteca.'));
      await openBook(book);
    });
  } catch (e) {
    clearTimeout(pollT); const was = state.job; set({ job: null });
    if (e.message === 'cancel') { led('synth', 'off'); return; }
    led('synth', 'error'); say(`${t('Conversão falhou')}: ${e.message}`, true);
    if (!was) { // o servidor recusou logo: guarda para a voz do aparelho
      const book = await saveBook({ id, title: name, created: Date.now(), kind: 'voz', engine: 'browser', voice, chapters: chs, pos: { ch: 0, sent: 0 } });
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
export function teardown() { stopAll(); clearTimeout(pollT); try { window.dispatchEvent(new CustomEvent('pb-now-playing', { detail: { kind: 'tape', clear: true } })); } catch { /* */ } }
// pausa em segundo plano? Não: o leitor continua (é um audiobook). Só os efeitos visuais param (ver TapeFx).
