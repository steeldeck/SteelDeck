// AtonicDrag — ecrã CUSTOMIZE (Parte 3), montado como nas imagens de referência:
// garagem escura de fundo, o carro à esquerda, título e subtítulo em cima à esquerda, BALANCE em cima à direita,
// painel à direita com as opções da categoria, carrinho (VIEW CART / n ITEMS) e CANCEL, e as categorias em baixo:
// COLOR, DECAL, RIMS, NEON e GAUGES (o botão GAUGES ocupa o lugar do antigo SUSP, a pedido do utilizador).
// Tudo o que se escolhe é só pré-visualização (rascunho); só fica guardado ao carregar APPLY no carrinho.
// Controlos: direcional move a seleção, + escolhe, − volta (do painel para as categorias; das categorias para a Garagem).
import { formatMoney, roundRect, inRect, FOCUS } from '../ui/draw';
import { LABEL, COND, DISPLAY, capFont, spacing } from '../ui/fonts';
import { img, rgbOf } from '../ui/assets';
import { drawCarSprite, RIM_IMG, DECAL_IMG } from '../ui/carSprite';
import { drawGaugeFit, bandColor } from '../ui/gauges';
import { nearest } from '../ui/nav';
import { W, H } from '../engine/view';
import { createCartModal } from './cartModal';
import { carById } from '../state/cars';
import {
  STOCK, STOCK_SWATCH, PAINT, NEON, DECALS, RIMS, GAUGE_STYLES, PRICES, cartItems, cleanCustomization,
} from '../state/catalog';
import bgUrl from '../assets/customize_bg.jpg';
import icoColor from '../assets/ico_color.webp';
import icoDecal from '../assets/ico_decal.webp';
import icoRims from '../assets/ico_rims.webp';
import icoNeon from '../assets/ico_neon.webp';
import icoGauge from '../assets/ico_gauge.webp';
import icoCart from '../assets/ico_cart.webp';

// medidas das imagens de referência (moldura 2000 × 900) -> ecrã do jogo (960 × 540): x · 0.48, y · 0.48 + 54
const X = (v) => v * 0.48; const Y = (v) => v * 0.48 + 54;
const ORANGE = '#ff5a16'; const OFF = '#2a2e3a'; const RED = '#932129'; const GREEN = '#29d369';
const ON_ORANGE = '#3d1404'; // texto/ícone em cima do laranja
// cor de néon escolhida: a amostra fica mais clara (como nas imagens de referência) e com contorno branco
const lift = (v) => Math.round(v <= 112 ? 149 + (v * 30) / 112 : Math.min(255, 179 + ((v - 112) * 76) / 108));
const neonPicked = (hex) => `rgb(${rgbOf(hex).map(lift).join(',')})`;
export const PANEL = { x: X(1364), y: Y(104), w: X(1993 - 1364), h: X(796 - 104) };

const CATS = [
  { id: 'color', label: 'COLOR', icon: icoColor, title: 'PAINT & FINISH' },
  { id: 'decal', label: 'DECAL', icon: icoDecal, title: 'DECALS' },
  { id: 'rims', label: 'RIMS', icon: icoRims, title: 'RIMS' },
  { id: 'neon', label: 'NEON', icon: icoNeon, title: 'NEON' },
  { id: 'gauges', label: 'GAUGES', icon: icoGauge, title: 'GAUGES' },
];
const COLOR_TABS = [{ label: 'BODY', key: 'color' }, { label: 'RIMS', key: 'rimColor' }, { label: 'DECAL', key: 'decalColor' }];
const GAUGE_TABS = [{ label: 'STYLE', key: 'gaugeStyle' }, { label: 'NEEDLE', key: 'needleColor' }, { label: 'FACE', key: 'faceColor' }, { label: 'N2O', key: 'nitroColor' }];

