// SPARK-M — estado partilhado: emissão de mensagens, S.O.S contínuo, lanterna (DESL./LIG./S.O.S/ESTROBO),
// manipulador manual, modo de saída (áudio+luz+vibração / só luz / só áudio) e painéis abertos (tabela, câmara RX, mensagens).
// O ecrã Spark-M, a Steel Academic e o menu ≡ leem e escrevem aqui.
import { useSyncExternalStore } from 'react';
import { toMorse, schedule, toneOn, unitMs, openTorch, setTorch, closeTorch, torchOpen, torchSupport, decodeLetter, audio, closeAudio } from './morse';

const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem storage */ } };

let state = {
  wpm: load('pb_morse_wpm', 12), vol: load('pb_morse_vol', 70), out: load('pb_morse_out', 'all'), // 'all' | 'light' | 'audio'
  lamp: 'off', sos: false, tx: null, // tx: { morse, idx, label }
  lit: false, tone: false, screen: false, // screen = flash de ecrã (quando o aparelho não deixa usar a lanterna)
  keyBuf: '', keyDown: false, led: '', panel: null, menu: null,
};
const subs = new Set();
const set = (p) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
const sub = (f) => { subs.add(f); return () => subs.delete(f); };
export const getMorse = () => state;
export const useMorse = () => useSyncExternalStore(sub, getMorse);

export const setWpm = (v) => { const w = Math.max(5, Math.min(30, Math.round(v))); save('pb_morse_wpm', w); set({ wpm: w }); };
export const setVol = (v) => { const x = Math.max(0, Math.min(100, Math.round(v))); save('pb_morse_vol', x); set({ vol: x }); };
export const setOut = (o) => { save('pb_morse_out', o); set({ out: o }); };
export const OUT_LABEL = { all: 'Áudio + luz + vibração', light: 'Só luz (modo furtivo)', audio: 'Só áudio' };
export const openPanel = (p) => set({ panel: p, menu: null });
export const closePanel = () => set({ panel: null });
export const toggleMenu = (m) => set({ menu: state.menu === m ? null : m });

// ---------- saída: luz (lanterna ou ecrã), som e vibração ----------
let toneOff = null;
let lightWanted = false; // alguém quer luz (lanterna/estrobo/mensagem): abre a lanterna ou o flash de ecrã
let lightReady = null; let closeT = null;
// devolve uma promessa que resolve quando a lanterna está aberta (ou já se sabe que não há e usa-se o ecrã)
function wantLight() {
  clearTimeout(closeT);
  if (lightWanted && lightReady) return lightReady;
  lightWanted = true;
  lightReady = openTorch().then((ok) => { if (lightWanted) set({ screen: !ok }); return ok; });
  return lightReady;
}
// a lanterna fica aberta uns segundos depois de usada (a próxima mensagem começa logo); now = fechar já
function dropLight(now = false) {
  lightWanted = false; lightReady = null; set({ screen: false, lit: false });
  if (torchOpen()) setTorch(false);
  clearTimeout(closeT);
  if (now) closeTorch(); else closeT = setTimeout(() => { if (!lightWanted) closeTorch(); }, 20000);
}
function light(on) { if (torchOpen()) setTorch(on); set({ lit: on }); }
function sound(on, force) {
  toneOff?.(); toneOff = null;
  if (on && (force || state.out !== 'light')) toneOff = toneOn(state.vol / 100);
  set({ tone: on });
}

// ---------- emissão de mensagens ----------
let stopTx = null;
export function transmit(textOrMorse, { loop = false, label = '', isMorse = false } = {}) {
  const morse = isMorse ? textOrMorse : toMorse(textOrMorse);
  if (!morse) return false;
  audio(); // desbloqueia o som (iOS) dentro do gesto
  stopAllTx(); setLamp('off');
  const useLight = state.out !== 'audio'; const useSound = state.out !== 'light'; const useBuzz = state.out === 'all';
  set({ tx: { morse, idx: -1, label, preparing: useLight }, sos: loop && label === 'SOS', led: morse });
  const u = unitMs(state.wpm);
  let cancelled = false; let wait = null;
  stopTx = () => { cancelled = true; clearTimeout(wait); };
  const go = () => {
    if (cancelled) return;
    if (state.tx) set({ tx: { ...state.tx, preparing: false } });
    stopTx = schedule(morse, state.wpm, (on, idx) => {
      sound(on && useSound, true); if (useLight) light(on);
      if (on && useBuzz) navigator.vibrate?.(idx >= 0 && morse[idx] === '-' ? u * 3 : u);
      if (state.tx) set({ tx: { ...state.tx, idx: on ? idx : state.tx.idx } });
    }, { loop, onDone: () => { stopTx = null; set({ tx: null, sos: false }); if (state.lamp === 'off') dropLight(); } });
  };
  // a mensagem só começa com a lanterna pronta + pausa escura (o recetor calibra a luz ambiente)
  if (useLight) wantLight().then(() => { if (!cancelled) { light(false); wait = setTimeout(go, Math.max(500, u * 7)); } });
  else go();
  return true;
}
function stopAllTx() { stopTx?.(); stopTx = null; sound(false); }
export function stopTransmit() { stopAllTx(); set({ tx: null, sos: false }); if (state.lamp === 'off') dropLight(); else light(false); }
export const toggleSos = () => (state.sos ? stopTransmit() : transmit('... --- ...', { loop: true, label: 'SOS', isMorse: true }));

