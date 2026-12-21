// IronWave (1923 AM) — playlist e configuração do locutor.
// As faixas estão em playlist.json (título, artista, ano, categoria, src). Instruções no próprio ficheiro
// e em public/audio/ironwave/LEIA-ME.txt.
import data from './playlist.json';

/** @type {{title: string, artist: string, year: number|null, category: 'jazz'|'swing'|'doowop'|'country'|'ambient', src: string, source?: string, composer?: string}[]} */
export const IRONWAVE_PLAYLIST = data.tracks;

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
// TEMPORÁRIO: painel de testes também no site/app, para testar no telemóvel. Pôr false quando acabarem os testes.
export const IRONWAVE_DEBUG_SITE = true;
