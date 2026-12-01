// Sistemas suportados pela biblioteca de ROMs. Para juntar um sistema novo basta acrescentar uma entrada:
//   id      identificador interno (fica guardado com cada ROM)
//   label   nome mostrado na grelha
//   exts    extensões reconhecidas (sem ponto). Uma extensão em vários sistemas = pergunta ao utilizador
//   core    núcleo libretro do EmulatorJS (pacote npm @emulatorjs/core-<core>), carregado do CDN só quando é preciso
//   buttons botões virtuais mostrados por omissão (ver CONTROLS em controls.js)
//   map     botão virtual -> índice RetroPad do EmulatorJS (0 B · 1 Y · 2 SELECT · 3 START · 4-7 ↑↓←→ · 8 A · 9 X · 10 L · 11 R · 12 L2 · 13 R2)
//   names   nome do botão no comando original (para a legenda e para a ajuda)
//   bios    { file, required, note } quando o núcleo precisa (ou aproveita) de um ficheiro de BIOS do utilizador
//   analog  true = o analógico virtual envia eixo analógico (N64), não só as setas
//   keyboard true = mostra o teclado virtual por omissão (computadores)

const RETRO = { A: 8, B: 0, X: 9, Y: 1, L: 10, R: 11, L2: 12, R2: 13, START: 3, SELECT: 2 };

