// IronWave — passagem de ano: três gravações presas ao relógio (e não à fila do locutor), para a contagem bater certo com a meia-noite.
// "at" = segundos em relação à meia-noite; "dura" = duração do ficheiro; "atraso" = até quantos segundos depois ainda faz sentido entrar.
// A contagem já em curso apanha-se a meio (salta para o segundo certo); os avisos começam sempre do início.
const DIR = 'audio/ironwave/voz/';
export const MEIA_NOITE = Date.parse('2027-01-01T00:00:00Z'); // hora de Portugal continental (no inverno = UTC)
export const MOMENTOS = [
  { id: 'dez', at: -600, dura: 15.5, atraso: 45, file: `${DIR}ano2027-dez-minutos-b.mp3`, text: 'Interrompemos a emissão: preparem-se para o Ano Novo! Entraremos no novo ano dentro de dez minutos!' },
  { id: 'um', at: -60, dura: 9, atraso: 8, file: `${DIR}ano2027-um-minuto-b.mp3`, text: 'Atenção! Falta um minuto para o Ano Novo!' },
  { id: 'contagem', at: -16, dura: 36.5, atraso: 18, meio: true, file: `${DIR}ano2027-contagem-b.mp3`, text: '15, 14, 13… Feliz Ano Novo e um próspero ano de 2027!' },
];
export const inicio = (m) => MEIA_NOITE + m.at * 1000;

/** O que preparar agora: o momento a menos de 90 s, ou já começado mas ainda a tempo. { m, falta } em segundos (negativo = já começou). */
export function proximo(agora, feitos = new Set()) {
  const m = MOMENTOS.find((x) => !feitos.has(x.id) && agora >= inicio(x) - 90000 && agora <= inicio(x) + x.atraso * 1000);
  return m ? { m, falta: (inicio(m) - agora) / 1000 } : null;
}
/** Segundos a esperar para falar sem tapar um destes momentos (0 = pode falar). Reserva 25 s antes de cada um. */
export function ocupado(agora) {
  const m = MOMENTOS.find((x) => agora >= inicio(x) - 25000 && agora < inicio(x) + x.dura * 1000);
  return m ? (inicio(m) + m.dura * 1000 - agora) / 1000 : 0;
}
/** À volta da meia-noite a festa substitui o sinal horário e o noticiário (margem para relógios adiantados ou atrasados). */
export const festa = (agora) => Math.abs(agora - MEIA_NOITE) < 8 * 60000;
/** Vale a pena guardar já as gravações no aparelho? (nas 24 h anteriores) */
export const vespera = (agora) => agora > MEIA_NOITE - 864e5 && agora < MEIA_NOITE;

/**
 * Diferença (ms) entre a hora real e a do aparelho, pela hora do servidor do site. O cabeçalho Date só tem segundos:
 * cada pedido dá um intervalo possível e o cruzamento de vários acerta ao décimo. null = sem rede (fica a hora do aparelho).
 */
export async function acertaRelogio() {
  let min = -Infinity; let max = Infinity; let n = 0;
  for (let i = 0; i < 8; i++) {
    const a = Date.now();
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 4000);
    try {
      const r = await fetch(`${location.origin}${location.pathname}?hora=${a}`, { method: 'HEAD', cache: 'no-store', signal: ctl.signal });
      const b = Date.now(); const d = Date.parse(r.headers.get('date'));
      if (r.ok && d) { const lo = Math.max(min, d - b); const hi = Math.min(max, d + 1000 - a); if (lo <= hi) { min = lo; max = hi; n++; } }
    } catch (e) { /* sem rede */ } finally { clearTimeout(tm); }
    if (!n && i >= 1) return null;
    await new Promise((ok) => { setTimeout(ok, 370); });
  }
  if (n < 4) return null;
  return min <= 0 && max >= 0 ? 0 : (min + max) / 2; // o aparelho já está certo: não se mexe
}
