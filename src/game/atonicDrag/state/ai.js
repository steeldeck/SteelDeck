// AtomicDrag — INTELIGÊNCIA ARTIFICIAL do adversário (Parte 9): os três perfis num só sítio, para afinar aqui.
//   IA FÁCIL  carros da imagem 1: o padrão (branco) ou o preto (STALLION GT); customização aleatória; sem upgrades (0).
//             Nunca muda no tempo certo: ou 'burn' (pneus sobreaquecidos no burnout e passagens tarde, presas no limitador)
//             ou 'lazy' (pneus frios, acelera a meio e passa cedo demais, com o motor sem força). Aposta $ 10 a $ 500.
//   IA MÉDIA  todos os carros da imagem 1 (preto, vermelho, verde e branco); sempre customizado; upgrades LV 2/5.
//             Falha no máximo 30% das passagens (cedo ou tarde, menos que a FÁCIL). Aposta $ 10 a $ 2,000.
//   IA PRO    carros da imagem 1 e o amarelo da imagem 2 (VOLT S); de origem ou customizado aleatório; upgrades LV 3/5 ou
//             4/5 (sorteado). Passagens sempre perfeitas e pneus na zona ideal. Aposta $ 10 até ao saldo.
// Os upgrades do rival são um nível igual nas 6 peças (o NITRO também: o rival usa a carga que tiver).
// Ids guardados no GameState (botDifficulty): 'EASY' | 'MEDIUM' | 'HARD' (HARD = IA PRO).
import { STOCK, PAINT, NEON, DECALS, RIMS, cleanCustomization } from './catalog';
import { shiftGear } from './race';
import { createNitro } from './nitro';

export const DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD'];
const PARTS = ['engine', 'turbo', 'transmission', 'tires', 'weight', 'nitro'];
const IMAGE_1 = ['stallion', 'rosso', 'verde', 'z']; // preto, vermelho, verde e branco padrão
const IMAGE_2 = ['volt']; // amarelo de competição com decals

export const AI_PROFILES = {
  EASY: {
    id: 'EASY', label: 'IA FÁCIL',
    bet: { min: 10, max: 500 },
    cars: ['z', 'stallion'],
    look: 'random', // customização aleatória (pode calhar de origem em alguma peça)
    upgrade: [0, 0],
    drive: {
      reaction: [0.45, 0.65], // s depois do verde
      styles: ['burn', 'lazy'], // sorteado em cada corrida
      burnTemp: { burn: [0.94, 1], lazy: [0.12, 0.3] }, // temperatura em que mantém a barra até à luz verde
      gas: { burn: [1, 1], lazy: [0.72, 0.85] }, // acelerador na corrida
      failRate: 1, failCap: 1, // todas as passagens fora do tempo
      early: [0.6, 0.76], // passa com esta fração do limite (motor cai sem força)
      late: [0.35, 0.8], // fica este tempo (s) no limitador antes de passar
      nitroGear: 0,
    },
  },
  MEDIUM: {
    id: 'MEDIUM', label: 'IA MÉDIA',
    bet: { min: 10, max: 2000 },
    cars: IMAGE_1,
    look: 'custom', // sempre customizado
    upgrade: [2, 2],
    drive: {
      reaction: [0.24, 0.36],
      styles: ['normal'],
      burnTemp: { normal: [0.62, 0.86] },
      gas: { normal: [1, 1] },
      failRate: 0.3, failCap: 0.3, // cada passagem pode falhar, mas no máximo 30% delas
      early: [0.8, 0.9], late: [0.12, 0.3],
      nitroGear: 3, // usa o N2O a partir da 3.ª
    },
  },
  HARD: {
    id: 'HARD', label: 'IA PRO',
    bet: { min: 10, max: Infinity }, // até ao saldo do jogador
    cars: [...IMAGE_1, ...IMAGE_2],
    look: 'stockOrRandom',
    upgrade: [3, 4],
    drive: {
      reaction: [0.14, 0.2],
      styles: ['normal'],
      burnTemp: { normal: [0.74, 0.8] }, // zona ideal
      gas: { normal: [1, 1] },
      failRate: 0, failCap: 0, // passagens sempre perfeitas
      early: [1, 1], late: [0, 0],
      nitroGear: 2,
    },
  },
};
export const PERFECT_SHIFT = 0.985; // fração do limite da passagem perfeita (a potência sobe até ao limitador)

export const aiProfile = (id) => AI_PROFILES[id] || AI_PROFILES.EASY;
const between = (rnd, [a, b]) => a + (b - a) * rnd();
const pick = (rnd, list) => list[Math.floor(rnd() * list.length) % list.length];

