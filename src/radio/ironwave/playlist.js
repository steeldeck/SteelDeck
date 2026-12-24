// IronWave (1923 AM) — playlist e configuração do locutor.
// As músicas vêm de audio/ironwave/lista.json (escrita pelo programa do PC a partir da pasta OnMusic): mudam sem versão nova da app.
import data from './playlist.json';

const LISTA = 'audio/ironwave/lista.json'; const COPIA = 'iw_lista';
const valida = (l) => Array.isArray(l) && l.length > 0 && l.every((x) => x && x.title && /^audio\/ironwave\/musica\/[\w.-]+$/.test(x.src));
const dentro = (l) => l.filter((x) => !x.ate || Date.now() < Date.parse(x.ate)); // "ate": música com data para sair
let lista = null;
try { const l = JSON.parse(localStorage.getItem(COPIA)); if (valida(l)) lista = l; } catch { /* sem cópia */ }

/** @returns {{title: string, artist: string, category: string, src: string, duration?: number, serie?: string, ate?: string}[]} músicas atuais; sem lista (1.ª vez sem internet), música gerada */
export function faixas() {
  if (lista) { const d = dentro(lista); if (d.length !== lista.length) lista = d; }
  return lista && lista.length ? lista : data.tracks;
}
/** Vai buscar a lista atual. Sem rede fica a última guardada no aparelho. */
export async function atualizaLista() {
  try {
    const r = await fetch(LISTA, { cache: 'no-store', signal: AbortSignal.timeout(6000) });
    const t = r.ok ? (await r.json()).tracks : null;
    const l = valida(t) ? dentro(t) : [];
    if (!l.length || JSON.stringify(l) === JSON.stringify(lista)) return;
    lista = l; localStorage.setItem(COPIA, JSON.stringify(l));
  } catch { /* sem rede */ }
}

// Vinhetas do locutor: ao ligar e a cada 3 faixas (estática curta + anúncio, com a música mais baixa).
export const IRONWAVE_VIGNETTES = [ // gravadas pelo locutor (voz.json)
  'Estás a ouvir a IronWave.',
  'IronWave. Sinal estável.',
  'IronWave. Música de outros tempos, para os tempos que correm.',
  'Não mexam no botão. Isto é a IronWave.',
  'IronWave. A antena aguenta, e nós também.',
];

// Falas gravadas do locutor: ver voz.json (frase exata → ficheiro MP3).

// Painel de teste (3 botões por baixo da estação): só aparece no artefacto do claude.ai. Põe false para o esconder também lá.
export const IRONWAVE_DEBUG = true;
