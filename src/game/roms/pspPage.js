// Página da PSP (emu/psp.html). O motor PPSSPP (EmulatorJS, GPL-3.0, carregado do CDN público do npm) precisa de "threads"
// (SharedArrayBuffer), que o browser só dá a páginas isoladas: o service worker da app junta-lhes os cabeçalhos COOP/COEP
// (o GitHub Pages não os envia). Por isso a PSP abre nesta página e não no ecrã das ROMs da app; tem os mesmos controlos no
// ecrã, teclado, comando, estados e ecrã inteiro. O jogo vem da biblioteca da app (IndexedDB) e nunca sai do aparelho.
import { createControls } from './controls';
import { SYSTEM, EJS_CDN, EJS_VERSION } from './systems';
import { getRom, getRomFile, touchRom, saveState as dbSave, loadState as dbLoad, setRomShot } from './library';
import { usableShot } from './images';
import { applyTheme } from '../../theme';
import { t as tr, getLang } from '@/i18n';
import './roms.css';
import '../../themeLight.css'; // tema claro (Bege): os mesmos comandos brancos com linhas pretas da app

applyTheme();
document.documentElement.lang = getLang();
const APP = new URL('../', location.href).href; // raiz da app
const id = new URLSearchParams(location.search).get('id');
const root = document.getElementById('root');
const goBack = () => { location.href = `${APP}#/minijogo`; };

function message(text, err) {
  root.innerHTML = '';
  const d = document.createElement('div'); d.className = `psp-msg${err ? ' err' : ''}`;
  const p = document.createElement('p'); p.textContent = text; d.appendChild(p);
  if (err) { const b = document.createElement('button'); b.type = 'button'; b.textContent = `← ${tr('Biblioteca')}`; b.onclick = goBack; d.appendChild(b); }
  root.appendChild(d);
}
 // velocidade do PPSSPP (opções do núcleo, nomes e valores confirmados no código do PPSSPP para libretro).
// No browser não há JIT (o processador da PSP é interpretado), por isso os jogos pesados precisam de aliviar o trabalho.
const SPEED_KEY = 'sd_psp_speed';
const SPEEDS = ['quality', 'balanced', 'fast'];
const SPEED_LABEL = { quality: 'QUALIDADE', balanced: 'EQUILIBRADO', fast: 'RÁPIDO' };
const BASE_OPTS = { ppsspp_cpu_core: 'IR JIT', ppsspp_fast_memory: 'enabled', ppsspp_io_timing_method: 'Fast', ppsspp_internal_resolution: '480x272', ppsspp_inflight_frames: 'Up to 2' };
const SPEED_OPTS = {
  // como o motor vem de origem
  quality: { ppsspp_auto_frameskip: 'disabled', ppsspp_frameskip: 'disabled', ppsspp_skip_buffer_effects: 'disabled', ppsspp_skip_gpu_readbacks: 'disabled', ppsspp_lower_resolution_for_effects: 'disabled', ppsspp_texture_filtering: 'Auto',
    ppsspp_texture_anisotropic_filtering: '16x', ppsspp_spline_quality: 'High', ppsspp_lazy_texture_caching: 'disabled' },
  // salta imagens só quando se atrasa, não lê dados de volta da placa gráfica, efeitos em resolução mais baixa,
  // sem filtragem anisotrópica (vinha a 16x), curvas em qualidade média e cache de texturas "preguiçosa"
  balanced: { ppsspp_auto_frameskip: 'enabled', ppsspp_frameskip: 'disabled', ppsspp_skip_buffer_effects: 'disabled', ppsspp_skip_gpu_readbacks: 'enabled', ppsspp_lower_resolution_for_effects: 'Balanced', ppsspp_texture_filtering: 'Auto',
    ppsspp_texture_anisotropic_filtering: 'disabled', ppsspp_spline_quality: 'Medium', ppsspp_lazy_texture_caching: 'enabled' },
  // desenha 1 imagem em cada 2 e salta os efeitos de ecrã mais pesados (alguns efeitos podem desaparecer)
  fast: { ppsspp_auto_frameskip: 'enabled', ppsspp_frameskip: '1', ppsspp_skip_buffer_effects: 'enabled', ppsspp_skip_gpu_readbacks: 'enabled', ppsspp_lower_resolution_for_effects: 'Aggressive', ppsspp_texture_filtering: 'Nearest',
    ppsspp_texture_anisotropic_filtering: 'disabled', ppsspp_spline_quality: 'Low', ppsspp_lazy_texture_caching: 'enabled' },
};
const getSpeed = () => { try { const v = localStorage.getItem(SPEED_KEY); return SPEEDS.includes(v) ? v : 'balanced'; } catch { return 'balanced'; } };
const NO_THREADS = 'Este browser não deixa correr o motor da PSP.\nPrecisa de "threads" (SharedArrayBuffer): usa o Chrome, Edge ou Firefox atualizados, com a app aberta pelo endereço normal (não dentro de outra página).';