const rect = (x0, y0, x1, y1) => ({ x: X(x0), y: Y(y0), w: X(x1 - x0), h: X(y1 - y0) });
const catRect = (i) => ({ x: X(110 + i * 173), y: Y(710), w: X(155), h: X(124) });
const CART_BTN = rect(1386, 690, 1697, 778);
const CANCEL_BTN = rect(1730, 690, 1975, 778);
const STOCK_BAR = rect(1414, 272, 1946, 337);
const NEON_BAR = rect(1419, 165, 1940, 228);
const tabRects = (n) => { // separadores de cima do painel (3 em PAINT, 4 em GAUGES)
  const x0 = 1414; const x1 = 1946; const gap = n === 3 ? 38 : 16; const w = (x1 - x0 - gap * (n - 1)) / n;
  return Array.from({ length: n }, (_, i) => rect(x0 + i * (w + gap), 193, x0 + i * (w + gap) + w, 264));
};
const paintGrid = (i) => { const c = i % 4; const r = Math.floor(i / 4); return rect(1471 + c * 107, 344 + r * 107, 1471 + c * 107 + 97, 344 + r * 107 + 97); };
const neonGrid = (i) => { const c = i % 4; const r = Math.floor(i / 4); return rect(1409 + c * 137, 282 + r * 132, 1409 + c * 137 + 131, 282 + r * 132 + 118); };
const DECAL_COLS = [[1416, 1582], [1597, 1763], [1778, 1944]];
const DECAL_ROWS = [[170, 255], [270, 355], [371, 456], [472, 557], [572, 657]];
const decalGrid = (i) => { const [x0, x1] = DECAL_COLS[i % 3]; const [y0, y1] = DECAL_ROWS[Math.floor(i / 3)]; return rect(x0, y0, x1, y1); };
const RIM_COLS = [[1426, 1670], [1690, 1934]];
const RIM_ROWS = [[167, 277], [296, 406], [426, 536], [556, 666]];
const rimGrid = (i) => { const [x0, x1] = RIM_COLS[i % 2]; const [y0, y1] = RIM_ROWS[Math.floor(i / 2)]; return rect(x0, y0, x1, y1); };
const styleGrid = (i) => { const [x0, x1] = DECAL_COLS[i % 3]; const r = Math.floor(i / 3); const y0 = 276 + r * 98; return rect(x0, y0, x1, y0 + 90); };

