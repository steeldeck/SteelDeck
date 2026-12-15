// Controlos virtuais universais por cima/à volta do ecrã do jogo + editor no ecrã.
// Modo JOGAR: toques/cliques e teclas disparam ações sem atraso. Modo EDITAR: arrastar move (nunca dispara a ação),
// com grelha (snap), bloqueio, escala 0.6x–1.8x, opacidade 15–100 %, disposições (Auto, Clássico, Vertical, Arcade),
// esconder/mostrar botões, remapear teclas e botões do comando (Gamepad API), repor e exportar/importar JSON.
// Tudo é guardado em localStorage.
import { t as tr } from '@/i18n';
import { CONTROLS_KEY as KEY, CONTROLS_CHANGED, DEFAULT_KEYS, DEFAULT_PAD, DEFAULT_MODES, CONTEXT_OF, keyLabel } from './bindings';

// botões de jogo (ligados ao núcleo) e botões de sistema (ligados à app)
export const PAD_BTNS = ['A', 'B', 'X', 'Y', 'L', 'R', 'L2', 'R2', 'START', 'SELECT'];
const SYS_BTNS = ['exit', 'pause', 'sound', 'save', 'load', 'kbd', 'cfg', 'fs'];
const LABEL = { exit: 'SAIR', pause: 'PAUSA', sound: 'SOM', save: 'GRAVAR', load: 'CARREGAR', kbd: '⌨', cfg: '⚙', fs: '⛶', stick: '◉' };
// teclas e botões do comando por omissão: bindings.js (partilhados com o ecrã AJUSTAR CONTROLOS)

// disposições: retângulo do ecrã e posição (centro, em % da área de jogo) de cada controlo
const PRESETS = {
  classic: { screen: [3, 3, 94, 69], pos: { stick: [14, 86], exit: [50, 79], pause: [50, 86], sound: [50, 93], save: [38, 79], load: [62, 79], kbd: [38, 86], cfg: [62, 86], fs: [76, 95],
    A: [91, 85], B: [85, 91], X: [85, 79], Y: [79, 85], L: [29, 80], R: [71, 80], L2: [29, 88], R2: [71, 88], START: [63, 93], SELECT: [37, 93] }, opacity: 1 },
  portrait: { screen: [0, 3, 100, 40], pos: { stick: [24, 74], exit: [30, 50], pause: [50, 50], sound: [70, 50], save: [30, 56], load: [50, 56], kbd: [70, 56], cfg: [42, 94], fs: [58, 94],
    A: [86, 70], B: [70, 78], X: [70, 62], Y: [54, 70], L: [12, 60], R: [88, 58], L2: [12, 88], R2: [88, 88], START: [60, 87], SELECT: [40, 87] }, opacity: 1 },
  arcade: { screen: [0, 0, 100, 100], pos: { stick: [12, 72], exit: [6, 8], pause: [16, 8], sound: [26, 8], save: [74, 8], load: [84, 8], kbd: [94, 8], cfg: [6, 18], fs: [94, 18],
    A: [92, 70], B: [84, 82], X: [84, 58], Y: [76, 70], L: [8, 34], R: [92, 34], L2: [8, 46], R2: [92, 46], START: [56, 92], SELECT: [44, 92] }, opacity: 0.45 },
};
const LAYOUTS = [['auto', 'Auto'], ['classic', 'Clássico'], ['portrait', 'Vertical'], ['arcade', 'Arcade']];
const codeLabel = (c) => (c ? keyLabel(c) : '—');

function loadCfg() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
const blank = () => ({ layout: 'auto', scale: 1, opacity: 1, screen: 1, snap: true, locked: false, pos: {}, btn: {}, keys: {}, pad: {}, shown: {}, hidden: {} });

