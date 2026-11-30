// Arte gerada para as ROMs (sem imagens de terceiros): cor e nome curto de cada sistema, tipo de moldura e um "género"
// adivinhado pelo nome do ficheiro (só para escolher o estilo da demonstração; nunca depende de jogos concretos).

// cor (matiz HSL) e nome curto de cada sistema, usados nas capas e na pré-visualização
export const SYS_HUE = { atari2600: 25, mame: 0, neogeo: 45, n64: 140, nes: 350, snes: 270, sms: 210, md: 220, pce: 30, gba: 260, zx: 190, html5: 100,
  gb: 95, gg: 200, a7800: 15, lynx: 55, ngp: 320, ws: 175, vb: 355, s32x: 235, psx: 205, psp: 225 };
export const SHORT = { atari2600: '2600', mame: 'MAME', neogeo: 'NEO·GEO', n64: 'N64', nes: 'NES', snes: 'SNES', sms: 'SMS', md: 'MEGA DRIVE', pce: 'PC ENGINE',
  gba: 'GBA', zx: 'ZX', html5: 'HTML5', gb: 'GAME BOY', gg: 'GAME GEAR', a7800: '7800', lynx: 'LYNX', ngp: 'NGPC', ws: 'WONDERSWAN', vb: 'VIRTUAL BOY', s32x: '32X', psx: 'PLAYSTATION', psp: 'PSP' };

// moldura da pré-visualização: portátil, arcada, disco (TV) ou TV
export const familyOf = (sys) => (['gb', 'gba', 'gg', 'ngp', 'ws', 'lynx', 'vb', 'psp'].includes(sys) ? 'handheld'
  : ['mame', 'neogeo'].includes(sys) ? 'arcade' : sys === 'psx' ? 'disc' : 'tv');

/** hash estável de um texto (FNV-1a), para a mesma ROM gerar sempre a mesma demonstração */
export function hashStr(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// palavras comuns nos nomes -> estilo de demonstração. Sem correspondência: escolhe pelo hash da ROM.
const GENRES = [
  ['puzzle', /tetris|puzzle|columns|puyo|dr\.? ?mario|\bblocks?\b|klax|bust.?a.?move|lines\b|match/i],
  ['racing', /rac(e|er|ing)|kart|rally|\broad\b|moto|\bf-?1\b|turbo|speed|out ?run|driv|grand prix|\bgp\b|\bcar\b/i],
  ['sports', /soccer|football|fifa|\bpes\b|tennis|golf|basket|\bnba\b|\bnfl\b|hockey|baseball|volley|olymp|goal|sport|bowling/i],
  ['fighter', /fight|tekken|mortal|kombat|king of fighters|\bkof\b|samurai|wrestl|boxing|punch|brawl|warrior|martial|karate|kung ?fu|ninja/i],
  ['shooter', /space|star|galax|shoot|invader|strike|wing|\bgun|slug|contra|r-?type|gradius|19[48]\d|raiden|blast|\bsky|\bair|\bjet|ship|alien|zone|force|squadron/i],
  ['rpg', /pok[eé]mon|zelda|quest|fantasy|\brpg\b|mana|chrono|tales|saga|legend|dungeon|adventure|kingdom|souls?\b|dragon|raider|explor|treasure|tomb|island|castle/i],
];
export const GENRE_IDS = ['platform', 'shooter', 'racing', 'sports', 'fighter', 'puzzle', 'rpg'];
export const GENRE_LABEL = { platform: 'plataformas', shooter: 'tiros', racing: 'corridas', sports: 'desporto', fighter: 'luta', puzzle: 'puzzle', rpg: 'aventura' };
export function genreOf(name, seed) {
  for (const [g, re] of GENRES) if (re.test(name || '')) return g;
  return ['platform', 'platform', 'shooter', 'rpg', 'racing', 'fighter', 'puzzle'][seed % 7];
}
