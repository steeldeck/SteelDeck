// AtomicDrag — geometria de cada carro (gerado a partir das fotos enviadas; px da imagem de cada carro).
// wheels: [cx, cy, raio do pneu, raio do aro (opcional)] — cx, cy = centro do aro medido na foto · hubs: centro do cubo (eixo) de cada roda, à volta do qual as jantes rodam (na foto fica uns px abaixo do aro, pela perspetiva) · rimR: raio da jante · ground: linha do chão
// warp: marcos para levar os vinis do carro base para este carro — xs: traseira, roda de trás, roda da frente, frente · ys: tejadilho, embaladeira
// band: faixa do néon (centro, meia largura, base, topo) · alb: cor da tinta de origem (luz linear) · mode: chroma | white | black
// noGaps: néon não passa pela jante · dif: luz difusa (×100) tirada de uma foto colorida do mesmo carro, para pintar a tinta preta
/* eslint-disable */
import zFull from '../assets/car_z.webp';
import zPaint from '../assets/car_z_paint.webp';
import zRim from '../assets/car_z_rim.webp';
import zGap from '../assets/car_z_gap.webp';
import voltFull from '../assets/car_volt.webp';
import voltPaint from '../assets/car_volt_paint.webp';
import voltRim from '../assets/car_volt_rim.webp';
import voltGap from '../assets/car_volt_gap.webp';
import rotorFull from '../assets/car_rotor.webp';
import rotorPaint from '../assets/car_rotor_paint.webp';
import rotorRim from '../assets/car_rotor_rim.webp';
import rotorGap from '../assets/car_rotor_gap.webp';
import stormFull from '../assets/car_storm.webp';
import stormPaint from '../assets/car_storm_paint.webp';
import stormRim from '../assets/car_storm_rim.webp';
import stormGap from '../assets/car_storm_gap.webp';
import stallionFull from '../assets/car_stallion.webp';
import stallionPaint from '../assets/car_stallion_paint.webp';
import stallionRim from '../assets/car_stallion_rim.webp';
import stallionGap from '../assets/car_stallion_gap.webp';
import stallionDif from '../assets/car_stallion_dif.webp';
import blowerFull from '../assets/car_blower.webp';
import blowerPaint from '../assets/car_blower_paint.webp';
import blowerRim from '../assets/car_blower_rim.webp';
import blowerGap from '../assets/car_blower_gap.webp';
import blowerDif from '../assets/car_blower_dif.webp';
import verdeFull from '../assets/car_verde.webp';
import verdePaint from '../assets/car_verde_paint.webp';
import verdeRim from '../assets/car_verde_rim.webp';
import verdeGap from '../assets/car_verde_gap.webp';
import rossoFull from '../assets/car_rosso.webp';
import rossoPaint from '../assets/car_rosso_paint.webp';
import rossoRim from '../assets/car_rosso_rim.webp';
import rossoGap from '../assets/car_rosso_gap.webp';
import escadaFull from '../assets/car_escada.webp';
import escadaPaint from '../assets/car_escada_paint.webp';
import escadaRim from '../assets/car_escada_rim.webp';
import escadaGap from '../assets/car_escada_gap.webp';

