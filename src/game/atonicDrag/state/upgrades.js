// AtomicDrag — upgrades (Parte 5): 6 peças, cada uma do nível 0/5 ao 5/5, sempre no carro em uso.
// Ganho nas barras: +5% do atributo por nível (ver cars.js) — ENGINE / ECU e TURBO em SPEED (o TURBO também liga a pressão
// do turbo), TRANSMISSION em HANDLING, TIRES e WEIGHT em BRAKES. O NITRO dá a carga de N2O da corrida (ver nitro.js).
// Preços por nível: ENGINE / ECU, TRANSMISSION, TIRES e WEIGHT $ 100; TURBO e NITRO $ 1,000.
// Textos CURRENT / NEXT das imagens: valor por nível × nível (WEIGHT Mass -3%, TIRES Launch grip +3%, TRANSMISSION
// Shift time -6% · Bite -3%, TURBO Top-end power +3%, ENGINE / ECU Torque +4%).
import { UPGRADE_GAIN } from './cars';
import { canSpend } from './gameState';
import { nitroDuration } from './nitro';

export const MAX_LEVEL = 5;
export const PARTS = [
  { key: 'engine', label: 'ENGINE / ECU', price: 100, fx: [['Torque', '+', 4]] },
  { key: 'turbo', label: 'TURBO', price: 1000, fx: [['Top-end power', '+', 3]] },
  { key: 'transmission', label: 'TRANSMISSION', price: 100, fx: [['Shift time', '-', 6], ['Bite', '-', 3]] },
  { key: 'tires', label: 'TIRES', price: 100, fx: [['Launch grip', '+', 3]] },
  { key: 'weight', label: 'WEIGHT', price: 100, fx: [['Mass', '-', 3]] },
  { key: 'nitro', label: 'NITRO', price: 1000, nitro: true },
];
export const MAX_TOTAL = PARTS.length * MAX_LEVEL; // contador de níveis: 0 / 30

export const levelOf = (upgrades, key) => Math.max(0, Math.min(MAX_LEVEL, (upgrades && upgrades[key]) || 0));
export const totalLevels = (upgrades) => PARTS.reduce((s, p) => s + levelOf(upgrades, p.key), 0);
/** texto do efeito num nível (CURRENT = nível atual, NEXT = nível seguinte) */
export function effectText(part, lv) {
  if (part.nitro) return lv > 0 ? `N2O tank ${nitroDuration(lv)} s · +25%` : 'No N2O';
  return part.fx.map(([name, sign, per]) => `${name} ${sign}${per * lv}%`).join(' · ');
}
/** POWER do subtítulo: potência base (300, classe STREET) com +5% por nível de ENGINE / ECU e TURBO, como a SPEED */
export const powerOf = (base, upgrades) => Math.round(base * (1 + UPGRADE_GAIN * (levelOf(upgrades, 'engine') + levelOf(upgrades, 'turbo'))));

/** compra o nível seguinte de uma peça: { ok, reason ('max' | 'money'), patch } */
export function buyLevel(s, key) {
  const part = PARTS.find((p) => p.key === key); const lv = levelOf(s.upgrades, key);
  if (!part) return { ok: false, reason: 'part' };
  if (lv >= MAX_LEVEL) return { ok: false, reason: 'max' };
  if (!canSpend(s.money, part.price)) return { ok: false, reason: 'money' };
  return { ok: true, level: lv + 1, patch: { money: s.money - part.price, upgrades: { ...s.upgrades, [key]: lv + 1 } } };
}
