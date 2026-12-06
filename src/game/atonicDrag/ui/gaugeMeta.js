// AtonicDrag — medidas dos mostradores (gerado a partir das imagens enviadas; px de cada imagem recortada).
// big = conta-rotações (centro, raio, ângulo do 0 e do máximo), turbo, ponteiros (pivô no recorte + ângulo em que estavam
// na imagem), barra N2O (ângulos e cor de origem), caixas da mudança e da velocidade (cor e unidade da imagem).
// faceMode 'tint': a cor do mostrador pinta o desenho (cabeça e patas do CAT, riscas do DRAGON e do WOLF) em vez do fundo.
import stock_face from '../assets/g_stock_face.webp';
import stock_band from '../assets/g_stock_band.webp';
import stock_mask from '../assets/g_stock_facemask.webp';
import stock_needle from '../assets/g_stock_needle.webp';
import stock_tneedle from '../assets/g_stock_tneedle.webp';
import flames_face from '../assets/g_flames_face.webp';
import flames_band from '../assets/g_flames_band.webp';
import flames_mask from '../assets/g_flames_facemask.webp';
import flames_needle from '../assets/g_flames_needle.webp';
import flames_tneedle from '../assets/g_flames_tneedle.webp';
import dragon_face from '../assets/g_dragon_face.webp';
import dragon_band from '../assets/g_dragon_band.webp';
import dragon_mask from '../assets/g_dragon_facemask.webp';
import dragon_needle from '../assets/g_dragon_needle.webp';
import dragon_tneedle from '../assets/g_dragon_tneedle.webp';
import cat_face from '../assets/g_cat_face.webp';
import cat_band from '../assets/g_cat_band.webp';
import cat_mask from '../assets/g_cat_facemask.webp';
import cat_needle from '../assets/g_cat_needle.webp';
import cat_tneedle from '../assets/g_cat_tneedle.webp';
import chrome_face from '../assets/g_chrome_face.webp';
import chrome_band from '../assets/g_chrome_band.webp';
import chrome_mask from '../assets/g_chrome_facemask.webp';
import chrome_needle from '../assets/g_chrome_needle.webp';
import chrome_tneedle from '../assets/g_chrome_tneedle.webp';
import circuit_face from '../assets/g_circuit_face.webp';
import circuit_band from '../assets/g_circuit_band.webp';
import circuit_mask from '../assets/g_circuit_facemask.webp';
import circuit_needle from '../assets/g_circuit_needle.webp';
import circuit_tneedle from '../assets/g_circuit_tneedle.webp';
import studs_face from '../assets/g_studs_face.webp';
import studs_band from '../assets/g_studs_band.webp';
import studs_mask from '../assets/g_studs_facemask.webp';
import studs_needle from '../assets/g_studs_needle.webp';
import studs_tneedle from '../assets/g_studs_tneedle.webp';
import violet_face from '../assets/g_violet_face.webp';
import violet_band from '../assets/g_violet_band.webp';
import violet_mask from '../assets/g_violet_facemask.webp';
import violet_needle from '../assets/g_violet_needle.webp';
import violet_tneedle from '../assets/g_violet_tneedle.webp';
import wolf_face from '../assets/g_wolf_face.webp';
import wolf_band from '../assets/g_wolf_band.webp';
import wolf_mask from '../assets/g_wolf_facemask.webp';
import wolf_needle from '../assets/g_wolf_needle.webp';
import wolf_tneedle from '../assets/g_wolf_tneedle.webp';

