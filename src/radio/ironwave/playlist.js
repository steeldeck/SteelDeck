// IronWave — playlist e configuração do locutor.
//
// COMO PÔR MÚSICAS VERDADEIRAS (MP3):
//   1. Copia os ficheiros .mp3 para a pasta  public/audio/ironwave/musica/
//      (ex.: public/audio/ironwave/musica/swing-01.mp3)
//   2. Na faixa correspondente, escreve em `src` o caminho SEM "public/":
//        src: 'audio/ironwave/musica/swing-01.mp3'
//   3. `src: ''` (vazio) = a faixa toca música ORIGINAL gerada no aparelho, do estilo indicado em `category`.
//      Assim a IronWave funciona sempre, mesmo sem ficheiros e sem internet.
//
//   Só ficheiros livres: domínio público (gravações até 1925, nos EUA), CC0, ou CC BY com o crédito em `artist`.
//   Nada de CC BY-NC nem de bandas sonoras de jogos. URLs de outros sites também funcionam
//   (src: 'https://…/faixa.mp3'), mas só se o site enviar o cabeçalho CORS (Access-Control-Allow-Origin);
//   sem ele o filtro de rádio antigo não consegue processar o som e a faixa é trocada pela versão gerada.
//
// category: 'swing' | 'jazz' | 'doowop' | 'country' | 'ambient'
export const IRONWAVE_PLAYLIST = [
  { title: 'Swing da Torre de Sinal', artist: 'Orquestra IronWave', category: 'swing', src: '' },
  { title: 'Balada para um Rádio a Pilhas', artist: 'Quarteto da Meia-Noite', category: 'jazz', src: '' },
  { title: 'Doo-Wop da Bomba de Gasolina', artist: 'Os Cromados', category: 'doowop', src: '' },
  { title: 'Estrada de Terra Batida', artist: 'Os Rapazes do Celeiro', category: 'country', src: '' },
  { title: 'Céu Cor de Ferrugem', artist: 'Estação Vazia', category: 'ambient', src: '' },
  { title: 'Foxtrot das Antenas', artist: 'Orquestra IronWave', category: 'swing', src: '' },
  { title: 'Fumo no Bar do Cruzamento', artist: 'Quarteto da Meia-Noite', category: 'jazz', src: '' },
  { title: 'Serenata do Abrigo', artist: 'Os Cromados', category: 'doowop', src: '' },
  { title: 'Valsa do Último Comboio', artist: 'Os Rapazes do Celeiro', category: 'country', src: '' },
  { title: 'Ruído entre Estações', artist: 'Estação Vazia', category: 'ambient', src: '' },
  { title: 'Hep-Hep no Posto Avançado', artist: 'Orquestra IronWave', category: 'swing', src: '' },
  { title: 'Luzes de Néon Apagadas', artist: 'Quarteto da Meia-Noite', category: 'jazz', src: '' },
];

// Vinhetas curtas do locutor, ditas de vez em quando ao entrar uma música.
export const IRONWAVE_VIGNETTES = [
  'Estás a ouvir a IronWave.',
  'IronWave — 1620 AM, sinal estável.',
  'IronWave. Música de outros tempos, para os tempos que correm.',
  'Não mexam no botão. Isto é a IronWave, 1620 AM.',
  'IronWave: a antena aguenta, e nós também.',
];

// Locutor com ficheiros gravados (opcional). Deixa null para usar a voz do aparelho (pt-PT).
// Pasta sugerida: public/audio/ironwave/voz/
//   hour:   padrão com {HH}, ex.: 'audio/ironwave/voz/hora-{HH}.mp3' → hora-00.mp3 … hora-23.mp3
//   alertYellow / alertRed: frase de abertura do comunicado (a mensagem concreta continua a ser lida pela voz)
//   vignettes: lista de ficheiros; se tiver ficheiros, são usados em vez das frases acima
export const IRONWAVE_VOICE_FILES = {
  hour: null,
  alertYellow: null,
  alertRed: null,
  vignettes: [],
};

// Painel de teste (3 botões por baixo da estação). Põe false para o esconder.
export const IRONWAVE_DEBUG = true;
