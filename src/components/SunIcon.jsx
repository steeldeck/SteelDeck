// Ícone do sol (estado "Sol" da meteorologia): círculo com 8 raios curtos de pontas redondas e auréola suave.
// Animação contínua (em index.css, .sun-ico): o sol respira com um mini-zoom (0.97 ↔ 1.05) e a auréola intensifica-se,
// enquanto os raios "irradiam" (expandem e acendem ligeiramente). Só transform, opacity e filter; sem animação com
// prefers-reduced-motion. A cor é a do texto à volta (currentColor): na mascote, a cor do tema; a auréola usa a mesma cor.
import React from 'react';

// medidas em unidades do desenho: o raio do círculo, onde começam/acabam os raios e a grossura deles
const R = 19; const RAY_IN = 29; const RAY_OUT = 39; const RAY_W = 7;
const ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];

/** O sol para pôr dentro de outro SVG (ex.: a mascote), centrado em (cx, cy); scale muda o tamanho. */
export function SunGlyph({ cx, cy, scale = 1 }) {
  return (
    <g className="sun-ico" transform={`translate(${cx} ${cy})${scale !== 1 ? ` scale(${scale})` : ''}`}>
      <g className="sun-all">
        <g className="sun-rays" stroke="currentColor" strokeWidth={RAY_W} strokeLinecap="round">
          {ANGLES.map((a) => {
            const r = (a * Math.PI) / 180; const c = Math.cos(r); const s = Math.sin(r);
            return <line key={a} x1={(c * RAY_IN).toFixed(2)} y1={(s * RAY_IN).toFixed(2)} x2={(c * RAY_OUT).toFixed(2)} y2={(s * RAY_OUT).toFixed(2)} />;
          })}
        </g>
        <circle r={R} fill="currentColor" />
      </g>
    </g>
  );
}

/** Ícone isolado (substitui o Sun do lucide), com o mesmo tamanho que os outros ícones (size em px). Cor: style.color ou a do tema. */
export default function SunIcon({ size = 24, className = '', style, title }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className} style={{ overflow: 'visible', color: 'rgb(var(--c))', ...style }}
      role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <SunGlyph cx={50} cy={50} />
    </svg>
  );
}
