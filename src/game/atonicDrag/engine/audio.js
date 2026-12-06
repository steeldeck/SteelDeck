// AtonicDrag — MOTOR DE ÁUDIO (Parte 10). Web Audio sintetizado (funciona sem ficheiros) com 3 canais SEPARADOS:
//
//   master ── isMuted (botão SOM: 0 / 1, com rampa curta para não estalar)
//     ├── system  sons de sistema: seleção ('move'), ok, voltar, negado, spray (customização), aparafusadora pneumática
//                 (upgrade), buzinas da partida
//     ├── music   música de fundo, duas faixas com troca suave (crossfade):
//                   menus (Garagem, Customize, Upgrade, Menu Race, VS) → assets/music_menu.mp3 em loop
//                   corrida → sem música por agora (a faixa da corrida chega depois); engine/music.js fica só como reserva dos menus
//     └── cars    sons dos carros (motor, turbo, burnout, mudanças) — o canal fica pronto, os sons são feitos à parte,
//                 carro a carro, numa parte seguinte (carsBus() devolve onde os ligar). Na PAUSA este canal desce a 0.
//
// Cada som pode usar um ficheiro em vez da síntese: setSample('spray', url) — se o ficheiro carregar, toca o ficheiro
// (no mesmo canal); se falhar ou não existir, usa a síntese.
// O áudio só arranca depois do primeiro gesto (toque, clique ou tecla): exigência dos browsers (unlockAudio).
import { createMusic } from './music';
import menuMusicUrl from '../assets/music_menu.mp3'; // "Burning Fusion" — MokkaMusic (crédito em CREDITS.md)
import { TUNING } from './audioTuning';
import countBeepUrl from '../assets/sfx_count_beep.mp3'; // contagem da partida (original, scripts/countdown-gen.py): bip de cada amarelo
import countGoUrl from '../assets/sfx_count_go.mp3'; // ... e o GO da luz verde

const VOL = { master: 0.8, system: 0.42, music: 1, cars: 0.8 }; // volume base de cada canal
// níveis escolhidos no menu SOM (0..1; 0,5 = volume base, 1 = o dobro), guardados no aparelho
const LEVELS_KEY = 'atonicdrag_audio_v1';
const levels = (() => { try { const v = JSON.parse(localStorage.getItem(LEVELS_KEY)); if (v && typeof v.music === 'number' && typeof v.cars === 'number') return { music: v.music, cars: v.cars, system: typeof v.system === 'number' ? v.system : 0.5 }; } catch { /* sem armazenamento */ } return { music: 0.5, cars: 0.5, system: 0.5 }; })();
const lvl = (k) => VOL[k] * 2 * Math.max(0, Math.min(1, levels[k]));
const TRACK = { menu: 0.32, race: 0.14 }; // volume de cada faixa dentro do canal da música (na corrida não abafa os carros)
const FADE = 1.2; // s: troca entre a faixa dos menus e a da corrida
const RAMP = 0.03; // s: constante das rampas de volume (sem estalos)

let ac = null; let master = null; let noiseBuf = null;
const bus = { system: null, music: null, cars: null };
const state = { muted: false, paused: false, race: false };
let music = null; let musicOn = false; // music = sintetizador da corrida
const tracks = { menu: null, race: null }; // ganho de cada faixa
let menuSrc = null; let menuFailed = false; let synthOn = false; let synthStop = null;
const samples = { horn: { url: countBeepUrl, buf: null }, hornGo: { url: countGoUrl, buf: null } }; // nome -> { url, buf }

const now = () => ac.currentTime;
const ramp = (g, v) => { if (g) g.gain.setTargetAtTime(v, now(), RAMP); };

