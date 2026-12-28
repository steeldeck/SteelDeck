// TAPE-pB — estado central (isPlaying, velocidade, voz, LEDs, trabalho em curso) + motores + leitor.
// Motores, por esta ordem (modo AUTO):
//   1. PC de casa  — servidor Alloy-C no PC (túnel HTTPS descoberto pelo Gist): Piper offline, texto privado.
//   2. Render      — servidor por omissão: edge-tts (online; a UI avisa que o texto sai para a internet) ou Piper.
//   3. Browser     — sem servidor: voz do próprio aparelho (Web Speech API, pt-PT), 100% offline.
import { useSyncExternalStore } from 'react';
import { backendUrl, findHome } from '@/alloy/backend';
import { saveBook, listBooks, getAudio, savePos, deleteBook, persist } from './tapeDb';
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
async function ttsHealth(base, ms = 7000) {
  try { const r = await fetch(`${base}/tts/health`, { cache: 'no-store', signal: AbortSignal.timeout(ms) }); return r.ok ? await r.json() : null; } catch { return null; }
}
// um servidor sem vozes instaladas (o PC, por exemplo) não conta: senão tapava o Render e a app desistia sem o acordar
export async function probeServers() {
  set({ servers: { ...state.servers, checking: true } });
  const ask = async (k, url) => { const h = url ? await ttsHealth(url) : null; set({ servers: { ...state.servers, [k]: h?.voices?.length ? { url, health: h } : null } }); };
  await Promise.all([ask('render', backendUrl()), findHome().catch(() => '').then((u) => ask('pc', u))]);
  set({ servers: { ...state.servers, checking: false } });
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
  if (state.mode !== 'browser' && navigator.onLine && resolveSync(state, role).kind === 'browser') await probeServers();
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
function mediaSessionHandlers() {
  const ms = navigator.mediaSession; if (!ms) return; // repõe sempre: a Música pode ter ficado com os controlos
  const h = { play: () => play(), pause: () => pause(), stop: () => pause(), seekbackward: () => seek(-15), seekforward: () => seek(30), previoustrack: () => prev(), nexttrack: () => next() };
  Object.entries(h).forEach(([k, f]) => { try { ms.setActionHandler(k, f); } catch { /* ação não suportada */ } });
}
if (typeof window !== 'undefined') window.addEventListener('steeldeck:tape-cmd', (e) => { if (e.detail === 'toggle') toggle(); });
let lastPlaying = null;
subs.add(() => { if (state.isPlaying !== lastPlaying) { lastPlaying = state.isPlaying; if (state.book || state.preview) { if (state.isPlaying) mediaSessionHandlers(); announce(); } } });

// ---------- leitor: <audio> (livros com áudio, pré-escuta do servidor) ----------
let audio = null; let actx = null; let analyser = null; let posT = 0;
function ensureAudio() {
  if (audio) return audio;
  audio = new Audio(); audio.preload = 'auto'; audio.volume = state.vol / 100;
  audio.addEventListener('play', () => set({ isPlaying: true, src: 'audio' }));
  audio.addEventListener('pause', () => { set({ isPlaying: false }); storePos(); });
  audio.addEventListener('ended', () => { const wasPrev = state.preview; set({ isPlaying: false, preview: false }); storePos(); if (wasPrev) nextSample(); else nextPart(); });
  audio.addEventListener('error', () => { if (audio.src) { set({ isPlaying: false }); say(t('Não foi possível tocar este áudio.'), true); } });
  audio.addEventListener('timeupdate', () => {
    const b = state.book; const tt = audio.currentTime;
    const ch = b?.kind === 'audio' && !state.preview ? Math.max(0, b.chapters.findLastIndex((c) => (c.start || 0) <= tt + 0.25)) : state.ch;
    set({ time: tt, ch });
    if (Date.now() - posT > 5000) storePos();
  });
  return audio;
}
// livro grande em várias partes: ao acabar uma, continua na seguinte
async function nextPart() {
  const p = state.book?.part; if (!p) return;
  const n = (await listBooks().catch(() => [])).find((b) => b.part?.key === p.key && b.part.i === p.i + 1);
  if (n) { await openBook({ ...n, pos: { ch: 0, t: 0 } }); play(); } else if (state.job && p.i < p.n) { waiting = { key: p.key, i: p.i + 1 }; say(t('A próxima parte ainda está a converter. Começa sozinha quando estiver pronta.')); }
}
// analisador (onda CRT): ligado ao <audio> na primeira reprodução (precisa de um gesto do utilizador)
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
      u.onerror = (e) => { if (document.hidden) return; // ecrã desligado: fica nesta frase e retoma ao voltar
        if (g !== this.gen || e.error === 'interrupted' || e.error === 'canceled') return; this.sent++; next(); };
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
// o Android cala a voz do aparelho com o ecrã desligado e nem sempre avisa: ao voltar, repete a frase onde parou
if (typeof document !== 'undefined') {
  let hid = null;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hid = { at: Date.now(), sent: speech.sent }; return; }
    if (speech.active && hid && (!speechSynthesis.speaking || (speech.sent === hid.sent && Date.now() - hid.at > 20000))) speech.play();
    hid = null;
  });
}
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
const PART = 100000; // letras por parte (~1h45 de áudio): livros grandes vão por partes, e cada parte pronta fica logo guardada
export function splitParts(chapters, max = PART) {
  const out = []; let cur = []; let n = 0;
  const push = (c) => { if (cur.length && n + c.text.length > max) { out.push(cur); cur = []; n = 0; } cur.push(c); n += c.text.length; };
  for (const c of chapters) {
    let rest = c.text; let k = 1;
    while (rest.length > max) { // capítulo maior do que uma parte: corta num parágrafo, numa frase ou, em último caso, num espaço
      const cut = ['\n', '. ', ' '].map((x) => rest.lastIndexOf(x, max - 1) + 1).find((x) => x > max / 2) || max;
      push({ title: `${c.title || ''} (${k++})`.trim(), text: rest.slice(0, cut) }); rest = rest.slice(cut);
    }
    if (rest.trim()) push(k > 1 ? { title: `${c.title || ''} (${k})`.trim(), text: rest } : c);
  }
  if (cur.length) out.push(cur);
  return out;
}
// impressão digital do texto: converter outra vez o mesmo livro só faz as partes que faltam
const textKey = (chs) => { let h = 5381; for (const c of chs) for (let i = 0; i < c.text.length; i++) h = (h * 33 ^ c.text.charCodeAt(i)) >>> 0; return h.toString(36); };

