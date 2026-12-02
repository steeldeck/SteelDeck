// Temas de cor e preferências da barra de navegação, guardados no browser.
// As cores da app são variáveis CSS (--c cor principal, --cd fundo de painéis, --cb fundo do ecrã),
// por isso mudar de tema muda tudo de uma vez, sem recarregar.
import { useSyncExternalStore } from 'react';
import { refreshLang } from './i18n';

export const THEMES = [
  { id: 'green', label: 'Verde (clássico)', c: '0 255 65', cd: '0 26 0', cb: '0 10 0' },
  { id: 'white', label: 'Branco', c: '226 238 232', cd: '20 23 22', cb: '7 8 8' },
  { id: 'amber', label: 'Laranja / Âmbar', c: '255 176 0', cd: '28 18 0', cb: '10 6 0' },
  { id: 'blue', label: 'Azul', c: '46 207 255', cd: '0 20 30', cb: '0 7 11' },
  { id: 'red', label: 'Vermelho', c: '255 70 56', cd: '30 5 3', cb: '11 2 1' },
  // Easter egg: no lilás a mascote passa à versão feminina (painel, clima e miniaturas das notificações)
  { id: 'lilac', label: 'Lilás', c: '226 152 255', cd: '26 9 32', cb: '10 3 14' },
  // Temas "organizador retro" (lisos: sem riscas CRT, sem brilhos, cantos retos e linhas finas de 1px).
  // beige = modo claro: fundo bege claro, texto preto, ícones dos separadores coloridos.
  // black = modo escuro: fundo carvão, texto e ícones creme claro (monocromáticos).
  { id: 'beige', label: 'Bege (organizador)', c: '17 17 17', cd: '244 242 234', cb: '234 231 220', flat: true, light: true, iconColors: true },
  { id: 'black', label: 'Preto (organizador)', c: '232 234 220', cd: '26 27 25', cb: '18 19 18', flat: true },
];

// Cor do ícone de cada separador no tema bege (estilo ícones pixel coloridos dos anos 90).
// Tons escuros o suficiente para se lerem sobre o bege; o texto por baixo continua preto.
const TAB_ICON_COLORS = {
  dashboard: '#1f5fbf', guerra: '#b3261e', economia: '#1e7d3a', ciber: '#6a35b8', greves: '#b86a00',
  catastrofes: '#c2410c', meteo: '#0e7490', radio: '#a8327a', musica: '#7c3aed', minijogo: '#15803d',
  pizza: '#a16207', assistente: '#1d4ed8', conhecimento: '#7c2d12', manual: '#4d7c0f', mapa: '#0f766e',
  idu: '#be123c', definicoes: '#475569',
};
export function tabIconColor(tabId, themeId = state.theme) {
  const t = THEMES.find((x) => x.id === themeId);
  return t?.iconColors ? TAB_ICON_COLORS[tabId] || 'rgb(var(--c))' : undefined;
}

const KEY = 'pb_settings';
const DEFAULTS = { theme: 'green', order: [], hidden: [], compact: false, lang: null }; // lang: 'pt' | 'en' | null (segue o telemóvel)

function read() {
  try { return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY)) || {}) }; } catch { return { ...DEFAULTS }; }
}
let state = read();
const listeners = new Set();

export function applyTheme(id = state.theme) {
  const t = THEMES.find((x) => x.id === id) || THEMES[0];
  const s = document.documentElement.style;
  s.setProperty('--c', t.c); s.setProperty('--cd', t.cd); s.setProperty('--cb', t.cb);
  const root = document.documentElement;
  root.dataset.pb = t.id;
  // data-flat: tira o efeito CRT (riscas e brilhos) e endireita os cantos; data-light: tema claro
  if (t.flat) root.dataset.flat = '1'; else delete root.dataset.flat;
  if (t.light) root.dataset.light = '1'; else delete root.dataset.light;
  root.style.colorScheme = t.light ? 'light' : 'dark';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', `rgb(${t.cb.replace(/ /g, ',')})`);
}

export function getSettings() { return state; }
export function setSettings(patch) {
  state = { ...state, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* sem armazenamento */ }
  if ('lang' in patch) {
    refreshLang();
    document.documentElement.lang = patch.lang === 'en' ? 'en' : 'pt';
    import('./notify/strikeAlerts').then((m) => m.checkStrikeAlerts()).catch(() => {}); // notificações no idioma novo
  }
  if ('loc' in patch) import('./notify/strikeAlerts').then((m) => m.checkStrikeAlerts()).catch(() => {}); // notificações do tempo da cidade nova
  if (patch.theme) {
    applyTheme(state.theme);
    // as miniaturas das notificações passam logo a usar a cor nova
    import('./notify/strikeAlerts').then((m) => m.checkStrikeAlerts()).catch(() => {});
  }
  listeners.forEach((l) => l());
}
export function resetSettings() { setSettings({ ...DEFAULTS, lang: state.lang }); } // repor não muda o idioma
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
export function useSettings() { return useSyncExternalStore(subscribe, getSettings); }

// Ordena os separadores pela preferência guardada; separadores novos ficam no fim.
export function orderTabs(tabs, order) {
  const pos = (id) => { const i = order.indexOf(id); return i < 0 ? 1000 + tabs.findIndex((t) => t.id === id) : i; };
  return tabs.slice().sort((a, b) => pos(a.id) - pos(b.id));
}

// Junta transparência a uma cor: aceita '#rrggbb' ou as cores do tema 'rgb(var(--c))'.
export function alpha(color, hex) {
  const a = (parseInt(hex, 16) / 255).toFixed(2);
  if (typeof color !== 'string') return color;
  if (color.startsWith('#')) return color.slice(0, 7) + hex;
  return color.replace(/rgb\((var\(--\w+\))(?:\s*\/\s*[\d.]+)?\)/, `rgb($1 / ${a})`);
}

export { resolveColor, themedCtx } from './radio/canvasTheme';