// faixa dos menus: o ficheiro em loop, sem o silêncio do fim (loopEnd no último som audível)
// (no artefacto o ficheiro vem embutido como data: URL e o fetch pode estar bloqueado: descodifica-se o base64 aqui)
function fileBytes(url) {
  if (url.startsWith('data:')) {
    const bin = atob(url.slice(url.indexOf(',') + 1)); const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return Promise.resolve(u8.buffer);
  }
  return fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('sem ficheiro'))));
}
const decode = (b) => new Promise((res, rej) => { const p = ac.decodeAudioData(b, res, rej); if (p && p.then) p.then(res, rej); });
function loadMenuMusic() {
  fileBytes(menuMusicUrl).then(decode).then((buf) => {
    const d = buf.getChannelData(0); let end = d.length - 1;
    while (end > 0 && Math.abs(d[end]) < 0.003) end--;
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true; src.loopStart = 0; src.loopEnd = (end + 1) / buf.sampleRate;
    src.connect(tracks.menu); src.start(); menuSrc = src;
  }).catch(() => { menuFailed = true; applyTrack(); }); // sem ficheiro: os menus usam a música 16-bit
}
// troca de faixa: menus ↔ corrida (na corrida a música cala-se)
function applyTrack() {
  if (!musicOn) return;
  // na corrida não há música (a faixa da corrida chega depois): só a contagem e os sons de sistema
  const synth = !state.race && menuFailed; // o sintetizador só nos menus se o ficheiro falhar
  ramp2(tracks.menu, state.race ? 0 : TRACK.menu); ramp2(tracks.race, synth ? TRACK.menu * 0.7 : 0);
  if (synth) { clearTimeout(synthStop); if (!synthOn) { synthOn = true; music.start(); } }
  else if (synthOn) { clearTimeout(synthStop); synthStop = setTimeout(() => { if (state.race || !menuFailed) { music.stop(); synthOn = false; } }, FADE * 1000 + 200); }
}
const ramp2 = (g, v) => { g.gain.cancelScheduledValues(now()); g.gain.setValueAtTime(g.gain.value, now()); g.gain.linearRampToValueAtTime(v, now() + FADE); };

/** cria/acorda o áudio; tem de ser chamado num gesto (toque, clique ou tecla) */
export function unlockAudio() {
  try {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      ac = new AC();
      master = ac.createGain(); master.gain.value = state.muted ? 0 : VOL.master;
      // proteção do master: limitador (compressor rápido e forte) antes da saída — motor no corte + burnout + nitro
      // a tocar ao mesmo tempo nunca passam do 0 dBFS (sem distorção digital)
      const lim = ac.createDynamicsCompressor();
      lim.threshold.value = TUNING.masterLimitDb; lim.knee.value = 4; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.12;
      master.connect(lim); lim.connect(ac.destination);
      for (const k of Object.keys(bus)) { bus[k] = ac.createGain(); bus[k].connect(master); }
      bus.system.gain.value = lvl('system'); bus.cars.gain.value = state.paused ? 0 : lvl('cars');
      bus.music.gain.value = 0; // a música entra suavemente (fade-in)
      for (const k of Object.keys(tracks)) { tracks[k] = ac.createGain(); tracks[k].gain.value = 0; tracks[k].connect(bus.music); }
      noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noiseBuf.getChannelData(0); let s = 22222; // ruído determinístico
      for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = (s / 2147483647) * 2 - 1; }
      music = createMusic(ac, tracks.race, noiseBuf); loadMenuMusic();
      for (const n of Object.keys(samples)) loadSample(n);
    }
    if (ac.state === 'suspended') ac.resume();
    if (!musicOn && ac.state !== 'closed') {
      musicOn = true; applyTrack();
      bus.music.gain.setValueAtTime(0, now()); bus.music.gain.linearRampToValueAtTime(lvl('music'), now() + 2.5);
    }
  } catch { ac = null; }
}

