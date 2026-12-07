// AtomicDrag — fotos 3/4 com customização (ecrã VS). Gerado por v34/gen34.py — não editar à mão.
// paint: máscara da tinta · alb/mode: tinta de origem (como carModels.js) · wheels: jantes das rodas do lado visível
// dif: luz difusa (R ×127.5) e reflexo (G ×255) da tinta, tirados de fotos coloridas alinhadas · [cx, cy, rx, ry, rotação] · H: homografia foto → carro base de lado (para os vinis) · side: x onde começa o lado (vinis)
/* eslint-disable */
import zPaint from '../assets/buy_z_paint.webp';
import voltPaint from '../assets/buy_volt_paint.webp';
import rotorPaint from '../assets/buy_rotor_paint.webp';
import stormPaint from '../assets/buy_storm_paint.webp';
import stallionPaint from '../assets/buy_stallion_paint.webp';
import blowerPaint from '../assets/buy_blower_paint.webp';
import verdePaint from '../assets/buy_verde_paint.webp';
import rossoPaint from '../assets/buy_rosso_paint.webp';
import escadaPaint from '../assets/buy_escada_paint.webp';
import blowerDif from '../assets/buy_blower_dif.webp';

export const CAR34 = {
  z: { paint: zPaint, mode: 'white', alb: [0.70117, 0.68703, 0.71547], wheels: [[437.1, 253.7, 55.0, 66.0, 0.219], [794.7, 205.9, 33.6, 64.2, 0.096]],
    side: 248, H: [-2.2633853, 0.0, 2070.2907832, 0.1445161, 1.2901392, 27.5871977, -7.38e-05, 0.0, 1.0] },
  volt: { paint: voltPaint, mode: 'chroma', alb: [0.68002, 0.45346, 0.08464], wheels: [[386, 296, 50, 56, 0.15], [737.9, 204.4, 30.7, 49.5, 0.126]],
    side: 270, H: [-2.1728733, 0.0, 1829.5754882, 0.2397402, 1.3937573, -121.8818103, -0.0002926, -0.0, 1.0] },
  rotor: { paint: rotorPaint, mode: 'chroma', alb: [0.82773, 0.13035, 0.00011], wheels: [[505, 300, 47, 74, 0.08], [763.3, 209.0, 21.0, 58.2, -0.01]],
    side: 287, H: [-2.4311377, 0.0, 2015.7658711, 0.0468229, 0.8388535, 29.4735539, -0.0005832, 0.0, 1.0] },
  storm: { paint: stormPaint, mode: 'white', alb: [0.71547, 0.72267, 0.7083], wheels: [[378, 298, 50, 55, 0.2], [737.3, 212.7, 30.2, 52.3, 0.067]],
    side: 260, H: [-2.2301139, -0.0, 1905.1276627, 0.3087947, 1.5212122, -159.2609645, -0.0001299, -0.0, 1.0] },
  stallion: { paint: stallionPaint, mode: 'black', alb: [0.02537, 0.02537, 0.02655], wheels: [[399.4, 302.9, 47.9, 63.0, 0.3], [776.6, 199.7, 26.7, 48.2, -0.071]],
    side: 300, H: [-1.9028082, 0.0, 1654.478358, 0.0929758, 1.1184255, -29.9588167, -0.0004987, 0.0, 1.0] },
  blower: { paint: blowerPaint, mode: 'black', alb: [0.01794, 0.01431, 0.01699], wheels: [[429.1, 290.2, 20.3, 40.5, 0.147], [728.6, 204.7, 14.2, 36.0, 0.06]],
    side: 304, dif: blowerDif, H: [-2.4787173, -0.0, 2027.2204442, 0.4006166, 1.8741826, -343.1187402, -0.00032, 0.0, 1.0] },
  verde: { paint: verdePaint, mode: 'chroma', alb: [0.0869, 0.33446, 0.03703], wheels: [[479.7, 219.7, 39.5, 74.0, -0.086], [801.2, 171.5, 25.1, 59.8, 0.004]],
    side: 262, H: [-2.1372498, 0.0, 1893.6102222, -0.0589389, 0.9243633, 161.0332541, -0.000464, 0.0, 1.0] },
  rosso: { paint: rossoPaint, mode: 'chroma', alb: [0.31118, 0.01518, 0.01699], wheels: [[477.6, 227.6, 36.2, 71.0, 0.023], [795.9, 166.7, 26.8, 58.3, -0.035]],
    side: 262, H: [-2.1799352, -0.0, 1921.7781315, -0.0014128, 0.9770335, 118.8900838, -0.0004431, -0.0, 1.0] },
  escada: { paint: escadaPaint, mode: 'white', alb: [0.32038, 0.32973, 0.33446], wheels: [[418.4, 387.3, 38.0, 56.2, 0.207], [789.4, 320.0, 22.9, 42.9, 0.085]],
    side: 291, H: [-1.9079653, -0.0, 1679.9789816, -0.01216, 1.1186081, -87.156774, -0.0005035, 0.0, 1.0] },
};
