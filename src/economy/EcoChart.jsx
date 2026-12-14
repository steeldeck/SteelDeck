// Histórico diário do índice de instabilidade — gráfico de velas (verde/vermelho) ou de linha, à escolha.
// Cada vela vai do valor do dia anterior (abertura) ao valor do dia (fecho):
//  vermelho = instabilidade a subir, verde = a descer, cinzento = igual.
import React, { useState } from 'react';
import { CandlestickChart, LineChart } from 'lucide-react';
import { t } from '@/i18n';

export const UP = '#ef4444';   // instabilidade a subir (pior)
export const DOWN = '#22c55e'; // a descer (melhor)
const FLAT = '#9ca3af';
const KEY = 'eco_chart_mode';
const readMode = () => { try { return localStorage.getItem(KEY) || 'candles'; } catch { return 'candles'; } };

export default function EcoChart({ hist, accent = 'var(--eco, rgb(var(--c)))', height = 150 }) {
  const [mode, setMode] = useState(readMode);
  const [hover, setHover] = useState(null);
  const pick = (m) => { setMode(m); try { localStorage.setItem(KEY, m); } catch { /* */ } };
  const W = 600; const H = height; const PL = 26; const PR = 6; const PT = 8; const PB = 18;
  const n = hist.length;
  // escala ajustada aos valores (com margem), para as velas não ficarem minúsculas
  const vs = hist.map((h) => h.v);
  let lo = Math.max(0, Math.floor(Math.min(...vs) - 1)); let hi = Math.min(10, Math.ceil(Math.max(...vs) + 1));
  if (hi - lo < 3) hi = Math.min(10, lo + 3);
  const y = (v) => PT + (1 - (v - lo) / (hi - lo)) * (H - PT - PB);
  const ticks = Array.from({ length: 5 }, (_, i) => Math.round((lo + ((hi - lo) * i) / 4) * 10) / 10);
  const slot = (W - PL - PR) / n; const x = (i) => PL + slot * i + slot / 2;
  const bw = Math.max(3, Math.min(30, slot * 0.55));
  const pts = hist.map((h, i) => ({ ...h, o: i ? hist[i - 1].v : h.v, i }));
  const colorOf = (p) => (p.v > p.o ? UP : p.v < p.o ? DOWN : FLAT);
  const linePath = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const area = () => `${linePath} L${x(n - 1).toFixed(1)},${y(lo)} L${x(0).toFixed(1)},${y(lo)} Z`;
  const ups = pts.filter((p) => p.i && p.v > p.o).length; const downs = pts.filter((p) => p.i && p.v < p.o).length;
  const h = hover != null ? pts[hover] : pts[n - 1];
  const tab = (m, Icon, label) => (
    <button type="button" onClick={() => pick(m)} aria-pressed={mode === m} className="flex items-center gap-1 px-2 py-1 rounded-sm text-[10px] uppercase tracking-wider"
      style={{ border: `1px solid ${mode === m ? accent : 'rgb(var(--c) / 0.2)'}`, color: mode === m ? accent : 'rgb(var(--c) / 0.6)', background: mode === m ? 'rgb(var(--c) / 0.06)' : 'transparent' }}>
      <Icon size={12} /> {label}
    </button>
  );
  return (
    <div>
      <div className="flex items-center gap-2 mb-2 flex-wrap">
        <p className="text-[11px] uppercase tracking-wider font-bold flex-1" style={{ color: accent }}>{t('Histórico diário do índice')}</p>
        {tab('candles', CandlestickChart, t('Velas'))}
        {tab('line', LineChart, t('Linha'))}
      </div>
      <div className="flex items-baseline gap-2 text-[11px] mb-1 tabular-nums">
        <span style={{ color: 'rgb(var(--c) / 0.6)' }}>{h.d}</span>
        <b style={{ color: colorOf(h), fontSize: 13 }}>{h.v.toFixed(1)}</b>
        {h.i > 0 && <span style={{ color: colorOf(h) }}>{h.v >= h.o ? '▲' : '▼'} {(h.v - h.o >= 0 ? '+' : '') + (h.v - h.o).toFixed(1)}</span>}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full block touch-none" style={{ height }} role="img" aria-label={t('Histórico diário do índice')}
        onPointerLeave={() => setHover(null)}
        onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); const xx = ((e.clientX - r.left) / r.width) * W; setHover(Math.max(0, Math.min(n - 1, Math.floor((xx - PL) / slot)))); }}>
        <defs>
          <linearGradient id="ecoArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={UP} stopOpacity="0.35" /><stop offset="55%" stopColor="#f59e0b" stopOpacity="0.12" /><stop offset="100%" stopColor={DOWN} stopOpacity="0.05" />
          </linearGradient>
        </defs>
        {ticks.map((v, k) => (
          <g key={v}>
            <line x1={PL} x2={W - PR} y1={y(v)} y2={y(v)} stroke="rgb(var(--c) / 0.1)" strokeDasharray={k ? '3 4' : undefined} />
            <text x={PL - 4} y={y(v) + 3} textAnchor="end" fontSize="9" fill="rgb(var(--c) / 0.45)">{v}</text>
          </g>
        ))}
        {hover != null && <rect x={PL + slot * hover} y={PT} width={slot} height={H - PT - PB} fill="rgb(var(--c) / 0.07)" />}
        {mode === 'line' ? (
          <>
            <path d={area()} fill="url(#ecoArea)" />
            <path d={linePath} fill="none" stroke={accent} strokeWidth="2" strokeLinejoin="round" />
            {pts.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.v)} r={hover === i ? 4.5 : 2.8} fill={colorOf(p)} stroke="rgb(var(--cb))" strokeWidth="1" />)}
          </>
        ) : pts.map((p, i) => {
          const top = y(Math.max(p.o, p.v)); const bot = y(Math.min(p.o, p.v)); const c = colorOf(p);
          return (
            <g key={i}>
              <rect x={x(i) - bw / 2} y={top} width={bw} height={Math.max(2, bot - top)} rx="1.5" fill={c} fillOpacity={p.v > p.o ? 0.85 : 0.7} stroke={c} />
            </g>
          );
        })}
        <text x={PL} y={H - 4} fontSize="9" fill="rgb(var(--c) / 0.45)">{hist[0].d}</text>
        <text x={W - PR} y={H - 4} fontSize="9" textAnchor="end" fill="rgb(var(--c) / 0.45)">{hist[n - 1].d}</text>
      </svg>
      <div className="flex flex-wrap gap-3 mt-1 text-[10px]" style={{ color: 'rgb(var(--c) / 0.6)' }}>
        <span><span className="inline-block w-2 h-2 rounded-sm mr-1 align-middle" style={{ background: UP }} />{t('a subir')} ({ups})</span>
        <span><span className="inline-block w-2 h-2 rounded-sm mr-1 align-middle" style={{ background: DOWN }} />{t('a descer')} ({downs})</span>
      </div>
    </div>
  );
}
