// AtomicDrag — ecrã UPGRADE: separadores no topo "PARTS / UPGRADES" e "CARS / CARROS".
// PARTS / UPGRADES (Parte 5, imagens 1-5): título UPGRADES, subtítulo laranja "POWER · STREET · níveis / 30", saldo em cima
// à direita, 6 cartões (ícone, nome, LV x/5 e 5 pontos; o escolhido com o nome e um traço laranja) e o painel da peça com
// ícone, nome, LV, CURRENT, NEXT (laranja), PRICE (laranja), botão verde UPGRADE e botão vermelho BACK em baixo à direita.
// Compra: nível < 5 e saldo ≥ preço → desconta, sobe 1 nível e guarda (no carro em uso). Em 5/5 mostra MAX e bloqueia;
// sem saldo bloqueia e avisa INSUFFICIENT FUNDS.
// CARS / CARROS (Parte 4): à esquerda a lista de todos os carros (nome, preço ou OWNED / EQUIPPED e as barras SPEED,
// HANDLING e BRAKES no estilo da imagem 6); à direita o carro escolhido em destaque (foto 3/4 das imagens 4-11) com o
// nome, o preço e o botão BUY ou EQUIP / SELECT.
// VENDER (separador CARS, carros teus): 1/3 do valor novo (carro + peças desse carro); 2.º toque confirma. Não se vende
// o carro em uso nem o carro base.
// TEST (ao lado de CARS / CARROS): abre o modo de teste do carro (screens/testDrive.js) — no separador CARS o carro
// escolhido, no PARTS o carro em uso.
// CARRO SECRETO: no separador CARS, ← → → ← (direcional, teclado ou « ») desbloqueia o ESCADA 1.0 (state/cars.js).
// Controlos: direcional entre os separadores, os cartões / a lista, UPGRADE (ou BUY / EQUIP) e BACK; + compra (num cartão
// ou no UPGRADE), troca de separador ou confirma; − volta à Garagem.
import { formatMoney, roundRect, inRect, FOCUS } from '../ui/draw';
import { LABEL, COND, DISPLAY, capFont, spacing } from '../ui/fonts';
import { img } from '../ui/assets';
import { drawCarSprite, carWidth, CAR_W, GROUND } from '../ui/carSprite';
import { BUY_VIEWS } from '../ui/buyCars';
import { drawPartIcon } from '../ui/partIcons';
import { W, H } from '../engine/view';
import { STOCK } from '../state/catalog';
import { STATS, carStats, statFill, visibleCars, artOf, carById, SECRET_CAR, SECRET_CODE } from '../state/cars';
import { UPGRADE_KEYS, equipPatch, sellPatch, sellValue, canSpend, SPEND_DENY } from '../state/gameState';
import { PARTS, MAX_LEVEL, MAX_TOTAL, levelOf, totalLevels, effectText, powerOf, buyLevel } from '../state/upgrades';
import { createTestDrive } from './testDrive';
import bgUrl from '../assets/customize_bg.jpg';

const TABS = ['PARTS / UPGRADES', 'CARS / CARROS'];
// cores da imagem 6 (painel índigo, barras ciano em fundo quase preto, BACK ciano, botão de avançar verde)
const PANEL_BG = 'rgba(24,16,75,0.80)'; const ROW_BG = 'rgba(8,6,28,0.55)'; const TRACK = '#0e0c17'; const FILL = '#17c4e4';
const CYAN = '#18c5e7'; const LIME = '#4aed00'; const YELLOW = '#f2c200';
const ORANGE = '#ff5a16'; const OFF = '#2a2e3a'; const GREEN = '#29d369'; const ON_ORANGE = '#3d1404';
// cores das imagens da Parte 5 (fundo quase preto, cartões grafite, laranja do texto, âmbar do preço, BACK vermelho)
const U = {
  shade: 'rgba(9,9,11,0.9)', card: '#17161c', cardSel: '#1b222a', panel: '#17161c', line: '#e2511d', text: '#f5873e',
  price: '#fd9f1f', grey: '#a9b0ba', dot: '#1d2a24', dotSel: '#262d35', dotOn: GREEN, green: GREEN, onGreen: '#10572a',
  red: '#93212a', poor: '#ff4b4b',
};

