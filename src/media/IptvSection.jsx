// Definições > IPTV: link da lista M3U usada pela aba Multimédia (por omissão a lista pública do iptv-org).
import React, { useEffect, useState } from 'react';
import { Tv, Check, RotateCcw, RefreshCw, Plus, X } from 'lucide-react';
import { useIptv, setM3uUrl, loadIptv, addExtraUrl, removeExtraUrl, MAX_EXTRA, IPTV_DEFAULT_URL } from './iptv';
import { t } from '@/i18n';

const box = { background: 'rgb(var(--cd) / 0.4)', border: '1px solid rgb(var(--c) / 0.2)' };
const btn = { background: 'rgb(var(--cb) / 0.6)', border: '1px solid rgb(var(--c) / 0.3)', color: 'rgb(var(--c))' };

export default function IptvSection() {
  const s = useIptv();
  const [draft, setDraft] = useState(s.url);
  const [err, setErr] = useState('');
  const [extra, setExtra] = useState('');
  const addExtra = async () => { setErr(''); try { await addExtraUrl(extra); setExtra(''); } catch (e) { setErr(e.message); } };
  useEffect(() => { setDraft(s.url); }, [s.url]);
  const save = async (v) => { setErr(''); try { await setM3uUrl(v); } catch (e) { setErr(e.message); } };
  const busy = s.status === 'loading' || s.status === 'refreshing';
  const st = !s.url && !s.extras.length ? { text: t('Sem lista'), color: 'rgb(var(--c) / 0.6)' } : busy ? { text: t('A carregar…'), color: '#ffaa00' } : s.status === 'error' ? { text: 'ERRO', color: '#ef4444' } : s.channels.length ? { text: t('{n} canais', { n: s.channels.length }), color: '#22c55e' } : { text: '—', color: 'rgb(var(--c) / 0.6)' };
  return (
    <section id="set-iptv" className="p-3 rounded-sm mb-4" style={box}>
      <h3 className="flex items-center gap-2 text-xs uppercase tracking-wider font-bold mb-2" style={{ color: 'rgb(var(--c))' }}><Tv size={14} /> {t('SatWave (lista M3U)')}
        <span className="ml-auto text-[10px]" style={{ color: st.color }}>{st.text}</span></h3>
      <p className="text-[10px] mb-3" style={{ color: 'rgb(var(--c) / 0.6)' }}>{t('Link da lista M3U/M3U8 usada na aba Holotape. Os canais são agrupados por país (ou por grupo, se a lista não tiver país). Deixa vazio para desligar o SatWave.')}</p>
      <div className="flex items-center gap-2 p-2 rounded-sm mb-2" style={btn}>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save(draft)} placeholder="https://…/lista.m3u" inputMode="url" aria-label={t('Link M3U')} className="flex-1 min-w-0 bg-transparent outline-none text-xs" style={{ color: 'rgb(var(--c))' }} />
        <button type="button" onClick={() => save(draft)} aria-label={t('Guardar')} className="p-1"><Check size={13} /></button>
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={() => loadIptv(true)} disabled={(!s.url && !s.extras.length) || busy} className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-sm text-[11px] uppercase tracking-wider disabled:opacity-40" style={btn}><RefreshCw size={12} className={busy ? 'animate-spin' : ''} /> {t('Atualizar lista')}</button>
        <button type="button" onClick={() => save(IPTV_DEFAULT_URL)} disabled={s.url === IPTV_DEFAULT_URL} className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-sm text-[11px] uppercase tracking-wider disabled:opacity-40" style={btn}><RotateCcw size={12} /> {t('Repor padrão')}</button>
      </div>
      <div className="mt-4 pt-3" style={{ borderTop: '1px dashed rgb(var(--c) / 0.2)' }}>
        <p className="text-[11px] uppercase tracking-wider font-bold mb-1" style={{ color: 'rgb(var(--c))' }}>{t('Listas extra (Player 2, 3…)')} <span className="font-normal opacity-60">{s.extras.length}/{MAX_EXTRA}</span></p>
        <p className="text-[10px] mb-2" style={{ color: 'rgb(var(--c) / 0.6)' }}>{t('Mais links M3U com os mesmos canais. Se o Player 1 falhar, o leitor passa para a mesma emissão de outra lista. Os canais repetidos aparecem uma só vez.')}</p>
        {s.extras.map((u, i) => (
          <div key={u} className="flex items-center gap-2 p-2 rounded-sm mb-1.5 text-[11px]" style={btn}>
            <span className="shrink-0 font-bold">#{i + 2}</span>
            <span className="flex-1 min-w-0 truncate">{u}</span>
            <button type="button" onClick={() => removeExtraUrl(u)} aria-label={t('Remover lista')} className="p-1"><X size={13} /></button>
          </div>
        ))}
        {s.extras.length < MAX_EXTRA && (
          <div className="flex items-center gap-2 p-2 rounded-sm" style={btn}>
            <input value={extra} onChange={(e) => setExtra(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addExtra()} placeholder={t('https://…/outra-lista.m3u')} inputMode="url" aria-label={t('Link da lista extra')} className="flex-1 min-w-0 bg-transparent outline-none text-xs" style={{ color: 'rgb(var(--c))' }} />
            <button type="button" onClick={addExtra} disabled={busy} aria-label={t('Adicionar lista')} className="p-1 disabled:opacity-40"><Plus size={14} /></button>
          </div>
        )}
        {s.status !== 'error' && s.error && <p className="text-[10px] mt-2" style={{ color: '#ffaa00' }}>⚠ {s.error}</p>}
      </div>
      {(err || (s.status === 'error' && s.error)) && <p className="text-[11px] mt-2" style={{ color: '#ef4444' }}>{err || s.error}</p>}
    </section>
  );
}
