// FlipperScrap: geometria da mesa alinhada com a arte (mesa.webp, 1080 x 1934, gerada pelo dono da app,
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
// Campo físico: só a zona onde a bola rola livremente. Calhas, rampas e túneis (os caminhos desenhados pelo dono da
// app por cima da arte) são PATHS: a bola entra por uma boca e segue o caminho animada, por cima ou por baixo das peças.
export const WALLS = [
  [[LANE_X, 1785], [LANE_X, 1450]], // calha do lançador (a mola entrega a bola ao caminho azul)
  [[985, 1785], [985, 1450]],
  [[LANE_X, 1612], [985, 1612]], // fundo da calha (a bola pousa na mola)
  [[255, 705], [290, 580], [350, 480], [420, 415], [470, 392]], // calha interior esquerda
  [[470, 392], [492, 380], [545, 376], [595, 380], [612, 392]], // topo por cima das 3 pistas
  [[612, 392], [680, 440], [715, 520], [722, 620], [705, 700]], // calha interior direita
  [[410, 1015], [407, 952], [425, 915], [477, 897], [473, 858], [440, 812], [407, 752], [360, 693], [307, 667], [255, 705]], // rampa rosa (corpo)
  [[372, 1012], [410, 1015]], // boca da garrafa fechada (só saída do caminho azul)
  [[386, 1540], [445, 1652], [497, 1785]], [[709, 1540], [652, 1652], [600, 1785]], // abas do apron até ao dreno
  [[284, 600], [335, 682]], // rampa de escoamento: sem canto entre a calha esquerda e o arco rosa
  [[372, 1012], [342, 975], [305, 880], [300, 862], [298, 1100], [280, 1180], [278, 1350], [300, 1435], [386, 1512]], // gargalo rosa, bolso e pista interior esquerda (lilás)
  [[705, 700], [745, 762], [745, 975], [700, 1030], [745, 1050], [735, 1095], [778, 1110], [862, 1180], [862, 1405]], // painel do mascote, boca do túnel branco e parede do outlane direito
  [[808, 1192], [808, 1390], [795, 1435], [709, 1512]], // divisória: pista interior direita (lilás) | outlane direito (rosa)
  [[640, 606], [712, 556], [720, 625], [688, 690], [660, 735], [662, 815], [590, 815], [578, 760], [585, 728], [630, 692], [633, 640], [640, 606]], // caixas verdes (afastadas do bumper de baixo: a bola desce entre eles)
];
// peças redondas da arte (minas/esferas): pequenos postes passivos
export const STUDS = [{ x: 386, y: 536, r: 14 }]; // as minas vermelhas do meio são decoração plana