const tabRect = (i, t) => (t === 0 ? { x: 352 + i * 130, y: 30, w: 122, h: 22 } : { x: 300 + i * 168, y: 74, w: 160, h: 27 });
// botão TEST: logo a seguir a CARS / CARROS, com a mesma forma dos separadores
const testRect = (t) => (t === 0 ? { x: 352 + 2 * 130, y: 30, w: 64, h: 22 } : { x: 300 + 2 * 168, y: 74, w: 80, h: 27 });
// Parte 5
const CARD_GAP = 8; const CARD_W = (878 - CARD_GAP * (PARTS.length - 1)) / PARTS.length;
const cardRect = (i) => ({ x: 57 + i * (CARD_W + CARD_GAP), y: 105, w: CARD_W, h: 146 });
const DETAIL = { x: 57, y: 266, w: 878, h: 205 };
const UPG = { x: 743, y: 373, w: 170, h: 47 };
const BACK5 = { x: 794, y: 488, w: 128, h: 42 };
// Parte 4
const LIST = { x: 36, y: 128, w: 396, h: 356 };
// linhas da lista: 8 carros com o passo de origem; com o carro secreto (9) ficam um pouco mais baixas para caber
const rowRect = (i, n = 8) => { const step = Math.min(43.5, (LIST.h - 9) / n); return { x: 44, y: 134 + i * step, w: 380, h: step - 3.5 }; };
const BUY = { x: 742, y: 494, w: 188, h: 34 };
const SELL = { x: 540, y: 494, w: 188, h: 34 };
const RED = '#e0262d';
const BACK = { x: 36, y: 494, w: 150, h: 34 };
const PREV = { x: 448, y: 270, w: 34, h: 60 };
const NEXT = { x: 898, y: 270, w: 34, h: 60 };
const VIEW = { cx: 690, ground: 392, maxW: 400 }; // carro em destaque (vista de lado)
const VIEW34 = { cx: 690, ground: 418, carW: 392 }; // foto 3/4 no separador CARS: largura do carro e linha do chão

