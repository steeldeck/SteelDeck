// Definições > SteelCine+: sequência de episódios (cartão "Próximo episódio" no fim de cada vídeo).
import React from 'react';
import { Film } from 'lucide-react';
import { useSettings, setSettings } from '@/theme';
import { t } from '@/i18n';

const box = { background: 'rgb(var(--cd) / 0.4)', border: '1px solid rgb(var(--c) / 0.2)' };
const btn = { background: 'rgb(var(--cb) / 0.6)', border: '1px solid rgb(var(--c) / 0.3)', color: 'rgb(var(--c))' };
const COUNTS = [5, 10, 15, 30];

export default function CineSection() {
  const s = useSettings();
  const auto = s.cineAuto !== false; const secs = s.cineCountdown || 10;
  return (
    <section id="set-cine" className="p-3 rounded-sm mb-4" style={box}>
      <h3 className="flex items-center gap-2 text-xs uppercase tracking-wider font-bold mb-2" style={{ color: 'rgb(var(--c))' }}><Film size={14} /> {t('SteelCine+ (episódios)')}</h3>
      <p className="text-[10px] mb-3" style={{ color: 'rgb(var(--c) / 0.6)' }}>{t('No fim de cada vídeo aparece o botão Próximo EP. Com a sequência automática ligada, o episódio seguinte da pasta começa sozinho no fim da contagem.')}</p>
      <label className="flex items-start gap-2 text-[11px] mb-3 cursor-pointer" style={{ color: 'rgb(var(--c) / 0.85)' }}>
        <input type="checkbox" checked={auto} onChange={(e) => setSettings({ cineAuto: e.target.checked })} className="mt-0.5" style={{ accentColor: 'rgb(var(--c))' }} />
        <span>{t('Sequência automática (passar ao próximo episódio)')}</span>
      </label>
      <label className="flex items-start gap-2 text-[11px] mb-3 cursor-pointer" style={{ color: 'rgb(var(--c) / 0.85)' }}>
        <input type="checkbox" checked={!!s.cineRoom} onChange={(e) => setSettings({ cineRoom: e.target.checked })} className="mt-0.5" style={{ accentColor: 'rgb(var(--c))' }} />
        <span>{t('Abrir o ecrã inteiro em modo cinema (sala com as luzes a apagar quando o vídeo começa)')}</span>
      </label>
      <p className="text-[10px] mb-1.5 uppercase tracking-wider" style={{ color: 'rgb(var(--c) / 0.7)', opacity: auto ? 1 : 0.45 }}>{t('Contagem antes de avançar')}</p>
      <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label={t('Contagem antes de avançar')}>
        {COUNTS.map((n) => {
          const on = secs === n;
          return (
            <button key={n} type="button" role="radio" aria-checked={on} disabled={!auto} onClick={() => setSettings({ cineCountdown: n })}
              className="py-2 rounded-sm text-[11px] font-bold disabled:opacity-40"
              style={{ ...btn, border: `1px solid rgb(var(--c) / ${on ? 1 : 0.3})`, boxShadow: on ? '0 0 8px rgb(var(--c) / 0.45)' : 'none' }}>{n}s</button>
          );
        })}
      </div>
    </section>
  );
}