// caminhos (rampas/túneis) — pts: percurso; jumps: frascos por cima dos quais a bola salta; hide: troços em túnel (do risco ao risco seguinte)
export const PATHS = {
  blue: { // mola → sobe à direita → salta os frascos → desce à esquerda pelos arames → sai pela ponta da garrafa rosa
    pts: [[955, 1480], [950, 1300], [930, 1150], [905, 1000], [886, 800], [888, 600], [885, 500], [860, 430], [810, 380], [740, 355], [650, 345], [560, 345], [470, 350], [380, 365], [300, 405], [245, 455], [212, 520], [222, 600], [235, 680], [270, 750], [315, 810], [345, 880], [366, 940], [390, 1000], [398, 1042]],
    jumps: [[773, 385], [695, 335], [386, 325], [318, 375]], hide: [[[232, 665], [285, 770]]], exit: [40, 380], // túnel por baixo da rampa rosa
  },
  yellow: { // rampa rosa: entra no pé direito, passa por cima do arco e desce pelo bolso dos reatores até ao buraco
    // no bolso a bola bate nos 3 reatores, um de cada vez (pontos de contacto à volta de cada centro): ressalta da esquerda para a direita e volta
    pts: [[452, 905], [432, 830], [395, 760], [340, 720], [275, 715], [222, 755], [190, 830], [178, 900], [175, 950], [229, 995], [216, 1042], [205, 1100], [222, 1180], [244, 1200], [236, 1232]],
    hide: [[[244, 1200], [236, 1232]]], // cai no buraco (some no risco de cima)
  },
  purple: { // sai do buraco no risco de baixo e segue pela calha até ao flipper esquerdo
    pts: [[236, 1235], [240, 1285], [243, 1326], [264, 1364], [311, 1411], [360, 1440]], hide: [[[236, 1235], [240, 1283]]], exit: [190, 150],
  },
  pink: { // órbita da esquerda: sobe junto à calha, túnel para a pista exterior, desce e sai pelo outlane
    pts: [[380, 682], [345, 610], [305, 548], [275, 518], [232, 515], [203, 545], [200, 650], [200, 820], [198, 1000], [195, 1170], [185, 1300], [180, 1420], [300, 1520], [420, 1610], [480, 1690]],
    hide: [[[276, 518], [199, 1168]]], exit: [0, 520], // túnel da calha até perto do buraco
  },
  red: { // rampa do relâmpago: sobe pela direita (túnel) e larga a bola no topo
    pts: [[622, 948], [655, 887], [700, 800], [745, 720], [781, 655], [781, 566], [745, 470], [700, 420], [650, 385], [608, 395], [575, 410]],
    hide: [[[781, 655], [612, 393]]], exit: [-180, 120], // túnel pela direita até ao topo
  },
  pinkR: { // outlane direito: desce entre a divisória e a parede e segue pelo apron até ao dreno
    pts: [[835, 1235], [836, 1320], [838, 1402], [760, 1500], [680, 1590], [615, 1690]], exit: [0, 520], // à vista do princípio ao fim
  },
  white1: { // boca junto à caixa EK → túnel → painel do mascote
    pts: [[718, 1062], [775, 990], [815, 900], [845, 820], [866, 795]], hide: [[[773, 983], [866, 795]]],
  },
  white2: { // painel do mascote (alerta) → calha de arame (túnel) → disparo para o campo
    pts: [[870, 830], [900, 920], [910, 1000], [890, 1060], [835, 1105], [790, 1130], [752, 1138]], hide: [[[870, 830], [908, 1003]]], exit: [-1100, 120], // disparada para o campo no sentido da seta
  },
};
// bocas de entrada (a bola tem de chegar com velocidade no sentido certo)
export const ENTRIES = [
  { path: 'yellow', x: 452, y: 925, r: 28, vy: -350 },
  { path: 'pink', x: 380, y: 682, r: 30, vy: -350, vxMax: 80 },
  { path: 'red', x: 622, y: 948, r: 30, vy: -350 },
  { path: 'pinkR', x: 835, y: 1240, r: 24, vy: 99999 }, // qualquer bola que caia no outlane direito
  { path: 'white1', x: 718, y: 1062, r: 24, vy: 99999 }, // saucer: qualquer bola que entre na boca
];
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
// Launch Bumpers (nº 15): 3 batentes independentes no bolso da esquerda. hit: raio da zona de colisão (o centro aceso da peça)
export const REACTORS = [ // reatores laranja no bolso da esquerda
  { x: 167, y: 983, r: 30, hit: 16 },
  { x: 259, y: 1009, r: 30, hit: 16 },
  { x: 193, y: 1062, r: 30, hit: 16 },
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
export const SENSORS = [
  { id: 'lane0', x: 503, y: 408, r: 18 },
  { id: 'lane1', x: 541, y: 404, r: 18 },
  { id: 'lane2', x: 579, y: 408, r: 18 },
  { id: 'core', x: CORE.x, y: CORE.y, r: 34 },
  { id: 'inL', x: 312, y: 1300, r: 22 },
  { id: 'inR', x: 784, y: 1300, r: 22 },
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

// ---------- iluminação noturna: só estes elementos emitem luz (marcados pelo dono da app) ----------
// [x, y, raio, cor] — a arte só fica visível onde estas luzes chegam
const G = '#5dff8a'; const O = '#ffa63a'; const Wt = '#f4f8ff'; const Rd = '#ff3b3b'; const Cy = '#7ff6ff'; const Mg = '#ff4fd8'; const Y = '#ffe066';
export const NIGHT_LIGHTS = [
  ...CAPSULES.map(([x, y]) => [x, y + 40, 210, G]), // frascos verdes: luz principal da metade de cima
  [503, 408, 60, Wt], [541, 404, 50, Wt], [579, 408, 60, Wt], // entradas do topo (LED branco)
  ...BUMPERS.map((b) => [b.x, b.y, 95, '#eafff0']),
  [642, 657, 50, Rd], [613, 751, 60, Cy], [734, 744, 45, Rd],
  [705, 797, 50, Mg], [674, 845, 50, Mg], [649, 888, 50, Mg], // triângulos do relâmpago
  [258, 737, 55, O], [275, 791, 55, O], [301, 833, 55, O], [333, 881, 55, O], [359, 925, 55, O], // secções da rampa rosa
  [194, 801, 55, O], [174, 878, 55, G], [228, 891, 50, O], [225, 926, 50, O], [281, 909, 55, G], // luzes do bolso
  ...REACTORS.map((r) => [r.x, r.y, 75, O]),
  ...MULT_LAMPS.slice(0, 3).map(([x, y]) => [x, y, 55, O]), // ovais de bónus
  ...ARROWS.map(([x, y]) => [x, y, 45, O]),
  [850, 816, 130, G], // painel do mascote (retroiluminado)
  [737, 905, 80, G], [705, 905, 40, O], [705, 943, 40, O], [716, 981, 40, O], [800, 956, 45, G], [832, 972, 40, Rd], [768, 1000, 60, G], [748, 1043, 60, G],
  [548, 1185, 190, G], [548, 1185, 110, Y], // matriz do núcleo
  [362, 1330, 110, G], [733, 1330, 110, G], // figuras dos slings
  [193, 1220, 45, O], [310, 1221, 45, O], [249, 1317, 45, O], [778, 1220, 45, O], [833, 1221, 45, O], // luzes das pistas interiores
  [955, 1600, 60, G], // ponta da mola
];
// ecrãs das caixas (a piscar em verde luminescente, de dia e de noite): o vidro de cada um, sem a moldura
export const MASCOT_SCREEN = { x: 800, y: 758, w: 110, h: 134 }; // vidro do painel do mascote (a luz fica lá dentro)
export const SCREENS = [
  [[623, 642], [680, 662], [672, 694], [615, 676]], // caixa verde de cima
  [[596, 743], [640, 745], [639, 770], [595, 768]], // caixa verde de baixo
  [[726, 1045], [741, 1028], [768, 1042], [754, 1062]], // caixa EK
];
