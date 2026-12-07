// AtomicDrag — jogo de drag race (arranque em reta). Monta o jogo num elemento: ecrã 16:9 em cima e consola por baixo.
//   mountAtonicDrag(el, { onExit }) -> devolve a função que desmonta tudo
// Parte 1: estrutura, estado global guardado, Garagem (menu inicial), ecrãs provisórios e todos os controlos ligados.
// Partes 2-3: imagens enviadas (garagem, carro, botões), Customize completo com carrinho, mostradores e minimapa.
// Parte 4: catálogo de carros e ecrã UPGRADE (separadores PARTS / UPGRADES e CARS / CARROS).
// Parte 5: upgrades das peças e nitro. Parte 7: a corrida (RACE) — acelerador = manter o Direcional para cima (W / ↑)
// ou o dedo no ecrã do jogo. Partes 8-9: Menu Race (RACE_SETUP) com as IAs e as apostas → ecrã VS / LOADING TRACK → RACE;
// game.match guarda a corrida combinada (rival sorteado e aposta) até ao fim da corrida.
// Parte 10: motor de áudio (engine/audio.js) com 3 canais separados — sistema, música (engine/music.js) e carros (os sons
// dos carros fazem-se à parte); game.sfx('spray' | 'wrench' | 'horn' | 'hornGo' | ...) e game.blip para os menus.
// Pastas: state/ (GameState), controls/ (teclado e consola), engine/ (ecrã, ciclo, som), ui/ (desenho), screens/ (ecrãs).
import './atonicDrag.css';
import { createStore } from './state/gameState';
import { bindKeyboard } from './controls/input';
import { buildConsole } from './controls/console';
import { createTouchAdjust } from '../touchAdjust';
import { createView, startLoop } from './engine/view';
import { unlockAudio, setPaused, setRaceMode, stopAudio, blip, sfx, getLevels, setLevels, saveLevels } from './engine/audio';
import { createSoundPanel } from './controls/soundPanel';
import { stopCarSound } from './engine/carSound';
import { createAudioDebug } from './engine/audioDebug';
import { createGarage } from './screens/garage';
import { createCustomize } from './screens/customize';
import { createRaceSetup } from './screens/raceSetup';
import { createVs } from './screens/vs';
import { createUpgrade } from './screens/upgrade';
import { releaseTrack } from './ui/track';
import { createRace } from './screens/race';
import { loadFonts } from './ui/fonts';
import { createConfirm, drawPause, drawToast } from './screens/overlays';

