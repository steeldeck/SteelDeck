// Ecrã de jogo das ROMs: janela do emulador + controlos virtuais + estados + ecrã inteiro + ligação ao menu ≡.
import { EmulatorBridge } from './bridge';
import { createControls } from './controls';
import { SYSTEM } from './systems';
import { getRomFile, getBios, touchRom, saveState as dbSave, loadState as dbLoad, setRomShot } from './library';
// a gravação do cartucho fica no armazém de estados, na posição 'sram'
import { onGameCommand, reportGame } from '../gameRemote';
import { usableShot } from './images';
import { t as tr } from '@/i18n';
import './roms.css';

export function mountRomPlayer(root, { rom, onExit = () => {} }) {
  const system = SYSTEM[rom.system];
  root.innerHTML = `
<div class="emp" tabindex="-1">
  <div class="emp-screen"><div class="emp-host"></div>
    <div class="emp-status"><b>${rom.name}</b><span>${tr('A preparar…')}</span></div>
  </div>
  <div class="emp-toast" hidden></div>
</div>`;
  const el = root.querySelector('.emp'); const host = el.querySelector('.emp-host');
  const status = el.querySelector('.emp-status'); const stTxt = status.querySelector('span');
  const toastEl = el.querySelector('.emp-toast');
  let toastT = 0;
  const toast = (msg) => { toastEl.textContent = msg; toastEl.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { toastEl.hidden = true; }, 1800); };
  let paused = false; let muted = false; let started = false; const t0 = Date.now(); let sramT = 0; let lastSram = ''; const shotT = [];
  // imagem real do ecrã para a pré-visualização da biblioteca (aos 10, 25, 40 e 60 s; a última que sirva fica)
  const grabShot = async () => { if (!started || paused || closed) return; const d = await bridge.screenshot(); if (d && !closed && (await usableShot(d))) setRomShot(rom.id, new Blob([d], { type: 'image/png' })).catch(() => {}); };
  // guarda a gravação do cartucho (só quando mudou)
  async function storeSram() {
    if (!started) return;
    const data = await bridge.getSram(); if (!data || !data.length) return;
    let h = data.length; for (let i = 0; i < data.length; i += 7) h = (h * 31 + data[i]) | 0; const key = String(h);
    if (key === lastSram) return; lastSram = key;
    await dbSave(rom.id, 'sram', data);
  }

  const bridge = new EmulatorBridge(host, {
    onStatus: (m) => {
      if (m.type === 'progress') stTxt.textContent = m.text;
      else if (m.type === 'error') { status.classList.add('err'); stTxt.textContent = `${tr('Erro')}: ${m.text}`; }
      else if (m.type === 'started') { started = true; status.hidden = true; report(); sramT = setInterval(storeSram, 20000); [10, 25, 40, 60].forEach((sec) => shotT.push(setTimeout(grabShot, sec * 1000))); }
      else if (m.type === 'sramLoaded') toast(tr('Gravação do jogo carregada'));
      else if (m.type === 'stateLoaded') toast(m.ok ? tr('Estado carregado') : tr('Sem estado guardado'));
    },
  });
  const report = () => reportGame({ game: 'rom', inMatch: true, paused, lcdMode: started ? 'play' : 'title', fullscreen: isFs() });

  // ---------- ações ----------
  const togglePause = () => { if (!paused) storeSram(); paused = !paused; bridge.pause(paused); el.classList.toggle('emp-paused', paused); toast(paused ? tr('PAUSA') : tr('A JOGAR')); report(); };
  const toggleSound = () => { muted = !muted; bridge.setMuted(muted); toast(muted ? tr('SOM OFF') : tr('SOM ON')); };
  const doSave = async () => {
    if (!bridge.canSaveStates) { toast(tr('Este jogo não suporta estados')); return; }
    const data = await bridge.saveState(); if (!data) { toast(tr('Não foi possível guardar')); return; }
    await dbSave(rom.id, 1, data); toast(tr('Estado guardado'));
  };
  const doLoad = async () => {
    if (!bridge.canSaveStates) { toast(tr('Este jogo não suporta estados')); return; }
    const st = await dbLoad(rom.id, 1); if (!st) { toast(tr('Sem estado guardado')); return; }
    bridge.loadState(st.data);
  };
  const isFs = () => document.fullscreenElement === el || el.classList.contains('emp-fsx');
  async function toggleFs() {
    try {
      if (isFs()) { if (document.fullscreenElement) await document.exitFullscreen?.(); el.classList.remove('emp-fsx'); }
      else if (el.requestFullscreen) { await el.requestFullscreen(); await screen.orientation?.lock?.('landscape').catch(() => {}); }
      else el.classList.add('emp-fsx');
    } catch { el.classList.toggle('emp-fsx'); }
    syncFs();
  }
  const syncFs = () => { el.classList.toggle('emp-fs', isFs()); fit(); report(); };
  document.addEventListener('fullscreenchange', syncFs);
  let closed = false;
  const exit = async () => { if (closed) return; closed = true; try { await storeSram(); } catch { /* sem gravação */ } cleanup(); onExit(); };

  const controls = createControls(el, {
    system,
    onPad: (id, on) => bridge.press(id, on),
    onAxis: (x, y) => bridge.axis(x, y),
    onKey: (info, down) => bridge.key(info, down),
    onSys: (id, on) => {
      if (id === 'exit') exit(); else if (id === 'pause') togglePause(); else if (id === 'sound') toggleSound();
      else if (id === 'save') doSave(); else if (id === 'load') doLoad(); else if (id === 'kbd') controls.toggleKeyboard();
      else if (id === 'cfg') controls.setEditing(!controls.editing); else if (id === 'fs') toggleFs();
      else if (id === 'restart') { bridge.restart(); toast(tr('Reiniciado')); }
      else if (id === 'ff') { bridge.fastForward(on); toast(tr(on ? 'AVANÇO RÁPIDO' : 'VELOCIDADE NORMAL')); }
      else if (id === 'menu') window.dispatchEvent(new Event('steeldeck:open-menu')); // menu ≡ da aba
    },
  });

  // tamanho: ocupa o espaço visível entre o topo e a barra inferior da app
  function fit() {
    if (isFs()) { el.style.height = ''; return; }
    const top = el.getBoundingClientRect().top; let bottom = window.innerHeight;
    document.querySelectorAll('nav, footer, [class*="fixed"]').forEach((n) => { // barra fixa no fundo do ecrã (separadores da app)
      if (getComputedStyle(n).position !== 'fixed' || n.closest('.emp')) return;
      const r = n.getBoundingClientRect();
      if (r.bottom >= window.innerHeight - 2 && r.height < 160 && r.width > window.innerWidth * 0.6) bottom = Math.min(bottom, r.top);
    });
    el.style.height = `${Math.max(320, bottom - Math.max(0, top) - 8)}px`;
  }
  window.addEventListener('resize', fit); setTimeout(fit, 0);

  // menu ≡ da aba
  const offCmd = onGameCommand((cmd) => {
    if (cmd === 'pause') togglePause(); else if (cmd === 'restart') { bridge.restart(); toast(tr('Reiniciado')); }
    else if (cmd === 'sound') toggleSound(); else if (cmd === 'fullscreen') toggleFs();
    else if (cmd === 'controls') controls.setEditing(true);
    else if (cmd === 'save') doSave(); else if (cmd === 'load') doLoad();
  });
  const onHide = () => { if (document.hidden) { storeSram(); if (!paused) togglePause(); } };
  document.addEventListener('visibilitychange', onHide);

  // arranque
  (async () => {
    try {
      const [blob, bios, sram] = await Promise.all([getRomFile(rom.id), system.bios ? getBios(system.id) : null, dbLoad(rom.id, 'sram').catch(() => null)]);
      if (!blob) throw new Error(tr('ficheiro da ROM em falta'));
      if (system.bios?.required && !bios) { status.classList.add('err'); stTxt.textContent = tr(system.bios.note); return; }
      stTxt.textContent = system.core ? tr('A descarregar o núcleo {c}…', { c: system.core }) : tr('A abrir o jogo…');
      await bridge.load({ system: rom.system, name: rom.name, file: rom.file, blob, bios: bios?.blob, sram: sram?.data });
      if (bridge.mode === 'emu' && bridge.frame) controls.attachWindow(bridge.frame.contentWindow);
      touchRom(rom.id, (r) => ({ plays: (r.plays || 0) + 1, last: Date.now() }));
    } catch (e) { status.classList.add('err'); stTxt.textContent = `${tr('Erro')}: ${e.message || e}`; }
  })();
  el.focus({ preventScroll: true });
  // o som do emulador só pode arrancar depois de um toque/tecla do utilizador
  const wake = () => bridge.resumeAudio(); el.addEventListener('pointerdown', wake); window.addEventListener('keydown', wake);
  report();

  function cleanup() {
    clearInterval(sramT); shotT.forEach(clearTimeout);
    touchRom(rom.id, (r) => ({ time: (r.time || 0) + Math.round((Date.now() - t0) / 1000) }));
    offCmd(); controls.destroy(); bridge.destroy();
    document.removeEventListener('fullscreenchange', syncFs); document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('resize', fit); window.removeEventListener('keydown', wake);
    if (document.fullscreenElement === el) document.exitFullscreen?.().catch(() => {});
    reportGame({ inMatch: false, paused: false, lcdMode: null });
    root.innerHTML = '';
  }
  // fecho por fora (mudar de aba): tenta guardar antes de destruir
  return () => { if (!closed) { closed = true; storeSram().catch(() => {}).finally(cleanup); } };
}