/** botão SOM: silencia tudo (música, sistema e carros) ou retoma, sem estalar */
export function setMuted(v) { state.muted = !!v; ramp(master, state.muted ? 0 : VOL.master); }
export const isMuted = () => state.muted;
/** PAUSA: os sons contínuos dos carros descem a 0 até continuar (a música e o sistema continuam) */
export function setPaused(v) { state.paused = !!v; ramp(bus.cars, state.paused ? 0 : lvl('cars')); }
/** níveis do menu SOM: { music, cars, system } de 0 a 1 (aplicados logo) */
export const getLevels = () => ({ ...levels });
export function setLevels(v) {
  for (const k of ['music', 'cars', 'system']) if (typeof v[k] === 'number') levels[k] = Math.max(0, Math.min(1, v[k]));
  if (musicOn) ramp(bus.music, lvl('music'));
  ramp(bus.cars, state.paused ? 0 : lvl('cars'));
  ramp(bus.system, lvl('system'));
}
/** guarda os níveis no aparelho (SALVAR DEFINIÇÕES) */
export function saveLevels() { try { localStorage.setItem(LEVELS_KEY, JSON.stringify(levels)); return true; } catch { return false; } }
/** corrida (true): faixa da corrida, mais baixa · menus (false): a faixa dos menus em loop */
export function setRaceMode(v) { const r = !!v; if (r === state.race) return; state.race = r; applyTrack(); }
/** para tudo (ao desmontar o jogo) */
export function stopAudio() { if (music) music.stop(); try { menuSrc?.stop(); } catch { /* já parado */ } menuSrc = null; synthOn = false; musicOn = false; try { ac?.close(); } catch { /* já fechado */ } ac = null; }

/** canal dos carros, para os sons de motor / turbo / burnout / mudanças (parte seguinte) */
/** descodifica um ficheiro de áudio (data: URL ou caminho) para um AudioBuffer — para os sons dos carros */
export const loadBuffer = (url) => (ac ? fileBytes(url).then(decode) : Promise.reject(new Error('áudio desligado')));
export const carsBus = () => (ac ? { ctx: ac, out: bus.cars, noise: noiseBuf } : null);
/** compatibilidade: saída geral */
export const audioOut = () => (ac && master ? { ctx: ac, out: master } : null);

// ---------- ficheiros opcionais
/** usa um ficheiro de áudio para o som `name` (se não carregar, fica a síntese) */
export function setSample(name, url) { samples[name] = { url, buf: null }; if (ac) loadSample(name); }
function loadSample(name) {
  const s = samples[name]; if (!s || s.buf || !s.url) return;
  fileBytes(s.url).then(decode)
    .then((buf) => { s.buf = buf; }).catch(() => { s.url = null; });
}
const SAMPLE_GAIN = { horn: 2, hornGo: 2 }; // a contagem da partida bem audível por cima de tudo
function playSample(name, out) {
  const s = samples[name]; if (!s || !s.buf) return false;
  const src = ac.createBufferSource(); src.buffer = s.buf;
  const g = ac.createGain(); g.gain.value = SAMPLE_GAIN[name] || 1; src.connect(g); g.connect(out); src.start(); return true;
}

// ---------- sons de sistema (síntese)
const ready = () => ac && master && ac.state === 'running' && !state.muted;
function tone(f, t, d, { type = 'square', vol = 0.12, to = null, out = bus.system } = {}) {
  const o = ac.createOscillator(); const g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.02);
}
function noise(t, d, { vol = 0.2, type = 'highpass', f = 3000, q = 0.7, out = bus.system, env = null } = {}) {
  const src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  const g = ac.createGain(); src.connect(fl); fl.connect(g); g.connect(out);
  if (env) env(g.gain, fl, t); else { g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); }
  src.start(t, Math.random() * 0.5); src.stop(t + d + 0.05);
}

