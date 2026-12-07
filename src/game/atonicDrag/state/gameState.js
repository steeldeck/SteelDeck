// AtomicDrag — estado global do jogo (GameState), guardado neste aparelho em localStorage ('atonicdrag_save_v1').
// Parte 1: campos iniciais. Partes 2-3: customização completa (cores, vinil, jantes, néon, suspensão, mostradores) e
// os estilos de mostrador já comprados (ownedGauges). Parte 4: carros comprados (ownedCars), carro em uso (equippedCar)
// e a afinação guardada de cada carro que não está em uso (cars: { id: { customization, upgrades } }).
// Parte 5: upgrades com 6 peças (ENGINE / ECU, TURBO, TRANSMISSION, TIRES, WEIGHT e NITRO), níveis 0 a 5 em cada carro.
// Parte 7: melhores tempos (records): Top 3 por categoria = carro + transmissão, ex. records['z|AUTO'] = [13.952, 14.1, 14.3].
// Partes 8-9: Menu Race — dificuldade do rival (botDifficulty: EASY = IA FÁCIL, MEDIUM = IA MÉDIA, HARD = IA PRO), tipo de
// aposta (betType: 'MONEY' = DINHEIRO ou 'CAR' = CARRO) e o último valor apostado (betAmount, regras em bets.js).
// customization e upgrades são sempre os do carro em uso. O ecrã de arranque é sempre a Garagem (menu inicial).
import { STOCK, GAUGE_STYLES, gaugeId, cleanCustomization } from './catalog';
import { BASE_CAR, isCarId, carById } from './cars';

export const SAVE_KEY = 'atonicdrag_save_v1';
/** saldo mínimo para poder correr (aposta mínima de todas as IAs): compras, peças e pinturas nunca deixam o saldo abaixo
 *  disto e uma aposta perdida também não */
export const RACE_MIN = 10;
/** pode gastar `price` sem ficar abaixo do mínimo para correr? */
export const canSpend = (money, price) => money - price >= RACE_MIN;
/** aviso quando a compra deixaria o saldo abaixo do mínimo */
export const SPEND_DENY = `INSUFFICIENT FUNDS · KEEP $${RACE_MIN} TO RACE`;
export const SCREENS = ['GARAGE', 'CUSTOMIZE', 'UPGRADE', 'RACE_SETUP', 'VS', 'RACE'];
export const UPGRADE_KEYS = ['engine', 'turbo', 'transmission', 'tires', 'weight', 'nitro'];
const TRANSMISSIONS = ['AUTO', 'MANUAL'];
const DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD'];
const BET_TYPES = ['MONEY', 'CAR'];

/** estado de um jogo novo */
export function defaultState() {
  return {
    money: 1000, // $ 1,000 no primeiro jogo
    power: 300, // classe STREET
    transmissionMode: 'AUTO', // 'AUTO' | 'MANUAL'
    botDifficulty: 'EASY', // 'EASY' (IA FÁCIL) | 'MEDIUM' (IA MÉDIA) | 'HARD' (IA PRO)
    betType: 'MONEY', // 'MONEY' (DINHEIRO) | 'CAR' (CARRO)
    betAmount: 100, // último valor apostado em dinheiro (ajustado aos limites da IA e ao saldo no Menu Race)
    upgrades: { engine: 0, turbo: 0, transmission: 0, tires: 0, weight: 0, nitro: 0 }, // níveis 0 a 5 do carro em uso
    customization: { ...STOCK }, // carro branco de origem (cor, jantes, vinil, néon, suspensão, mostradores): ver catalog.js
    ownedGauges: ['STOCK'], // estilos de mostrador comprados (o padrão é grátis)
    ownedCars: [BASE_CAR], // carros comprados (o branco de origem é do jogador desde o início)
    unlockedCars: [], // carros secretos desbloqueados (ex.: 'escada', sequência ← → → ← no separador CARS)
    equippedCar: BASE_CAR, // carro em uso
    cars: {}, // afinação guardada dos outros carros comprados
    records: {}, // Top 3 dos tempos (s) por categoria 'carro|AUTO' ou 'carro|MANUAL', do mais rápido para o mais lento
    currentScreen: 'GARAGE', // 'GARAGE' | 'CUSTOMIZE' | 'UPGRADE' | 'RACE_SETUP' | 'VS' | 'RACE'
    fundsReset1: true, // reposição única dos fundos já feita (jogos novos não precisam)
  };
}

const level = (v) => Math.max(0, Math.min(5, Math.round(Number(v) || 0)));
/** Top 3 válidos: só categorias de carros que existem, tempos positivos, ordenados, no máximo 3 */
function cleanRecords(r) {
  const out = {};
  if (!r || typeof r !== 'object') return out;
  for (const [k, v] of Object.entries(r)) {
    const [id, mode] = k.split('|');
    if (!isCarId(id) || !TRANSMISSIONS.includes(mode) || !Array.isArray(v)) continue;
    const list = v.map(Number).filter((t) => Number.isFinite(t) && t > 0 && t < 100).sort((a, b) => a - b).slice(0, 3);
    if (list.length) out[k] = list;
  }
  return out;
}
const cleanUpgrades = (up = {}) => Object.fromEntries(UPGRADE_KEYS.map((k) => [k, level(up[k])]));

