// AtomicDrag — minimapa da corrida (imagem enviada): mapa redondo com a faixa da reta ao meio, seta verde = bot,
// seta laranja = jogador, meta axadrezada à direita. Progresso = clamp(distância / comprimento da pista).
import { img, fitted, ctxScale } from './assets';
import mapUrl from '../assets/minimap.webp';
import botUrl from '../assets/mm_bot.webp';
import playerUrl from '../assets/mm_player.webp';

// medidas da imagem (395 × 392)
const M = { w: 395, h: 392, start: 13.5, finish: 381.9, laneBot: 184.5, lanePlayer: 211.5, bar: [1.5, 167.1, 393.9, 224.4], bot: [25.2, 23.1], player: [24.3, 22.8], c: [195.9, 195.9], r: 195.3 };
export const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));

/** (cx, cy) = centro; size = diâmetro no ecrã; pPlayer / pBot = progresso 0..1 */
export function drawMinimap(ctx, cx, cy, size, pPlayer = 0, pBot = 0) {
  const map = img(mapUrl); if (!map.ok) return;
  const k = size / M.w;
  ctx.save(); ctx.translate(cx - (M.w * k) / 2, cy - (M.h * k) / 2); ctx.scale(k, k);
  const S = ctxScale(ctx);
  ctx.drawImage(fitted(map, M.w * S, M.h * S), 0, 0, M.w, M.h); // já reduzida ao tamanho do ecrã
  // meta axadrezada na ponta direita da faixa (dentro do círculo)
  const [, by0, , by1] = M.bar; const sq = (by1 - by0) / 6; const fx = M.finish - sq * 0.5;
  ctx.save(); ctx.beginPath(); ctx.arc(M.c[0], M.c[1], M.r - 0.5, 0, Math.PI * 2); ctx.clip();
  for (let r = 0; r < 6; r++) for (let c = 0; c < 2; c++) { ctx.fillStyle = (r + c) % 2 ? '#111' : '#f4f4f4'; ctx.fillRect(fx + c * sq, by0 + r * sq, sq, sq); }
  ctx.restore();
  const arrow = (url, size, y, p) => {
    const a = img(url); if (!a.ok) return;
    const x = M.start + clamp01(p) * (M.finish - M.start);
    ctx.drawImage(fitted(a, size[0] * S, size[1] * S), x - size[0] / 2, y - size[1] / 2, size[0], size[1]);
  };
  arrow(botUrl, M.bot, M.laneBot, pBot);
  arrow(playerUrl, M.player, M.lanePlayer, pPlayer);
  ctx.restore();
}
