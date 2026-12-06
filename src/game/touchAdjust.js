// Botões no ecrã ajustáveis, comum a todos os jogos do sistema (CONFIG. › ECRÃ TÁTIL).
// Por jogo: opacidade e tamanho gerais, tamanho do ecrã do jogo e, por botão, posição (arrastada no ecrã), tamanho e
// opacidade. A posição guarda-se em fração da área do jogo, à parte para o ecrã normal/em pé ('p') e para o ecrã
// inteiro ou deitado ('l'). O ecrã do jogo muda de tamanho pela largura do elemento (não por zoom do desenho): os jogos
// voltam a desenhar ao tamanho novo (ou são pixel art nítida), por isso a imagem não perde qualidade.
// Modo AJUSTAR NO ECRÃ: toca num botão (ou no ecrã do jogo) para o escolher e arrasta-o; na barra mudam-se o tamanho e
// a opacidade. Enquanto se ajusta, nada chega ao jogo. Guarda em localStorage; quem ouve TOUCH_CHANGED aplica logo.
import './touchAdjust.css';
import { t as tr } from '../i18n';

export const TOUCH_GAMES = [['atomicdrag', 'AtonicDrag'], ['erawar', 'Guerra das Eras'], ['space', 'Patrulha Estelar'], ['snake', 'Cobra'], ['pinball', 'FlipperScrap']];
export const TOUCH_CHANGED = 'steeldeck:touch-changed';
export const TOUCH_EDIT = 'steeldeck:touch-edit'; // detail: { game } — o jogo aberto entra no modo de ajuste
const keyOf = (game) => `sd_touch_${game}_v1`;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const num = (v, d, a, b) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, a, b) : d);

export const blankTouch = () => ({ opacity: 1, scale: 1, screen: 1, items: {} });
function clean(o) {
  const out = blankTouch(); if (!o || typeof o !== 'object') return out;
  out.opacity = num(o.opacity, 1, 0.15, 1); out.scale = num(o.scale, 1, 0.6, 1.8); out.screen = num(o.screen, 1, 0.5, 1.6);
  if (o.items && typeof o.items === 'object') Object.entries(o.items).forEach(([id, it]) => {
    if (!/^[a-z0-9_-]{1,24}$/i.test(id) || !it || typeof it !== 'object') return;
    const r = {};
    if (it.s !== undefined) r.s = num(it.s, 1, 0.5, 2);
    if (it.o !== undefined) r.o = num(it.o, 1, 0.15, 1);
    ['p', 'l'].forEach((k) => { const p = it[k]; if (Array.isArray(p) && p.length === 2) r[k] = [num(p[0], 0, -2, 2), num(p[1], 0, -2, 2)]; });
    out.items[id] = r;
  });
  return out;
}
export function getTouch(game) { try { return clean(JSON.parse(localStorage.getItem(keyOf(game)))); } catch { return blankTouch(); } }
export function saveTouch(game, cfg) {
  const c = clean(cfg);
  try { localStorage.setItem(keyOf(game), JSON.stringify(c)); } catch { /* sem armazenamento: fica só nesta sessão */ }
  window.dispatchEvent(new CustomEvent(TOUCH_CHANGED, { detail: { game, cfg: c } }));
  return c;
}
export const resetTouch = (game) => saveTouch(game, blankTouch());

/**
 * game   id (TOUCH_GAMES)        root   área do jogo (limites, barra e arrastar)
 * items  [{ id, label, sel }]     screen { sel, label?, apply?(s) } — apply próprio quando o jogo calcula o tamanho
 * mode() 'p' | 'l'               isRot() jogo rodado 90° pelo CSS        toggleFs/isFs/fsLabels: botão de ecrã inteiro na barra
 */