// cores da carroçaria do rival: a grelha de pintura + branco e preto (as variações pretas/brancas)
const BOT_PAINT = [...PAINT, '#f4f4f4', '#101214'];
const isDark = (hex) => { const n = parseInt(hex.slice(1), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 90; };

/** customização aleatória (cor, vinil, jantes, néon). custom = garante que não fica igual à de origem */
export function randomLook(rnd = Math.random, custom = false) {
  const L = { ...STOCK };
  L.color = rnd() < 0.2 ? STOCK.color : pick(rnd, BOT_PAINT);
  if (rnd() < 0.55) {
    L.vinyl = pick(rnd, DECALS).id;
    let dc = pick(rnd, BOT_PAINT); if (dc === L.color) dc = isDark(dc) ? '#f4f4f4' : '#101214';
    L.decalColor = rnd() < 0.25 ? 'none' : dc;
  }
  if (rnd() < 0.6) L.rims = pick(rnd, RIMS).id;
  if (rnd() < 0.3) L.rimColor = pick(rnd, BOT_PAINT);
  if (rnd() < 0.5) L.neon = pick(rnd, NEON);
  if (custom && L.color === STOCK.color && L.vinyl === 'none' && L.rims === 'none' && L.rimColor === 'none' && L.neon === 'none') {
    L.color = pick(rnd, BOT_PAINT);
  }
  return cleanCustomization(L);
}

// nomes dos rivais (sorteados; aparecem no VS: NOME · POWER · STREET)
export const RIVAL_NAMES = ['MIDNIGHT', 'VIPER', 'PHANTOM', 'BLAZE', 'RAZOR', 'GHOST', 'NOMAD', 'FURY', 'SHADOW', 'ROGUE', 'HAVOC', 'ONYX'];

/**
 * sorteia o rival de uma dificuldade: carro da pool (ou de `pool`, um subconjunto dela), nome, customização e upgrades.
 * → { difficulty, name, car, level, upgrades, look }
 */
export function rollRival(difficulty, rnd = Math.random, pool = null) {
  const P = aiProfile(difficulty);
  const cars = pool && pool.length ? pool.filter((id) => P.cars.includes(id)) : P.cars;
  const car = pick(rnd, cars.length ? cars : P.cars);
  const [a, b] = P.upgrade; const level = a + Math.floor(rnd() * (b - a + 1));
  const upgrades = Object.fromEntries(PARTS.map((k) => [k, level]));
  let look;
  if (P.look === 'random') look = randomLook(rnd, false);
  else if (P.look === 'custom') look = randomLook(rnd, true);
  else look = rnd() < 0.5 ? cleanCustomization({ ...STOCK }) : randomLook(rnd, true);
  return { difficulty: P.id, name: pick(rnd, RIVAL_NAMES), car, level, upgrades, look };
}

/** plano das passagens de uma corrida: um item por passagem (1.ª→2.ª, …): { kind: 'perfect' | 'early' | 'late', x, hold } */
export function shiftPlan(difficulty, gears, rnd = Math.random, style = 'normal') {
  const D = aiProfile(difficulty).drive; const n = gears - 1;
  const cap = Math.floor(D.failCap * n + 1e-9);
  let fails = 0;
  return Array.from({ length: n }, () => {
    const fail = fails < cap && rnd() < D.failRate;
    if (!fail) return { kind: 'perfect', x: PERFECT_SHIFT, hold: 0 };
    fails++;
    const kind = style === 'burn' ? 'late' : style === 'lazy' ? 'early' : rnd() < 0.5 ? 'early' : 'late';
    return kind === 'early' ? { kind, x: between(rnd, D.early), hold: 0 } : { kind, x: 1, hold: between(rnd, D.late) };
  });
}

/**
 * condutor da IA para uma corrida (carro já criado com createCar(spec, { auto: false })).
 *   burnTarget  temperatura (0..1) em que a IA mantém a barra do burnout até à luz verde
 *   reaction    s depois do verde até acelerar
 *   control(c, dt) em cada passo depois da reação: muda de mudança quando o plano manda e devolve { gas, nitro }
 */
export function createDriver(difficulty, spec, nitroLevel = 0, rnd = Math.random) {
  const D = aiProfile(difficulty).drive;
  const style = pick(rnd, D.styles);
  const plan = shiftPlan(difficulty, spec.gears, rnd, style);
  const gas = between(rnd, D.gas[style]);
  const nitro = createNitro(nitroLevel);
  let lim = 0;
  return {
    difficulty, style, plan, gas, nitro,
    burnTarget: between(rnd, D.burnTemp[style]),
    reaction: between(rnd, D.reaction),
    fails: plan.filter((p) => p.kind !== 'perfect').length,
    control(c, dt) {
      if (c.finish !== null) { nitro.update(dt, false); return { gas: 0, nitro: nitro.power }; }
      if (c.gear >= 1 && c.shift === 0 && c.gear < spec.gears) {
        const p = plan[c.gear - 1]; const x = c.v / spec.vtop[c.gear - 1];
        if (p.kind === 'late') {
          if (c.limiter || x >= 0.999) { lim += dt; if (lim >= p.hold && shiftGear(c, 1)) lim = 0; }
        } else if (x >= p.x && shiftGear(c, 1)) lim = 0;
      }
      nitro.update(dt, D.nitroGear > 0 && c.gear >= D.nitroGear && c.shift === 0 && gas > 0); // segura o N2O
      return { gas, nitro: nitro.power };
    },
  };
}
