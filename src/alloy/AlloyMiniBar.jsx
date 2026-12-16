// Mini-barra flutuante do Alloy-C: aparece noutras abas quando o monitor está ligado e há uma conversão a decorrer.
import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAlloy } from './alloyStore';
import { t } from '@/i18n';

export default function AlloyMiniBar() {
  const { job, monitor } = useAlloy(); const loc = useLocation(); const go = useNavigate();
  const conv = loc.pathname === '/alloy' && /[?&]m=(pdf|mp3|mp4)/.test(loc.search); // o conversor já mostra a barra
  if (!monitor || !job || job.error || conv) return null;
  const k = ['pdf', 'mp3', 'mp4'].includes(job.key) ? job.key : 'mp3';
  return (
    <button type="button" onClick={() => go(`/alloy?m=${k}`)} className="fixed left-1/2 -translate-x-1/2 z-[900] w-[min(92vw,360px)] px-3 py-1.5 rounded-md text-[10px] uppercase tracking-wider text-left"
      style={{ bottom: 'calc(84px + env(safe-area-inset-bottom))', background: '#141414ee', border: '1px solid #D4AF37', color: '#D4AF37', boxShadow: '0 0 10px #D4AF3755' }}>
      <span className="block truncate">Alloy-C • {job.done ? t('Concluído') : job.phase} {Math.round(job.pct)}%</span>
      <span className="block h-1 mt-1 rounded-sm overflow-hidden" style={{ background: '#2a2110' }}><span className="block h-full" style={{ width: `${job.pct}%`, background: 'linear-gradient(90deg,#ff6600,#ffcc00)', transition: 'width .3s' }} /></span>
    </button>
  );
}