function text(ctx, s, x, y, { cap = 8, weight = 700, family = LABEL, color = '#fff', align = 'center', ls = 0, base = 'alphabetic', style = '' } = {}) {
  ctx.font = capFont(ctx, weight, family, cap, style); spacing(ctx, ls);
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = base; ctx.fillText(s, x, y);
  spacing(ctx, 0);
}
/** texto centrado (na vertical pelas maiúsculas) dentro de um retângulo */
const textIn = (ctx, s, r, o = {}) => text(ctx, s, r.x + r.w / 2 + (o.ls || 0) / 2, r.y + r.h / 2 + (o.cap || 8) / 2, o);
function box(ctx, r, fill, rad = 4.8) { roundRect(ctx, r.x, r.y, r.w, r.h, rad); ctx.fillStyle = fill; ctx.fill(); }
function focusRing(ctx, r, t, selected, rad = 5) {
  ctx.save(); ctx.shadowColor = FOCUS; ctx.shadowBlur = 10 + 6 * (0.5 + 0.5 * Math.sin(t * 5));
  roundRect(ctx, r.x - 2, r.y - 2, r.w + 4, r.h + 4, rad + 1.5); ctx.lineWidth = 2.2; ctx.strokeStyle = selected ? '#ffffff' : FOCUS; ctx.stroke();
  ctx.restore();
}
function icon(ctx, url, cx, cy, color, scale = 0.4) {
  const im = img(url); if (!im.ok) return;
  const w = im.naturalWidth * scale; const h = im.naturalHeight * scale;
  if (color === '#fff') { ctx.drawImage(im, cx - w / 2, cy - h / 2, w, h); return; }
  ctx.save(); ctx.globalAlpha = 1; // ícone escuro em cima do laranja
  const c = tinted(url, im, color); ctx.drawImage(c, cx - w / 2, cy - h / 2, w, h); ctx.restore();
}
const tintCache = new Map();
function tinted(url, im, color) {
  const k = url + color; if (tintCache.has(k)) return tintCache.get(k);
  const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const x = c.getContext('2d');
  x.drawImage(im, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
  tintCache.set(k, c); return c;
}

export function createCustomize(game) {
  const { store } = game;
  let draft = { ...store.get().customization };
  let cat = 0; const sub = { color: 0, gauges: 0 };
  let focusId = 'cat:0'; let modal = null; let items = [];

  const saved = () => store.get().customization;
  const owned = () => store.get().ownedGauges;
  const cart = () => cartItems(draft, saved(), owned());
  const setDraft = (patch) => { draft = cleanCustomization({ ...draft, ...patch }); };

  /** opções do painel da categoria atual + carrinho, CANCEL e as 5 categorias (cada uma com o seu retângulo) */
  function build() {
    const out = [];
    const add = (id, r, extra) => out.push({ id, ...r, ...extra });
    const c = CATS[cat].id;
    if (c === 'color') {
      tabRects(3).forEach((r, i) => add(`tab:${i}`, r, { tab: i }));
      const key = COLOR_TABS[sub.color].key;
      add('stock', STOCK_BAR, { set: { [key]: STOCK[key] } });
      PAINT.forEach((hex, i) => add(`sw:${i}`, paintGrid(i), { set: { [key]: hex }, hex }));
    } else if (c === 'decal') {
      add('dc:stock', decalGrid(0), { set: { vinyl: 'none' } });
      DECALS.forEach((d, i) => add(`dc:${d.id}`, decalGrid(i + 1), { set: { vinyl: d.id }, decal: d.id }));
    } else if (c === 'rims') {
      add('rm:stock', rimGrid(0), { set: { rims: 'none' } });
      RIMS.forEach((r, i) => add(`rm:${r.id}`, rimGrid(i + 1), { set: { rims: r.id }, rim: r.id }));
    } else if (c === 'neon') {
      add('stock', NEON_BAR, { set: { neon: 'none' } });
      NEON.forEach((hex, i) => add(`sw:${i}`, neonGrid(i), { set: { neon: hex }, hex }));
    } else {
      tabRects(4).forEach((r, i) => add(`tab:${i}`, r, { tab: i }));
      if (sub.gauges === 0) GAUGE_STYLES.forEach((g, i) => add(`gs:${g.id}`, styleGrid(i), { set: { gaugeStyle: g.id }, gauge: g }));
      else {
        const key = GAUGE_TABS[sub.gauges].key; const pal = key === 'faceColor' ? PAINT : NEON;
        add('stock', STOCK_BAR, { set: { [key]: 'none' } });
        pal.forEach((hex, i) => add(`sw:${i}`, paintGrid(i), { set: { [key]: hex }, hex }));
      }
    }
    add('cart', CART_BTN); add('cancel', CANCEL_BTN);
    CATS.forEach((_, i) => add(`cat:${i}`, catRect(i), { cat: i }));
    items = out; return out;
  }
  const focusIndex = () => { const i = items.findIndex((b) => b.id === focusId); return i >= 0 ? i : items.findIndex((b) => b.id === `cat:${cat}`); };
  const isSelected = (b) => {
    if (b.cat != null) return b.cat === cat;
    if (b.tab != null) return b.tab === (CATS[cat].id === 'color' ? sub.color : sub.gauges);
    if (b.set) return Object.entries(b.set).every(([k, v]) => draft[k] === v);
    return false;
  };
  const firstPanelId = () => build().find((b) => b.set || b.tab != null)?.id;

  function leave() { draft = { ...saved() }; modal = null; game.blip('back'); game.go('GARAGE'); }
  function openCart() {
    game.blip('ok');
    modal = createCartModal(game, {
      items: cart,
      draft: () => draft,
      revert: (keys) => { const s = saved(); setDraft(Object.fromEntries(keys.map((k) => [k, s[k]]))); },
      close: () => { modal = null; },
    });
  }
  function activate(b) {
    if (!b) return;
    if (b.cat != null) { if (cat !== b.cat) { cat = b.cat; game.blip('ok'); } else game.blip('move'); return; }
    if (b.tab != null) { if (CATS[cat].id === 'color') sub.color = b.tab; else sub.gauges = b.tab; game.blip('ok'); return; }
    if (b.id === 'cart') { openCart(); return; }
    if (b.id === 'cancel') { leave(); return; }
    if (b.set) { setDraft(b.set); game.sfx('spray'); } // qualquer peça da customização (cor, vinil, jantes, néon, ...): spray
  }

  return {
    enter() { draft = { ...saved() }; cat = 0; sub.color = 0; sub.gauges = 0; focusId = 'cat:0'; modal = null; },
    action(act) {
      if (modal) { modal.action(act); return true; }
      build();
      if (act === 'plus') { activate(items[focusIndex()]); build(); if (!items.some((b) => b.id === focusId)) focusId = `cat:${cat}`; return true; }
      if (act === 'minus') {
        if (focusId.startsWith('cat:')) leave();
        else { focusId = `cat:${cat}`; game.blip('back'); }
        return true;
      }
      if (['up', 'down', 'left', 'right'].includes(act)) {
        const j = nearest(items, focusIndex(), act);
        if (j >= 0) { focusId = items[j].id; game.blip('move'); }
      }
      return true;
    },
    pointerDown(p) {
      if (modal) { modal.pointerDown(p); return; }
      const b = build().find((it) => inRect(p, it)); if (b && b.id !== focusId) { focusId = b.id; }
    },
    click(p) {
      if (modal) { modal.click(p); return; }
      const b = build().find((it) => inRect(p, it)); if (!b) return;
      focusId = b.id; activate(b); build(); if (!items.some((it) => it.id === focusId)) focusId = firstPanelId() || `cat:${cat}`;
    },
    draw(ctx, t) {
      build();
      const bg = img(bgUrl);
      if (bg.ok) ctx.drawImage(bg, 0, 0, W, H); else { ctx.fillStyle = '#121317'; ctx.fillRect(0, 0, W, H); }
      const c = CATS[cat].id;
      // carro (pré-visualização do rascunho)
      ctx.save(); if (c === 'gauges') ctx.globalAlpha = 0.28; // em GAUGES o carro fica esbatido por trás do mostrador
      drawCarSprite(ctx, draft, 50.4, 140.8, 560, { shadow: 0.8, car: store.get().equippedCar });
      ctx.restore();
      if (c === 'gauges') { // mostrador em funcionamento
        const ph = (t % 6) / 6; const rpm = 1 + 7 * (0.5 - 0.5 * Math.cos(ph * Math.PI * 2));
        const gear = ['N', 1, 2, 3, 4, 5, 6][Math.floor(t / 1.5) % 7];
        const data = { rpm, turbo: -30 + 60 * ((rpm - 1) / 7), gear, speed: gear === 'N' ? 0 : 20 + gear * 32 + rpm * 6, nitro: 1 - (t % 8) / 8 };
        drawGaugeFit(ctx, draft.gaugeStyle, 120, 138, 420, 240, draft, data);
      }
      // título, subtítulo e saldo
      text(ctx, 'CUSTOMIZE', 61, 96.8, { cap: 20.8, weight: 800, ls: 1.4, align: 'left', color: '#f4f2ea' });
      const subT = 'PAINT · RIMS · DECALS · NEON · GAUGES';
      text(ctx, subT, 61, 114.8, { cap: 7.4, weight: 700, family: COND, ls: 0.5, align: 'left', color: '#a9b3c1' });
      ctx.font = capFont(ctx, 700, COND, 7.4); spacing(ctx, 0.5); const sw = ctx.measureText(subT).width; spacing(ctx, 0);
      ctx.fillStyle = ORANGE; roundRect(ctx, 61, 121.4, sw, 1.6, 0.8); ctx.fill();
      text(ctx, `BALANCE  ${formatMoney(store.get().money)}`, 931, 100, { cap: 14, weight: 400, family: DISPLAY, ls: 1, align: 'right', color: '#f6f3ea' });
      // painel
      box(ctx, PANEL, 'rgba(16,16,22,0.93)', 6);
      text(ctx, CATS[cat].title, X(1680), Y(129) + 4, { cap: 8, weight: 700, family: COND, ls: 0.3 });
      ctx.fillStyle = ORANGE; roundRect(ctx, X(1401), Y(152), X(1958 - 1401), 1.7, 0.85); ctx.fill();
      const fi = focusIndex();
      items.forEach((b, i) => {
        const sel = isSelected(b); const f = i === fi && !modal;
        if (b.cat != null) { // categorias em baixo
          box(ctx, b, sel ? ORANGE : OFF, 7);
          icon(ctx, CATS[b.cat].icon, b.x + b.w / 2, b.y + b.h * 0.33, sel ? ON_ORANGE : '#fff');
          text(ctx, CATS[b.cat].label, b.x + b.w / 2 + 0.5, b.y + b.h * 0.83, { cap: 7.4, weight: 800, ls: 1, color: sel ? ON_ORANGE : '#fff' });
        } else if (b.tab != null) {
          box(ctx, b, sel ? ORANGE : OFF, 5.6);
          const label = (c === 'color' ? COLOR_TABS : GAUGE_TABS)[b.tab].label;
          textIn(ctx, label, b, { cap: c === 'color' ? 9.4 : 8, weight: 800, ls: 1, color: sel ? ON_ORANGE : '#fff' });
        } else if (b.id === 'stock') {
          box(ctx, b, sel ? ORANGE : OFF, 5);
          const key = Object.keys(b.set)[0];
          let dot = key === 'neon' ? '#22252d' : key === 'color' ? carById(store.get().equippedCar).stock : STOCK_SWATCH[key];
          if (key === 'nitroColor') dot = bandColor(draft.gaugeStyle);
          ctx.beginPath(); ctx.arc(b.x + (key === 'neon' ? X(1478 - 1419) : X(1478 - 1414)), b.y + b.h / 2, X(20), 0, Math.PI * 2); ctx.fillStyle = dot; ctx.fill();
          textIn(ctx, key === 'neon' ? 'STOCK · NO NEON' : 'STOCK', b, { cap: 6.4, weight: 800, ls: 1, color: sel ? ON_ORANGE : '#d7dae0' });
        } else if (b.hex) { // amostras de cor
          box(ctx, b, sel && c === 'neon' ? neonPicked(b.hex) : b.hex, 4.8);
          if (sel) { roundRect(ctx, b.x + 1, b.y + 1, b.w - 2, b.h - 2, 4); ctx.lineWidth = 2.2; ctx.strokeStyle = '#fff'; ctx.stroke(); }
        } else if (b.id.startsWith('dc:')) { // vinis
          box(ctx, b, sel ? ORANGE : OFF, 4.8);
          if (!b.decal) textIn(ctx, 'STOCK', b, { cap: 7, weight: 800, ls: 1, color: sel ? ON_ORANGE : '#fff' });
          else {
            const im = img(DECAL_IMG[b.decal]);
            if (im.ok) {
              const k = Math.min((b.w - 10) / im.naturalWidth, (b.h - 8) / im.naturalHeight); const w = im.naturalWidth * k; const h = im.naturalHeight * k;
              ctx.drawImage(sel ? tinted(DECAL_IMG[b.decal], im, '#ffffff') : im, b.x + (b.w - w) / 2, b.y + (b.h - h) / 2, w, h);
            }
          }
        } else if (b.id.startsWith('rm:')) { // jantes
          box(ctx, b, sel ? ORANGE : OFF, 4.8);
          if (!b.rim) textIn(ctx, 'STOCK', b, { cap: 7, weight: 800, ls: 1, color: sel ? ON_ORANGE : '#fff' });
          else { const im = img(RIM_IMG[b.rim]); if (im.ok) { const s = b.h * 0.84; ctx.drawImage(im, b.x + b.w / 2 - s / 2, b.y + b.h / 2 - s / 2, s, s); } }
        } else if (b.gauge) { // estilos de mostrador
          box(ctx, b, sel ? ORANGE : OFF, 4.8);
          drawGaugeFit(ctx, b.gauge.id, b.x + 3, b.y + 2.5, b.w - 6, b.h - 14);
          const own = owned().includes(b.gauge.id); const eq = saved().gaugeStyle === b.gauge.id;
          const tag = eq ? 'EQUIPPED' : own ? 'OWNED' : formatMoney(PRICES.gauge);
          text(ctx, `${b.gauge.name} · ${tag}`, b.x + b.w / 2, b.y + b.h - 3.6, { cap: 4.6, weight: 800, ls: 0.3, color: sel ? ON_ORANGE : '#e6e8ec' });
        } else if (b.id === 'cart') {
          const list = cart(); const total = list.reduce((s, it) => s + it.price, 0); const has = list.length > 0;
          box(ctx, b, has ? GREEN : OFF, 4.8);
          const lbl = has ? `${list.length} ${list.length === 1 ? 'ITEM' : 'ITEMS'}  ·  ${formatMoney(total)}` : 'VIEW CART  ·  EMPTY';
          icon(ctx, icoCart, b.x + 15, b.y + b.h / 2, has ? '#0f3a20' : '#9aa1ad');
          text(ctx, lbl, b.x + 27, b.y + b.h / 2 + 3.6, { cap: 6.4, weight: 700, ls: 0.6, align: 'left', color: has ? '#0f3a20' : '#9aa1ad' });
        } else if (b.id === 'cancel') {
          box(ctx, b, RED, 4.8); textIn(ctx, 'CANCEL', b, { cap: 8, weight: 800, ls: 1 });
        }
        if (f) focusRing(ctx, b, t, sel || b.id === 'cart' || b.id === 'cancel');
      });
      if (modal) modal.draw(ctx, t);
    },
  };
}
