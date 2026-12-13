// ALLOY-C — intervalo entre conversões por link, separado para MP3 e MP4 (PDF e ficheiros locais ficam livres).
//   normal: MP3 3 min, MP4 5 min  |  servidor com mais de um utilizador: MP3 5 min, MP4 10 min
// Quem decide é o servidor (cabeçalho X-Cooldown no download, 429 + Retry-After, GET /cooldown).
// Isto só mostra o cronómetro e evita pedidos inúteis.
import { useSyncExternalStore } from 'react';

const KEY = 'steeldeck_alloy_cooldown';
export const COOLDOWN_SEC = { mp3: 180, mp4: 300 };
const FMTS = ['mp3', 'mp4'];

const subs = new Set();
let until = read();
let snap = calc();
let timer = null;

function read() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}');
    return Object.fromEntries(FMTS.map((f) => [f, Number(v[f]) > Date.now() ? Number(v[f]) : 0]));
  } catch { return { mp3: 0, mp4: 0 }; }
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(until)); } catch { /* modo privado */ } }
function calc() { return Object.fromEntries(FMTS.map((f) => [f, Math.max(0, Math.ceil((until[f] - Date.now()) / 1000))])); }
function emit() { const n = calc(); if (n.mp3 !== snap.mp3 || n.mp4 !== snap.mp4) { snap = n; subs.forEach((f) => f()); } }
function run() {
  if (timer || !FMTS.some((f) => until[f])) return;
  timer = setInterval(() => {
    let any = false;
    for (const f of FMTS) { if (until[f] && until[f] <= Date.now()) until[f] = 0; if (until[f]) any = true; }
    emit();
    if (!any) { clearInterval(timer); timer = null; save(); }
  }, 1000);
}

/** Segundos que faltam para o formato (mp3/mp4). PDF = 0. */
export const cooldownLeft = (fmt) => (FMTS.includes(fmt) ? snap[fmt] : 0);
export const fmtLeft = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

/** Inicia (ou prolonga) o intervalo de um formato. Nunca encurta um intervalo já em curso. */
export function startCooldown(fmt, sec) {
  if (!FMTS.includes(fmt)) return;
  const n = Number(sec) || 0;
  if (n <= 0) return;
  const u = Date.now() + n * 1000;
  if (u <= until[fmt]) return;
  until = { ...until, [fmt]: u };
  save(); emit(); run();
}

/** Pergunta ao servidor quanto falta (útil depois de recarregar a página noutro aparelho/separador). */
export async function syncCooldown(base) {
  if (!base) return;
  try {
    const r = await fetch(`${base}/cooldown`, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!r.ok) return;
    const d = await r.json();
    if (d.remaining && typeof d.remaining === 'object') FMTS.forEach((f) => startCooldown(f, d.remaining[f]));
  } catch { /* sem rede: fica o valor local */ }
}

/** Segundos que faltam para o formato, atualizado a cada segundo. */
export const useCooldown = (fmt) => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => cooldownLeft(fmt));

run();
