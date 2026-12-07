// AtomicDrag — catálogo de carros (Parte 4), do mais lento ao mais rápido (ordem das imagens enviadas, do mais rápido para
// o mais lento: NIGHT BLOWER, STORM R, ROTOR 7, VOLT S, ROSSO 8, VERDE V10, STALLION GT, STREET Z).
// O carro base (branco) é grátis e já é do jogador; cada carro seguinte custa + $ 1,000 que o anterior.
// Balanceamento: SPEED, HANDLING e BRAKES de fábrica (0 a 100), sempre a subir ao longo da lista; o último (NIGHT BLOWER,
// muscle preto com blower) é o topo.
// Os upgrades do carro em uso somam-se às barras: +5% por nível — ENGINE / ECU e TURBO em SPEED, TRANSMISSION em HANDLING,
// TIRES e WEIGHT em BRAKES (regra da Parte 5).

export const CAR_STEP = 1000;
// 9.º carro, SECRETO: ESCADA 1.0 (hatchback utilitário de 1990 com escada no tejadilho). Fica escondido até se fazer a
// sequência ← → → ← no separador CARS do UPGRADE (screens/upgrade.js); passa a ser do jogador (grátis, não se vende) e
// aparece logo a seguir ao último carro da lista. barBase: as 3 barras de origem a 90% (os upgrades enchem os 10% que faltam).
// hyper: física própria (state/race.js): de origem 400 m em ~7 s a chegar a 300 km/h; com ENGINE, TURBO, TRANSMISSION,
// TIRES e WEIGHT no máximo, ~5 s a chegar a 500 km/h (o N2O ainda tira um pouco mais).
// sellFor: vende-se sempre por $ 10 (com ou sem peças); depois de vendido volta a ficar escondido (é preciso a sequência outra vez).
// Imagens: assets/car_escada*.webp (de lado) e buy_escada*.webp (3/4), feitas a partir das fotos enviadas, sem marcas.
export const SECRET_CAR = 'escada';
export const SECRET_CODE = ['left', 'right', 'right', 'left'];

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
CARS.push({ id: SECRET_CAR, name: 'ESCADA 1.0', stock: '#b9bcc0', stats: { speed: 100, handling: 100, brakes: 100 }, barBase: 0.9,
  hyper: { kmh: [300, 500], quarter: [7, 5] }, price: 0, sellFor: 10, secret: true });

export const BASE_CAR = 'z';
export const carById = (id) => CARS.find((c) => c.id === id) || CARS[0];
export const isCarId = (id) => CARS.some((c) => c.id === id);
/** carros que aparecem nas listas: os normais e os secretos já desbloqueados */
export const visibleCars = (s) => CARS.filter((c) => !c.secret || (s && Array.isArray(s.unlockedCars) && s.unlockedCars.includes(c.id)));
/** id das imagens do carro (os carros ainda sem imagens próprias usam as de outro) */
export const artOf = (id) => (CARS.find((c) => c.id === id) || {}).art || id;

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
  const car = carById(id); const base = car.stats; const out = {};
  for (const { key } of STATS) {
    const lv = STAT_UPGRADES[key].reduce((s, k) => s + (upgrades[k] || 0), 0);
    const cap = 100 * (1 + UPGRADE_GAIN * 5 * STAT_UPGRADES[key].length); // valor da barra cheia
    // barBase: a barra de origem fica nessa fração e os upgrades enchem o resto
    out[key] = car.barBase ? cap * (car.barBase + (1 - car.barBase) * lv / (5 * STAT_UPGRADES[key].length)) : base[key] * (1 + UPGRADE_GAIN * lv);
  }
  return out;
}
/** fração da barra (0..1): 100 de fábrica com todos os upgrades no máximo enche a barra */
export function statFill(key, value) {
  const maxMult = 1 + UPGRADE_GAIN * 5 * STAT_UPGRADES[key].length;
  return Math.max(0, Math.min(1, value / (100 * maxMult)));
}