// ---------- 1) isolamento: sem ele não há threads ----------
if (!self.crossOriginIsolated) {
  if ('serviceWorker' in navigator && !sessionStorage.getItem('sd_psp_reload')) {
    // o service worker da app é que junta os cabeçalhos: garante que está instalado e atualizado, e recarrega uma vez
    message(tr('A preparar o motor da PSP…'));
    sessionStorage.setItem('sd_psp_reload', '1');
    navigator.serviceWorker.register(`${APP}sw.js`)
      .then((reg) => reg.update().catch(() => {}).then(() => navigator.serviceWorker.ready))
      .then(() => setTimeout(() => location.reload(), 600))
      .catch(() => message(tr(NO_THREADS), true));
  } else { sessionStorage.removeItem('sd_psp_reload'); message(tr(NO_THREADS), true); }
} else {
  sessionStorage.removeItem('sd_psp_reload');
  start();
}

async function start() {
  const S = SYSTEM.psp;
  message(tr('A abrir o jogo…'));
  let rom = null; let blob = null;
  try { rom = id ? await getRom(id) : null; blob = rom ? await getRomFile(id) : null; } catch { rom = null; }
  if (!rom || !blob) { message(tr('Jogo não encontrado na biblioteca.'), true); return; }
  document.title = `${rom.name} · SteelDeck`;

  root.innerHTML = `
<div class="emp psp-emp" tabindex="-1">
  <div class="emp-screen"><div class="emp-host"><div id="psp-game"></div></div>
    <div class="emp-status"><b></b><span></span></div>
  </div>
  <div class="emp-toast" hidden></div>
  <button type="button" class="psp-speed" title=""></button>
</div>`;
  const el = root.querySelector('.emp'); const status = el.querySelector('.emp-status');
  status.querySelector('b').textContent = rom.name; const stTxt = status.querySelector('span'); stTxt.textContent = tr('A descarregar o núcleo {c}…', { c: 'PPSSPP' });
  const toastEl = el.querySelector('.emp-toast'); let toastT = 0;
  const toast = (m) => { toastEl.textContent = m; toastEl.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { toastEl.hidden = true; }, 1800); };

  let started = false; let paused = false; let muted = false; let t0 = 0; let left = false;
  // ---------- velocidade ----------
  let speed = getSpeed();
  const speedBtn = el.querySelector('.psp-speed');
  const applySpeed = (show) => {
    speedBtn.textContent = `⚡ ${tr(SPEED_LABEL[speed])}`;
    speedBtn.title = tr('Velocidade do motor da PSP (toca para mudar)');
    const g = window.EJS_emulator?.gameManager; if (!g) return;
    Object.entries({ ...BASE_OPTS, ...SPEED_OPTS[speed] }).forEach(([k, v]) => { try { g.setVariable(k, v); } catch { /* opção que este núcleo não tem */ } });
    if (show) toast(`${tr('Velocidade')}: ${tr(SPEED_LABEL[speed])}`);
  };
  speedBtn.addEventListener('click', (e) => {
    e.stopPropagation(); speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    try { localStorage.setItem(SPEED_KEY, speed); } catch { /* sem armazenamento */ }
    applySpeed(true);
  });
  applySpeed(false);
  const emu = () => window.EJS_emulator; const gm = () => emu()?.gameManager;
  const MAP = { ...S.map, up: 4, down: 5, left: 6, right: 7 };
  const press = (i, v) => { try { gm()?.simulateInput(0, i, v); } catch { /* ainda a arrancar */ } };

  // ---------- gravar e sair ----------
  async function persist() {
    try { const g = gm(); if (g) { g.saveSaveFiles(); await new Promise((r) => { try { g.FS.syncfs(false, () => r()); } catch { r(); } setTimeout(r, 1500); }); } } catch { /* sem jogo */ }
    if (started) { const s = Math.round((Date.now() - t0) / 1000); t0 = Date.now(); await touchRom(rom.id, (r) => ({ time: (r.time || 0) + s })).catch(() => {}); }
  }
  const exit = async () => { if (left) return; left = true; await persist(); goBack(); };
  const setPause = (on) => { paused = on; const e = emu(); if (!e) return; try { if (on) e.pause?.(); else e.play?.(); if (!e.pause) gm()?.toggleMainLoop(on ? 0 : 1); } catch { /* ok */ } el.classList.toggle('emp-paused', on); toast(tr(on ? 'PAUSA' : 'A JOGAR')); };
  const isFs = () => document.fullscreenElement === el;
  const toggleFs = async () => { try { if (isFs()) await document.exitFullscreen(); else { await el.requestFullscreen(); await screen.orientation?.lock?.('landscape').catch(() => {}); } } catch { /* sem ecrã inteiro */ } };
  document.addEventListener('fullscreenchange', () => el.classList.toggle('emp-fs', isFs()));

  const controls = createControls(el, {
    system: S,
    onPad: (b, on) => { const i = MAP[b]; if (i != null && started) press(i, on ? 1 : 0); },
    onAxis: (x, y) => { if (!started) return; const v = (n) => Math.round(Math.max(0, n) * 0x7fff); press(16, v(x)); press(17, v(-x)); press(18, v(y)); press(19, v(-y)); },
    onKey: () => {},
    onSys: async (k, on) => {
      if (k === 'exit') exit();
      else if (k === 'restart') { try { gm()?.restart(); toast(tr('Reiniciado')); } catch { /* ainda a arrancar */ } }
      else if (k === 'ff') { try { gm()?.toggleFastForward(on ? 1 : 0); toast(tr(on ? 'AVANÇO RÁPIDO' : 'VELOCIDADE NORMAL')); } catch { /* ok */ } }
      else if (k === 'menu') setPause(!paused); // esta página não tem o menu ≡ da app: abre/fecha a pausa
      else if (k === 'pause') setPause(!paused);
      else if (k === 'sound') { muted = !muted; try { emu()?.setVolume(muted ? 0 : 0.8); } catch { /* ok */ } toast(tr(muted ? 'SOM OFF' : 'SOM ON')); }
      else if (k === 'save') { const g = gm(); const d = g ? g.getState() : null; if (!d) { toast(tr('Não foi possível guardar')); return; } await dbSave(rom.id, 1, d.slice ? d.slice() : d); toast(tr('Estado guardado')); }
      else if (k === 'load') { const st = await dbLoad(rom.id, 1); if (!st) { toast(tr('Sem estado guardado')); return; } try { gm()?.loadState(new Uint8Array(st.data)); toast(tr('Estado carregado')); } catch { toast(tr('Sem estado guardado')); } }
      else if (k === 'cfg') controls.setEditing(!controls.editing);
      else if (k === 'fs') toggleFs();
    },
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { persist(); if (started && !paused) setPause(true); } });
  window.addEventListener('pagehide', () => { persist(); });

  // o som só pode arrancar depois de um toque/tecla: regista os contextos de áudio do motor para os retomar
  const ctxs = []; const AC = window.AudioContext || window.webkitAudioContext;
  if (AC) { const W = function (...a) { const c = new AC(...a); ctxs.push(c); return c; }; W.prototype = AC.prototype; window.AudioContext = W; window.webkitAudioContext = W; }
  const wake = () => ctxs.forEach((c) => { if (c.state === 'suspended') c.resume().catch(() => {}); });
  window.addEventListener('pointerdown', wake, true); window.addEventListener('keydown', wake, true);

  // som com mais folga: o PPSSPP no browser não tem JIT e nos jogos pesados o áudio de 64 ms esvaziava e cortava
  const patch = setInterval(() => {
    const GM = window.EJS_GameManager; if (!GM || GM.__sd) return;
    GM.__sd = true; clearInterval(patch);
    const orig = GM.prototype.getRetroArchCfg;
    GM.prototype.getRetroArchCfg = function sdCfg() { return orig.call(this).replace(/audio_latency = \d+/, 'audio_latency = 128'); };
  }, 15);

  // imagem real do ecrã para a pré-visualização da biblioteca
  const grabShot = async () => {
    if (!started || paused || document.hidden) return;
    try { const d = await Promise.race([gm().screenshot(), new Promise((r) => setTimeout(() => r(null), 2500))]); if (d && (await usableShot(d))) await setRomShot(rom.id, new Blob([d.slice()], { type: 'image/png' })); } catch { /* sem captura */ }
  };

  // ---------- motor PPSSPP ----------
  const base = `${EJS_CDN}/emulatorjs@${EJS_VERSION}/data/`; const pkg = `${EJS_CDN}/core-ppsspp@${EJS_VERSION}/`;
  Object.assign(window, {
    EJS_player: '#psp-game', EJS_core: 'psp', EJS_threads: true,
    EJS_gameUrl: URL.createObjectURL(blob),
    EJS_gameName: String(rom.file || rom.name).replace(/[#<$+%>!`&*'|{}/\\?"=@:^\r\n]/g, '').trim() || 'game',
    EJS_pathtodata: base, EJS_DEBUG_XX: true, // o pacote npm traz os ficheiros fonte (sem versões .min)
    EJS_startOnLoaded: true, EJS_CacheLimit: 0, EJS_noAutoFocus: true, EJS_volume: 0.8,
    EJS_color: '#f5b82e', EJS_backgroundColor: '#000000',
    EJS_defaultControls: { 0: {}, 1: {}, 2: {}, 3: {} }, // teclado e comando são da app (com remapeamento)
    // rapidez: salta imagens quando a emulação se atrasa (o som deixa de cortar), memória rápida, leitura do disco rápida
    EJS_defaultOptions: { 'virtual-gamepad': 'disabled', ...BASE_OPTS, ...SPEED_OPTS[speed] },
    EJS_disableLocalStorage: true, // as definições guardadas pelo EmulatorJS de sessões antigas não passam por cima destas
    EJS_Buttons: { playPause: false, restart: false, mute: false, settings: false, fullscreen: false, saveState: false, loadState: false, screenRecord: false, gamepad: false,
      cheat: false, volume: false, saveSavFiles: false, loadSavFiles: false, quickSave: false, quickLoad: false, screenshot: false, cacheManager: false, exitEmulation: false,
      netplay: false, diskButton: false, contextMenu: false },
    EJS_paths: {
      'ppsspp-thread-wasm.data': `${pkg}ppsspp-thread-wasm.data`, 'ppsspp-wasm.data': `${pkg}ppsspp-thread-wasm.data`,
      'ppsspp.json': `${pkg}reports/ppsspp.json`, 'ppsspp-assets.zip': `${pkg}ppsspp-assets.zip`,
    },
    EJS_onGameStart: () => {
      started = true; t0 = Date.now(); status.hidden = true; clearInterval(poll);
      applySpeed(false); // garante as opções de velocidade no núcleo já a correr
      touchRom(rom.id, (r) => ({ plays: (r.plays || 0) + 1, last: Date.now() })).catch(() => {});
      [12, 30, 50].forEach((s) => setTimeout(grabShot, s * 1000));
    },
  });
  // mensagens de progresso/erro do ecrã de arranque do EmulatorJS
  const poll = setInterval(() => {
    const e = emu(); if (!e || started) return;
    const txt = (e.textElem && e.textElem.innerText) || '';
    if (txt) { stTxt.textContent = txt; status.classList.toggle('err', /error|failed|outdated|not found|missing/i.test(txt)); }
  }, 300);
  const s = document.createElement('script'); s.src = `${base}loader.js`;
  s.onerror = () => { status.classList.add('err'); stTxt.textContent = tr('Não foi possível carregar o motor de emulação (sem internet ou CDN bloqueado).'); };
  document.body.appendChild(s);
  el.focus({ preventScroll: true });
}
