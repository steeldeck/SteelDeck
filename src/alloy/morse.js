// SPARK-M — motor de Código Morse: dicionário, tempos WPM (padrão PARIS), som (Web Audio), lanterna (torch) e agendador.
// Sem estado de ecrã: o estado partilhado (emissão, lanterna, manipulador) vive em morseStore.js.
export const TABLE = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--',
  N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
  0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.',
  '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.', '!': '-.-.--', '/': '-..-.', '(': '-.--.', ')': '-.--.-', '&': '.-...',
  ':': '---...', ';': '-.-.-.', '=': '-...-', '+': '.-.-.', '-': '-....-', _: '..--.-', '"': '.-..-.', $: '...-..-', '@': '.--.-.',
};
const BACK = Object.fromEntries(Object.entries(TABLE).map(([k, v]) => [v, k]));
export const plain = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase(); // ç→C, ã→A …
export const unitMs = (wpm) => Math.round(1200 / wpm);

// "S.O.S • AJUDA" -> "... --- ... / .- .--- ..- -.. .-"  ("S.O.S" escrito com pontos é o sinal SOS, sem os pontos finais)
export function toMorse(text) {
  const t = plain(text).replace(/\bS\.O\.S\b\.?/g, 'SOS').replace(/[•·]/g, ' ');
  return t.trim().split(/\s+/).filter(Boolean)
    .map((w) => [...w].map((c) => TABLE[c]).filter(Boolean).join(' '))
    .filter(Boolean).join(' / ');
}
export const letterCode = (c) => TABLE[plain(c)] || '';
export const decodeLetter = (code) => BACK[code] || '';
// aceita · • ● como ponto e − – — _ como traço; palavras separadas por "/" ou 3+ espaços
export const normMorse = (code) => code.replace(/[·•∙●]/g, '.').replace(/[−–—_]/g, '-');
export function fromMorse(code) {
  return normMorse(code).trim().split(/\s*\/\s*|\s{3,}|\n+/)
    .map((w) => w.trim().split(/\s+/).map((c) => BACK[c] || (c ? '?' : '')).join('')).join(' ').trim();
}
export const isMorse = (s) => /^[\s.\-·•●−–—_/]+$/.test(s) && /[.\-·•●−–—_]/.test(s);
export const pretty = (m) => m.replace(/\./g, '•').replace(/-/g, '—');

// sequência [aceso?, unidades, índice do símbolo no texto Morse]
export function timeline(morse) {
  const out = [];
  [...morse].forEach((c, i) => {
    const prev = out[out.length - 1];
    if (c === '.' || c === '-') { if (prev && prev[0]) out.push([false, 1, -1]); out.push([true, c === '.' ? 1 : 3, i]); }
    else if (c === ' ' && morse[i - 1] !== '/' && morse[i + 1] !== '/') out.push([false, 3, -1]);
    else if (c === '/') out.push([false, 7, -1]);
  });
  return out;
}

// agendador puro: chama cb(on, idx) em cada mudança; devolve stop(). loop: pausa de 7 unidades e recomeça
export function schedule(morse, wpm, cb, { loop = false, onDone } = {}) {
  const seq = timeline(morse); const u = unitMs(wpm);
  let i = 0; let timer = null; let stopped = false;
  const step = () => {
    if (stopped) return;
    if (i >= seq.length) {
      cb(false, -1);
      if (loop) { i = 0; timer = setTimeout(step, u * 7); } else { stopped = true; onDone?.(); }
      return;
    }
    const [on, n, idx] = seq[i++];
    cb(on, idx);
    timer = setTimeout(step, n * u);
  };
  if (seq.length) step(); else onDone?.();
  return () => { if (stopped) return; stopped = true; clearTimeout(timer); cb(false, -1); };
}

// ---------- som ----------
let ctx = null;
export function audio() {
  if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; ctx = new AC(); }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}
export function closeAudio() { ctx?.close().catch(() => {}); ctx = null; }
// tom contínuo: devolve stop()
export function toneOn(vol = 0.7, freq = 650) {
  const c = audio(); if (!c || vol <= 0) return () => {};
  const o = c.createOscillator(); const g = c.createGain();
  o.type = 'sine'; o.frequency.value = freq;
  g.gain.setValueAtTime(0, c.currentTime); g.gain.linearRampToValueAtTime(0.5 * vol, c.currentTime + 0.006);
  o.connect(g).connect(c.destination); o.start();
  return () => {
    const t = c.currentTime;
    try { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.008); o.stop(t + 0.02); } catch { /* já parado */ }
    o.onended = () => { o.disconnect(); g.disconnect(); };
  };
}
// bip curto (acerto/erro na academia)
export function beep(freqs, vol = 0.6, len = 0.12) {
  const c = audio(); if (!c) return;
  freqs.forEach((f, k) => {
    const o = c.createOscillator(); const g = c.createGain(); const t0 = c.currentTime + k * len;
    o.type = 'square'; o.frequency.value = f;
    g.gain.setValueAtTime(0.12 * vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + len * 0.95);
    o.connect(g).connect(c.destination); o.start(t0); o.stop(t0 + len); o.onended = () => { o.disconnect(); g.disconnect(); };
  });
}

// ---------- lanterna (flash traseiro) ----------
let stream = null; let track = null; let torchState = 'unknown'; // 'unknown' | 'ok' | 'none'
export const torchSupport = () => torchState;
export async function openTorch() {
  if (track) return true;
  if (torchState === 'none' || !navigator.mediaDevices?.getUserMedia) { torchState = 'none'; return false; }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    track = stream.getVideoTracks()[0];
    if (!track?.getCapabilities?.().torch) { closeTorch(); torchState = 'none'; return false; }
    torchState = 'ok'; return true;
  } catch { closeTorch(); torchState = 'none'; return false; }
}
export function setTorch(v) { track?.applyConstraints({ advanced: [{ torch: v }] }).catch(() => {}); }
export function closeTorch() { if (track) setTorch(false); stream?.getTracks().forEach((tr) => tr.stop()); stream = null; track = null; }
export const torchOpen = () => !!track;
