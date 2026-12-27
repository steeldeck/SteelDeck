// VaultCine — acesso (nome e senha), catálogo (vault/) e leitor dos vídeos que estão no PC. Aberto a partir da faixa de ícones (CineHome.jsx).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Play, Loader2, ArrowLeft, ExternalLink, MessageSquare } from 'lucide-react';
import Player, { AvPicker } from './Player';
import { row } from './Lists';
import LoginCofre from './LoginCofre';
import VaultCatalog from './vault/VaultCatalog';
import { buildCatalog } from './vault/catalog';
import { useUi, getUi, setUi, playerCtl, loadSubtitleFile, setSubText } from './mediaUi';
import { registerVideo, autoOnlineSub } from './subsOnline';
import { cleanTitle, fmtTime, useLib, mediaToast } from './library';
import { openExternal } from './external';
import { DEMO, hasSession, login, logout, setAccess, listVideos, streamUrl, videoTracks, trackText, readPos, savePos } from './pcVideos';
import { t } from '@/i18n';

const card = { background: 'rgb(var(--cd) / 0.55)', border: '1px solid rgb(var(--c) / 0.25)' };
const btn = { border: '1px solid rgb(var(--c) / 0.45)', color: 'rgb(var(--c))', background: 'rgb(var(--cb) / 0.4)' };
const field = { background: 'rgb(var(--cb))', border: '1px solid rgb(var(--c) / 0.4)', color: 'rgb(var(--c))' };
const VIDEO_RESET = { panel: false, sub: null, tracks: [], subs: { list: [], idx: -1 }, audio: { list: [], idx: 0 } };
const PLAYER_RESET = { ...VIDEO_RESET, videoId: null, speed: 1, locked: false, full: false };

function Field({ label, ...p }) {
  return (
    <label className="block mb-3 text-[11px] uppercase tracking-wider" style={{ color: 'rgb(var(--c) / 0.8)' }}>{label}
      <input {...p} required autoCapitalize="none" autoCorrect="off" spellCheck={false} className="block w-full mt-1 px-3 h-11 rounded-sm text-[16px]" style={field} />
    </label>
  );
}

/** mode: setup (primeira entrada: a senha nova é obrigatória) | change */
function AccessForm({ mode, name: initial = '', onDone }) {
  const [f, setF] = useState({ name: initial, current: '', p1: '', p2: '' });
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  const on = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault(); if (busy) return;
    if (f.p1 !== f.p2) { setMsg(t('As duas senhas não são iguais.')); return; }
    setBusy(true); setMsg('');
    try { onDone(await setAccess(f.name, f.p1, f.current)); } catch (x) { setMsg(x.message); setBusy(false); if (mode === 'setup' && x.status === 401) onDone(null); }
  };
  return (
    <form onSubmit={submit} autoComplete="off" className="w-full max-w-sm mx-auto p-4 rounded-sm" style={card}>
      {mode === 'setup' && <p className="text-[12px] mb-3" style={{ color: 'rgb(var(--c))' }}>{t('Primeira entrada: escolhe o teu nome e a tua senha. A senha inicial deixa de funcionar.')}</p>}
      <Field label={t('Nome')} value={f.name} onChange={on('name')} autoComplete="off" maxLength={40} />
      {mode === 'change' && <Field label={t('Senha atual')} type="password" value={f.current} onChange={on('current')} autoComplete="off" />}
      <Field label={t('Senha nova (mínimo 8)')} type="password" value={f.p1} onChange={on('p1')} autoComplete="new-password" />
      <Field label={t('Repete a senha nova')} type="password" value={f.p2} onChange={on('p2')} autoComplete="new-password" />
      {msg && <p role="alert" className="text-[12px] mb-3 font-bold" style={{ color: 'rgb(var(--c))' }}>⚠ {msg}</p>}
      <button type="submit" disabled={busy} className="w-full h-11 rounded-sm text-[12px] font-bold uppercase tracking-wider flex items-center justify-center gap-2 disabled:opacity-60" style={{ background: 'rgb(var(--c))', color: 'rgb(var(--cb))' }}>
        {busy && <Loader2 size={14} className="animate-spin" />}{t('Guardar')}
      </button>
    </form>
  );
}