export const CAR_MODELS = {
  z: { w: 1400, h: 553, ground: 549, wheels: [[288.5, 433.5, 115.5, 86.5], [1117, 432.1, 115.5, 86.5]], hubs: [[288.5, 433.5], [1117, 432.1]], rimR: 88, alb: [0.38891, 0.40983, 0.42051], mode: 'white',
    warp: { xs: [4, 288.5, 1117, 1396], ys: [4, 474.0] }, band: { cx: 690, a: 640, bottom: 509, top: 438 }, noGaps: false,
    full: zFull, paint: zPaint, rim: zRim, gap: zGap },
  volt: { w: 1456, h: 420, ground: 415.1, wheels: [[313.7, 312.7, 100.4], [1129.8, 310.7, 100.4]], hubs: [[315.7, 315.2], [1127.3, 313.7]], rimR: 71.3, alb: [0.66612, 0.44232, 0.03288], mode: 'chroma',
    warp: { xs: [4, 313.7, 1129.8, 1451], ys: [6, 393.0] }, band: { cx: 719.0, a: 661.7, bottom: 402.9, top: 356.1 }, noGaps: false,
    full: voltFull, paint: voltPaint, rim: voltRim, gap: voltGap },
  rotor: { w: 1475, h: 434, ground: 429.7, wheels: [[301.8, 325.4, 107.9, 90.3], [1163.5, 321.7, 107.9, 91.6]], hubs: [[304.8, 324.4], [1159.5, 320.2]], rimR: 94.4, alb: [0.63204, 0.23883, 0.04145], mode: 'chroma',
    warp: { xs: [4, 302.6, 1162.8, 1470], ys: [5, 397.0] }, band: { cx: 728.5, a: 670.4, bottom: 412.5, top: 361.2 }, noGaps: false,
    full: rotorFull, paint: rotorPaint, rim: rotorRim, gap: rotorGap },
  storm: { w: 1488, h: 447, ground: 442.7, wheels: [[293.5, 337.7, 112.1, 87.8], [1201.5, 320.6, 112.1, 98.9]], hubs: [[297, 335.7], [1207, 331.6]], rimR: 96.5, alb: [0.59244, 0.54799, 0.60548], mode: 'white',
    warp: { xs: [4, 297.4, 1206.0, 1484], ys: [5, 400.0] }, band: { cx: 735.0, a: 676.4, bottom: 419.7, top: 363.3 }, noGaps: false,
    full: stormFull, paint: stormPaint, rim: stormRim, gap: stormGap },
  stallion: { w: 1546, h: 473, ground: 468.0, wheels: [[331.9, 345.4, 117.2], [1261.3, 348.1, 117.2]], hubs: [[329.4, 349.9], [1265.3, 351.1]], rimR: 92.1, alb: [0.00552, 0.00552, 0.00552], mode: 'black',
    warp: { xs: [5, 331.9, 1261.3, 1541], ys: [6, 402.0] }, band: { cx: 764.0, a: 702.9, bottom: 432.5, top: 365.0 }, noGaps: true,
    full: stallionFull, paint: stallionPaint, rim: stallionRim, gap: stallionGap, dif: stallionDif },
  blower: { w: 1707, h: 468, ground: 463.8, wheels: [[405.1, 345.4, 113.9, 95.0], [1366.5, 345.6, 113.9, 91.6]], hubs: [[405.6, 357.4], [1366.5, 356.1]], rimR: 92.4, alb: [0.03423, 0.03155, 0.04455], mode: 'black',
    warp: { xs: [5, 403.3, 1366.0, 1702], ys: [4, 387.0] }, band: { cx: 844.5, a: 776.4, bottom: 423.1, top: 351.1 }, noGaps: false,
    full: blowerFull, paint: blowerPaint, rim: blowerRim, gap: blowerGap, dif: blowerDif },
  verde: { w: 1391, h: 354, ground: 350.1, wheels: [[218.9, 252.5, 99.5, 77.1], [1070.9, 252.8, 99.5, 77.4]], hubs: [[217.4, 250.5], [1066.9, 251.3]], rimR: 78.3, alb: [0.04943, 0.26736, 0.01607], mode: 'chroma',
    warp: { xs: [18, 215.7, 1066.6, 1385], ys: [6, 309.0] }, band: { cx: 686.5, a: 632.0, bottom: 328.5, top: 273.3 }, noGaps: false,
    full: verdeFull, paint: verdePaint, rim: verdeRim, gap: verdeGap },
  rosso: { w: 1478, h: 411, ground: 406.1, wheels: [[220.8, 279.8, 120.8, 101.6], [1141.7, 283.7, 120.8, 100.6]], hubs: [[226.3, 291.8], [1140.7, 293.7]], rimR: 102.3, alb: [0.20471, 0.00226, 0.00259], mode: 'chroma',
    warp: { xs: [5, 221.3, 1143.1, 1472], ys: [7, 359.0] }, band: { cx: 730.0, a: 671.8, bottom: 380.7, top: 322.1 }, noGaps: false,
    full: rossoFull, paint: rossoPaint, rim: rossoRim, gap: rossoGap },
  escada: { w: 1194, h: 542, ground: 537.3, wheels: [[172.5, 444.5, 92.8, 64.0], [968.9, 445.5, 92.8, 64.0]], hubs: [[172.5, 444.5], [968.9, 445.5]], rimR: 64.0, alb: [0.35865, 0.37868, 0.38891], mode: 'white',
    warp: { xs: [6, 172.5, 968.9, 1188], ys: [88, 455.5] }, band: { cx: 597.0, a: 543.7, bottom: 496.3, top: 446.5 }, noGaps: false,
    full: escadaFull, paint: escadaPaint, rim: escadaRim, gap: escadaGap },
};