export const GAUGE_META = {
  STOCK: {"w": 834, "h": 640, "big": {"c": [533.2, 355.6], "r": 280.0, "a0": 89.5, "a1": 315.5, "max": 10}, "turbo": {"c": [142.8, 496.4], "a0": 95, "a1": 315, "min": -30, "max": 30}, "needle": {"pivot": [103.6, 52.8], "rest": 112.0}, "tneedle": {"pivot": [113.2, 74.4], "rest": 212.4}, "band": {"c": [533.2, 355.6], "a0": 179.9, "a1": 329.9, "color": "#2b7ba8"}, "gear": {"box": [712.0, 287.6, 756.8, 342.8], "color": "#b8b7bd"}, "speed": {"box": [603.6, 381.6, 760.0, 456.4], "color": "#b3b3b9", "digits": 3, "unit": "MPH", "pad": true}, face: stock_face, mask: stock_mask, bandImg: stock_band, needleImg: stock_needle, tneedleImg: stock_tneedle},
  FLAMES: {"w": 477, "h": 361, "big": {"c": [308.0, 200.0], "r": 155.0, "a0": 93, "a1": 313, "max": 8}, "turbo": {"c": [81.0, 275.0], "a0": 115, "a1": 320, "min": -30, "max": 30}, "needle": {"pivot": [66.0, -53.0], "rest": 114.5}, "tneedle": {"pivot": [60.0, 15.0], "rest": 190}, "band": {"c": [308.0, 200.0], "a0": 179.9, "a1": 329.9, "color": "#2b7ba8"}, "gear": {"box": [403.0, 164.0, 419.0, 195.0], "color": "#f17f54"}, "speed": {"box": [398.0, 216.0, 428.0, 257.0], "color": "#c9c7c8", "digits": 3, "unit": "KM/H", "pad": false}, face: flames_face, mask: flames_mask, bandImg: flames_band, needleImg: flames_needle, tneedleImg: flames_tneedle},
  DRAGON: {"w": 505, "h": 388, "big": {"c": [323.0, 215.0], "r": 167.0, "a0": 89, "a1": 316, "max": 8}, "turbo": {"c": [84.0, 300.0], "a0": 115, "a1": 320, "min": -30, "max": 30}, "needle": {"pivot": [57.0, -85.0], "rest": 108}, "tneedle": {"pivot": [69.0, 27.0], "rest": 198}, "band": {"c": [323.0, 215.0], "a0": 179.9, "a1": 329.9, "color": "#2b7ba8"}, "gear": {"box": [429.0, 177.0, 456.0, 211.0], "color": "#c6c6c6"}, "speed": {"box": [430.0, 234.0, 462.0, 278.0], "color": "#bebebf", "digits": 3, "unit": "KM/H", "pad": false}, face: dragon_face, mask: dragon_mask, bandImg: dragon_band, needleImg: dragon_needle, tneedleImg: dragon_tneedle, faceMode: 'tint'},
  CAT: {"w": 488, "h": 372, "big": {"c": [313.0, 206.0], "r": 160.0, "a0": 90, "a1": 316, "max": 8}, "turbo": {"c": [82.0, 287.0], "a0": 115, "a1": 320, "min": -30, "max": 30}, "needle": {"pivot": [6, 20.5], "rest": 0.0}, "tneedle": {"pivot": [6, 14], "rest": 0.0}, "band": {"c": [313.0, 206.0], "a0": 179.9, "a1": 329.9, "color": "#2b7ba8"}, "gear": {"box": [411.0, 167.0, 440.0, 201.0], "color": "#b6b6b6"}, "speed": {"box": [413.0, 225.0, 445.0, 265.0], "color": "#a9a9a9", "digits": 3, "unit": "KM/H", "pad": false}, face: cat_face, mask: cat_mask, bandImg: cat_band, needleImg: cat_needle, tneedleImg: cat_tneedle, faceMode: 'tint', needleMode: 'tip'},
  CHROME: {"w": 488, "h": 376, "big": {"c": [311.0, 208.0], "r": 162.0, "a0": 88, "a1": 316, "max": 8}, "turbo": {"c": [82.0, 288.0], "a0": 115, "a1": 320, "min": -30, "max": 30}, "needle": {"pivot": [61.0, -22.0], "rest": 110}, "tneedle": {"pivot": [73.0, 24.0], "rest": 194}, "band": {"c": [311.0, 208.0], "a0": 179.9, "a1": 329.9, "color": "#2b7ba8"}, "gear": {"box": [412.0, 167.0, 441.0, 202.0], "color": "#bdbdbd"}, "speed": {"box": [414.0, 229.0, 445.0, 266.0], "color": "#b3b3b3", "digits": 3, "unit": "KM/H", "pad": false}, face: chrome_face, mask: chrome_mask, bandImg: chrome_band, needleImg: chrome_needle, tneedleImg: chrome_tneedle},
  CIRCUIT: {"w": 501, "h": 383, "big": {"c": [322.0, 211.0], "r": 164.0, "a0": 90, "a1": 316, "max": 8}, "turbo": {"c": [85.0, 296.0], "a0": 115, "a1": 320, "min": -30, "max": 30}, "needle": {"pivot": [58.0, -1.0], "rest": 108.8}, "tneedle": {"pivot": [75.0, 24.0], "rest": 193.7}, "band": {"c": [322.0, 211.0], "a0": 179.9, "a1": 329.9, "color": "#2b7ba8"}, "gear": {"box": [424.0, 173.0, 454.0, 206.0], "color": "#c4c4c4"}, "speed": {"box": [426.0, 236.0, 459.0, 273.0], "color": "#bfbfbf", "digits": 3, "unit": "KM/H", "pad": false}, face: circuit_face, mask: circuit_mask, bandImg: circuit_band, needleImg: circuit_needle, tneedleImg: circuit_tneedle},
  STUDS: {"w": 504, "h": 394, "big": {"c": [324.0, 217.0], "r": 169.0, "a0": 89, "a1": 315, "max": 8}, "turbo": {"c": [89.0, 310.0], "a0": 115, "a1": 320, "min": -30, "max": 30}, "needle": {"pivot": [57.0, -22.0], "rest": 109.6}, "tneedle": {"pivot": [71.0, 26.0], "rest": 197}, "band": {"c": [324.0, 217.0], "a0": 179.9, "a1": 329.9, "color": "#2b7ba8"}, "gear": {"box": [428.0, 172.0, 454.0, 205.0], "color": "#d3d3d3"}, "speed": {"box": [428.0, 240.0, 459.0, 283.0], "color": "#c9c9c9", "digits": 3, "unit": "KM/H", "pad": false}, face: studs_face, mask: studs_mask, bandImg: studs_band, needleImg: studs_needle, tneedleImg: studs_tneedle},
  VIOLET: {"w": 501, "h": 390, "big": {"c": [323.0, 216.0], "r": 168.0, "a0": 90, "a1": 316, "max": 8}, "turbo": {"c": [86.0, 303.0], "a0": 115, "a1": 320, "min": -30, "max": 30}, "needle": {"pivot": [66.0, -6.0], "rest": 111}, "tneedle": {"pivot": [76.0, 23.0], "rest": 192.7}, "band": {"c": [323.0, 216.0], "a0": 179.9, "a1": 329.9, "color": "#2b7ba8"}, "gear": {"box": [425.0, 180.0, 455.0, 214.0], "color": "#c2c1c8"}, "speed": {"box": [427.0, 236.0, 460.0, 281.0], "color": "#bdbcc3", "digits": 3, "unit": "KM/H", "pad": false}, face: violet_face, mask: violet_mask, bandImg: violet_band, needleImg: violet_needle, tneedleImg: violet_tneedle},
  WOLF: {"w": 581, "h": 459, "big": {"c": [353.8, 257.5], "r": 168.2, "a0": 91, "a1": 326.5, "max": 8}, "turbo": {"c": [104.1, 348.4], "a0": 110, "a1": 314, "min": -30, "max": 30}, "needle": {"pivot": [33.3, 14.6], "rest": 0}, "tneedle": {"pivot": [23.4, 12.6], "rest": 0}, "band": {"c": [353.8, 257.5], "a0": 179.9, "a1": 329.9, "color": "#2b7ba8"}, "gear": {"box": [459.4, 215.6, 507.8, 260.0], "color": "#ececec"}, "speed": {"box": [450.0, 282.8, 497.5, 327.5], "color": "#ececec", "digits": 3, "unit": "KM/H", "pad": false}, face: wolf_face, mask: wolf_mask, bandImg: wolf_band, needleImg: wolf_needle, tneedleImg: wolf_tneedle, faceMode: 'tint'},
};