export default function HomeCine({ onClose }) {
  const [view, setView] = useState(hasSession() ? 'list' : 'login'); // login | setup | change | list
  const [data, setData] = useState(null); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  const [open, setOpen] = useState(null); const [find, setFind] = useState({ filter: 'all', q: '' }); // título aberto, filtro e pesquisa: mantêm-se ao voltar do leitor
  const [cur, setCur] = useState(null);
  const [typed, setTyped] = useState(''); // nome escrito na primeira entrada: já vem preenchido no passo seguinte
  const [pos, setPos] = useState(readPos); const { toast } = useLib(); const ui = useUi();
  const [av, setAv] = useState(false);
  const gone = useRef(false); const lastSave = useRef(0); const curRef = useRef(null);
  const last = useRef(null); // última posição vista: gravada ao sair do vídeo
  const flush = () => { if (last.current) savePos(...last.current); last.current = null; };

  const load = useCallback(async (refresh) => {
    setBusy(true); setMsg('');
    try { const d = await listVideos(refresh); if (!gone.current) { setData(d); setBusy(false); return true; } } catch (e) { if (gone.current) return false; if (e.status === 401) setView('login'); setMsg(e.message); }
    if (!gone.current) setBusy(false);
    return false;
  }, []);
  useEffect(() => { gone.current = false; return () => { gone.current = true; flush(); setUi(PLAYER_RESET); playerCtl.pickTrack = () => {}; }; }, []);
  useEffect(() => { if (view === 'list' && !data) load(false); }, [view, data, load]);
  useEffect(() => {
    const o = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = o; };
  }, []);

  const items = useMemo(() => buildCatalog(data?.videos || []), [data]);
  const queue = (cur && items.find((i) => i.videos.some((v) => v.id === cur.id))?.videos) || [];
  const at = cur ? queue.findIndex((v) => v.id === cur.id) : -1;

  // liga uma legenda guardada no PC (ficheiro ao lado do vídeo ou faixa de dentro dele)
  const pickTrack = async (x, id = curRef.current) => {
    try {
      const txt = await trackText(x); if (curRef.current !== id) return;
      if (x.file) await loadSubtitleFile(new File([txt], x.file)); else setSubText(txt, x.label);
    } catch (e) { if (curRef.current === id) mediaToast(e.message, true); }
  };
  const play = (v) => {
    // ao passar de episódio mantém o ecrã inteiro, o modo cinema e a velocidade
    flush(); setUi(cur && v ? { ...VIDEO_RESET, videoId: v.id } : { ...PLAYER_RESET, videoId: v?.id || null });
    curRef.current = v?.id || null; setCur(v); setPos(readPos());
    if (!v) { setAv(false); return; }
    registerVideo({ id: v.id, name: v.name, pc: true });
    videoTracks(v).then(({ hash, tracks }) => {
      if (curRef.current !== v.id) return;
      if (hash) registerVideo({ id: v.id, hash });
      setUi({ tracks }); const first = tracks.find((x) => x.auto); 
      // traz português: liga-a já; se não traz, procura na internet pelo nome do filme (sem estorvar se nada bater certo)
      if (first) { pickTrack(first, v.id); return; }
      if (DEMO) return;
      const still = () => curRef.current === v.id && !getUi().sub;
      autoOnlineSub(v.id, still).then((ok) => { if (ok) mediaToast(t('Legenda em português ligada (internet).')); }).catch(() => {});
    });
  };
  playerCtl.pickTrack = pickTrack;
  const back = () => { if (cur) play(null); else if (view === 'change') setView('list'); else if (open) setOpen(null); else onClose(); };
  const vlc = async () => { try { openExternal({ url: await streamUrl(cur.id), title: cleanTitle(cur.name) }); } catch (e) { mediaToast(e.message, true); } };
  const done = (r) => { if (!r) { setView('login'); return; } if (r.setup) { setTyped(r.typed.trim()); setView('setup'); } else { setData(null); setView('list'); } };
  const icon = 'w-10 h-10 grid place-items-center rounded-sm shrink-0';
  const catalog = view === 'list' && !cur; // o catálogo fica por baixo da barra de estado e dos separadores; o resto tapa tudo
  const title = cur ? cleanTitle(cur.name) : 'VaultCine';

  return createPortal(
    <div role="dialog" aria-modal={!catalog} aria-label="VaultCine" className={`fixed inset-0 overflow-y-auto ${catalog ? 'vc z-20' : 'z-[90]'}`} style={catalog ? { top: 'calc(env(safe-area-inset-top, 0px) + 32px)' } : { background: 'rgb(var(--cb))', color: 'rgb(var(--c))', fontFamily: "'Courier New', ui-monospace, monospace" }}
      onKeyDown={(e) => { if (e.key === 'Escape' && !document.fullscreenElement) { e.stopPropagation(); back(); } }}>
      {catalog ? (
        <VaultCatalog items={items} ready={!!data} busy={busy} missing={data?.missing || []} pos={pos} open={open} setOpen={setOpen} demo={DEMO} msg={msg} view={find} setView={setFind}
          onPlay={play} onRefresh={async () => { if (await load(true)) mediaToast(t('Catálogo atualizado.')); }} onAccess={() => setView('change')} onLogout={async () => { await logout(); onClose(); }} onClose={onClose} />
      ) : <div className="max-w-3xl mx-auto p-3" style={{ paddingTop: 'max(12px, env(safe-area-inset-top))' }}>
        <header className="flex items-center gap-2 mb-3">
          {(cur || view === 'change') && <button type="button" onClick={back} className={icon} style={btn} aria-label={t('Voltar')}><ArrowLeft size={18} /></button>}
          <h2 className="flex-1 min-w-0 truncate text-[14px] font-bold uppercase tracking-wider">{title}</h2>
          <button type="button" onClick={onClose} className={icon} style={btn} aria-label={t('Fechar')}><X size={18} /></button>
        </header>
        {DEMO && <p className="text-[11px] mb-3 p-2 rounded-sm" style={card}>{t('TESTE: simulação sem ligação ao PC. Ao recarregar a página, volta ao acesso inicial.')}</p>}
        {msg && <p role="alert" className="text-[12px] mb-3 p-2 rounded-sm font-bold" style={card}>⚠ {msg}</p>}

        {view === 'login' && <LoginCofre error={msg} onClose={onClose} onLogin={async (name, pass) => { const r = await login(name, pass); setMsg(''); done({ typed: name, ...r }); }} />}
        {(view === 'setup' || view === 'change') && <div className="pt-6"><AccessForm key={view} mode={view} name={view === 'change' ? data?.name : view === 'setup' ? typed : ''} onDone={done} /></div>}

        {view === 'list' && cur && <>
          <Player kind="video" srcKey={cur.id} load={() => streamUrl(cur.id)} title={cleanTitle(cur.name)} startAt={pos[cur.id]?.[0] || 0}
            onProgress={(p, d, force) => { last.current = [cur.id, p, d]; const n = Date.now(); if (force || n - lastSave.current > 5000) { lastSave.current = n; savePos(cur.id, p, d); } }}
            hasNext={at >= 0 && at < queue.length - 1} hasPrev={at > 0} nextTitle={queue[at + 1] && cleanTitle(queue[at + 1].name)}
            onNext={() => play(queue[at + 1])} onPrev={() => play(queue[at - 1])} onBack={back} onHome={() => play(null)} panelLabel={t('Episódios')}
            panel={() => (
              <div className="flex flex-col gap-1.5 overflow-y-auto hotbar-scroll h-full">
                {queue.map((v) => { const on = v.id === cur.id; return (
                  <button key={v.id} type="button" aria-current={on || undefined} onClick={() => { if (!on) play(v); }} className="flex items-center gap-2 px-3 py-2 rounded text-[12px] text-left shrink-0" style={row(on)}>
                    {on ? <Play size={12} fill="currentColor" className="shrink-0" /> : <span className="w-3 shrink-0" />}
                    <span className="flex-1 min-w-0 truncate">{cleanTitle(v.name)}</span>{pos[v.id] && <span className="text-[10px] opacity-60 shrink-0">{fmtTime(pos[v.id][0])}</span>}
                  </button>); })}
              </div>
            )} />
          <button type="button" onClick={() => setAv(!av)} aria-expanded={av} className="mt-3 w-full h-11 rounded-sm text-[12px] font-bold uppercase tracking-wider flex items-center justify-center gap-2" style={btn}><MessageSquare size={14} /> {t('Áudio & Legendas')}</button>
          {av && !ui.full && <div className="mt-2 p-3 rounded-md text-[12px]" style={{ background: '#121412', border: '1px solid #2A2E2A', color: '#e8e8e8' }}><AvPicker ui={ui} setAudio={playerCtl.setAudio} setSubIdx={playerCtl.setSubIdx} /></div>}
          <button type="button" onClick={vlc} className="mt-3 w-full h-11 rounded-sm text-[12px] font-bold uppercase tracking-wider flex items-center justify-center gap-2" style={btn}><ExternalLink size={14} /> {t('Abrir no VLC')}</button>
          <p className="text-[11px] mt-2" style={{ color: 'rgb(var(--c) / 0.7)' }}>{t('Se o vídeo não tocar aqui (acontece com alguns .mkv e .avi), abre-o no VLC.')}</p>
        </>}
      </div>}
      {toast && !catalog && <p role="status" className="fixed left-3 right-3 bottom-4 z-[95] mx-auto max-w-md p-3 rounded-sm text-[12px] text-center" style={{ ...card, background: 'rgb(var(--cd))' }}>{toast.text}</p>}
    </div>, document.body);
}