function text(ctx, s, x, y, { cap = 8, weight = 700, family = LABEL, color = '#fff', align = 'center', ls = 0, style = '' } = {}) {
  ctx.font = capFont(ctx, weight, family, cap, style); spacing(ctx, ls);
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillText(s, x, y); spacing(ctx, 0);
}
function textWidth(ctx, s, { cap = 8, weight = 700, family = LABEL, ls = 0 } = {}) {
  ctx.font = capFont(ctx, weight, family, cap); spacing(ctx, ls); const w = ctx.measureText(s).width; spacing(ctx, 0); return w;
}
const textIn = (ctx, s, r, o = {}) => text(ctx, s, r.x + r.w / 2 + (o.ls || 0) / 2, r.y + r.h / 2 + (o.cap || 8) / 2, o);
function box(ctx, r, fill, rad = 4.8) { roundRect(ctx, r.x, r.y, r.w, r.h, rad); ctx.fillStyle = fill; ctx.fill(); }
function focusRing(ctx, r, t, rad = 5) {
  ctx.save(); ctx.shadowColor = FOCUS; ctx.shadowBlur = 10 + 6 * (0.5 + 0.5 * Math.sin(t * 5));
  roundRect(ctx, r.x - 2, r.y - 2, r.w + 4, r.h + 4, rad + 1.5); ctx.lineWidth = 2.2; ctx.strokeStyle = '#ffffff'; ctx.stroke();
  ctx.restore();
}
/** botão inclinado como os BACK / NEXT da imagem 6 */
function slanted(ctx, r, fill) {
  const k = r.h * 0.32; ctx.beginPath();
  ctx.moveTo(r.x + k, r.y); ctx.lineTo(r.x + r.w, r.y); ctx.lineTo(r.x + r.w - k, r.y + r.h); ctx.lineTo(r.x, r.y + r.h); ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
}
function chevrons(ctx, r, dir) { // « » amarelas ao lado do carro (imagem 6)
  ctx.save(); ctx.fillStyle = YELLOW; ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 4;
  const cx = r.x + r.w / 2; const cy = r.y + r.h / 2;
  for (const o of [-6, 6]) {
    const x = cx + o * dir; ctx.beginPath();
    ctx.moveTo(x - 7 * dir, cy - 20); ctx.lineTo(x + 3 * dir, cy - 20); ctx.lineTo(x + 13 * dir, cy); ctx.lineTo(x + 3 * dir, cy + 20); ctx.lineTo(x - 7 * dir, cy + 20); ctx.lineTo(x + 3 * dir, cy);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
/** barra de balanceamento: nome por cima e barra ciano em fundo escuro (imagem 6) */
function statBar(ctx, label, frac, x, y, w, { cap = 4.8, bh = 6.5, gap = 2.6 } = {}) {
  text(ctx, label, x, y + cap, { cap, weight: 800, align: 'left', ls: 0.3 });
  const by = y + cap + gap; ctx.fillStyle = TRACK; ctx.fillRect(x, by, w, bh);
  ctx.fillStyle = FILL; ctx.fillRect(x, by, Math.round(w * frac * 10) / 10, bh);
}

export function createUpgrade(game) {
  const { store } = game;
  let tab = 0; let sel = 0; let psel = 0; let focusId = 'part:0';
  const td = createTestDrive(game);
  let sellArm = null; // carro com a venda à espera de confirmação

  const st = () => store.get();
  const list = () => visibleCars(st()); // carros da lista (os secretos só depois de desbloqueados)
  // sequência secreta no separador CARS: ← → → ← (teclado, direcional ou as setas « » ao lado do carro)
  let code = []; let codeT = 0;
  function secret(dir) {
    const now = performance.now(); if (now - codeT > 2500) code = []; codeT = now;
    code = [...code, dir].slice(-SECRET_CODE.length);
    if (code.join() !== SECRET_CODE.join() || st().unlockedCars.includes(SECRET_CAR)) return;
    code = [];
    store.set((x) => ({ unlockedCars: [...x.unlockedCars, SECRET_CAR], ownedCars: [...new Set([...x.ownedCars, SECRET_CAR])] }));
    sel = list().findIndex((c) => c.id === SECRET_CAR); focusId = 'buy'; sellArm = null;
    game.sfx('wrench'); game.say(`SECRET CAR UNLOCKED · ${carById(SECRET_CAR).name}`);
  }
  const owns = (id) => st().ownedCars.includes(id);
  const setupOf = (id) => { // customização e upgrades de cada carro (o em uso, os guardados, ou de origem)
    const s = st();
    if (id === s.equippedCar) return { customization: s.customization, upgrades: s.upgrades };
    return s.cars[id] || { customization: STOCK, upgrades: Object.fromEntries(UPGRADE_KEYS.map((k) => [k, 0])) };
  };
  const statsOf = (id) => carStats(id, owns(id) ? setupOf(id).upgrades : {});

  function targets() {
    const out = TABS.map((_, i) => ({ id: `tab:${i}`, ...tabRect(i, tab) }));
    out.push({ id: 'test', ...testRect(tab) });
    if (tab === 0) {
      PARTS.forEach((_, i) => out.push({ id: `part:${i}`, row: i, ...cardRect(i) }));
      out.push({ id: 'upg', ...UPG }); out.push({ id: 'back', ...BACK5 });
    } else {
      list().forEach((_, i, L) => out.push({ id: `car:${i}`, row: i, ...rowRect(i, L.length) }));
      out.push({ id: 'buy', ...BUY }); if (owns(list()[sel].id)) out.push({ id: 'sell', ...SELL }); out.push({ id: 'back', ...BACK });
    }
    return out;
  }
  function buyPart() {
    const part = PARTS[psel]; const r = buyLevel(st(), part.key);
    if (!r.ok) {
      game.blip('deny');
      game.say(r.reason === 'max' ? 'MAX' : SPEND_DENY);
      return;
    }
    store.set(r.patch); game.sfx('wrench'); game.say(`${part.label}  LV ${r.level}/${MAX_LEVEL}`);
  }
  function buyOrEquip() {
    const car = list()[sel]; const s = st();
    if (car.id === s.equippedCar) { game.blip('deny'); return; }
    if (owns(car.id)) { store.set((x) => equipPatch(x, car.id)); game.blip('ok'); game.say('EQUIPPED'); return; }
    if (!canSpend(s.money, car.price)) { game.blip('deny'); game.say(SPEND_DENY); return; }
    store.set((x) => {
      const bought = { ...x, money: x.money - car.price, ownedCars: [...x.ownedCars, car.id] };
      return { money: bought.money, ownedCars: bought.ownedCars, ...equipPatch(bought, car.id) };
    });
    game.blip('ok'); game.say('CAR PURCHASED');
  }
  const sellPrice = (id) => carById(id).sellFor || sellValue(list().find((c) => c.id === id).price, setupOf(id).upgrades, PARTS);
  function sellCar() {
    const car = list()[sel]; const r = sellPatch(st(), car.id, car.price, PARTS);
    if (!r.ok) {
      game.blip('deny'); sellArm = null;
      game.say(r.reason === 'equipped' ? 'EQUIP ANOTHER CAR FIRST' : r.reason === 'base' ? 'BASE CAR · CANNOT SELL' : 'NOT OWNED');
      return;
    }
    if (sellArm !== car.id) { sellArm = car.id; game.blip('move'); game.say(`SELL ${car.name}?  PRESS AGAIN`); return; }
    store.set(r.patch); sellArm = null; focusId = 'buy'; sel = Math.min(sel, list().length - 1); game.sfx('wrench'); game.say(`CAR SOLD  +${formatMoney(r.value)}`);
  }
  function setTab(i) {
    if (i === tab) { game.blip('move'); return; }
    tab = i; focusId = `tab:${i}`; game.blip('ok');
  }
  function openTest() { // CARS: o carro escolhido (de origem se ainda não for teu); PARTS: o carro em uso
    const id = tab === 1 ? list()[sel].id : st().equippedCar;
    const s = setupOf(id); const own = owns(id);
    td.open(id, own ? s : { customization: STOCK, upgrades: {} });
  }
  function press(id) {
    if (id === 'test') { openTest(); return; }
    if (id.startsWith('tab:')) { setTab(Number(id.slice(4))); return; }
    if (id.startsWith('part:')) { psel = Number(id.slice(5)); buyPart(); return; } // + num cartão compra o nível seguinte
    if (id === 'upg') { buyPart(); return; }
    if (id.startsWith('car:')) { sel = Number(id.slice(4)); focusId = 'buy'; game.blip('move'); return; }
    if (id !== 'sell') sellArm = null;
    if (id === 'buy') { buyOrEquip(); return; }
    if (id === 'sell') { sellCar(); return; }
    if (id === 'back') { game.blip('back'); game.go('GARAGE'); }
  }
  const pick = (i) => { sellArm = null; sel = (i + list().length) % list().length; if (focusId.startsWith('car:')) focusId = `car:${sel}`; };
  function move(act) {
    const f = focusId;
    if (f.startsWith('tab:')) {
      const i = Number(f.slice(4));
      if (act === 'right' && i === 1) { focusId = 'test'; return true; }
      if (act === 'left' || act === 'right') { const j = act === 'left' ? 0 : 1; if (j !== i) { focusId = `tab:${j}`; return true; } return false; }
      if (act === 'down') { focusId = tab === 0 ? `part:${psel}` : `car:${sel}`; return true; }
      return false;
    }
    if (f === 'test') {
      if (act === 'left') { focusId = 'tab:1'; return true; }
      if (act === 'down') { focusId = tab === 0 ? `part:${psel}` : `car:${sel}`; return true; }
      return false;
    }
    if (f.startsWith('part:')) {
      const i = Number(f.slice(5));
      if (act === 'left' && i > 0) { psel = i - 1; focusId = `part:${psel}`; return true; }
      if (act === 'right' && i < PARTS.length - 1) { psel = i + 1; focusId = `part:${psel}`; return true; }
      if (act === 'up') { focusId = `tab:${tab}`; return true; }
      if (act === 'down') { focusId = 'upg'; return true; }
      return false;
    }
    if (f === 'upg') {
      if (act === 'up' || act === 'left') { focusId = `part:${psel}`; return true; }
      if (act === 'down') { focusId = 'back'; return true; }
      return false;
    }
    if (f.startsWith('car:')) {
      const i = Number(f.slice(4));
      if (act === 'up') { if (i === 0) focusId = `tab:${tab}`; else pick(i - 1); return true; }
      if (act === 'down') { if (i === list().length - 1) focusId = 'back'; else pick(i + 1); return true; }
      if (act === 'right') { focusId = 'buy'; return true; }
      return false;
    }
    if (f === 'buy') {
      if (act === 'left' && owns(list()[sel].id)) { focusId = 'sell'; return true; }
      if (act === 'left' || act === 'up') { focusId = `car:${sel}`; return true; }
      return false;
    }
    if (f === 'sell') {
      if (act === 'right') { focusId = 'buy'; return true; }
      if (act === 'left' || act === 'up') { focusId = `car:${sel}`; return true; }
      return false;
    }
    if (f === 'back') {
      if (tab === 0) {
        if (act === 'up') { focusId = 'upg'; return true; }
        if (act === 'left') { focusId = `part:${psel}`; return true; }
        return false;
      }
      if (act === 'up') { focusId = `car:${sel}`; return true; }
      if (act === 'right') { focusId = 'buy'; return true; }
      return false;
    }
    return false;
  }

  function drawCarView(ctx, id) {
    const v = tab === 1 && BUY_VIEWS[artOf(id)]; const im = v && img(v.src);
    if (im && im.ok) { // CARS: foto 3/4 (imagens 4-11), centrada pela carroçaria e assente na linha do chão
      const k = VIEW34.carW / (v.cx1 - v.cx0);
      const x = VIEW34.cx - ((v.cx0 + v.cx1) / 2) * k; const y = VIEW34.ground - v.base * k;
      ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(im, x, y, v.w * k, v.h * k); ctx.restore();
      return;
    }
    const s = setupOf(id); const cu = owns(id) ? s.customization : STOCK;
    const base = VIEW.maxW * CAR_W / carWidth(id, CAR_W); // largura do carro base que põe este carro com maxW
    drawCarSprite(ctx, cu, VIEW.cx - base / 2, VIEW.ground - GROUND * (base / CAR_W), base, { shadow: 0.8, car: id });
  }

  function drawTabs(ctx) {
    TABS.forEach((label, i) => {
      const r = tabRect(i, tab); const on = i === tab;
      box(ctx, r, on ? ORANGE : OFF, 5);
      textIn(ctx, label, r, { cap: tab === 0 ? 5.8 : 6.4, weight: 800, ls: 0.8, color: on ? ON_ORANGE : '#fff' });
    });
    const r = testRect(tab); box(ctx, r, OFF, 5);
    textIn(ctx, '▶ TEST', r, { cap: tab === 0 ? 5.8 : 6.4, weight: 800, ls: 0.8, color: '#fff' });
  }

  /** separador PARTS / UPGRADES (Parte 5, imagens 1-5) */
  function drawParts(ctx) {
    const s = st(); const up = s.upgrades;
    ctx.fillStyle = U.shade; ctx.fillRect(0, 0, W, H);
    text(ctx, 'UPGRADES', 61, 54, { cap: 18, weight: 400, family: DISPLAY, ls: 1.2, align: 'left', color: '#f7f6f1' });
    text(ctx, `POWER ${powerOf(s.power, up)}  ·  STREET  ·  ${totalLevels(up)} / ${MAX_TOTAL}`, 62, 80,
      { cap: 9.2, weight: 700, family: COND, ls: 0.4, align: 'left', color: U.text });
    text(ctx, `BALANCE  ${formatMoney(s.money)}`, 927, 42, { cap: 13, weight: 400, family: DISPLAY, ls: 1, align: 'right', color: '#f7f6f1' });
    drawTabs(ctx);
    ctx.save(); ctx.shadowColor = 'rgba(226,81,29,0.55)'; ctx.shadowBlur = 6;
    roundRect(ctx, 57, 94.6, 878, 1.8, 0.9); ctx.fillStyle = U.line; ctx.fill(); ctx.restore();
    // cartões
    PARTS.forEach((p, i) => {
      const r = cardRect(i); const on = i === psel; const lv = levelOf(up, p.key);
      box(ctx, r, on ? U.cardSel : U.card, 6);
      drawPartIcon(ctx, p.key, r.x + r.w / 2, r.y + 38, 40, '#fff');
      text(ctx, p.label, r.x + r.w / 2, r.y + 92, { cap: 11.5, weight: 400, family: DISPLAY, ls: 0.8, color: on ? U.text : '#f7f6f1' });
      text(ctx, `LV ${lv}/${MAX_LEVEL}`, r.x + r.w / 2 + 0.8, r.y + 110, { cap: 7.2, weight: 600, family: COND, ls: 1.6, color: U.grey });
      for (let k = 0; k < MAX_LEVEL; k++) {
        ctx.beginPath(); ctx.arc(r.x + r.w / 2 + (k - 2) * 14, r.y + 124, 4.6, 0, Math.PI * 2);
        ctx.fillStyle = k < lv ? U.dotOn : on ? U.dotSel : U.dot; ctx.fill();
      }
      if (on) { roundRect(ctx, r.x + 8, r.y + r.h - 2.6, r.w - 16, 2.6, 1.3); ctx.fillStyle = U.line; ctx.fill(); }
    });
    // painel da peça escolhida
    const p = PARTS[psel]; const lv = levelOf(up, p.key); const max = lv >= MAX_LEVEL; const poor = !max && !canSpend(s.money, p.price);
    box(ctx, DETAIL, U.panel, 6);
    drawPartIcon(ctx, p.key, 110, 367, 48, '#fff');
    text(ctx, p.label, 158, 344, { cap: 14.5, weight: 400, family: DISPLAY, ls: 1, align: 'left', color: '#f7f6f1' });
    text(ctx, `LV ${lv}/${MAX_LEVEL}`, 158, 365, { cap: 8, weight: 600, family: COND, ls: 1.6, align: 'left', color: U.grey });
    const line = (label, value, y, color) => {
      const o = { cap: 9, weight: 700, family: LABEL, align: 'left', color };
      text(ctx, label, 158, y, o); text(ctx, value, 158 + textWidth(ctx, label, o) + 6, y, { ...o, weight: 600 });
    };
    line('CURRENT', effectText(p, lv), 397, '#f7f6f1');
    line('NEXT', max ? 'MAX' : effectText(p, lv + 1), 425, U.text);
    text(ctx, max ? 'MAX' : `PRICE  ${formatMoney(p.price)}`, UPG.x + UPG.w, 349,
      { cap: 14, weight: 400, family: DISPLAY, ls: 1, align: 'right', color: poor ? U.poor : U.price });
    box(ctx, UPG, max ? OFF : U.green, 5);
    textIn(ctx, max ? 'MAX' : 'UPGRADE', UPG, { cap: 10, weight: 700, family: LABEL, ls: 1.8, color: max ? '#8d939c' : U.onGreen });
    box(ctx, BACK5, U.red, 5);
    textIn(ctx, 'BACK', BACK5, { cap: 9, weight: 800, family: LABEL, ls: 1.2, color: '#fff' });
  }

  return {
    enter() {
      if (td.active) td.close();
      tab = 0; psel = 0; focusId = 'part:0';
      sel = Math.max(0, list().findIndex((c) => c.id === st().equippedCar));
      Object.values(BUY_VIEWS).forEach((v) => img(v.src)); // pré-carrega as fotos 3/4
    },
    action(act) {
      if (td.active) { td.action(act); return; }
      if (act === 'minus') { game.blip('back'); game.go('GARAGE'); return; }
      if (act === 'plus') { press(focusId); return; }
      if (tab === 1 && (act === 'left' || act === 'right')) secret(act);
      if (['up', 'down', 'left', 'right'].includes(act) && move(act)) game.blip('move');
    },
    pointerUp() { if (td.active) td.pointerUp(); },
    pointerDown(p) { if (td.active) { td.pointerDown(p); return; } const t = targets().find((it) => inRect(p, it)); if (t) focusId = t.id; },
    click(p) {
      if (td.active) { td.click(p); return; }
      if (tab === 1 && inRect(p, PREV)) { pick(sel - 1); game.blip('move'); secret('left'); return; }
      if (tab === 1 && inRect(p, NEXT)) { pick(sel + 1); game.blip('move'); secret('right'); return; }
      const t = targets().find((it) => inRect(p, it)); if (!t) return;
      focusId = t.id;
      if (t.id.startsWith('car:')) { if (sel !== t.row) sellArm = null; sel = t.row; game.blip('move'); return; } // tocar num carro só o escolhe
      if (t.id.startsWith('part:')) { psel = t.row; game.blip('move'); return; } // tocar num cartão só o escolhe
      press(t.id);
    },
    draw(ctx, t) {
      const s = st();
      const bg = img(bgUrl);
      if (bg.ok) ctx.drawImage(bg, 0, 0, W, H); else { ctx.fillStyle = '#121317'; ctx.fillRect(0, 0, W, H); }
      if (td.active) { td.draw(ctx, t); return; } // modo TEST por cima da oficina (só o fundo)
      if (tab === 0) {
        drawParts(ctx);
      } else {
        // título, subtítulo, separadores e saldo
        text(ctx, 'UPGRADE', 61, 96.8, { cap: 20.8, weight: 800, ls: 1.4, align: 'left', color: '#f4f2ea' });
        const subT = 'PARTS · CARS';
        text(ctx, subT, 61, 114.8, { cap: 7.4, weight: 700, family: COND, ls: 0.5, align: 'left', color: '#a9b3c1' });
        ctx.font = capFont(ctx, 700, COND, 7.4); spacing(ctx, 0.5); const sw = ctx.measureText(subT).width; spacing(ctx, 0);
        ctx.fillStyle = ORANGE; roundRect(ctx, 61, 121.4, sw, 1.6, 0.8); ctx.fill();
        text(ctx, `BALANCE  ${formatMoney(s.money)}`, 931, 100, { cap: 14, weight: 400, family: DISPLAY, ls: 1, align: 'right', color: '#f6f3ea' });
        drawTabs(ctx);
        // lista dos carros
        box(ctx, LIST, PANEL_BG, 6);
        list().forEach((car, i, L) => {
          const r = rowRect(i, L.length); const isSel = i === sel;
          box(ctx, r, isSel ? 'rgba(255,90,22,0.22)' : ROW_BG, 4);
          if (isSel) { roundRect(ctx, r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1, 4); ctx.lineWidth = 1.2; ctx.strokeStyle = ORANGE; ctx.stroke(); }
          text(ctx, car.name, r.x + 9, r.y + 12.5, { cap: 7, weight: 800, align: 'left', ls: 0.6 });
          const eq = car.id === s.equippedCar; const own = owns(car.id);
          const tag = eq ? 'EQUIPPED' : own ? 'OWNED' : formatMoney(car.price);
          text(ctx, tag, r.x + r.w - 9, r.y + 12.5, { cap: 6.4, weight: 800, align: 'right', ls: 0.6, color: eq ? GREEN : own ? '#e6e8ec' : ORANGE });
          const v = statsOf(car.id); const cw = (r.w - 18 - 2 * 10) / 3;
          STATS.forEach((stt, j) => statBar(ctx, stt.label, statFill(stt.key, v[stt.key]), r.x + 9 + j * (cw + 10), r.y + 17.5, cw, { cap: 4.2, bh: 6, gap: 2.2 }));
        });
        // lado direito: carro em destaque
        const car = list()[sel]; const id = car.id;
        text(ctx, car.name, VIEW.cx, 168, { cap: 16, weight: 400, family: DISPLAY, ls: 1.2, color: '#f6f3ea' });
        const eq = id === s.equippedCar; const own = owns(id);
        const sub = eq ? 'EQUIPPED' : own ? 'OWNED' : `PRICE  ${formatMoney(car.price)}`;
        text(ctx, sub, VIEW.cx, 188, { cap: 7, weight: 800, ls: 1, color: eq ? GREEN : own ? '#e6e8ec' : ORANGE });
        drawCarView(ctx, id);
        chevrons(ctx, PREV, -1); chevrons(ctx, NEXT, 1);
        // botões
        slanted(ctx, BACK, CYAN);
        text(ctx, '«  BACK', BACK.x + BACK.w / 2, BACK.y + BACK.h / 2 + 4.5, { cap: 9, weight: 900, ls: 1, color: '#06213a' });
        const lbl = eq ? 'EQUIPPED' : own ? 'EQUIP / SELECT' : `BUY  ·  ${formatMoney(car.price)}`;
        slanted(ctx, BUY, eq ? OFF : LIME);
        text(ctx, lbl, BUY.x + BUY.w / 2, BUY.y + BUY.h / 2 + 4, { cap: 8, weight: 900, ls: 0.8, color: eq ? '#8d939c' : '#123a00' });
        if (own) { // VENDER: cinzento no carro em uso e no carro base
          const can = !eq && (car.price > 0 || !!car.sellFor); const armed = can && sellArm === id;
          slanted(ctx, SELL, can ? RED : OFF);
          const sl = !can ? 'SELL' : armed ? `CONFIRM · +${formatMoney(sellPrice(id))}` : `SELL  ·  ${formatMoney(sellPrice(id))}`;
          text(ctx, sl, SELL.x + SELL.w / 2, SELL.y + SELL.h / 2 + 4, { cap: 8, weight: 900, ls: 0.8, color: can ? '#fff' : '#8d939c' });
        }
      }
      const f = targets().find((it) => it.id === focusId);
      if (f) focusRing(ctx, f, t, f.id === 'buy' || f.id === 'sell' || (f.id === 'back' && tab === 1) ? 3 : f.id.startsWith('part:') ? 6 : 4.5);
    },
    /** só para testes: o modo TEST */
    get test() { return td; },
  };
}
