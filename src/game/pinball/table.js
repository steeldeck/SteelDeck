// Pinball do Bunker: geometria da mesa alinhada com a arte (mesa.webp, 1080 x 1934, gerada pelo dono da app,
// sem marcas de terceiros). As coordenadas lógicas são os píxeis da imagem: a física, as luzes e os flippers
// ficam exatamente por cima do desenho. A arte já traz as peças fixas; só as partes móveis/luzes são desenhadas.
import mesaUrl from './mesa.webp';

export const MESA_URL = mesaUrl;
export const W = 1080;
export const H = 1934;
export const BALL_R = 19;
export const RAIL = 4; // meia espessura das calhas (colisão)

// ---------- paredes (polilinhas) ----------
export const LANE_X = 925; // divisória da calha do lançador (a mola da arte está em x 955)
const OUTER = [[150, 1150], [150, 900], [175, 700], [215, 560], [275, 450], [360, 375], [450, 335], [545, 322], [640, 335], [730, 375], [815, 450], [875, 560], [915, 700], [950, 820], [975, 920], [985, 1000], [985, 1785]];
export const WALLS = [
  OUTER, // contorno exterior (inclui a calha do lançador à direita)
  [[LANE_X, 1785], [LANE_X, 1000]], // divisória da calha do lançador
  [[255, 705], [290, 580], [350, 480], [420, 415], [470, 392]], // calha interior esquerda (órbita)
  [[612, 392], [680, 440], [715, 520], [722, 620], [705, 700]], // calha interior direita
  [[300, 862], [298, 1100], [280, 1180], [262, 1232]], // parede do bolso dos reatores (rim esquerdo)
  [[150, 1150], [205, 1215], [205, 1335], [386, 1512]], // guia esquerda: o bolso despeja na pista interior
  [[LANE_X, 1150], [862, 1225], [862, 1335], [709, 1512]], // guia direita
  [[LANE_X, 1612], [985, 1612]], // fundo da calha (a bola pousa na mola)
];
// portão de sentido único no topo da calha: a bola sobe, mas ao descer pela direita é desviada para a mesa
export const GATE = { ax: LANE_X, ay: 1000, bx: 980, by: 960 };

// slingshots (triângulos acima dos flippers): a aresta interior dá o coice
export const SLINGS = [
  { a: [340, 1216], b: [338, 1382], c: [404, 1410], side: 'L' },
  { a: [752, 1216], b: [758, 1382], c: [688, 1410], side: 'R' },
];
export const BUMPERS = [
  { x: 478, y: 505, r: 42 },
  { x: 607, y: 490, r: 42 },
  { x: 543, y: 605, r: 42 },
];
export const REACTORS = [ // reatores laranja no bolso da esquerda
  { x: 167, y: 983, r: 30 },
  { x: 259, y: 1009, r: 30 },
  { x: 193, y: 1062, r: 30 },
];
export const TARGETS = [ // alvos da Firewall (barra verde à direita)
  { x: 737, y: 876, h: 26 },
  { x: 737, y: 905, h: 26 },
  { x: 737, y: 934, h: 26 },
];
export const CORE = { x: 548, y: 1185, r: 112 };
export const FLIPPERS = [
  { side: 'L', px: 392, py: 1535, len: 110, r1: 24, r2: 12, rest: 0.6, up: -0.42 },
  { side: 'R', px: 703, py: 1535, len: 110, r1: 24, r2: 12, rest: Math.PI - 0.6, up: Math.PI + 0.42 },
];
export const RAMP = { // rampa roxa (elevada): a bola entra pela ponta rosa e segue o caminho até ao bolso
  in: { x: 392, y: 1000, r: 34 },
  path: [[392, 1000], [372, 930], [345, 860], [310, 795], [268, 748], [222, 740], [190, 775], [180, 830], [186, 890]],
};
export const SENSORS = [
  { id: 'lane0', x: 503, y: 408, r: 18 },
  { id: 'lane1', x: 541, y: 404, r: 18 },
  { id: 'lane2', x: 579, y: 408, r: 18 },
  { id: 'orbit', x: 220, y: 660, r: 34 },
  { id: 'orbitR', x: 815, y: 640, r: 34 },
  { id: 'core', x: CORE.x, y: CORE.y, r: 34 },
  { id: 'inL', x: 262, y: 1300, r: 22 },
  { id: 'inR', x: 812, y: 1300, r: 22 },
];
export const PLUNGER = { x: 955, rest: 1612 - RAIL - BALL_R };

// ---------- luzes que já estão desenhadas na arte (o jogo acende-as/apaga-as por cima) ----------
// anel externo do núcleo: 18 bolinhas (1 por cada 1000 pontos); anel interno: 9 luzes (1 por cada anel externo cheio)
export const OUTER_RING = [[548, 1097], [578, 1102], [605, 1118], [624, 1141], [635, 1170], [635, 1200], [624, 1229], [605, 1252], [578, 1268], [548, 1273], [518, 1268], [491, 1252], [472, 1229], [461, 1200], [461, 1170], [472, 1141], [491, 1118], [518, 1102]]; // desenhadas pelo jogo no aro do núcleo
export const INNER_RING = [[541, 1120], [583, 1129], [612, 1161], [612, 1207], [584, 1241], [540, 1250], [500, 1227], [487, 1185], [503, 1142]];
export const MULT_LAMPS = [[342, 1066], [344, 1030], [342, 997], [226, 932]]; // coluna laranja: 2X 3X 4X 5X
export const INSERTS = [ // [x, y, cor, grupo]
  [194, 801, 'o', 'orbit'], [258, 741, 'g', 'orbit'], [174, 878, 'g', 'orbit'], [281, 909, 'g', 'orbit'],
  [668, 742, 'o', 'top'], [735, 748, 'o', 'top'],
  [705, 905, 'o', 'firewall'], [705, 943, 'o', 'firewall'], [716, 981, 'o', 'firewall'], [800, 956, 'g', 'fw'],
  [193, 1220, 'o', 'inL'], [310, 1221, 'o', 'inL'], [249, 1317, 'o', 'inL'],
  [778, 1220, 'o', 'inR'], [833, 1221, 'o', 'inR'],
];
export const ARROWS = [[450, 925], [462, 962], [475, 997]]; // triângulos amarelos (rampa)
export const CAPSULES = [[311, 380], [386, 336], [696, 330], [768, 393]];
export const FIREWALL_PANEL = { x: 790, y: 745, w: 115, h: 160 };
