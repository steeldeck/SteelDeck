// ALLOY-C — intervalo de 10 minutos entre conversões MP3/MP4 por link (PDF e ficheiros locais ficam livres).
// Quem manda é o servidor (responde 429 + Retry-After). Isto só mostra o cronómetro e evita pedidos inúteis.
// Estado React normal (sem mexer no DOM nem intercetar o fetch).
import { useSyncExternalStore } from 'react';

const KEY = 'steeldeck_alloy_media_cooldown_until';
export const COOLDOWN_SEC = 600;

const subs = new Set();
let until = read();
let left = calcLeft();
let timer = null;

function read() {
  try { const v = Number(localStorage.getItem(KEY)) || 0; return v > Date.now() ? v : 0; } catch { return 0; }
}
function calcLeft() { return Math.max(0, Math.ceil((until - Date.now()) / 1000)); }
function emit() { left = calcLeft(); subs.forEach((f) => f()); }
function run() {
  if (timer || !until) return;
  timer = setInterval(() => {
    if (until <= Date.now()) {
      until = 0; clearInterval(timer); timer = null;
      try { localStorage.removeItem(KEY); } catch { /* */ }
    }
    emit();
  }, 1000);
}

export const cooldownLeft = () => left;
export const fmtLeft = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

/** Inicia (ou prolonga) o intervalo. Nunca encurta um intervalo já em curso. */
export function startCooldown(sec = COOLDOWN_SEC) {
  const n = Number(sec) || 0;
  if (n <= 0) return;
  const u = Date.now() + n * 1000;
  if (u <= until) return;
  until = u;
  try { localStorage.setItem(KEY, String(u)); } catch { /* modo privado */ }
  emit(); run();
}

/** Pergunta ao servidor quanto falta (útil depois de recarregar a página noutro aparelho/separador). */
export async function syncCooldown(base) {
  if (!base) return;
  try {
    const r = await fetch(`${base}/cooldown`, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (r.ok) { const d = await r.json(); if (Number(d.remaining) > 0) startCooldown(Number(d.remaining)); }
  } catch { /* sem rede: fica o valor local */ }
}

export const useCooldown = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, cooldownLeft);

run();