// só a lanterna (tabela Codex-M): sem flash de ecrã, para não encandear a cada letra
export function flashOnly(morse) {
  if (state.out === 'audio' || torchSupport() === 'none' || state.lamp !== 'off') return;
  stopAllTx();
  set({ tx: { morse, idx: -1, label: '', quiet: true }, led: morse });
  let cancelled = false; stopTx = () => { cancelled = true; };
  wantLight().then(() => { if (cancelled) return; stopTx = schedule(morse, state.wpm, (on, idx) => { light(on); if (state.tx) set({ tx: { ...state.tx, idx: on ? idx : state.tx.idx } }); },
    { onDone: () => { stopTx = null; set({ tx: null }); dropLight(); } }); });
}

// liberta já a câmara traseira (o recetor ótico precisa dela)
export const releaseLight = () => dropLight(true);

// ---------- lanterna: DESL. / LIG. / S.O.S / ESTROBO (só luz) ----------
let lampStop = null;
export function setLamp(mode) {
  lampStop?.(); lampStop = null;
  if (mode !== 'off' && state.tx) { stopAllTx(); set({ tx: null, sos: false }); }
  set({ lamp: mode });
  if (mode === 'off') { if (!state.tx) dropLight(); return; }
  let cancelled = false; lampStop = () => { cancelled = true; };
  wantLight().then(() => { // só começa com a lanterna pronta (senão perdiam-se os primeiros sinais)
    if (cancelled || state.lamp !== mode) return;
    if (mode === 'on') { light(true); const id = setInterval(() => light(true), 1500); lampStop = () => clearInterval(id); } // reforça (alguns aparelhos apagam ao abrir a câmara)
    if (mode === 'sos') lampStop = schedule('... --- ...', state.wpm, (on) => light(on), { loop: true });
    if (mode === 'strobe') { let v = false; const id = setInterval(() => { v = !v; light(v); }, 90); lampStop = () => { clearInterval(id); light(false); }; }
  });
}
export const LAMP_MODES = [['off', 'Desl.'], ['on', 'Lig.'], ['sos', 'S.O.S'], ['strobe', 'Estrobo']];

// ---------- manipulador manual ----------
let t0 = 0; let gapT = null; let wordT = null;
const keyListeners = new Set();
export const onKeyChar = (f) => { keyListeners.add(f); return () => keyListeners.delete(f); }; // f(char) — ' ' = espaço entre palavras
export function keyPress() {
  audio(); stopAllTx(); if (state.tx) set({ tx: null, sos: false });
  clearTimeout(gapT); clearTimeout(wordT);
  t0 = performance.now();
  sound(true);
  if (state.out !== 'audio' && torchOpen()) setTorch(true);
  if (state.out === 'all') navigator.vibrate?.(400);
  set({ keyDown: true, lit: state.out !== 'audio' });
}
export function keyRelease() {
  if (!state.keyDown) return;
  const u = unitMs(state.wpm);
  const d = performance.now() - t0;
  sound(false); navigator.vibrate?.(0);
  if (torchOpen() && state.lamp === 'off') setTorch(false);
  const sym = d < u * 2 ? '.' : '-';
  const keyBuf = state.keyBuf + sym;
  set({ keyDown: false, lit: false, keyBuf, led: keyBuf });
  gapT = setTimeout(() => {
    const ch = decodeLetter(state.keyBuf) || '?';
    keyListeners.forEach((f) => f(ch, state.keyBuf));
    set({ keyBuf: '' });
  }, u * 3);
  wordT = setTimeout(() => keyListeners.forEach((f) => f(' ', '')), u * 7);
}

// mensagens de 1 toque (menu ≡ e painel)
export const QUICK = ['S.O.S', 'AJUDA MÉDICA', 'ABRIGO SEGURO', 'SEM ÁGUA', 'PERIGO IMINENTE', 'CÂMBIO'];

// ---------- ao sair do módulo: nada fica ligado ----------
export function stopAll() {
  stopAllTx(); lampStop?.(); lampStop = null; clearTimeout(gapT); clearTimeout(wordT);
  if (state.keyDown) { sound(false); navigator.vibrate?.(0); }
  dropLight(true); closeAudio();
  set({ tx: null, sos: false, lamp: 'off', keyDown: false, keyBuf: '', panel: null, menu: null });
}
