// Calculadoras de campo — contas puras, sem ecrã. Os números vêm das fontes indicadas: não mudar sem abrir a fonte.
// Devolvem null quando os dados não chegam ou estão fora do intervalo seguro.
const num = (v) => { if (v === '' || v == null) return NaN; return Number(String(v).trim().replace(',', '.')); };
// "1.000" / "1,000" pode ser mil ou um: nas quantidades não se adivinha, recusa-se (uma dose para 1 L em 1000 L não trata nada).
export const milhar = (v) => /^\s*[1-9]\d{0,2}([.,]\d{3})+\s*$/.test(String(v ?? ''));
const qtd = (v) => (milhar(v) ? NaN : num(v));
const ok = (...v) => v.every((x) => Number.isFinite(x));

// EPA, "Emergency Disinfection of Drinking Water": tabela só para lixívia de 6% e de 8,25% (sem perfume).
// Gotas da tabela por galão (8 e 6), à proporção e arredondadas à gota mais próxima: dá os valores da tabela, incluindo 2 gotas para 1 litro.
export const LIXIVIA = { 6: 8, 8.25: 6 };
export const GALAO = 3.785;
export const GOTA_ML = 0.05; // 20 gotas = 1 ml
export function lixivia({ litros, conc, turva }) {
  const l = qtd(litros); const g = LIXIVIA[conc];
  if (!ok(l) || !g || l <= 0 || l > 1000) return null;
  const gotas = Math.max(1, Math.round((l * g) / GALAO)) * (turva ? 2 : 1);
  return { gotas, ml: gotas * GOTA_ML, espera: 30 };
}

// Energia: capacidade × parte utilizável × rendimento ÷ consumo. Rendimento real 80–85% (decisão do fundador).
export const RENDIMENTO = [0.8, 0.85];
export function bateria({ cap, uni, volts, util, watts }) {
  const c = qtd(cap); const v = qtd(volts); const u = qtd(util); const w = qtd(watts);
  if (!ok(c, u, w) || c <= 0 || w <= 0 || u <= 0 || u > 100) return null;
  if (uni !== 'Wh' && (!ok(v) || v <= 0)) return null;
  const wh = uni === 'Wh' ? c : uni === 'mAh' ? (c / 1000) * v : c * v;
  const base = (wh * u) / 100;
  return { wh, min: (base * RENDIMENTO[0]) / w, max: (base * RENDIMENTO[1]) / w };
}

// OMS, nota técnica 9: beber e comer 2,5–3 L; total de sobrevivência 7,5–15 L, por pessoa e dia. ACNUR: 2100 kcal.
export const AGUA = { beber: [2.5, 3], total: [7.5, 15] };
export const KCAL = 2100;
export function racao({ pessoas, dias, agua, kcal }) {
  const p = qtd(pessoas); const d = qtd(dias);
  if (!ok(p, d) || p < 1 || d <= 0 || p > 10000 || d > 3650 || !Number.isInteger(p)) return null;
  const x = p * d; const a = qtd(agua); const k = qtd(kcal);
  return {
    beber: AGUA.beber.map((n) => n * x), total: AGUA.total.map((n) => n * x), kcal: KCAL * x,
    diasAgua: ok(a) && a >= 0 ? a / (AGUA.beber[1] * p) : null, // pelo valor mais alto: não promete dias a mais
    diasKcal: ok(k) && k >= 0 ? k / (KCAL * p) : null,
  };
}

export function temperatura(valor, de) {
  const v = num(valor); if (!ok(v)) return null;
  const c = de === 'F' ? ((v - 32) * 5) / 9 : de === 'K' ? v - 273.15 : v;
  if (c < -273.15 - 1e-9) return null;
  return { C: c, F: (c * 9) / 5 + 32, K: c + 273.15 };
}
export const PASCAL = { bar: 1e5, psi: 6894.757293168, kPa: 1000, atm: 101325, mmHg: 133.322387415 };
export function pressao(valor, de) {
  const v = num(valor); if (!ok(v) || v < 0 || !PASCAL[de]) return null;
  return Object.fromEntries(Object.entries(PASCAL).map(([k, f]) => [k, (v * PASCAL[de]) / f]));
}

// Horizonte de rádio com refração normal (Terra 4/3): d(km) ≈ 4,12 · (√h1 + √h2), alturas em metros. Só VHF/UHF.
export function radio({ h1, h2 }) {
  const a = qtd(h1); const b = qtd(h2);
  if (!ok(a, b) || a < 0 || b < 0 || a > 9000 || b > 9000 || a + b === 0) return null;
  return { otico: 3.57 * (Math.sqrt(a) + Math.sqrt(b)), radio: 4.12 * (Math.sqrt(a) + Math.sqrt(b)) };
}
