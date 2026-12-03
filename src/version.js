// Número da atualização da app (o mesmo da versão publicada para testar: sobe 1 a cada publicação).
// Versão mostrada no arranque: tira-se o último algarismo e lê-se como número decimal com 2 casas:
//   125 → v0.12 · 133 → v0.13 · 140 → v0.14 · 1000–1009 → v1.0 · 1100 → v1.1 · 1250 → v1.25
// Atualizado com `node scripts/bump-build.mjs` (sobe 1) ou `node scripts/bump-build.mjs 140` (fixa).
export const BUILD = 136;
export function versionOf(build) {
  const v = Math.floor(build / 10); // sem o último algarismo
  const major = Math.floor(v / 100); const minor = v % 100;
  const dec = minor % 10 === 0 ? String(minor / 10) : String(minor).padStart(2, '0'); // 1.10 → 1.1, 1.00 → 1.0, 0.05 → 0.05
  return `v${major}.${dec}`;
}
export const APP_VERSION = versionOf(BUILD);
