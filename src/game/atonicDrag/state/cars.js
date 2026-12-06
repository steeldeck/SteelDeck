// AtomicDrag — catálogo de carros (Parte 4), do mais lento ao mais rápido (ordem das imagens enviadas, do mais rápido para
// o mais lento: NIGHT BLOWER, STORM R, ROTOR 7, VOLT S, ROSSO 8, VERDE V10, STALLION GT, STREET Z).
// O carro base (branco) é grátis e já é do jogador; cada carro seguinte custa + $ 1,000 que o anterior.
// Balanceamento: SPEED, HANDLING e BRAKES de fábrica (0 a 100), sempre a subir ao longo da lista; o último (NIGHT BLOWER,
// muscle preto com blower) é o topo.
// Os upgrades do carro em uso somam-se às barras: +5% por nível — ENGINE / ECU e TURBO em SPEED, TRANSMISSION em HANDLING,
// TIRES e WEIGHT em BRAKES (regra da Parte 5).

export const CAR_STEP = 1000;

export const CARS = [
  { id: 'z', name: 'STREET Z', stock: '#ffffff', stats: { speed: 40, handling: 36, brakes: 34 } }, // carro base branco (o mais lento)
  { id: 'stallion', name: 'STALLION GT', stock: '#151515', stats: { speed: 46, handling: 42, brakes: 40 } }, // coupé preto
  { id: 'verde', name: 'VERDE V10', stock: '#4caf2a', stats: { speed: 52, handling: 48, brakes: 46 } }, // desportivo verde
  { id: 'rosso', name: 'ROSSO 8', stock: '#b3121b', stats: { speed: 58, handling: 54, brakes: 52 } }, // desportivo vermelho
  { id: 'volt', name: 'VOLT S', stock: '#e6c21c', stats: { speed: 64, handling: 60, brakes: 58 } }, // coupé amarelo com decals
  { id: 'rotor', name: 'ROTOR 7', stock: '#f0a020', stats: { speed: 70, handling: 66, brakes: 64 } }, // desportivo laranja/preto
  { id: 'storm', name: 'STORM R', stock: '#c9c9cf', stats: { speed: 76, handling: 72, brakes: 70 } }, // coupé prata com faixas azuis
  { id: 'blower', name: 'NIGHT BLOWER', stock: '#141414', stats: { speed: 82, handling: 78, brakes: 76 } }, // topo: muscle preto com blower
].map((c, i) => ({ ...c, price: i * CAR_STEP }));

export const BASE_CAR = 'z';
export const carById = (id) => CARS.find((c) => c.id === id) || CARS[0];
export const isCarId = (id) => CARS.some((c) => c.id === id);

// ganho por nível de upgrade (Parte 5): 5% do atributo
export const UPGRADE_GAIN = 0.05;
const STAT_UPGRADES = { speed: ['engine', 'turbo'], handling: ['transmission'], brakes: ['tires', 'weight'] };
export const STATS = [
  { key: 'speed', label: 'SPEED' },
  { key: 'handling', label: 'HANDLING' },
  { key: 'brakes', label: 'BRAKES' },
];

/** atributos do carro com os upgrades (níveis 0-5) aplicados */
export function carStats(id, upgrades = {}) {
  const base = carById(id).stats; const out = {};
  for (const { key } of STATS) {
    const lv = STAT_UPGRADES[key].reduce((s, k) => s + (upgrades[k] || 0), 0);
    out[key] = base[key] * (1 + UPGRADE_GAIN * lv);
  }
  return out;
}
/** fração da barra (0..1): 100 de fábrica com todos os upgrades no máximo enche a barra */
export function statFill(key, value) {
  const maxMult = 1 + UPGRADE_GAIN * 5 * STAT_UPGRADES[key].length;
  return Math.max(0, Math.min(1, value / (100 * maxMult)));
}