const SFX = {
  // seleção / mover a seleção: clique digital curto e nítido
  move: (t) => { tone(1800, t, 0.03, { type: 'square', vol: 0.07 }); noise(t, 0.018, { vol: 0.08, f: 5000 }); },
  ok: (t) => { tone(880, t, 0.06, { vol: 0.09 }); tone(1320, t + 0.055, 0.09, { vol: 0.09 }); },
  back: (t) => { tone(660, t, 0.06, { vol: 0.08 }); tone(440, t + 0.055, 0.09, { vol: 0.08 }); },
  deny: (t) => { tone(160, t, 0.14, { type: 'sawtooth', vol: 0.09 }); tone(150, t + 0.01, 0.14, { type: 'square', vol: 0.05 }); },
  // lata de spray: estalo da válvula + jato de ruído agudo filtrado com a pressão a oscilar
  spray: (t) => {
    noise(t, 0.012, { vol: 0.25, f: 2500, type: 'bandpass', q: 2 });
    noise(t + 0.02, 0.85, {
      type: 'bandpass', f: 6500, q: 0.9,
      env: (gain, fl, t0) => {
        gain.setValueAtTime(0, t0); gain.linearRampToValueAtTime(0.32, t0 + 0.05);
        for (let i = 1; i <= 7; i++) gain.linearRampToValueAtTime(i % 2 ? 0.22 : 0.32, t0 + 0.05 + i * 0.09); // pressão
        gain.linearRampToValueAtTime(0.0001, t0 + 0.85);
        fl.frequency.setValueAtTime(5200, t0); fl.frequency.linearRampToValueAtTime(7600, t0 + 0.8);
      },
    });
  },
  // aparafusadora pneumática de mecânico (upgrade): 3 rajadas de pancadas metálicas rápidas (~24/s) com o zumbido do
  // motor de ar a subir, e o sopro do ar no fim
  wrench: (t) => {
    const bursts = [[0, 0.32], [0.42, 0.22], [0.72, 0.42]];
    for (const [at, len] of bursts) {
      const t0 = t + at; const n = Math.round(len * 24);
      for (let i = 0; i < n; i++) {
        const ti = t0 + i / 24; const v = 0.22 + 0.1 * (i / n);
        noise(ti, 0.028, { vol: v, type: 'bandpass', f: 2600 + (i % 3) * 400, q: 3 }); // pancada do martelo
        tone(1250 + (i % 2) * 90, ti, 0.03, { type: 'square', vol: 0.025 }); // tinido do metal
      }
      const o = ac.createOscillator(); const fl = ac.createBiquadFilter(); const g = ac.createGain(); // motor de ar
      o.type = 'sawtooth'; o.frequency.setValueAtTime(420, t0); o.frequency.linearRampToValueAtTime(760, t0 + 0.08);
      o.frequency.setValueAtTime(760, t0 + len - 0.04); o.frequency.linearRampToValueAtTime(520, t0 + len);
      fl.type = 'lowpass'; fl.frequency.value = 1600; g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.05, t0 + 0.03);
      g.gain.setValueAtTime(0.05, t0 + len - 0.03); g.gain.linearRampToValueAtTime(0.0001, t0 + len);
      o.connect(fl); fl.connect(g); g.connect(bus.system); o.start(t0); o.stop(t0 + len + 0.02);
    }
    noise(t + 1.16, 0.3, { vol: 0.12, type: 'highpass', f: 4500 }); // sopro do ar
  },
  // buzina da contagem (cada amarelo) e a do verde (mais aguda e mais longa)
  horn: (t) => { tone(415, t, 0.32, { type: 'square', vol: 0.1 }); tone(523, t, 0.32, { type: 'square', vol: 0.07 }); },
  hornGo: (t) => { tone(659, t, 0.7, { type: 'square', vol: 0.11 }); tone(831, t, 0.7, { type: 'square', vol: 0.08 }); tone(988, t, 0.7, { type: 'sawtooth', vol: 0.04 }); },
};

/** som de sistema: 'move' | 'ok' | 'back' | 'deny' | 'spray' | 'wrench' | 'horn' | 'hornGo' */
export function sfx(kind) {
  if (!ready() || !SFX[kind]) return;
  if (playSample(kind, bus.system)) return;
  SFX[kind](now() + 0.005);
}
/** compatibilidade com as partes anteriores: os bips dos menus são sons de sistema */
export const blip = sfx;
