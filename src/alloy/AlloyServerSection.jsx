// Definições > Servidor Alloy-C: mudar o endereço do servidor de conversão (por omissão https://steeldeck.onrender.com).
import React, { useEffect, useState } from 'react';
import { Server, Check, RotateCcw, RefreshCw } from 'lucide-react';
import { useBackend, setBackendUrl, checkBackend, findHome, homeServerEnabled, ALLOY_BACKEND_URL } from './backend';
import { t } from '@/i18n';

const box = { background: 'rgb(var(--cd) / 0.4)', border: '1px solid rgb(var(--c) / 0.2)' };
const btn = { background: 'rgb(var(--cb) / 0.6)', border: '1px solid rgb(var(--c) / 0.3)', color: 'rgb(var(--c))' };

export default function AlloyServerSection() {
  const s = useBackend();
  const [draft, setDraft] = useState(s.url);
  const [err, setErr] = useState('');
  useEffect(() => { setDraft(s.url); }, [s.url]);
  useEffect(() => { if (s.url && s.status === 'unknown') checkBackend(); }, [s.url, s.status]);
  const home = homeServerEnabled() && s.url === ALLOY_BACKEND_URL;
  useEffect(() => { if (home) findHome(); }, [home]);
  const save = (v) => { try { setErr(''); setBackendUrl(v); } catch (e) { setErr(e.message); } };
  const st = !s.url ? { text: t('Sem servidor'), color: 'rgb(var(--c) / 0.6)' } : s.status === 'online' ? { text: 'ONLINE', color: '#22c55e' } : s.status === 'checking' ? { text: t('A verificar…'), color: '#ffaa00' } : { text: 'OFFLINE', color: '#ef4444' };
  return (
    <section id="set-alloy" className="p-3 rounded-sm mb-4" style={box}>
      <h3 className="flex items-center gap-2 text-xs uppercase tracking-wider font-bold mb-2" style={{ color: 'rgb(var(--c))' }}><Server size={14} /> {t('Servidor Alloy-C')}
        <span className="ml-auto text-[10px]" style={{ color: st.color }}>{st.text}</span></h3>
      <p className="text-[10px] mb-3" style={{ color: 'rgb(var(--c) / 0.6)' }}>{t('Servidor usado pelo conversor Alloy-C para links (páginas web → PDF, áudio/vídeo → MP3/MP4). Deixa vazio para converter só neste aparelho.')}</p>
      <div className="flex items-center gap-2 p-2 rounded-sm mb-2" style={btn}>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save(draft)} placeholder="https://…" inputMode="url" aria-label={t('Endereço do servidor')} className="flex-1 min-w-0 bg-transparent outline-none text-xs" style={{ color: 'rgb(var(--c))' }} />
        <button type="button" onClick={() => save(draft)} aria-label={t('Guardar')} className="p-1"><Check size={13} /></button>
      </div>
      {home && <p className="text-[10px] mb-2 uppercase tracking-wider" style={{ color: 'rgb(var(--c) / 0.7)' }}>{s.homePdf ? t('Servidor em casa (MP3/MP4/PDF)') : t('Servidor em casa (MP3/MP4)')}: <span style={{ color: s.home ? '#22c55e' : 'rgb(var(--c) / 0.5)' }}>{s.home ? 'ONLINE' : 'OFFLINE'}</span></p>}
      <div className="flex gap-2">
        <button type="button" onClick={() => { checkBackend(60000); if (home) findHome(true); }} disabled={!s.url} className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-sm text-[11px] uppercase tracking-wider disabled:opacity-40" style={btn}><RefreshCw size={12} /> {t('Testar ligação')}</button>
        <button type="button" onClick={() => save(ALLOY_BACKEND_URL)} disabled={s.url === ALLOY_BACKEND_URL} className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-sm text-[11px] uppercase tracking-wider disabled:opacity-40" style={btn}><RotateCcw size={12} /> {t('Repor padrão')}</button>
      </div>
      {err && <p className="text-[11px] mt-2" style={{ color: '#ef4444' }}>{err}</p>}
    </section>
  );
}
