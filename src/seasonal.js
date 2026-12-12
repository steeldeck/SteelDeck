// EVENTOS SAZONAIS — único sítio com a regra das datas (mascotes de Natal).
// Definições > Eventos sazonais (pb_settings.seasonal; por omissão ligado).
import { useEffect, useState } from 'react';
import { useSettings, getSettings, setSettings } from './theme';

/** Natal: de 1 de dezembro 00:00 a 6 de janeiro 23:59:59, na hora LOCAL do aparelho (passa a viragem do ano). */
export function isChristmasPeriod(date = new Date()) {
  const mes = date.getMonth() + 1; const dia = date.getDate(); // getMonth(): janeiro = 0, dezembro = 11
  return (mes === 12 && dia >= 1) || (mes === 1 && dia <= 6);
}
export const seasonalOn = (s = getSettings()) => s.seasonal !== false; // nunca escolhido = ligado

// grava o valor por omissão (true) na primeira vez
if (getSettings().seasonal == null) setSettings({ seasonal: true });

/** true quando as mascotes devem estar vestidas de Natal (atualiza à meia-noite e ao mudar a opção) */
export function useChristmas() {
  const s = useSettings();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(id); }, []);
  return seasonalOn(s) && isChristmasPeriod(now);
}
