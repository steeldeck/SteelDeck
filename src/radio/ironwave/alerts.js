// Ponte leve para enviar comunicados à IronWave a partir de qualquer parte da app (ex.: aba Meteo / IPMA),
// sem importar o motor de áudio. O sintonizador ouve o evento e, se a IronWave estiver a tocar, lê o alerta.
//   import { triggerAlert } from '@/radio/ironwave/alerts';
//   triggerAlert('yellow', 'Braga', 'Fortes chuvas das 18h até às 20h.', 'Precipitação');
export const IRONWAVE_ALERT_EVENT = 'ironwave-alert';

/** @param {'yellow'|'orange'|'red'|'fim'|'vigilancia'} level @param {string} district @param {string} [message] @param {string} [type] tipo do IPMA (ex.: 'Precipitação') */
export function triggerAlert(level, district, message = '', type = '') {
  window.dispatchEvent(new CustomEvent(IRONWAVE_ALERT_EVENT, { detail: { level, district, message, type } }));
}