export function mountAtonicDrag(host, { onExit, testMoney = false, devTune = false } = {}) {
  const root = document.createElement('div');
  root.className = 'ad';
  root.innerHTML = '<div class="ad-viewport"><canvas class="ad-canvas" aria-label="AtomicDrag"></canvas></div>';
  // o ecrã inteiro é pedido para esta caixa (e não para .ad): o browser bloqueia transform no elemento em ecrã inteiro,
  // e o .ad tem de poder rodar 90° (ad-rot)
  const shell = document.createElement('div'); shell.className = 'ad-shell'; shell.appendChild(root);
  host.appendChild(shell);
  const canvas = root.querySelector('.ad-canvas');
  const view = createView(canvas);
  const store = createStore({ testMoney });
  const session = { isPaused: false, isMuted: false }; // estado da sessão (não fica guardado)
  let dialog = null; let toast = { text: '', until: 0 }; let animT = 0;

  loadFonts();
  const say = (text) => { toast = { text, until: performance.now() + 1600 }; };
  // acelerador (corrida): tecla W / seta para cima, direcional empurrado para cima ou dedo/rato premido no ecrã do jogo
  const held = new Set(); let touchHeld = 0; let con = null;
  const gas = () => held.has('up') || touchHeld > 0 || (con ? con.axis.y < -0.42 : false);
  const gasKeys = () => held.has('up') || (con ? con.axis.y < -0.42 : false); // só teclado / direcional (sem toques)
  // N2O premido: tecla (Espaço / Shift esquerdo, mudável em AJUSTAR CONTROLOS) ou botão N2O da consola a ser seguro
  const n2oHeld = () => held.has('n2o') || !!con?.el.querySelector('.ad-n2o.is-down');
  // devTune: só no artefacto de testes — ajustes de afinação visíveis (ex.: velocidade das rodas no TEST)
  const game = { store, session, blip, sfx, say, gas, gasKeys, n2oHeld, devTune, match: null, go: (id) => store.set({ currentScreen: id }) };
  const screens = {
    GARAGE: createGarage(game),
    CUSTOMIZE: createCustomize(game),
    UPGRADE: createUpgrade(game),
    RACE_SETUP: createRaceSetup(game),
    VS: createVs(game),
    RACE: createRace(game),
  };
  const screen = () => screens[store.get().currentScreen] || screens.GARAGE;
  let shown = store.get().currentScreen; // ao mudar de ecrã, o ecrã novo prepara-se (ex.: Customize parte do carro guardado)
  const unsub = store.subscribe((s) => {
    if (s.currentScreen === shown) return;
    if (shown === 'RACE' && s.currentScreen !== 'VS') releaseTrack(); // sai da corrida (GARAGE, SAIR): liberta a pista (RACE AGAIN → VS mantém-na)
    shown = s.currentScreen; setRaceMode(shown === 'RACE'); if (shown !== 'RACE') stopCarSound(); screens[shown]?.enter?.(); // música: menus ↔ corrida
  });
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  const isFs = () => fsEl() === shell || root.classList.contains('ad-fake-fs');

  function toggleFullscreen() {
    if (isFs()) {
      try { window.screen.orientation?.unlock?.(); } catch { /* sem rotação */ }
      if (fsEl() === shell) { try { const p = (document.exitFullscreen || document.webkitExitFullscreen).call(document); p?.catch?.(() => {}); } catch { /* já saiu */ } }
      root.classList.remove('ad-fake-fs'); sync(); return;
    }
    const fake = () => { root.classList.add('ad-fake-fs'); sync(); }; // sem Fullscreen API (ex.: iPhone): ocupa a janela toda
    const req = shell.requestFullscreen || shell.webkitRequestFullscreen;
    if (!req) { fake(); return; }
    // em ecrã inteiro roda para a horizontal quando o aparelho deixa (Android); senão fica como está
    // (window.screen: aqui "screen" é a função do ecrã do jogo em uso)
    const land = () => { try { window.screen.orientation?.lock?.('landscape')?.catch?.(() => {}); } catch { /* sem rotação */ } };
    try { const p = req.call(shell, { navigationUI: 'hide' }); if (p && p.then) p.then(land, fake); else land(); } catch { fake(); }
  }

  /** todas as ações passam por aqui (teclado, consola e toques no ecrã) */
  function emit(act) {
    unlockAudio();
    if (act === 'gesture') return;
    if (act === 'sound') { soundPanel.toggle(); blip('move'); sync(); return; } // abre/fecha o menu do som (MÚSICA / SOM DE CARRO)
    if (act === 'screen') { toggleFullscreen(); return; }
    if (act === 'pause') { session.isPaused = !session.isPaused; setPaused(session.isPaused); blip('move'); sync(); return; }
    if (act === 'exit') {
      if (dialog) return;
      if (store.get().currentScreen === 'GARAGE') { if (onExit) onExit(); else say('JÁ ESTÁS NA GARAGEM'); return; }
      dialog = createConfirm({
        text: 'VOLTAR À GARAGEM?', blip,
        onYes: () => { dialog = null; session.isPaused = false; setPaused(false); sync(); game.go('GARAGE'); },
        onNo: () => { dialog = null; },
      });
      return;
    }
    if (dialog) { dialog.action(act); return; }
    if (session.isPaused) return; // em pausa só respondem PAUSA, SOM, ECRÃ e SAIR
    screen().action(act);
  }

  con = buildConsole(emit);
  root.appendChild(con.el);
  // botões e ecrã ajustáveis (CONFIG. › ECRÃ TÁTIL): o ecrã do jogo volta a desenhar ao tamanho novo (view.js), sem perder qualidade
  const touch = createTouchAdjust({
    game: 'atomicdrag', root,
    items: [{ id: 'stick', label: 'DIRECIONAL', sel: '.ad-stick' }, { id: 'pills', label: 'SAIR · PAUSA · SOM · ECRÃ', sel: '.ad-col-c' },
      { id: 'plus', label: '+', sel: '.ad-plus' }, { id: 'minus', label: '−', sel: '.ad-minus' }, { id: 'n2o', label: 'N2O', sel: '.ad-n2o' }, { id: 'menu', label: 'MENU ≡', sel: '.ad-fabslot' }],
    screen: { sel: '.ad-viewport' },
    mode: () => (root.classList.contains('ad-land') ? 'l' : 'p'), isRot: () => root.classList.contains('ad-rot'),
    toggleFs: () => toggleFullscreen(), isFs,
  });
  const soundPanel = createSoundPanel({ get: getLevels, set: setLevels, save: () => { saveLevels(); setTimeout(() => sync()); }, blip: (k) => blip(k) });
  con.el.appendChild(soundPanel.el);
  // horizontal em ecrã inteiro: se o aparelho continuar ao alto (o browser não deixou rodar), o jogo roda-se 90° (ad-rot);
  // espera um pouco depois de entrar para dar tempo à rotação verdadeira
  let rotOk = false; let rotTimer = 0;
  const layout = () => {
    const fs = isFs(); const portrait = window.innerHeight > window.innerWidth;
    if (!fs) { rotOk = false; clearTimeout(rotTimer); rotTimer = 0; } else if (!rotOk && !rotTimer) rotTimer = setTimeout(() => { rotOk = true; rotTimer = 0; layout(); }, 700);
    const rot = fs && portrait && rotOk;
    root.classList.toggle('ad-fs', fs); root.classList.toggle('ad-rot', rot); root.classList.toggle('ad-land', fs && (rot || !portrait));
  };
  const sync = () => { layout(); con.setState({ paused: session.isPaused, muted: session.isMuted, sound: soundPanel.isOpen, fullscreen: isFs() }); };
  sync();

  // toques/cliques diretamente nos botões do ecrã do jogo
  const onDown = (e) => {
    unlockAudio(); // o primeiro toque no ecrã já liga o som (e a música)
    const p = view.toGame(e);
    touchHeld++; try { canvas.setPointerCapture(e.pointerId); } catch { /* sem captura */ }
    if (dialog) dialog.pointerDown(p); else if (!session.isPaused) screen().pointerDown(p);
  };
  const onUp = () => { touchHeld = Math.max(0, touchHeld - 1); screen().pointerUp?.(); };
  const onClick = (e) => { unlockAudio(); const p = view.toGame(e); if (dialog) dialog.click(p); else if (!session.isPaused) screen().click(p); };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('click', onClick);
  ['pointerup', 'pointercancel'].forEach((ev) => canvas.addEventListener(ev, onUp));
  const unbindKeys = bindKeyboard(emit, () => root.isConnected, held);
  const audioDbg = devTune ? createAudioDebug(root) : null; // painel de afinação do som (só no artefacto de testes)
  const onFs = () => sync();
  window.addEventListener('resize', layout);
  document.addEventListener('fullscreenchange', onFs);
  document.addEventListener('webkitfullscreenchange', onFs);

  const stop = startLoop((dt) => {
    if (!session.isPaused) animT += dt;
    view.begin();
    const ctx = view.ctx;
    screen().draw(ctx, animT, view.scale);
    if (session.isPaused) drawPause(ctx);
    if (dialog) dialog.draw(ctx, performance.now() / 1000);
    drawToast(ctx, toast.text, (toast.until - performance.now()) / 400);
  });

  return () => {
    stop(); unsub(); unbindKeys(); audioDbg?.destroy(); touch.destroy(); soundPanel.destroy(); con.destroy(); view.destroy(); stopCarSound(); stopAudio();
    canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('click', onClick);
    ['pointerup', 'pointercancel'].forEach((ev) => canvas.removeEventListener(ev, onUp));
    document.removeEventListener('fullscreenchange', onFs); document.removeEventListener('webkitfullscreenchange', onFs);
    window.removeEventListener('resize', layout); clearTimeout(rotTimer);
    if (fsEl() === shell) { try { (document.exitFullscreen || document.webkitExitFullscreen).call(document)?.catch?.(() => {}); } catch { /* já saiu */ } }
    shell.remove();
  };
}

export { mountAtonicDragDemo } from './demo';