export function createTouchAdjust({ game, root, items, screen, mode, isRot = () => false, toggleFs, isFs, fsLabels = [tr('ECRÃ DEITADO'), tr('ECRÃ EM PÉ')] }) {
  let cfg = getTouch(game);
  let editing = false; let sel = items[0]?.id; let drag = null; let bar = null; let lastScr = '';
  const SCR = 'screen';
  const all = [...items, ...(screen ? [{ id: SCR, label: screen.label || tr('ECRÃ DO JOGO'), sel: screen.sel }] : [])];
  const nodes = (id) => { const it = all.find((x) => x.id === id); return it ? [...root.querySelectorAll(it.sel)] : []; };
  const curMode = () => (mode ? mode() : (isFs?.() || window.innerWidth > window.innerHeight ? 'l' : 'p'));
  if (getComputedStyle(root).position === 'static') root.style.position = 'relative';

  function applyScreen() {
    if (!screen) return;
    const s = cfg.screen; const key = `${s}|${curMode()}|${root.clientWidth}x${root.clientHeight}`;
    if (key === lastScr) return; lastScr = key;
    if (screen.apply) { screen.apply(s); return; }
    nodes(SCR).forEach((n) => {
      n.style.width = ''; n.style.maxWidth = ''; n.style.marginInline = ''; n.style.alignSelf = ''; n.style.justifySelf = '';
      if (s === 1) return;
      const base = n.offsetWidth; if (!base) return;
      n.style.width = `${Math.round(Math.min(root.clientWidth, base * s))}px`; n.style.maxWidth = 'none';
      n.style.alignSelf = 'center'; n.style.justifySelf = 'center'; n.style.marginInline = 'auto';
    });
  }
  function apply() {
    const W = root.clientWidth || 1; const H = root.clientHeight || 1; const m = curMode();
    if (!nodes(sel).length || (sel && !nodes(sel).some((n) => n.offsetParent))) sel = all.find((x) => nodes(x.id).some((n) => n.offsetParent))?.id || sel;
    items.forEach(({ id }) => {
      const it = cfg.items[id] || {}; const p = it[m] || [0, 0]; const s = (it.s ?? 1) * cfg.scale;
      nodes(id).forEach((n) => {
        n.dataset.tadj = id;
        n.style.translate = p[0] || p[1] ? `${(p[0] * W).toFixed(1)}px ${(p[1] * H).toFixed(1)}px` : '';
        n.style.scale = s !== 1 ? String(s) : '';
        n.style.opacity = String(Math.max(0.15, (it.o ?? 1) * cfg.opacity));
        n.classList.toggle('sd-tsel', editing && sel === id);
      });
    });
    nodes(SCR).forEach((n) => { n.dataset.tadj = SCR; n.classList.toggle('sd-tsel', editing && sel === SCR); });
    applyScreen();
    root.classList.toggle('sd-tedit', editing);
    if (bar) syncBar();
  }
  const save = () => { cfg = saveTouch(game, cfg); };
  const setItem = (id, patch, keep = true) => { cfg = { ...cfg, items: { ...cfg.items, [id]: { ...(cfg.items[id] || {}), ...patch } } }; if (keep) save(); apply(); };

  // ---------- barra ----------
  function syncBar() {
    const isScr = sel === SCR; const it = cfg.items[sel] || {};
    bar.querySelector('[data-k="name"]').textContent = all.find((x) => x.id === sel)?.label || '';
    bar.querySelector('[data-k="s"]').value = String(isScr ? cfg.screen : it.s ?? 1);
    const o = bar.querySelector('[data-k="o"]'); o.value = String(it.o ?? 1); o.disabled = isScr || sel === 'menu';
    bar.querySelector('[data-k="h"]').textContent = isScr ? tr('Muda o tamanho do ecrã do jogo na barra (a imagem não perde qualidade).') : tr('Toca num botão e arrasta-o para onde der mais jeito. Toca no ecrã do jogo para lhe mudar o tamanho.');
    const fs = bar.querySelector('[data-b="fs"]'); if (fs) fs.textContent = isFs?.() ? fsLabels[1] : fsLabels[0];
  }
  function openBar() {
    bar = document.createElement('div'); bar.className = 'sd-tbar';
    bar.innerHTML = `
      <p class="sd-tbar-t">${tr('AJUSTAR NO ECRÃ')} · <b data-k="name"></b></p>
      <p class="sd-tbar-h" data-k="h"></p>
      <label>${tr('TAMANHO')} <input data-k="s" type="range" min="0.5" max="2" step="0.05"></label>
      <label>${tr('OPACIDADE')} <input data-k="o" type="range" min="0.15" max="1" step="0.05"></label>
      <div class="sd-tbar-b">
        ${toggleFs ? '<button type="button" data-b="fs"></button>' : ''}
        <button type="button" data-b="one">${tr('REPOR ESTE')}</button>
        <button type="button" data-b="all">${tr('REPOR TUDO')}</button>
        <button type="button" data-b="done" class="is-main">${tr('CONCLUIR')}</button>
      </div>`;
    bar.addEventListener('input', (e) => {
      const k = e.target.dataset.k; const v = Number(e.target.value);
      if (k === 's' && sel === SCR) { cfg = { ...cfg, screen: clamp(v, 0.5, 1.6) }; save(); lastScr = ''; apply(); return; }
      if (k === 's' || k === 'o') setItem(sel, { [k]: v });
    });
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('[data-b]')?.dataset.b;
      if (b === 'one') { if (sel === SCR) cfg = { ...cfg, screen: 1 }; else { const it = { ...cfg.items }; delete it[sel]; cfg = { ...cfg, items: it }; } save(); lastScr = ''; apply(); }
      if (b === 'all') { cfg = { ...blankTouch(), opacity: cfg.opacity, scale: cfg.scale }; save(); lastScr = ''; apply(); }
      if (b === 'done') stopEdit();
      if (b === 'fs') toggleFs?.();
    });
    ['pointerdown', 'pointerup', 'click', 'keydown'].forEach((ev) => bar.addEventListener(ev, (e) => e.stopPropagation()));
    root.appendChild(bar); syncBar();
  }

  // ---------- arrastar (apanhado antes do jogo: em ajuste nada atua) ----------
  const idOf = (t) => t.closest?.('[data-tadj]')?.dataset.tadj;
  function onDown(e) {
    if (!editing || bar?.contains(e.target)) return;
    e.preventDefault(); e.stopPropagation();
    const id = idOf(e.target); if (!id || !root.contains(e.target.closest('[data-tadj]'))) return;
    sel = id; const m = curMode();
    drag = id === SCR ? null : { id, pid: e.pointerId, x: e.clientX, y: e.clientY, p: ((cfg.items[id] || {})[m] || [0, 0]).slice(), m };
    try { root.setPointerCapture(e.pointerId); } catch { /* sem captura */ }
    apply();
  }
  function onMove(e) {
    if (!editing || !drag || e.pointerId !== drag.pid) return;
    e.preventDefault(); e.stopPropagation();
    let dx = e.clientX - drag.x; let dy = e.clientY - drag.y;
    if (isRot()) { const t = dx; dx = dy; dy = -t; } // rodado 90°: x do ecrã = y do jogo
    const W = root.clientWidth || 1; const H = root.clientHeight || 1;
    const prev = (cfg.items[drag.id] || {})[drag.m];
    setItem(drag.id, { [drag.m]: [drag.p[0] + dx / W, drag.p[1] + dy / H] }, false);
    // o centro do botão não pode sair da área do jogo (senão perdia-se)
    const n = nodes(drag.id)[0]; if (!n) return;
    const r = n.getBoundingClientRect(); const b = root.getBoundingClientRect();
    const cx = r.left + r.width / 2; const cy = r.top + r.height / 2;
    if (cx < b.left + 8 || cx > b.right - 8 || cy < b.top + 8 || cy > b.bottom - 8) setItem(drag.id, { [drag.m]: prev || [0, 0] }, false);
  }
  function onUp(e) {
    if (!editing || bar?.contains(e.target)) return;
    e.preventDefault(); e.stopPropagation();
    if (drag && e.pointerId === drag.pid) { drag = null; save(); }
  }
  const block = (e) => { if (editing && !bar?.contains(e.target)) { e.preventDefault(); e.stopPropagation(); } };
  const EVS = [['pointerdown', onDown], ['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onUp], ['click', block], ['touchstart', block], ['mousedown', block]];
  EVS.forEach(([ev, fn]) => root.addEventListener(ev, fn, { capture: true, passive: false }));
  const onKey = (e) => { if (editing && e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); stopEdit(); } };
  window.addEventListener('keydown', onKey, true);

  function startEdit() { if (editing) return; editing = true; openBar(); apply(); }
  function stopEdit() { if (!editing) return; editing = false; drag = null; bar?.remove(); bar = null; apply(); }

  const onChanged = (e) => { if (e.detail?.game === game && !drag) { cfg = e.detail.cfg || getTouch(game); lastScr = ''; apply(); } };
  const onEdit = (e) => { if (root.isConnected && (!e.detail?.game || e.detail.game === game)) startEdit(); };
  window.addEventListener(TOUCH_CHANGED, onChanged); window.addEventListener(TOUCH_EDIT, onEdit);
  let rafA = 0; const later = () => { if (!rafA) rafA = requestAnimationFrame(() => { rafA = 0; apply(); }); };
  const ro = new ResizeObserver(later); ro.observe(root);
  const mo = new MutationObserver(later); mo.observe(root, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('resize', later);
  apply();

  return {
    get editing() { return editing; },
    startEdit, stopEdit, refresh: () => { lastScr = ''; apply(); },
    destroy() {
      stopEdit(); ro.disconnect(); mo.disconnect(); cancelAnimationFrame(rafA);
      window.removeEventListener(TOUCH_CHANGED, onChanged); window.removeEventListener(TOUCH_EDIT, onEdit);
      window.removeEventListener('resize', later); window.removeEventListener('keydown', onKey, true);
      EVS.forEach(([ev, fn]) => root.removeEventListener(ev, fn, { capture: true, passive: false }));
    },
  };
}
