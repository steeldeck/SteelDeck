// Ponto vermelho dos separadores na barra de baixo: só aparece quando o separador tem mesmo alertas ativos.
// Cada aba informa o seu estado (setTabAlert); o último valor fica guardado para o ponto aparecer logo ao abrir a app.
import { useSyncExternalStore } from 'react';

const KEY = 'pb_tab_alerts';
let state = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
const listeners = new Set();
export function setTabAlert(id, on) {
  if (!!state[id] === !!on) return;
  state = { ...state, [id]: !!on };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* sem armazenamento */ }
  listeners.forEach((l) => l());
}
export const useTabAlerts = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);
