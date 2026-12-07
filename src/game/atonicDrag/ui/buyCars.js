// AtomicDrag — fotos 3/4 dos carros para o ecrã de compra (UPGRADE → CARS), recortadas e sem marcas.
// w, h: tamanho da imagem · base: y da linha do chão · cx0, cx1: x da frente/traseira do carro (sem sombra)
// Gerado por q/cut.py — não editar à mão.
import zBuy from '../assets/buy_z.webp';
import voltBuy from '../assets/buy_volt.webp';
import rotorBuy from '../assets/buy_rotor.webp';
import stormBuy from '../assets/buy_storm.webp';
import stallionBuy from '../assets/buy_stallion.webp';
import blowerBuy from '../assets/buy_blower.webp';
import verdeBuy from '../assets/buy_verde.webp';
import rossoBuy from '../assets/buy_rosso.webp';
import escadaBuy from '../assets/buy_escada.webp';

export const BUY_VIEWS = {
  z: { src: zBuy, w: 870, h: 381, base: 354.3, cx0: 27.9, cx1: 847.9 },
  volt: { src: voltBuy, w: 840, h: 424, base: 388.7, cx0: 12.2, cx1: 832.2 },
  rotor: { src: rotorBuy, w: 837, h: 432, base: 412.0, cx0: 10.0, cx1: 830.0 },
  storm: { src: stormBuy, w: 841, h: 431, base: 397.1, cx0: 16.6, cx1: 836.6 },
  stallion: { src: stallionBuy, w: 852, h: 430, base: 387.4, cx0: 26.7, cx1: 846.7 },
  blower: { src: blowerBuy, w: 836, h: 393, base: 362.6, cx0: 7.2, cx1: 827.2 },
  verde: { src: verdeBuy, w: 870, h: 355, base: 322.8, cx0: 27.8, cx1: 847.8 },
  escada: { src: escadaBuy, w: 864, h: 512, base: 468.9, cx0: 10.0, cx1: 830.0 },
  rosso: { src: rossoBuy, w: 862, h: 358, base: 323.9, cx0: 19.9, cx1: 839.9 },
};
