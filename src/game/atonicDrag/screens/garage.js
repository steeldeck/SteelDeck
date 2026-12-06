// AtonicDrag — ecrã GARAGE (menu inicial) com as imagens enviadas: a garagem vazia de fundo, o carro do jogador
// em uso (com a customização guardada) no mesmo sítio da imagem de referência, o saldo no canto superior direito e os
// 3 botões-imagem: Customize e Upgrade à esquerda, Race à direita.
// Direcional esquerda/direita: Customize -> Upgrade -> Race. + (ou toque) abre o ecrã escolhido.
import { formatMoney, MONEY, roundRect, FOCUS } from '../ui/draw';
import { LABEL } from '../ui/fonts';
import { img } from '../ui/assets';
import { drawCarSprite } from '../ui/carSprite';
import { createMenu } from '../ui/menu';
import { W, H } from '../engine/view';
import garageUrl from '../assets/garage.jpg';
import btnCustomize from '../assets/btn_customize.webp';
import btnUpgrade from '../assets/btn_upgrade.webp';
import btnRace from '../assets/btn_race.webp';

/** imagem de um botão com o contorno laranja quando está selecionado */
export function drawImageButton(ctx, b, focused, t = 0) {
  const im = img(b.src);
  ctx.save();
  if (focused) { ctx.shadowColor = FOCUS; ctx.shadowBlur = 14 + 8 * (0.5 + 0.5 * Math.sin(t * 5)); }
  if (im.ok) ctx.drawImage(im, b.x, b.y, b.w, b.h);
  else { roundRect(ctx, b.x, b.y, b.w, b.h, b.r); ctx.fillStyle = 'rgba(28,33,44,0.9)'; ctx.fill(); }
  ctx.shadowBlur = 0;
  if (focused) { roundRect(ctx, b.x - 1.5, b.y - 1.5, b.w + 3, b.h + 3, b.r + 1); ctx.lineWidth = 3; ctx.strokeStyle = FOCUS; ctx.stroke(); }
  ctx.restore();
}

export function createGarage(game) {
  const menu = createMenu([
    { id: 'CUSTOMIZE', label: 'Customize', x: 32, y: 403, w: 138, h: 115, r: 7, src: btnCustomize },
    { id: 'UPGRADE', label: 'Upgrade', x: 184, y: 403, w: 138, h: 115, r: 7, src: btnUpgrade },
    { id: 'RACE_SETUP', label: 'Race', x: 797, y: 403, w: 132, h: 115, r: 7, src: btnRace },
  ]);
  const open = (b) => { game.blip('ok'); game.go(b.id); };
  return {
    menu,
    action(act) {
      if (act === 'plus') { open(menu.current()); return true; }
      if (act === 'minus') { game.blip('deny'); return true; } // já é o menu inicial: não há para onde voltar
      if (menu.move(act)) game.blip('move');
      return true;
    },
    pointerDown(p) { const i = menu.hit(p); if (i >= 0 && i !== menu.focus) { menu.focus = i; game.blip('move'); } },
    click(p) { const i = menu.hit(p); if (i >= 0) { menu.focus = i; open(menu.current()); } },
    draw(ctx, t) {
      const bg = img(garageUrl);
      if (bg.ok) ctx.drawImage(bg, 0, 0, W, H); else { ctx.fillStyle = '#2a2018'; ctx.fillRect(0, 0, W, H); }
      // carro: x 260-712, chão em y 372 (como na imagem de referência da garagem)
      const st = game.store.get();
      drawCarSprite(ctx, st.customization, 260, 372 - 452 * (549 / 1400), 452, { shadow: 0.7, car: st.equippedCar });
      // saldo e o quadrado laranja "+" ao lado
      ctx.save();
      ctx.font = `700 21px ${LABEL}`; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 6; ctx.fillStyle = MONEY;
      ctx.fillText(formatMoney(game.store.get().money), 874, 37);
      ctx.shadowBlur = 0; roundRect(ctx, 909, 13, 46, 46, 7); ctx.fillStyle = '#f7931e'; ctx.fill();
      ctx.fillStyle = '#3a1d05'; ctx.fillRect(927, 21, 10, 30); ctx.fillRect(917, 31, 30, 10);
      ctx.restore();
      menu.items.forEach((b, i) => drawImageButton(ctx, b, i === menu.focus, t));
    },
  };
}
