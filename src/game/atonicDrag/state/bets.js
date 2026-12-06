// AtomicDrag — APOSTAS (Parte 8, com os limites por IA da Parte 9), escolhidas no ecrã VS depois de o rival ser sorteado.
//   DINHEIRO: de $ 10 até ao teto da IA (FÁCIL $ 500, MÉDIA $ 2,000, PRO sem teto) e nunca acima do saldo. Com menos de
//             $ 10 a aposta em dinheiro fica bloqueada (corre-se sem aposta). Ganhar: + o DOBRO do valor apostado (aposta $ 10 →
//             ganha $ 20); perder: − o valor
//             apostado (o saldo nunca fica abaixo de $ 10, o mínimo para correr). Queima de largada = derrota.
//   CARRO:    aposta-se o carro em uso contra o carro do rival (já sorteado e visível no VS). O carro padrão (branco) não
//             pode ser apostado, nem se aposta contra um modelo que o jogador já tem (não há carros repetidos na garagem).
//             Ganhar: o carro do rival entra na garagem tal como correu (customização e upgrades); perder: o carro apostado
//             sai da garagem e o jogador fica com o carro padrão branco.
import { aiProfile, rollRival } from './ai';
import { BASE_CAR, carById } from './cars';
import { STOCK } from './catalog';
import { RACE_MIN } from './gameState';

export const BET_TYPES = ['MONEY', 'CAR'];
export const BET_LABEL = { MONEY: 'DINHEIRO', CAR: 'CARRO' };
export const WIN_MULT = 2; // aposta em dinheiro ganha: recebe o dobro do valor apostado
export const winOf = (amount) => amount * WIN_MULT;

/** intervalo da aposta em dinheiro: { min, max, ok } (ok = o saldo chega ao mínimo) */
export function betRange(difficulty, money) {
  const { min, max } = aiProfile(difficulty).bet;
  const m = Math.max(0, Math.floor(money || 0));
  return { min, max: Math.max(min, Math.min(max, m)), cap: max, ok: m >= min };
}
/** valor válido dentro do intervalo */
export const clampBet = (v, r) => Math.max(r.min, Math.min(r.max, Math.round(Number(v) || 0)));

// passos do valor: $ 10 até $ 100, depois metade da ordem de grandeza ($ 50, $ 500, $ 5,000, …)
const stepAt = (v) => (v < 100 ? 10 : 5 * 10 ** (Math.floor(Math.log10(v)) - 1));
/** valor seguinte (dir +1) ou anterior (dir −1), sempre dentro do intervalo */
export function stepBet(v, dir, r) {
  const cur = clampBet(v, r);
  if (dir > 0) { const st = stepAt(cur); return Math.min(r.max, (Math.floor(cur / st) + 1) * st); }
  const st = stepAt(Math.max(r.min, cur - 1)); return Math.max(r.min, (Math.ceil(cur / st) - 1) * st);
}

/** porque é que a aposta de carro está bloqueada contra este rival (texto para o ecrã), ou null se pode apostar */
export function carBetBlock(s, rival) {
  if (s.equippedCar === BASE_CAR) return 'O CARRO PADRÃO NÃO PODE SER APOSTADO';
  if (rival && s.ownedCars.includes(rival.car)) return `JÁ TENS O ${carById(rival.car).name}`;
  return null;
}
export const moneyBetBlock = (s) => (betRange(s.botDifficulty, s.money).ok ? null : `SALDO INSUFICIENTE · MÍNIMO $ ${aiProfile(s.botDifficulty).bet.min}`);

/** aposta que vai mesmo a jogo com o que está escolhido: { type: 'MONEY', amount } | { type: 'CAR', car } | { type: 'NONE' } */
export function activeBet(s, rival) {
  if (s.betType === 'CAR') return carBetBlock(s, rival) ? { type: 'NONE' } : { type: 'CAR', car: s.equippedCar };
  const r = betRange(s.botDifficulty, s.money);
  return r.ok ? { type: 'MONEY', amount: clampBet(s.betAmount, r) } : { type: 'NONE' };
}

/** texto da aposta no ecrã VS */
export function betText(bet) {
  if (bet.type === 'MONEY') return `WIN +$${winOf(bet.amount).toLocaleString('en-US')}`;
  if (bet.type === 'CAR') return 'CARRO APOSTADO';
  return 'SEM APOSTA';
}

/**
 * resolve a aposta no fim da corrida → { patch (para o GameState), text, good }
 * match: { bet, rival }; win: o jogador ganhou (queima de largada = false)
 */
export function resolveBet(s, match, win) {
  const { bet, rival } = match;
  if (bet.type === 'MONEY') {
    const delta = win ? winOf(bet.amount) : bet.amount;
    const money = win ? s.money + delta : Math.max(RACE_MIN, s.money - delta);
    return { patch: { money }, text: `${win ? '+' : '−'} $ ${delta.toLocaleString('en-US')}`, good: win };
  }
  if (bet.type !== 'CAR') return { patch: {}, text: '', good: win };
  if (win) {
    if (s.ownedCars.includes(rival.car)) return { patch: {}, text: '', good: true };
    return {
      patch: {
        ownedCars: [...s.ownedCars, rival.car],
        cars: { ...s.cars, [rival.car]: { customization: { ...rival.look }, upgrades: { ...rival.upgrades } } },
      },
      text: `CARRO GANHO · ${carById(rival.car).name}`, good: true,
    };
  }
  const lost = bet.car;
  if (lost === BASE_CAR || !s.ownedCars.includes(lost)) return { patch: {}, text: '', good: false };
  const cars = { ...s.cars }; delete cars[lost];
  const patch = { ownedCars: s.ownedCars.filter((id) => id !== lost), cars };
  if (s.equippedCar === lost) { // fica com o carro padrão branco (com a afinação que tinha guardada)
    const next = cars[BASE_CAR] || { customization: { ...STOCK }, upgrades: {} };
    delete cars[BASE_CAR];
    Object.assign(patch, { equippedCar: BASE_CAR, customization: next.customization, upgrades: next.upgrades });
  }
  return { patch, text: `CARRO PERDIDO · ${carById(lost).name}`, good: false };
}

/**
 * corrida combinada em OPÇÕES DE JOGO (ou RACE AGAIN): sorteia o rival dentro da pool da dificuldade (modelo, nome, cor,
 * vinil, jantes, néon e upgrades). A aposta escolhe-se a seguir, no VS, e fica fixa em INICIAR CORRIDA (match.bet).
 * → { difficulty, mode, rival, playerCar, bet: null }
 */
export function buildMatch(s, rnd = Math.random) {
  return { difficulty: s.botDifficulty, mode: s.transmissionMode, rival: rollRival(s.botDifficulty, rnd), playerCar: s.equippedCar, bet: null };
}
