// Ecrã de jogo das ROMs: janela do emulador + controlos virtuais + estados + ecrã inteiro + ligação ao menu ≡.
import { EmulatorBridge } from './bridge';
import { createControls } from './controls';
import { SYSTEM } from './systems';
import { getRomFile, getBios, touchRom, saveState as dbSave, loadState as dbLoad, setRomShot, listRoms } from './library';
// a gravação do cartucho fica no armazém de estados, na posição 'sram'
import { onGameCommand, reportGame } from '../gameRemote';
import { usableShot } from './images';
import { t as tr } from '@/i18n';
import { IS_ARTIFACT } from '@/api/base44Client';
import { romsetAlias, romsetBase, ARCADE_PARENT } from './arcadeNames';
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

  // ---------- arcada: dois núcleos (MAME 2003-Plus = romsets MAME 0.78; FBNeo = romsets atuais) ----------
  const ARCADE = ['mame', 'neogeo'].includes(rom.system);
  const CORES = rom.system === 'neogeo' ? ['fbneo', 'mame2003_plus'] : ['mame2003_plus', 'fbneo'];
  const CORE_NAME = { mame2003_plus: 'MAME 2003-Plus', fbneo: 'FBNeo' };
  const NEOGEO_BIOS = /^(sfix\.sfx|sp-s2\.sp1|sp-s\.sp1|sm1\.sm1|mame\.sm1|000-lo\.lo|mamelo\.lo|uni-bios|sp1\.jipan|vs-bios|asia-s3|sp-45|sp-j2|sp1-u2|sp-e\.sp1|sp-u2)/i;
  // tentativas: cada núcleo com o nome do ficheiro e, se tiver um número à frente (ex.: «02 pssst.zip»), também sem ele
  const fileLc = String(rom.file || '').toLowerCase();
  const cleanName = fileLc.replace(/^\d+[\s._-]+/, '').replace(/\s+/g, '');
  // os romsets do MAME e do FBNeo só têm minúsculas, números e "_": um nome com espaços ou "~" nunca é um jogo para eles
  const validRomset = (n) => /^[a-z0-9_]+\.zip$/.test(String(n).toLowerCase());
  // pack com nomes amigáveis (ex.: «metalslug1.zip»): tenta primeiro o nome original do romset («mslug.zip»)
  const alias = romsetAlias(rom.file) || romsetAlias(cleanName);
  const NAMES = (alias ? [`${alias}.zip`] : [rom.file, cleanName]).filter((n, i, a) => validRomset(n) && a.findIndex((x) => String(x).toLowerCase() === String(n).toLowerCase()) === i);
  const ATTEMPTS = NAMES.flatMap((n) => CORES.map((c) => ({ core: c, file: n })));
  let attempt = 0; const tries = []; let loadArgs = null;
  const romsetError = () => {
    const lines = [];
    const hasMissing = tries.some((x) => x.missing?.length);
    if (!hasMissing && /~\d/.test(rom.file || '')) lines.push(tr('O nome do ficheiro está cortado («{n}»): os motores de arcada procuram o jogo pelo nome original do romset (ex.: jetpac.zip). Este pack só traz nomes curtos (8 letras); renomeia o .zip para o nome original ou usa outro pack.', { n: rom.file }));
    else if (!tries.length && !ATTEMPTS.length) lines.push(tr('«{n}» não é um nome de romset de arcada: os motores procuram o jogo pelo nome original do .zip, só com letras minúsculas e números (ex.: pssst.zip, kof98.zip). Renomeia o ficheiro para o nome original.', { n: rom.file }));
    else if (!hasMissing && tries.every((x) => x.unknown)) lines.push(tr('Nenhum motor de arcada conhece o jogo «{n}». O .zip tem de ter o nome original do romset (ex.: kof98.zip).', { n: rom.file }));
    else {
      // o que cada motor disse (o último resultado de cada um)
      lines.push(tr('Este romset não abre nos motores da app:'));
      const last = {}; tries.forEach((x) => { last[x.core] = x; });
      CORES.filter((c) => last[c]).forEach((c) => {
        const x = last[c]; const files = (x.missing || []).filter((f) => !NEOGEO_BIOS.test(f));
        if (files.length) lines.push(`• ${tr('{c}: faltam ou estão diferentes {k} ficheiro(s), por exemplo {ex}', { c: CORE_NAME[c], k: files.length, ex: files.slice(0, 3).join(', ') })}`);
        else if (x.unknown) lines.push(`• ${tr('{c}: não conhece um jogo com este nome', { c: CORE_NAME[c] })}`);
        else if (x.noLoad) lines.push(`• ${tr('{c}: o motor não chegou a abrir', { c: CORE_NAME[c] })}`);
        else if (!x.missing?.length) lines.push(`• ${tr('{c}: recusou o romset sem dizer porquê', { c: CORE_NAME[c] })}`);
      });
      if (tries.some((x) => x.missing?.some((f) => NEOGEO_BIOS.test(f)))) lines.push(tr('Falta a BIOS neogeo.zip: importa-a no botão BIOS da Neo Geo.'));
      lines.push(tr('O .zip é de outra versão do jogo. Os .zip de arcada têm de ser da versão FBNeo ou MAME 0.78 (MAME 2003-Plus); se for um clone, importa também o jogo pai.'));
    }
    started = false; clearInterval(sramT); shotT.forEach(clearTimeout); shotT.length = 0;
    status.hidden = false; status.classList.add('err'); stTxt.style.whiteSpace = 'pre-line'; stTxt.textContent = lines.join('\n');
  };
  const onRomset = (m) => {
    tries.push(m);
    bridge.unload(); // o núcleo que recusou o romset fecha já (não fica a correr com o ecrã de erro dele)
    if (attempt + 1 < ATTEMPTS.length) { // o outro núcleo (ou o nome sem número) pode servir
      attempt++; started = false; clearInterval(sramT); shotT.forEach(clearTimeout); shotT.length = 0;
      const next = ATTEMPTS[attempt];
      status.hidden = false; status.classList.remove('err');
      stTxt.textContent = next.file !== rom.file
        ? tr('A tentar com o nome «{f}» no {b}…', { f: next.file, b: CORE_NAME[next.core] })
        : tr('O romset não serve no {a}: a tentar com o {b}…', { a: CORE_NAME[m.core], b: CORE_NAME[next.core] });
      // pequena pausa: o núcleo que falhou termina antes de se abrir o seguinte
      setTimeout(() => bridge.load({ ...loadArgs, core: next.core, file: next.file }).then(() => { if (bridge.frame) controls.attachWindow(bridge.frame.contentWindow); }).catch(() => { tries.push({ core: next.core, noLoad: true }); romsetError(); }), 700);
      return;
    }
    romsetError();
  };

  const bridge = new EmulatorBridge(host, {
    onStatus: (m) => {
      if (m.type === 'progress') stTxt.textContent = m.text;
      else if (m.type === 'error') {
        status.classList.add('err'); stTxt.style.whiteSpace = 'pre-line';
        // dentro do claude.ai (artefacto) o motor de emulação não pode ser descarregado: no site funciona
        const where = IS_ARTIFACT && /download|network|cdn/i.test(m.text) ? `\n${tr('Dentro do claude.ai o motor de emulação não pode ser descarregado. Abre o jogo no site da app (steeldeck.github.io/SteelDeck).')}` : '';
        stTxt.textContent = `${tr('Erro')}: ${m.text}${where}`;
      }
      else if (m.type === 'started') { started = true; status.hidden = true; report(); sramT = setInterval(storeSram, 20000); [10, 25, 40, 60].forEach((sec) => shotT.push(setTimeout(grabShot, sec * 1000))); }
      else if (m.type === 'sramLoaded') toast(tr('Gravação do jogo carregada'));
      else if (m.type === 'stateLoaded') toast(m.ok ? tr('Estado carregado') : tr('Sem estado guardado'));
      else if (m.type === 'romset' && ARCADE) onRomset(m);
      else if (m.type === 'loadfail') { started = false; status.hidden = false; status.classList.add('err'); stTxt.textContent = tr('O motor não conseguiu abrir este jogo: o ficheiro não é compatível com este sistema ou está danificado.'); }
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
      // arcada: a BIOS da Neo Geo serve aos dois núcleos (muitos jogos de MAME são da Neo Geo)
      const [blob, bios, sram] = await Promise.all([getRomFile(rom.id), ARCADE ? getBios('neogeo') : system.bios ? getBios(system.id) : null, dbLoad(rom.id, 'sram').catch(() => null)]);
      if (!blob) throw new Error(tr('ficheiro da ROM em falta'));
      if (system.bios?.required && !bios) { status.classList.add('err'); stTxt.textContent = tr(system.bios.note); return; }
      stTxt.textContent = system.core ? tr('A descarregar o núcleo {c}…', { c: system.core }) : tr('A abrir o jogo…');
      // clone de arcada: procura o jogo "pai" na biblioteca (ex.: kof98.zip para kof98a.zip) e passa-o ao lado
      let parent = null; let parentName = null;
      if (ARCADE) {
        const me = romsetBase(ATTEMPTS[0]?.file || rom.file); const known = ARCADE_PARENT[me];
        const cands = (await listRoms().catch(() => [])).filter((r) => (r.system === 'mame' || r.system === 'neogeo') && r.id !== rom.id)
          .map((r) => ({ r, b: romsetBase(r.file) })) // nome original (o do .zip ou o traduzido de um nome amigável)
          .filter((x) => (known ? x.b === known : x.b.length >= 3 && me.startsWith(x.b) && me.length - x.b.length <= 3))
          .sort((a, b) => b.b.length - a.b.length);
        if (cands[0]) { parent = await getRomFile(cands[0].r.id); parentName = `${cands[0].b}.zip`; }
      }
      loadArgs = { system: rom.system, name: rom.name, file: rom.file, blob, bios: bios?.blob, sram: sram?.data, parent, parentName, core: ARCADE ? CORES[0] : undefined };
      if (ARCADE && !ATTEMPTS.length) { romsetError(); return; } // nenhum nome válido: explica logo, sem abrir motor nenhum
      if (ARCADE) { loadArgs.core = ATTEMPTS[0].core; loadArgs.file = ATTEMPTS[0].file; }
      await bridge.load(loadArgs);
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