/** junta o que vem guardado com os valores por defeito, sem aceitar valores fora das regras */
function sanitize(raw) {
  const d = defaultState();
  if (!raw || typeof raw !== 'object') return d;
  const up = raw.upgrades || {};
  const owned = Array.isArray(raw.ownedGauges) ? raw.ownedGauges.map(gaugeId).filter((id) => GAUGE_STYLES.some((g) => g.id === id)) : [];
  const unlockedCars = Array.isArray(raw.unlockedCars) ? [...new Set(raw.unlockedCars.filter((id) => isCarId(id) && carById(id).secret))] : [];
  const ownedCars = [...new Set([BASE_CAR, ...(Array.isArray(raw.ownedCars) ? raw.ownedCars.filter((id) => isCarId(id) && (!carById(id).secret || unlockedCars.includes(id))) : [])])];
  const equippedCar = ownedCars.includes(raw.equippedCar) ? raw.equippedCar : BASE_CAR;
  const cars = {};
  for (const id of ownedCars) {
    const c = raw.cars && raw.cars[id];
    if (id !== equippedCar && c && typeof c === 'object') cars[id] = { customization: cleanCustomization(c.customization), upgrades: cleanUpgrades(c.upgrades) };
  }
  let money = Number.isFinite(raw.money) && raw.money >= 0 ? Math.floor(raw.money) : d.money;
  // reposição única: jogos guardados com o erro antigo do dinheiro a zero voltam a $ 1,000 (só uma vez)
  if (!raw.fundsReset1 && money < d.money) money = d.money;
  money = Math.max(RACE_MIN, money); // nunca abaixo do mínimo para correr
  return {
    money,
    power: Number.isFinite(raw.power) && raw.power > 0 ? raw.power : d.power,
    transmissionMode: TRANSMISSIONS.includes(raw.transmissionMode) ? raw.transmissionMode : d.transmissionMode,
    botDifficulty: DIFFICULTIES.includes(raw.botDifficulty) ? raw.botDifficulty : d.botDifficulty,
    betType: BET_TYPES.includes(raw.betType) ? raw.betType : d.betType,
    betAmount: Number.isFinite(raw.betAmount) && raw.betAmount >= 0 ? Math.round(raw.betAmount) : d.betAmount,
    upgrades: cleanUpgrades(up),
    customization: cleanCustomization(raw.customization),
    ownedGauges: [...new Set(['STOCK', ...owned])],
    ownedCars, equippedCar, cars, unlockedCars,
    records: cleanRecords(raw.records),
    currentScreen: SCREENS.includes(raw.currentScreen) ? raw.currentScreen : d.currentScreen,
    fundsReset1: true,
  };
}

/** troca o carro em uso: guarda a afinação do atual e repõe a do novo (de origem se ainda não tiver) */
export function equipPatch(s, id) {
  if (id === s.equippedCar || !s.ownedCars.includes(id)) return {};
  const cars = { ...s.cars, [s.equippedCar]: { customization: s.customization, upgrades: s.upgrades } };
  const next = cars[id] || { customization: { ...STOCK }, upgrades: cleanUpgrades() };
  delete cars[id];
  return { equippedCar: id, customization: next.customization, upgrades: next.upgrades, cars };
}

/** venda de um carro (separador CARS): 3 vezes menos que o valor novo (preço do carro + peças instaladas nesse carro).
 *  Não se vende o carro em uso nem o carro base (preço 0). Devolve { ok, value, patch } ou { ok: false, reason }. */
export const SELL_RATE = 1 / 3;
export function sellValue(price, upgrades = {}, parts = []) {
  const spent = parts.reduce((t, pt) => t + (upgrades[pt.key] || 0) * pt.price, 0);
  return Math.round(SELL_RATE * (price + spent));
}
export function sellPatch(s, id, price, parts) {
  if (!s.ownedCars.includes(id)) return { ok: false, reason: 'notOwned' };
  if (id === s.equippedCar) return { ok: false, reason: 'equipped' };
  const fixed = carById(id).sellFor; // preço de venda fixo (carro secreto)
  if (!price && !fixed) return { ok: false, reason: 'base' };
  const value = fixed || sellValue(price, s.cars[id]?.upgrades, parts);
  const cars = { ...s.cars }; delete cars[id]; // a pintura e as peças vão com o carro
  const patch = { money: s.money + value, ownedCars: s.ownedCars.filter((c) => c !== id), cars };
  if (fixed) patch.unlockedCars = s.unlockedCars.filter((c) => c !== id); // o secreto volta a ficar escondido
  return { ok: true, value, patch };
}

export function loadState() {
  try { return sanitize(JSON.parse(localStorage.getItem(SAVE_KEY) || 'null')); } catch { return defaultState(); }
}
function saveState(s) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch { /* sem armazenamento: o jogo continua, só não guarda */ }
}

/** loja do estado: get(), set(patch | fn), subscribe(fn). Cada alteração fica guardada.
 *  testMoney: só para testes — o saldo fica sempre em TEST_MONEY (comprar não gasta). */
export const TEST_MONEY = 9999999;
export function createStore({ testMoney = false } = {}) {
  const fill = (s) => (testMoney ? { ...s, money: TEST_MONEY } : s);
  let state = fill({ ...loadState(), currentScreen: 'GARAGE' }); // abre sempre no menu inicial
  if (!testMoney) saveState(state); // guarda já a reposição única dos fundos, se houve
  const subs = new Set();
  return {
    get: () => state,
    set(patch) {
      state = fill(sanitize({ ...state, ...(typeof patch === 'function' ? patch(state) : patch) }));
      saveState(state);
      subs.forEach((fn) => fn(state));
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}
