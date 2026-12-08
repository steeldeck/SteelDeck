// RESUMO DIÁRIO (caixa "Resumo" do Painel): no máximo 1 destaque por aba, só com o que é de HOJE.
// dailyItems junta os candidatos de cada aba (com a hora `when` de cada item); pickToday escolhe, já no ecrã, o
// destaque de hoje de cada aba (assim a cópia guardada para o modo offline também só mostra o dia atual).
// Linha: "* <Aba>: <Tipo> - <título>" — Tipo: Aviso | Greve | Alerta | Notícia.
import { plainText } from '@/lib/plainText';

const clean = (s) => plainText(String(s || '')).replace(/\s+/g, ' ').trim();
const ms = (d) => (typeof d === 'number' ? d : new Date(d).getTime());
const LEVEL = { red: 9, orange: 7, yellow: 5 };

/** candidatos por aba: { tab, type, title, when, start?, end?, sev } */
export function dailyItems({ n, cat, wx, strikes, noticias }) {
  const out = [];
  const add = (tab, type, title, when, sev = 0, extra = {}) => { const t = clean(title); if (t && Number.isFinite(when)) out.push({ tab, type, title: t, when, sev, ...extra }); };
  for (const a of n?.war || []) add('guerra', a.severity >= 8 ? 'Alerta' : 'Notícia', a.title, ms(a.date), a.severity || 0);
  for (const a of n?.economy?.articles || []) add('economia', 'Notícia', a.title, ms(a.date), a.negative ? 1 : 0);
  for (const a of n?.cyber?.items || []) add('ciber', (a.severity || 0) >= 7 || a.official ? 'Alerta' : 'Notícia', a.title, ms(a.date), a.severity || 0);
  for (const a of strikes?.items || []) if (!a.cancelled) add('greves', 'Greve', a.title.replace(/^\s*\d{1,2}h\S*\s*/, ''), ms(a.date), 5);
  for (const a of cat?.articles || []) add('catastrofes', 'Alerta', a.title, a.when, a.severity || 0);
  for (const w of wx?.alerts || []) {
    const title = [w.alert_type, w.city].filter(Boolean).join(' · ');
    add('meteo', 'Aviso', title, w.start ?? Date.now(), LEVEL[w.level] || 3, { start: w.start, end: w.end });
  }
  for (const a of noticias || []) add('noticias', 'Notícia', a.title, ms(a.date));
  return out;
}

const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const RANK = { Alerta: 3, Aviso: 2, Greve: 1, Notícia: 0 };

/** destaque de hoje de cada aba: Map(tab -> item). Avisos contam se estiverem em vigor hoje. */
export function pickToday(items = [], now = Date.now()) {
  const today = dayKey(now);
  const d0 = new Date(now); d0.setHours(0, 0, 0, 0); const d1 = d0.getTime() + 86400000;
  const isToday = (x) => (x.start != null && x.end != null ? x.start < d1 && x.end >= d0.getTime() : dayKey(x.when) === today && x.when <= now + 3600000);
  const best = new Map();
  for (const x of items) {
    if (!isToday(x)) continue;
    const b = best.get(x.tab);
    const better = !b || RANK[x.type] > RANK[b.type] || (RANK[x.type] === RANK[b.type] && (x.sev > b.sev || (x.sev === b.sev && x.when > b.when)));
    if (better) best.set(x.tab, x);
  }
  return best;
}