export const SYSTEMS = [
  { id: 'atari2600', label: 'Atari 2600', exts: ['a26'], core: 'stella2014', buttons: ['A', 'START', 'SELECT'],
    map: { ...RETRO, A: 0 }, names: { A: 'FIRE', START: 'RESET', SELECT: 'SELECT' } },
  { id: 'mame', label: 'MAME (Arcade)', exts: ['zip'], core: 'mame2003_plus', buttons: ['A', 'B', 'X', 'Y', 'START', 'SELECT'],
    map: RETRO, names: { A: 'B1', B: 'B2', X: 'B3', Y: 'B4', START: 'START', SELECT: 'COIN' },
    note: 'Usa romsets MAME 2003-Plus (0.78). O .zip tem de ter o nome original do jogo (ex.: pacman.zip).' },
  { id: 'neogeo', label: 'Neo Geo', exts: ['zip'], core: 'fbneo', buttons: ['A', 'B', 'X', 'Y', 'START', 'SELECT'],
    map: RETRO, names: { A: 'A', B: 'B', X: 'C', Y: 'D', START: 'START', SELECT: 'COIN' },
    bios: { file: 'neogeo.zip', required: true, note: 'Precisa da BIOS neogeo.zip (importa-a no botão BIOS deste sistema).' } },
  { id: 'n64', label: 'Nintendo 64', exts: ['z64', 'n64', 'v64'], core: 'mupen64plus_next', buttons: ['A', 'B', 'L', 'R', 'L2', 'START'],
    map: RETRO, names: { A: 'A', B: 'B', L: 'L', R: 'R', L2: 'Z', START: 'START' }, analog: true,
    note: 'Núcleo pesado: precisa de WebGL2 e de um telemóvel/PC recente.' },
  { id: 'nes', label: 'Nintendo NES', exts: ['nes', 'fds', 'unf', 'unif'], core: 'fceumm', buttons: ['A', 'B', 'START', 'SELECT'],
    map: RETRO, names: { A: 'A', B: 'B', START: 'START', SELECT: 'SELECT' } },
  { id: 'snes', label: 'SNES', exts: ['smc', 'sfc', 'fig', 'swc'], core: 'snes9x', buttons: ['A', 'B', 'X', 'Y', 'L', 'R', 'START', 'SELECT'],
    map: RETRO, names: { A: 'A', B: 'B', X: 'X', Y: 'Y', L: 'L', R: 'R', START: 'START', SELECT: 'SELECT' } },
  { id: 'sms', label: 'Sega Master System', exts: ['sms'], core: 'smsplus', buttons: ['A', 'B', 'START'],
    map: RETRO, names: { A: '2', B: '1', START: 'PAUSE' } },
  { id: 'md', label: 'Sega Mega Drive / Genesis', exts: ['md', 'gen', 'smd', 'bin'], core: 'genesis_plus_gx', buttons: ['A', 'B', 'Y', 'START'],
    map: RETRO, names: { A: 'C', B: 'B', Y: 'A', START: 'START' } },
  { id: 'pce', label: 'TurboGrafx-16 / PC Engine', exts: ['pce', 'sgx'], core: 'mednafen_pce', buttons: ['A', 'B', 'START', 'SELECT'],
    map: RETRO, names: { A: 'I', B: 'II', START: 'RUN', SELECT: 'SELECT' } },
  { id: 'gba', label: 'Game Boy Advance', exts: ['gba'], core: 'mgba', buttons: ['A', 'B', 'L', 'R', 'START', 'SELECT'],
    map: RETRO, names: { A: 'A', B: 'B', L: 'L', R: 'R', START: 'START', SELECT: 'SELECT' },
    bios: { file: 'gba_bios.bin', required: false, note: 'BIOS opcional (gba_bios.bin): sem ela usa a BIOS livre do núcleo.' } },
  { id: 'zx', label: 'ZX Spectrum', exts: ['tzx', 'tap', 'sna', 'z80'], core: 'fuse', buttons: ['A', 'START'],
    map: RETRO, names: { A: 'FIRE', START: 'ENTER' }, keyboard: true,
    note: 'Usa o teclado virtual (⌨) para escrever comandos como LOAD "".' },
  { id: 'gb', label: 'Game Boy / Color', exts: ['gb', 'gbc', 'sgb', 'dmg'], core: 'gambatte', buttons: ['A', 'B', 'START', 'SELECT'],
    map: RETRO, names: { A: 'A', B: 'B', START: 'START', SELECT: 'SELECT' } },
  { id: 'gg', label: 'Sega Game Gear', exts: ['gg'], core: 'genesis_plus_gx', buttons: ['A', 'B', 'START'],
    map: RETRO, names: { A: '2', B: '1', START: 'START' } },
  { id: 'a7800', label: 'Atari 7800', exts: ['a78'], core: 'prosystem', buttons: ['A', 'B', 'START', 'SELECT'],
    map: RETRO, names: { A: '1', B: '2', START: 'PAUSE', SELECT: 'SELECT' } },
  { id: 'lynx', label: 'Atari Lynx', exts: ['lnx'], core: 'handy', buttons: ['A', 'B', 'L', 'R', 'START'],
    map: RETRO, names: { A: 'A', B: 'B', L: 'OPT1', R: 'OPT2', START: 'PAUSE' } },
  { id: 'ngp', label: 'Neo Geo Pocket / Color', exts: ['ngp', 'ngc'], core: 'mednafen_ngp', buttons: ['A', 'B', 'START'],
    map: RETRO, names: { A: 'A', B: 'B', START: 'OPTION' } },
  { id: 'ws', label: 'WonderSwan / Color', exts: ['ws', 'wsc'], core: 'mednafen_wswan', buttons: ['A', 'B', 'START'],
    map: RETRO, names: { A: 'A', B: 'B', START: 'START' } },
  { id: 'vb', label: 'Virtual Boy', exts: ['vb', 'vboy'], core: 'beetle_vb', buttons: ['A', 'B', 'L', 'R', 'START', 'SELECT'],
    map: RETRO, names: { A: 'A', B: 'B', L: 'L', R: 'R', START: 'START', SELECT: 'SELECT' } },
  { id: 's32x', label: 'Sega 32X', exts: ['32x'], core: 'picodrive', buttons: ['A', 'B', 'Y', 'START'],
    map: RETRO, names: { A: 'C', B: 'B', Y: 'A', START: 'START' } },
  { id: 'psx', label: 'PlayStation', exts: ['pbp', 'chd'], core: 'pcsx_rearmed', buttons: ['A', 'B', 'X', 'Y', 'L', 'R', 'L2', 'R2', 'START', 'SELECT'],
    map: RETRO, names: { A: 'A', B: 'B', X: 'X', Y: 'Y', L: 'L1', R: 'R1', L2: 'L2', R2: 'R2', START: 'START', SELECT: 'SELECT' },
    bios: { file: 'scph5501.bin', required: false, note: 'BIOS opcional (scph5501.bin): sem ela usa a BIOS livre do núcleo; com ela há mais jogos compatíveis.' },
    note: 'Jogos em .pbp (EBOOT) ou .chd. Ficheiros grandes: precisa de espaço no aparelho.' },
  // PSP: o motor PPSSPP precisa de "threads" (SharedArrayBuffer), que só existem numa página isolada (emu/psp.html,
  // com cabeçalhos COOP/COEP juntos pelo service worker). Por isso abre numa página própria, com os controlos do motor.
  { id: 'psp', label: 'PSP', exts: ['cso', 'pbp'], core: 'ppsspp', isolated: true, analog: true, buttons: ['A', 'B', 'X', 'Y', 'L', 'R', 'START', 'SELECT'],
    sysButtons: ['exit', 'pause', 'sound', 'save', 'load', 'fs'], // a página da PSP não tem o menu ≡ da app: gravar, carregar e ecrã inteiro ficam à vista
    map: RETRO, names: { A: 'A', B: 'B', X: 'X', Y: 'Y', L: 'L', R: 'R', START: 'START', SELECT: 'SELECT' },
    note: 'Abre numa página própria do motor da PSP (PPSSPP), com os mesmos controlos. Formatos: .iso, .cso e EBOOT.PBP. Precisa de um telemóvel/PC recente; .iso grandes (1 GB+) podem não caber na memória — prefere .cso.' },
  // jogos feitos por ti: um ficheiro .html autónomo corre num iframe isolado e recebe os controlos como teclas
  { id: 'html5', label: 'Jogos próprios (HTML5)', exts: ['html', 'htm'], core: null, buttons: ['A', 'B', 'X', 'Y', 'START', 'SELECT'],
    map: RETRO, names: { A: 'A', B: 'B', X: 'X', Y: 'Y', START: 'START', SELECT: 'SELECT' },
    note: 'Ficheiro .html autónomo. Os controlos chegam como teclas (setas, Z, X, A, S, Enter, Shift) e como mensagens steeldeck-input.' },
];

export const SYSTEM = Object.fromEntries(SYSTEMS.map((s) => [s.id, s]));
export const extOf = (name) => (name.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
// sistemas possíveis para um ficheiro (vazio = não suportado; mais de um = pergunta ao utilizador)
export const systemsFor = (name) => SYSTEMS.filter((s) => s.exts.includes(extOf(name)));

// EmulatorJS (GPL-3.0) é carregado em tempo de execução a partir do CDN público do npm; não faz parte do código da app
export const EJS_VERSION = '4.2.3';
export const EJS_CDN = 'https://cdn.jsdelivr.net/npm/@emulatorjs';
