// Listas usadas no menu ≡ e no painel lateral do ecrã inteiro: episódios da pasta e canais do país.
import React, { useMemo, useState } from 'react';
import { Play, Search } from 'lucide-react';
import { useLib, folderVideos, fmtTime } from './library';
import { useIptv, groupByKey, markChannel } from './iptv';
import { langTag, splitTitle } from './m3u';
import { useUi, playVideo, playChannel } from './mediaUi';
import { needsExternal, openExternal } from './external';
import { t } from '@/i18n';

export const AMBER = '#E08A1E';
export const row = (active) => ({
  background: active ? `${AMBER}1f` : 'rgb(var(--cd) / 0.95)',
  border: `1px solid ${active ? AMBER : 'rgb(var(--c) / 0.22)'}`,
  color: active ? AMBER : 'rgb(var(--c))',
  boxShadow: active ? `0 0 10px ${AMBER}44` : 'none',
});

export function EpisodeList({ onPick, max = 320 }) {
  const lib = useLib(); const ui = useUi();
  const vids = folderVideos(ui.folderId, lib);
  return (
    <div className="flex flex-col gap-1.5 overflow-y-auto hotbar-scroll" style={{ maxHeight: max }}>
      {vids.map((v) => {
        const on = v.id === ui.videoId;
        return (
          <button key={v.id} type="button" data-hotbar-item="" aria-current={on || undefined}
            onClick={() => { if (!on) playVideo(ui.folderId, v.id, v.duration && v.pos < v.duration - 15 ? v.pos : 0); onPick?.(); }}
            className="flex items-center gap-2 px-3 py-2 rounded text-[12px] text-left" style={row(on)}>
            {on ? <Play size={12} fill={AMBER} className="shrink-0" /> : <span className="w-3 shrink-0" />}
            <span className="flex-1 min-w-0 truncate">{v.title}{on && <b className="ml-1">({t('A REPRODUZIR')})</b>}</span>
            {v.duration > 0 && <span className="text-[10px] opacity-60 shrink-0">{fmtTime(v.duration)}</span>}
          </button>
        );
      })}
      {!vids.length && <p className="text-[11px] opacity-60 px-2">{t('Pasta vazia.')}</p>}
    </div>
  );
}

export function ChannelLogo({ ch, size = 22 }) {
  const [bad, setBad] = useState(false);
  if (!ch.logo || bad) return <span className="shrink-0 rounded-sm flex items-center justify-center text-[9px] font-bold" style={{ width: size, height: size, background: 'rgb(var(--c) / 0.12)', color: 'rgb(var(--c) / 0.8)' }}>{splitTitle(ch.title).clean.slice(0, 2).toUpperCase()}</span>;
  return <img src={ch.logo} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} className="shrink-0 object-contain rounded-sm" style={{ width: size, height: size, background: '#ffffff10' }} />;
}

export function ChannelList({ onPick, max = 360, search = false }) {
  const iptv = useIptv(); const ui = useUi();
  const g = groupByKey(ui.groupKey, iptv);
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const all = g?.channels || [];
    const n = q.trim().toLowerCase();
    return n ? all.filter((c) => c.title.toLowerCase().includes(n)) : all;
  }, [g, q]);
  if (!g) return <p className="text-[11px] opacity-60 px-2">{t('Escolhe um país.')}</p>;
  return (
    <div className="flex flex-col gap-1.5">
      {search && (
        <label className="flex items-center gap-2 px-2 py-1.5 rounded" style={{ border: '1px solid rgb(var(--c) / 0.25)', background: 'rgb(var(--cd) / 0.95)' }}>
          <Search size={12} style={{ color: 'rgb(var(--c) / 0.6)' }} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Procurar canal…')} className="flex-1 min-w-0 bg-transparent outline-none text-[12px]" style={{ color: 'rgb(var(--c))' }} />
        </label>
      )}
      <div className="flex flex-col gap-1.5 overflow-y-auto hotbar-scroll" style={{ maxHeight: max }}>
        {list.map((c) => {
          const on = ui.screen === 'live' && c.key === ui.channelKey;
          const st = splitTitle(c.title); const lang = langTag(c);
          return (
            <button key={c.key} type="button" data-hotbar-item="" aria-current={on || undefined}
              onClick={() => { if (needsExternal(c)) { openExternal(c); return; } if (!on) { markChannel(c.key, true); playChannel(g.key, c.key); } onPick?.(); }}
              className="flex items-center gap-2 px-2.5 py-1.5 rounded text-[12px] text-left" style={row(on)}>
              {on ? <Play size={12} fill={AMBER} className="shrink-0" /> : null}
              <ChannelLogo ch={c} />
              <span className="flex-1 min-w-0 truncate">{st.clean}{lang && ` (${lang})`}{on && <b className="ml-1">({t('A REPRODUZIR - DIRETO')})</b>}</span>
              {st.quality && <span className="text-[9px] opacity-60 shrink-0">{st.quality}</span>}
              {needsExternal(c) ? <span className="text-[8px] font-bold px-1 py-0.5 rounded-sm shrink-0" title={t('Abre no VLC')} style={{ border: `1px solid ${AMBER}`, color: AMBER }}>VLC</span> : <span className="w-2 h-2 rounded-full shrink-0" title={iptv.failed[c.key] ? t('Indisponível') : t('Disponível')} style={{ background: iptv.failed[c.key] ? '#EF4444' : '#22C55E', boxShadow: `0 0 6px ${iptv.failed[c.key] ? '#EF4444' : '#22C55E'}` }} />}
            </button>
          );
        })}
        {!list.length && <p className="text-[11px] opacity-60 px-2">{t('Nenhum canal encontrado.')}</p>}
      </div>
    </div>
  );
}