export function createControls(root, { system, onPad, onAxis, onSys, onKey }) {
  let cfg = { ...blank(), ...loadCfg() };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { /* sem armazenamento */ } };
  // teclas efetivas deste sistema: GERAL + as que este sistema muda (ecrã AJUSTAR CONTROLOS › perfil do sistema)
  const own = () => (cfg.sys && cfg.sys[system.id]) || {};
  const keys = () => ({ ...DEFAULT_KEYS, ...cfg.keys, ...(own().keys || {}) });
  const modes = () => ({ ...DEFAULT_MODES, ...(cfg.modes || {}) });
  const padMap = () => ({ ...DEFAULT_PAD, ...cfg.pad, ...(own().pad || {}) });
  let editing = false; let selected = null; let listening = null; // listening = { kind: 'key'|'pad', id }

  const layer = document.createElement('div'); layer.className = 'emc-layer'; root.appendChild(layer);
  const legend = document.createElement('p'); legend.className = 'emc-legend'; root.appendChild(legend);
  const presetName = () => (cfg.layout !== 'auto' ? cfg.layout : root.clientHeight > root.clientWidth * 1.05 ? 'portrait' : 'classic');
  const visible = (id) => {
    // por omissão só SAIR / PAUSA / SOM (o resto está no menu ≡ e pode ser mostrado no editor); system.sysButtons muda isto
    if (id === 'stick' || SYS_BTNS.includes(id)) {
      const def = id === 'stick' || (system.sysButtons || ['exit', 'pause', 'sound']).includes(id) || (id === 'kbd' && system.keyboard);
      return (def || (cfg.shown[system.id] || []).includes(id)) && !(cfg.hidden[system.id] || []).includes(id);
    }
    const def = system.buttons.includes(id);
    return (def || (cfg.shown[system.id] || []).includes(id)) && !(cfg.hidden[system.id] || []).includes(id);
  };
  const capOf = () => ''; // botões só com a letra/símbolo, como nos comandos de consola (sem nomes por baixo)

  // ---------- elementos ----------
  const els = {};
  function build() {
    layer.innerHTML = '';
    ['stick', ...PAD_BTNS, ...SYS_BTNS].forEach((id) => {
      const e = document.createElement('div'); e.dataset.id = id;
      if (id === 'stick') { e.className = 'emc emc-stick'; e.innerHTML = '<div class="emc-ring"><div class="emc-thumb"></div></div>'; }
      else if (['A', 'B', 'X', 'Y'].includes(id)) { e.className = `emc emc-round emc-${id}`; e.innerHTML = `<button type="button" tabindex="-1">${id}</button>`; }
      else { e.className = `emc emc-pill${SYS_BTNS.includes(id) ? ' emc-sys' : ''}`; const cap = capOf(id); e.innerHTML = `<button type="button" tabindex="-1">${tr(LABEL[id] || id)}${cap ? ` <i>${cap}</i>` : ''}</button>`; }
      layer.appendChild(e); els[id] = e;
    });
    place(); bind();
  }
  // tamanho do ecrã (CONFIG. › ECRÃ TÁTIL ou o editor): cresce/encolhe a partir do centro de cima; o núcleo desenha ao tamanho novo
  function placeScreen(P = PRESETS[presetName()]) {
    const [sx0, sy0, sw0, sh0] = P.screen; const k = Math.min(1.6, Math.max(0.5, Number(cfg.screen) || 1));
    const sw = Math.min(100, sw0 * k); const sh = Math.min(100, sh0 * k);
    const sx = Math.max(0, Math.min(100 - sw, sx0 + (sw0 - sw) / 2)); const sy = Math.max(0, Math.min(100 - sh, sy0));
    const scr = root.querySelector('.emp-screen'); if (scr) Object.assign(scr.style, { left: `${sx}%`, top: `${sy}%`, width: `${sw}%`, height: `${sh}%` });
  }
  function place() {
    const pn = presetName(); const P = PRESETS[pn];
    root.dataset.layout = pn;
    placeScreen(P);
    Object.entries(els).forEach(([id, e]) => {
      const p = cfg.pos[pn]?.[id] || P.pos[id]; const b = cfg.btn[id] || {};
      e.style.left = `${p[0]}%`; e.style.top = `${p[1]}%`;
      e.style.setProperty('--s', String((b.scale || 1) * cfg.scale));
      e.style.opacity = String(Math.max(0.15, (b.opacity ?? 1) * cfg.opacity * P.opacity));
      e.hidden = !visible(id) && !editing;
      e.classList.toggle('emc-off', !visible(id));
      e.classList.toggle('emc-sel', editing && selected === id);
    });
    layer.classList.toggle('emc-editing', editing);
    renderLegend(); if (editing) renderEditor();
  }
  function renderLegend() {
    const k = keys(); const c = (id) => codeLabel(k[id]?.[0]);
    // só os botões que este sistema tem, com o nome da consola (ex.: Mega Drive "J C" para o botão C)
    const btns = ['A', 'B', 'X', 'Y', 'L', 'R'].filter((b) => usesBtn(b)).map((b) => `${c(b)} ${system.names?.[b] || b}`).join(' · ');
    legend.textContent = `PC: ${c('up')}${c('left')}${c('down')}${c('right')}/${tr('setas movem')} · ${btns} · ${c('START')} start · ${c('pause')} ${tr('pausa')} · ${c('exit')} ${tr('sai')} · ${c('sound')} ${tr('som')}`;
  }

  // ---------- jogar: toques ----------
  const held = new Map(); const pressed = new Set();
  const fire = (id, on) => {
    if (on === pressed.has(id)) return;
    if (on) pressed.add(id); else pressed.delete(id);
    if (PAD_BTNS.includes(id) || ['up', 'down', 'left', 'right'].includes(id)) onPad(id, on);
    else if (on) onSys(id);
    if (els[id]) els[id].classList.toggle('emc-down', on);
  };
  let sid = null;
  const setStick = (dx, dy) => {
    const m = Math.hypot(dx, dy); const k = m > 1 ? 1 / m : 1; dx *= k; dy *= k;
    const thumb = els.stick.querySelector('.emc-thumb'); const ring = els.stick.querySelector('.emc-ring');
    thumb.style.transform = `translate(${dx * ring.clientWidth * 0.3}px, ${dy * ring.clientWidth * 0.3}px)`;
    if (system.analog) onAxis(dx, dy);
    fire('up', dy < -0.4); fire('down', dy > 0.4); fire('left', dx < -0.4); fire('right', dx > 0.4);
  };
  // botões de ação (A/B/X/Y): o mesmo dedo pode carregar em dois ao mesmo tempo (tocar no meio de A e B, ou deslizar
  // de B para A sem largar — ex.: correr e saltar no Mario); cada dedo tem o seu conjunto de botões premidos
  const FACE = ['A', 'B', 'X', 'Y'];
  const faceHits = (x, y) => {
    const cs = FACE.filter((f) => els[f] && !els[f].hidden && visible(f)).map((f) => {
      const r = els[f].querySelector('button').getBoundingClientRect(); const rad = r.width / 2;
      return { f, cx: r.left + rad, cy: r.top + rad, rad, d: Math.hypot(x - (r.left + rad), y - (r.top + rad)) };
    });
    const hit = new Set(cs.filter((c) => c.d <= c.rad * 1.2).map((c) => c.f));
    // no espaço entre dois botões (perto da linha que os une) carrega nos dois
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
      const a = cs[i]; const b = cs[j]; const D = Math.hypot(a.cx - b.cx, a.cy - b.cy);
      if (a.d + b.d <= D * 1.2 && Math.max(a.d, b.d) < D) { hit.add(a.f); hit.add(b.f); }
    }
    return [...hit];
  };
  const faceSet = (pid, x, y, first) => {
    const now = new Set(faceHits(x, y)); if (first && !now.size) now.add(first);
    const before = held.get(pid) || new Set();
    before.forEach((f) => { if (!now.has(f) && ![...held].some(([k, v]) => k !== pid && v instanceof Set && v.has(f))) fire(f, false); });
    now.forEach((f) => { if (!before.has(f)) fire(f, true); });
    held.set(pid, now);
  };
  function bind() {
    Object.entries(els).forEach(([id, e]) => {
      e.addEventListener('contextmenu', (ev) => ev.preventDefault()); // toque longo: sem menu de copiar/selecionar
      e.addEventListener('pointerdown', (ev) => {
        ev.preventDefault(); try { e.setPointerCapture(ev.pointerId); } catch { /* ok */ }
        if (editing) { startDrag(id, e, ev); return; }
        if (id === 'stick') { sid = ev.pointerId; moveStick(ev); return; }
        if (FACE.includes(id)) faceSet(ev.pointerId, ev.clientX, ev.clientY, id);
        else { held.set(ev.pointerId, id); fire(id, true); }
        if (navigator.vibrate) try { navigator.vibrate(8); } catch { /* sem vibração */ }
      });
      e.addEventListener('pointermove', (ev) => {
        if (editing) return;
        if (id === 'stick' && ev.pointerId === sid) moveStick(ev);
        else if (FACE.includes(id) && held.get(ev.pointerId) instanceof Set) faceSet(ev.pointerId, ev.clientX, ev.clientY);
      });
      const end = (ev) => {
        if (editing) return;
        if (id === 'stick' && ev.pointerId === sid) { sid = null; setStick(0, 0); return; }
        const h = held.get(ev.pointerId); if (!h) return;
        held.delete(ev.pointerId);
        if (h instanceof Set) { h.forEach((f) => { if (![...held.values()].some((v) => v instanceof Set && v.has(f))) fire(f, false); }); return; }
        if (PAD_BTNS.includes(h)) fire(h, false); else { pressed.delete(h); els[h]?.classList.remove('emc-down'); }
      };
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => e.addEventListener(t, end));
    });
  }
  function moveStick(ev) {
    const r = els.stick.querySelector('.emc-ring').getBoundingClientRect(); const rad = r.width / 2;
    setStick((ev.clientX - r.left - rad) / rad, (ev.clientY - r.top - rad) / rad);
  }

  // ---------- editar: arrastar ----------
  function startDrag(id, e, ev) {
    selected = id; place();
    if (cfg.locked) return;
    const box = root.getBoundingClientRect(); const pn = presetName();
    const move = (m) => {
      let x = ((m.clientX - box.left) / box.width) * 100; let y = ((m.clientY - box.top) / box.height) * 100;
      if (cfg.snap) { x = Math.round(x / 2.5) * 2.5; y = Math.round(y / 2.5) * 2.5; }
      x = Math.max(2, Math.min(98, x)); y = Math.max(2, Math.min(98, y));
      cfg.pos[pn] = { ...(cfg.pos[pn] || {}), [id]: [x, y] }; e.style.left = `${x}%`; e.style.top = `${y}%`;
    };
    const up = () => { e.removeEventListener('pointermove', move); e.removeEventListener('pointerup', up); e.removeEventListener('pointercancel', up); save(); };
    e.addEventListener('pointermove', move); e.addEventListener('pointerup', up); e.addEventListener('pointercancel', up);
  }

  // ---------- painel do editor ----------
  const panel = document.createElement('div'); panel.className = 'emc-panel'; panel.hidden = true; root.appendChild(panel);
  const allIds = ['stick', ...PAD_BTNS, ...SYS_BTNS];
  const nameOf = (id) => (id === 'stick' ? tr('Analógico') : tr(LABEL[id] || id));
  function renderEditor() {
    const b = selected ? (cfg.btn[selected] || {}) : null; const k = keys(); const pm = padMap();
    const isOn = (id) => visible(id);
    panel.innerHTML = `
      <div class="emc-row"><b>${tr('EDITAR CONTROLOS')}</b><span class="emc-hint">${tr('Arrasta os botões. Toca num botão para o ajustar.')}</span></div>
      <div class="emc-row">${LAYOUTS.map(([v, l]) => `<button data-e="layout" data-v="${v}" class="${cfg.layout === v ? 'on' : ''}">${tr(l)}</button>`).join('')}</div>
      <div class="emc-row"><label>${tr('Escala geral')} <input data-e="gscale" type="range" min="0.6" max="1.8" step="0.05" value="${cfg.scale}"></label>
        <label>${tr('Opacidade geral')} <input data-e="gop" type="range" min="0.15" max="1" step="0.05" value="${cfg.opacity}"></label>
        <label>${tr('Tamanho do ecrã')} <input data-e="gscr" type="range" min="0.5" max="1.6" step="0.05" value="${cfg.screen ?? 1}"></label></div>
      <div class="emc-row"><button data-e="snap" class="${cfg.snap ? 'on' : ''}">${tr('Grelha')}</button><button data-e="lock" class="${cfg.locked ? 'on' : ''}">${tr('Bloquear posições')}</button></div>
      ${selected ? `<div class="emc-row emc-selbox"><b>${nameOf(selected)}</b>
        <label>${tr('Escala')} <input data-e="scale" type="range" min="0.6" max="1.8" step="0.05" value="${b.scale || 1}"></label>
        <label>${tr('Opacidade')} <input data-e="op" type="range" min="0.15" max="1" step="0.05" value="${b.opacity ?? 1}"></label>
        <button data-e="vis">${isOn(selected) ? tr('Esconder') : tr('Mostrar')}</button>
        ${selected !== 'stick' && !['kbd', 'cfg'].includes(selected) ? `<button data-e="rekey" class="${listening?.kind === 'key' ? 'on' : ''}">${listening?.kind === 'key' ? tr('Prime uma tecla…') : `${tr('Tecla')}: ${codeLabel(k[selected]?.[0])}`}</button>` : ''}
        ${PAD_BTNS.includes(selected) ? `<button data-e="repad" class="${listening?.kind === 'pad' ? 'on' : ''}">${listening?.kind === 'pad' ? tr('Prime no comando…') : `${tr('Comando')}: ${pm[selected] ?? '—'}`}</button>` : ''}
      </div>` : ''}
      <div class="emc-row emc-chips">${allIds.map((id) => `<button data-e="toggle" data-v="${id}" class="${isOn(id) ? 'on' : ''}">${nameOf(id)}</button>`).join('')}</div>
      <div class="emc-row"><button data-e="reset">${tr('Repor predefinição')}</button><button data-e="export">${tr('Exportar JSON')}</button><button data-e="import">${tr('Importar JSON')}</button><button data-e="done" class="on">${tr('Concluir')}</button></div>`;
  }
  panel.addEventListener('input', (ev) => {
    const e = ev.target.dataset.e; const v = Number(ev.target.value);
    if (e === 'gscale') cfg.scale = v; else if (e === 'gop') cfg.opacity = v; else if (e === 'gscr') { cfg.screen = v; save(); placeScreen(); return; }
    else if (e === 'scale' && selected) cfg.btn[selected] = { ...(cfg.btn[selected] || {}), scale: v };
    else if (e === 'op' && selected) cfg.btn[selected] = { ...(cfg.btn[selected] || {}), opacity: v };
    save();
    Object.entries(els).forEach(([id, el]) => { const b = cfg.btn[id] || {}; el.style.setProperty('--s', String((b.scale || 1) * cfg.scale)); el.style.opacity = String(Math.max(0.15, (b.opacity ?? 1) * cfg.opacity * PRESETS[presetName()].opacity)); });
  });
  panel.addEventListener('click', (ev) => {
    const bt = ev.target.closest('[data-e]'); if (!bt || ev.target.tagName === 'INPUT') return;
    const e = bt.dataset.e; const v = bt.dataset.v;
    const listToggle = (key, id, on) => { const s = new Set(cfg[key][system.id] || []); if (on) s.add(id); else s.delete(id); cfg[key] = { ...cfg[key], [system.id]: [...s] }; };
    if (e === 'layout') cfg.layout = v;
    else if (e === 'snap') cfg.snap = !cfg.snap;
    else if (e === 'lock') cfg.locked = !cfg.locked;
    else if (e === 'vis' || e === 'toggle') { const id = e === 'vis' ? selected : v; const on = !visible(id); listToggle('hidden', id, !on); if (on) listToggle('shown', id, true); }
    else if (e === 'rekey') listening = { kind: 'key', id: selected };
    else if (e === 'repad') listening = { kind: 'pad', id: selected };
    else if (e === 'reset') { if (confirm(tr('Repor todos os controlos?'))) cfg = blank(); }
    else if (e === 'export') {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(cfg, null, 2)], { type: 'application/json' }));
      a.download = 'steeldeck-controlos.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } else if (e === 'import') {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json,.json';
      inp.onchange = async () => { try { cfg = { ...blank(), ...JSON.parse(await inp.files[0].text()) }; save(); build(); } catch { alert(tr('Ficheiro de configuração inválido.')); } };
      inp.click(); return;
    } else if (e === 'done') { setEditing(false); return; }
    save(); place();
  });

  function setEditing(on) {
    editing = on; listening = null; if (!on) selected = null;
    panel.hidden = !on; root.classList.toggle('emp-edit', on);
    [...pressed].forEach((id) => fire(id, false));
    place();
  }

  // ---------- teclado físico ----------
  // só as ações do jogo (as da interface, como Confirmar/Voltar, ficam para fora dos jogos)
  // só as ações do jogo e só os botões que este sistema usa (as teclas de botões que ele não tem não roubam teclas aos outros)
  const usesBtn = (id) => !PAD_BTNS.includes(id) || system.buttons.includes(id) || (cfg.shown[system.id] || []).includes(id);
  const codeTo = () => { const m = {}; Object.entries(keys()).forEach(([id, cs]) => { if (CONTEXT_OF[id] === 'app' || !usesBtn(id)) return; (cs || []).forEach((c) => { if (c) m[c] = id; }); }); return m; };
  let cmap = codeTo();
  const capturing = () => document.documentElement.dataset.sdKeycapture === '1'; // ecrã AJUSTAR CONTROLOS aberto
  // turbo: carrega no A muito depressa enquanto está ativo (a segurar ou alternado)
  let turboOn = false; let turboT = 0; let turboPhase = false;
  const setTurbo = (on) => {
    if (on === turboOn) return; turboOn = on; clearInterval(turboT);
    if (on) turboT = setInterval(() => { turboPhase = !turboPhase; onPad('A', turboPhase); }, 45);
    else if (turboPhase) { turboPhase = false; onPad('A', false); }
  };
  let ffOn = false;
  const setFf = (on) => { if (on === ffOn) return; ffOn = on; onSys('ff', on); };
  // ações especiais de tecla (sem botão no ecrã); devolve true se tratou
  const special = (id, down) => {
    if (id === 'turbo') { if (modes().turbo === 'toggle') { if (down) setTurbo(!turboOn); } else setTurbo(down); return true; }
    if (id === 'ff') { if (modes().ff === 'toggle') { if (down) setFf(!ffOn); } else setFf(down); return true; }
    if (id === 'restart' || id === 'menu') { if (down) onSys(id); return true; }
    return false;
  };
  const onKeyDown = (ev) => {
    if (capturing()) return;
    if (ev.target && /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) return;
    if (listening?.kind === 'key') {
      ev.preventDefault(); const id = listening.id;
      const o = own(); cfg.sys = { ...(cfg.sys || {}), [system.id]: { ...o, keys: { ...(o.keys || {}), [id]: [ev.code, ...((keys()[id] || []).slice(1))] } } };
      listening = null; save(); cmap = codeTo(); place(); return;
    }
    if (editing) return;
    const id = cmap[ev.code]; if (!id) return;
    ev.preventDefault(); // setas/espaço não fazem scroll da página
    if (ev.repeat) return;
    if (special(id, true)) return;
    if (PAD_BTNS.includes(id) || ['up', 'down', 'left', 'right'].includes(id)) fire(id, true); else onSys(id);
  };
  const onKeyUp = (ev) => {
    if (capturing()) return;
    const id = cmap[ev.code]; if (!id) return;
    if (id === 'turbo' || id === 'ff') { special(id, false); return; }
    if (PAD_BTNS.includes(id) || ['up', 'down', 'left', 'right'].includes(id)) { ev.preventDefault(); fire(id, false); }
  };
  window.addEventListener('keydown', onKeyDown); window.addEventListener('keyup', onKeyUp);
  // botões do meio e laterais do rato também podem ter ações (o esquerdo e o direito servem para clicar)
  const mouseCode = (ev) => (ev.button === 1 || ev.button === 3 || ev.button === 4 ? `Mouse${ev.button}` : null);
  const onMouseDown = (ev) => { const c = mouseCode(ev); if (!c || capturing() || editing) return; const id = cmap[c]; if (!id) return; ev.preventDefault(); if (special(id, true)) return; if (PAD_BTNS.includes(id) || ['up', 'down', 'left', 'right'].includes(id)) fire(id, true); else onSys(id); };
  const onMouseUp = (ev) => { const c = mouseCode(ev); if (!c || capturing()) return; const id = cmap[c]; if (!id) return; if (id === 'turbo' || id === 'ff') special(id, false); else if (PAD_BTNS.includes(id) || ['up', 'down', 'left', 'right'].includes(id)) fire(id, false); };
  window.addEventListener('mousedown', onMouseDown); window.addEventListener('mouseup', onMouseUp);
  // o ecrã AJUSTAR CONTROLOS guardou teclas novas: passam a valer já, sem sair do jogo
  const onChanged = () => { const c = loadCfg(); cfg = { ...cfg, keys: c.keys || {}, pad: c.pad || {}, modes: c.modes || {}, sys: c.sys || {}, scale: c.scale ?? cfg.scale, opacity: c.opacity ?? cfg.opacity, screen: c.screen ?? cfg.screen }; cmap = codeTo(); place(); };
  window.addEventListener(CONTROLS_CHANGED, onChanged);
  const extraWins = []; // janelas do emulador (iframe): as teclas premidas lá dentro também contam

  // ---------- comando físico (Gamepad API) ----------
  let raf = 0; const padPrev = {};
  const pollPads = () => {
    raf = requestAnimationFrame(pollPads);
    const gp = [...(navigator.getGamepads?.() || [])].find(Boolean); if (!gp) return;
    if (listening?.kind === 'pad') {
      const i = gp.buttons.findIndex((b) => b.pressed);
      if (i >= 0) { const o = own(); cfg.sys = { ...(cfg.sys || {}), [system.id]: { ...o, pad: { ...(o.pad || {}), [listening.id]: i } } }; listening = null; save(); place(); }
      return;
    }
    if (editing || capturing()) return;
    const pm = padMap();
    Object.entries(pm).forEach(([id, i]) => { const on = !!gp.buttons[i]?.pressed; if (padPrev[id] !== on) { padPrev[id] = on; fire(id, on); } });
    const [ax = 0, ay = 0] = gp.axes; const dead = Math.hypot(ax, ay) > 0.2;
    if (dead || padPrev.axis) { padPrev.axis = dead; if (system.analog) onAxis(dead ? ax : 0, dead ? ay : 0); if (!gp.buttons[12]?.pressed && !gp.buttons[13]?.pressed && !gp.buttons[14]?.pressed && !gp.buttons[15]?.pressed) { fire('up', ay < -0.5); fire('down', ay > 0.5); fire('left', ax < -0.5); fire('right', ax > 0.5); } }
  };
  raf = requestAnimationFrame(pollPads);

  // ---------- teclado virtual (ZX Spectrum e atalhos) ----------
  const kbd = document.createElement('div'); kbd.className = 'emc-kbd'; kbd.hidden = true; root.appendChild(kbd);
  const ROWS = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL⏎', '⇧ZXCVBNM.␣'];
  kbd.innerHTML = ROWS.map((r) => `<div>${[...r].map((c) => `<button type="button" tabindex="-1" data-c="${c}">${c === '␣' ? 'SPACE' : c === '⏎' ? 'ENTER' : c === '⇧' ? 'SHIFT' : c}</button>`).join('')}<button type="button" tabindex="-1" data-c="close" ${r === ROWS[0] ? '' : 'hidden'}>✕</button></div>`).join('');
  const keyInfo = (c) => {
    if (c === '␣') return { key: ' ', code: 'Space', keyCode: 32 }; if (c === '⏎') return { key: 'Enter', code: 'Enter', keyCode: 13 };
    if (c === '⇧') return { key: 'Shift', code: 'ShiftLeft', keyCode: 16 }; if (c === '.') return { key: '.', code: 'Period', keyCode: 190 };
    if (/\d/.test(c)) return { key: c, code: `Digit${c}`, keyCode: c.charCodeAt(0) };
    return { key: c.toLowerCase(), code: `Key${c}`, keyCode: c.charCodeAt(0) };
  };
  kbd.addEventListener('pointerdown', (ev) => { const b = ev.target.closest('[data-c]'); if (!b) return; ev.preventDefault(); if (b.dataset.c === 'close') { kbd.hidden = true; return; } b.classList.add('down'); onKey(keyInfo(b.dataset.c), true); });
  kbd.addEventListener('pointerup', (ev) => { const b = ev.target.closest('[data-c]'); if (!b || b.dataset.c === 'close') return; b.classList.remove('down'); onKey(keyInfo(b.dataset.c), false); });

  const ro = new ResizeObserver(() => place()); ro.observe(root);
  build();
  return {
    setEditing, get editing() { return editing; },
    toggleKeyboard() { kbd.hidden = !kbd.hidden; },
    attachWindow(w) { try { w.addEventListener('keydown', onKeyDown); w.addEventListener('keyup', onKeyUp); extraWins.push(w); } catch { /* outra origem */ } },
    releaseAll() { [...pressed].forEach((id) => fire(id, false)); },
    legendText: () => legend.textContent,
    destroy() { cancelAnimationFrame(raf); ro.disconnect(); clearInterval(turboT); window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousedown', onMouseDown); window.removeEventListener('mouseup', onMouseUp); window.removeEventListener(CONTROLS_CHANGED, onChanged); extraWins.forEach((w) => { try { w.removeEventListener('keydown', onKeyDown); w.removeEventListener('keyup', onKeyUp); } catch { /* fechada */ } }); },
  };
}
