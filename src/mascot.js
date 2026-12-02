// Mascote da app (Mr. Steel ou Mrs. Steel), escolhida em Definições > Mascote e guardada em pb_settings.mascot,
// independente do tema de cores. Sem escolha guardada, mantém o comportamento antigo: o tema Lilás mostra a Mrs. Steel.
// Sem dependências: também é usado pelas notificações e pela IA (que não carregam theme.js).

export const MASCOTS = [
  { id: 'mr-steel', name: 'Mr. Steel' },
  { id: 'mrs-steel', name: 'Mrs. Steel' },
];

/** 'mr-steel' | 'mrs-steel' a partir das definições ({ mascot, theme }) */
export function mascotOf(s) {
  if (s && (s.mascot === 'mr-steel' || s.mascot === 'mrs-steel')) return s.mascot;
  return s && s.theme === 'lilac' ? 'mrs-steel' : 'mr-steel';
}
/** mascote atual, lida diretamente de pb_settings */
export function currentMascot() {
  try { return mascotOf(JSON.parse(localStorage.getItem('pb_settings') || '{}')); } catch { return 'mr-steel'; }
}
export const isFemale = (id) => id === 'mrs-steel';
export const mascotName = (id = currentMascot()) => (isFemale(id) ? 'Mrs. Steel' : 'Mr. Steel');
/** pasta das miniaturas das notificações: public/icons/tempo/<cor>/ (Mr. Steel) ou <cor>-mrs/ (Mrs. Steel) */
export const THUMB_THEMES = ['green', 'white', 'amber', 'blue', 'red', 'lilac', 'beige', 'black'];
export const thumbDir = (theme, mascot) => `${THUMB_THEMES.includes(theme) ? theme : 'green'}${isFemale(mascot) ? '-mrs' : ''}`;
