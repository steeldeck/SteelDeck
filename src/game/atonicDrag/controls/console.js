// AtomicDrag — consola virtual por baixo do ecrã do jogo (3 colunas):
//   esquerda  direcional circular (analógico); nos menus dá um passo na direção e repete se se mantiver
//   centro    SAIR, PAUSA, SOM, ECRÃ (pílulas)
//   direita   + (subir marcha / confirmar), − (descer marcha / voltar), N2O (nitro)
// Toque, rato e caneta (Pointer Events). +, − e N2O atuam ao carregar; os botões do centro ao largar
// (o ecrã inteiro e o som só podem ser ligados por um gesto completo).

const FS_ICON = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M1.5 5.5v-4h4M10.5 1.5h4v4M14.5 10.5v4h-4M5.5 14.5h-4v-4"/></svg>';
const DEAD = 0.42; // fração do raio a partir da qual o direcional conta como direção
const REPEAT_FIRST = 380; const REPEAT_NEXT = 150; // ms

export function buildConsole(emit) {
  const el = document.createElement('div');
  el.className = 'ad-console';
  el.innerHTML = `
    <div class="ad-col ad-col-l">
      <div class="ad-stick" role="group" aria-label="Direcional"><div class="ad-stick-ring"></div><div class="ad-stick-knob"></div></div>
    </div>
    <div class="ad-col ad-col-c">
      <button type="button" class="ad-pill" data-act="exit">SAIR</button>
      <button type="button" class="ad-pill" data-act="pause" aria-pressed="false">PAUSA</button>
      <button type="button" class="ad-pill" data-act="sound" aria-pressed="true">SOM</button>
      <button type="button" class="ad-pill" data-act="screen" aria-pressed="false">${FS_ICON}<span>ECRÃ</span></button>
    </div>
    <div class="ad-col ad-col-r">
      <div class="ad-pad">
        <div class="ad-fabslot" data-sd-fab-slot="" aria-hidden="true"></div>
        <button type="button" class="ad-round ad-plus" data-act="plus" aria-label="+ (subir marcha / confirmar)">+</button>
        <button type="button" class="ad-round ad-minus" data-act="minus" aria-label="− (descer marcha / voltar)">−</button>
        <button type="button" class="ad-round ad-n2o" data-act="n2o" aria-label="N2O (nitro)">N2O</button>
      </div>
    </div>`;
  const offs = [];
  const on = (node, ev, fn, opt) => { node.addEventListener(ev, fn, opt); offs.push(() => node.removeEventListener(ev, fn, opt)); };
  on(el, 'mousedown', (e) => e.preventDefault()); // os botões não ficam com o foco (Enter/Espaço não os voltam a carregar)
  on(el, 'contextmenu', (e) => e.preventDefault());

  // +, −, N2O: atuam logo ao carregar, com estado "premido" enquanto o dedo estiver em cima
  el.querySelectorAll('.ad-round').forEach((b) => {
    const up = () => b.classList.remove('is-down');
    on(b, 'pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* sem captura */ } b.classList.add('is-down'); emit(b.dataset.act, { source: 'console' }); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => on(b, ev, up));
  });
  // SAIR, PAUSA, SOM, ECRÃ: ao largar (clique), que é o gesto que o browser aceita para ecrã inteiro e som
  el.querySelectorAll('.ad-pill').forEach((b) => on(b, 'click', () => { b.blur(); emit(b.dataset.act, { source: 'console' }); }));
  // gesto completo em qualquer parte da consola: serve para desbloquear o som (o browser só deixa depois de um gesto)
  on(el, 'pointerup', () => emit('gesture'));

  // direcional
  const stick = el.querySelector('.ad-stick'); const knob = el.querySelector('.ad-stick-knob');
  let pid = null; let dir = null; let rep = null;
  const stopRepeat = () => { clearTimeout(rep); rep = null; };
  const setDir = (d) => {
    if (d === dir) return;
    dir = d; stopRepeat(); stick.dataset.dir = d || '';
    if (!d) return;
    emit(d, { source: 'stick' });
    const again = () => { emit(d, { source: 'stick', repeat: true }); rep = setTimeout(again, REPEAT_NEXT); };
    rep = setTimeout(again, REPEAT_FIRST);
  };
  const move = (e) => {
    const r = stick.getBoundingClientRect(); const R = r.width / 2;
    const dx = (e.clientX - (r.left + R)) / R; const dy = (e.clientY - (r.top + R)) / R;
    // consola rodada 90° (ad-rot): o direcional roda com ela
    let x = dx; let y = dy; if (stick.closest('.ad-rot')) { x = dy; y = -dx; }
    const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
    knob.style.transform = `translate(calc(-50% + ${(x * R * 0.55).toFixed(1)}px), calc(-50% + ${(y * R * 0.55).toFixed(1)}px))`;
    stick.axis = { x, y };
    setDir(Math.hypot(x, y) < DEAD ? null : Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : (y < 0 ? 'up' : 'down'));
  };
  const release = () => { pid = null; knob.style.transform = ''; stick.classList.remove('is-active'); stick.axis = { x: 0, y: 0 }; setDir(null); };
  on(stick, 'pointerdown', (e) => { e.preventDefault(); pid = e.pointerId; try { stick.setPointerCapture(pid); } catch { /* sem captura */ } stick.classList.add('is-active'); move(e); });
  on(stick, 'pointermove', (e) => { if (e.pointerId === pid) move(e); });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => on(stick, ev, (e) => { if (e.pointerId === pid) release(); }));
  stick.axis = { x: 0, y: 0 };

  const pill = (act) => el.querySelector(`.ad-pill[data-act="${act}"]`);
  return {
    el,
    /** posição atual do direcional (-1..1), para a corrida */
    get axis() { return stick.axis; },
    /** atualiza o aspeto dos botões PAUSA, SOM e ECRÃ */
    setState({ paused, muted, sound, fullscreen }) {
      pill('pause').setAttribute('aria-pressed', String(!!paused));
      pill('sound').setAttribute('aria-pressed', String(!!sound));
      pill('sound').classList.toggle('is-off', !!muted);
      pill('screen').setAttribute('aria-pressed', String(!!fullscreen));
    },
    destroy() { stopRepeat(); offs.forEach((f) => f()); },
  };
}
