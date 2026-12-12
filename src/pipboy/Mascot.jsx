import React, { useId } from 'react';
import mascotPng from '../assets/mascote.png';
import mascotFemPng from '../assets/mascote-fem.png';
import { useMascot, useSettings, THEMES } from '../theme';
import { isFemale } from '../mascot';
import { t } from '@/i18n';
import { SunGlyph } from '../components/SunIcon';
import { useChristmas } from '../seasonal';

// Mascote da app: o explorador de chapéu escolhido pelo utilizador (src/assets/mascote.png).
// A imagem é usada como máscara, por isso o boneco é pintado com a cor do tema ativo.
// Os acessórios do tempo são desenhados por cima.
// mode: 'base' | 'rain' | 'sun' | 'wind' | 'fog' | 'cold' | 'cloud'
// fem: força a versão (true = Mrs. Steel); por omissão segue a mascote escolhida em Definições > Mascote
const INK = 'rgb(var(--cb))';
// temas Bege e Black: o boneco é uma imagem desenhada (com guarda-chuva e óculos de sol já incluídos), em public/mascot/
// (ficheiros à parte: só se descarregam os do tema ativo, e ficam guardados para usar sem internet)
const spriteOf = (set, who, mode) => `./mascot/${set}-${who}-${mode}.webp`;
const W = 260; const H = 429; // tamanho da imagem do boneco
// Natal (1/12–6/1, com Eventos sazonais ligado): imagem de Natal do tema, em public/mascot/xmas-<tema>-<mr|mrs>.webp
const XMAS_THEMES = ['green', 'white', 'amber', 'blue', 'red', 'lilac', 'black', 'beige'];

export default function Mascot({ mode = 'base', className = '', style, fem, mono, seasonal }) { // seasonal: pode vestir-se de Natal (só a mascote central do Painel) // mono: sempre a versão pintada (sem as imagens desenhadas)
  const id = useId().replace(/:/g, '');
  const mascot = useMascot();
  const { theme } = useSettings();
  const female = fem ?? isFemale(mascot);
  const xmas = useChristmas() && !!seasonal && !mono;
  const set = THEMES.find((x) => x.id === theme)?.sprites;
  const xmasSprite = xmas ? `./mascot/xmas-${XMAS_THEMES.includes(theme) ? theme : 'green'}-${female ? 'mrs' : 'mr'}.webp` : null;
  const sprite = xmasSprite || (set && !mono ? spriteOf(set, female ? 'mrs' : 'mr', mode === 'rain' || mode === 'sun' ? mode : 'base') : null);
  // na versão feminina a cara e o pescoço ficam um pouco mais abaixo: óculos e cachecol descem (nas imagens desenhadas, mais ainda)
  const dy = sprite ? 30 : female ? 18 : 0;
  const rain = mode === 'rain'; const sun = mode === 'sun'; const wind = mode === 'wind';
  const fog = mode === 'fog'; const cold = mode === 'cold'; const cloud = mode === 'cloud';
  const acc = { fill: 'currentColor', stroke: INK, strokeWidth: 4, strokeLinejoin: 'round' };
  return (
    <svg viewBox="-42 -64 344 497" className={`mc ${cold ? 'mc-shiver' : ''} ${wind ? 'mc-lean' : ''} ${className}`} style={{ overflow: 'visible', color: 'rgb(var(--c))', filter: 'drop-shadow(0 0 6px rgb(var(--c) / 0.45))', ...style }} role="img" aria-label={female ? t('Mascote: a exploradora') : t('Mascote: o explorador')}>
      <defs>
        <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}>
          <image href={female ? mascotFemPng : mascotPng} x="0" y="0" width={W} height={H} />
        </mask>
      </defs>

      {sun && <SunGlyph cx={258} cy={-16} />}
      {cloud && <path fill="currentColor" opacity=".85" d="M214-6a20 20 0 0 1 6-38 29 29 0 0 1 56 6 18 18 0 0 1-4 32z" />}
      {rain && !sprite && <rect x="222" y="-10" width="7" height="312" rx="3.500" fill="currentColor" />}

      {/* o boneco */}
      {sprite
        ? <image href={sprite} x="-42" y="-64" width="344" height="497" preserveAspectRatio="xMidYMax meet" />
        : <rect x="0" y="0" width={W} height={H} fill="currentColor" mask={`url(#${id})`} />}

      {rain && !sprite && <path {...acc} d="M-36-2a166 62 0 0 1 332 0q-28-18-55 0-28-18-56 0-27-18-55 0-28-18-56 0-27-18-55 0-28-18-55 0z" />}
      {sun && !sprite && (
        <g transform={dy ? `translate(0 ${dy})` : undefined}><g className="mc-glasses">
          <path fill={INK} d="M76 110h44v20a22 20 0 0 1-44 0zM142 110h44v20a22 20 0 0 1-44 0z" />
          <path stroke={INK} strokeWidth="6" strokeLinecap="round" d="M118 115h26M76 114l-22-8M186 114l22-8" />
        </g></g>
      )}
      {(cold || wind) && (
        <g transform={dy ? `translate(0 ${dy})` : undefined}>
          <path {...acc} d="M82 176h98a8 8 0 0 1 8 8v12a8 8 0 0 1-8 8H82a8 8 0 0 1-8-8v-12a8 8 0 0 1 8-8z" />
          <g className={wind ? 'mc-tail' : undefined}>
            <path {...acc} d={wind ? 'M176 180l96-30 8 26-96 32z' : 'M150 200h30v62h-30z'} />
            <path stroke={INK} strokeWidth="3" strokeLinecap="round" d={wind ? 'M262 160l6 20' : 'M150 250h30'} />
          </g>
        </g>
      )}
      {fog && (
        <g>
          <path stroke="currentColor" strokeWidth="6" strokeLinecap="round" fill="none" d="M232 300v22" />
          <circle className="mc-lamp" cx="233" cy="349" r="46" fill="currentColor" opacity=".25" />
          <path {...acc} d="M212 322h42l-7 54h-28z" />
          <path fill={INK} d="M226 336h14l-2 26h-10z" opacity=".55" />
        </g>
      )}
    </svg>
  );
}