let run = 0; // número da conversão atual: cancelar ou começar outra muda-o, e a anterior pára no próximo passo
let waiting = null; // { key, i }: acabou de se ouvir uma parte e a seguinte ainda está a converter
const dropJob = (j) => (j?.id && j.base ? fetch(`${j.base}/cancel/${j.id}`, { method: 'POST', signal: AbortSignal.timeout(8000) }).catch(() => {}) : null);
/** Uma tarefa no servidor, do pedido ao ficheiro: { blob, manifest }. label = progresso das partes ("Parte 2/8"); my = número da conversão */
async function runJob(base, body, label, my) {
  const check = () => { if (my !== run) throw new Error('cancel'); };
  const r = await fetch(`${base}/tts/job`, { method: 'POST', headers: hdrs(), body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (my !== run) { dropJob({ base, id: j.job_id }); check(); }
  if (!r.ok) throw new Error(typeof j.detail === 'string' ? j.detail : `HTTP ${r.status}`);
  save('tape_job', { base, id: j.job_id }); // se a app fechar a meio, a próxima conversão liberta o servidor
  set({ job: { ...state.job, id: j.job_id } });
  const s = await new Promise((res, rej) => {
    const tick = async () => {
      if (my !== run) { rej(new Error('cancel')); return; }
      try {
        const q = await fetch(`${base}/status/${j.job_id}`, { cache: 'no-store' });
        const st = await q.json().catch(() => ({}));
        if (my !== run) { rej(new Error('cancel')); return; }
        if (q.status === 404) { rej(new Error(t('o servidor já não tem esta tarefa'))); return; }
        if (st.status === 'error') { rej(new Error(st.error || 'erro')); return; }
        if (q.ok) set({ job: { ...state.job, pct: label.from + (st.pct || 0) * label.share, phase: label.text + (st.phase || ''), detail: st.detail || '' } });
        if (st.status === 'done') { res(st); return; }
      } catch { /* rede a falhar: tenta outra vez */ }
      setTimeout(tick, 1200);
    };
    tick();
  });
  set({ job: { ...state.job, phase: label.text + t('A descarregar…') } });
  const d = await fetch(`${base}/download/${j.job_id}`); if (!d.ok) throw new Error(`HTTP ${d.status}`);
  const blob = await d.blob(); check(); save('tape_job', null);
  return { blob, manifest: s.manifest || {} };
}
// o servidor gratuito adormece e demora cerca de um minuto a acordar: espera por ele em vez de cair logo na voz do aparelho
async function wakeServer(my) {
  const end = Date.now() + 90000;
  while (my === run && navigator.onLine && Date.now() < end) {
    const h = await ttsHealth(backendUrl(), 20000);
    if (h) { set({ servers: { ...state.servers, render: h.voices?.length ? { url: backendUrl(), health: h } : null } }); return; }
    await new Promise((r) => { setTimeout(r, 2000); });
  }
}
/** from = livro da voz do aparelho que passa a áudio (é substituído quando o áudio ficar pronto) */
export async function convert({ title, chapters, from = null }) {
  if (state.job) { say(t('Já há uma conversão em curso.')); return; }
  const chs = (chapters || []).filter((c) => c.text?.trim()); if (!chs.length) { say(t('Escreve um texto ou carrega um PDF primeiro.')); return; }
  stopAll(); persist();
  const name = (title || chs[0].title || 'Audiobook').slice(0, 120);
  const my = ++run; waiting = null;
  set({ job: { id: '', pct: 0, phase: t('A preparar…'), title: name, chapters: chs } });
  let eng = await pickEngine();
  if (eng.kind === 'browser' && (from || (state.voice !== 'tugao' && /auto|render/.test(state.mode))) && navigator.onLine && backendUrl() && !state.servers.render) {
    set({ job: { ...state.job, phase: t('A acordar o servidor de voz…') } });
    await wakeServer(my); eng = resolveSync();
  }
  if (my !== run) return; // cancelada
  if (eng.kind === 'browser' && from && navigator.onLine) { // pediu áudio mas a voz escolhida (Tugão) ou o motor do menu não o fazem agora
    const alt = resolveSync({ ...state, mode: 'auto' }, state.voice === 'tugao' ? 'male' : state.voice);
    if (alt.voiceId && window.confirm(t('A voz escolhida não está disponível em áudio. Usar a voz {v}?', { v: VOICE_INFO[alt.voiceId].label }) + (isOnlineVoice(alt.voiceId) ? ` ${t('O texto é enviado para a internet.')}` : ''))) eng = alt;
    else if (alt.voiceId) { set({ job: null }); return; }
  }
  set({ job: null, engine: eng.kind });
  if (eng.kind === 'browser' && from) { await openBook(from); say(t('O servidor de voz não respondeu. Verifica a internet e tenta outra vez.'), true); return; }
  const voice = eng.voiceId || state.voice; const created = Date.now();
  const id = `b${created.toString(36)}`;
  const saveForDevice = async () => from || (await listBooks()).find((b) => b.kind === 'voz' && textKey(b.chapters) === textKey(chs)) || saveBook({ id, title: name, created, kind: 'voz', engine: 'browser', voice, chapters: chs, pos: { ch: 0, sent: 0 } });
  if (eng.kind === 'browser') { // sem servidor: guarda o texto e lê com a voz do aparelho
    const book = await saveForDevice();
    led('synth', 'done'); led('ready', 'done'); say(t('Guardado na audioteca. Vai ser lido pela voz do aparelho, que pára com o ecrã desligado.'));
    await openBook(book); return;
  }
  led('synth', 'on'); led('ready', 'off');
  const parts = splitParts(chs); const many = parts.length > 1;
  const key = many ? [textKey(chs), voice, state.format, state.quality, state.stereo ? 2 : 1].join('-') : '';
  set({ job: { id: '', base: eng.base, pct: 0, phase: t('A preparar…'), title: name, chapters: chs } });
  let saved = 0; let other = '';
  try {
    await dropJob(load('tape_job', null)); save('tape_job', null);
    if (my !== run) throw new Error('cancel');
    const have = many ? (await listBooks()).filter((b) => b.part?.key === key).map((b) => b.part.i) : [];
    for (const [k, part] of parts.entries()) {
      const i = k + 1; if (have.includes(i)) { saved++; continue; }
      const full = many ? `${name} · ${i}/${parts.length}` : name;
      const { blob, manifest: m } = await runJob(eng.base, { title: full, voice: eng.voiceId, speed: NARRATION_SPEED, read_titles: true, format: state.format, bitrate: state.quality === 'hq' ? 128 : 64, channels: state.stereo ? 2 : 1, chapters: part },
        { text: many ? `${t('Parte')} ${i}/${parts.length} · ` : '', from: (k / parts.length) * 100, share: 1 / parts.length }, my);
      if (m.voice && m.voice !== voice) other = m.voice;
      // created decrescente: a parte 1 fica em cima na audioteca
      const book = await saveBook({ id: many ? `${id}-${i}` : id, title: full, created: created - k, kind: 'audio', engine: eng.kind, voice: m.voice || voice, format: m.format || state.format, ...(many ? { part: { key, i, n: parts.length } } : {}),
        chapters: m.chapters || [{ title: full, start: 0 }], duration: m.duration || 0, size: blob.size, pos: { ch: 0, t: 0 } }, blob);
      const resume = waiting?.key === key && waiting.i === i && !state.isPlaying; saved++;
      if (resume) { waiting = null; await openBook(book); play(); } else if (saved === 1 && !state.isPlaying) { led('ready', 'done'); if (i < parts.length) say(t('A parte 1 já pode ser ouvida. O resto continua a converter.')); await openBook(book); } // sem interromper o que estiver a tocar
    }
    set({ job: null }); led('synth', 'done'); led('ready', 'done'); if (from) await deleteBook(from.id).catch(() => {});
    say(other ? t('A voz {a} não respondeu: o audiobook foi feito com a voz {b}.', { a: VOICE_INFO[voice]?.label || voice, b: VOICE_INFO[other]?.label || other }) : t('Audiobook pronto e guardado na audioteca.'));
  } catch (e) {
    if (my !== run) return; // cancelada: o ecrã já foi tratado
    const started = state.job?.id; set({ job: null }); waiting = null;
    led('synth', 'error'); const why = e.message.replace(/\.$/, '');
    if (saved) say(t('Parou na parte {i} de {n}: {e}. As partes prontas estão na audioteca; converte outra vez para continuar.', { i: saved + 1, n: parts.length, e: why }), true);
    else if (started) say(`${t('Conversão falhou')}: ${e.message}`, true);
    else { // o servidor recusou logo: guarda para a voz do aparelho
      const book = await saveForDevice();
      led('ready', 'done'); await openBook(book); say(t('O servidor não converteu ({e}). Guardado para ler com a voz do aparelho.', { e: why }), true);
    }
  }
}
export async function cancelJob() {
  const j = state.job; if (!j) return; run++; waiting = null; save('tape_job', null); set({ job: null }); led('synth', 'off');
  await dropJob(j);
  say(t('Conversão cancelada.'));
}
export const setLed = led;
export const openLib = (v = true) => set({ lib: v });

// ---------- ao sair do ecrã ----------
export function teardown() { stopAll(); try { window.dispatchEvent(new CustomEvent('pb-now-playing', { detail: { kind: 'tape', clear: true } })); } catch { /* */ } }
// pausa em segundo plano? Não: o leitor continua (é um audiobook). Só os efeitos visuais param (ver TapeFx).
