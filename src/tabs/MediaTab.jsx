// MULTIMÉDIA — leitor MP4 (pastas com capa, episódios, progresso) e IPTV global por link M3U.
// Estado: src/media/library.js (MP4), src/media/iptv.js (M3U), src/media/mediaUi.js (ecrã e ferramentas, partilhado com o menu ≡).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Link2, FolderOpen, MoreVertical, Play, ArrowLeft, Image as ImageIcon, Pencil, FolderPlus, Trash2, Search, Globe, RefreshCw, Check, X, Film, Loader2 } from 'lucide-react';
import { useLib, loadLibrary, sortedFolders, folderVideos, addFiles, addFolderFromDirectory, canPickDir, renameFolder, removeFolder, setCategory, removeVideo, setCover, clearCover, saveProgress, videoUrl, fmtTime, fmtSize, durMin, mediaToast, MOBILE } from '@/media/library';
import { useIptv, loadIptv, setM3uUrl, forgetLink, groupByKey, channelByKey, featuredGroups, markChannel, channelSources, IPTV_DEFAULT_URL } from '@/media/iptv';
import { splitTitle } from '@/media/m3u';
import { useUi, getUi, setUi, goHome, goBack, openFolder, playVideo, openCountries, openCountry, playChannel } from '@/media/mediaUi';
import Player from '@/media/Player';
import { CineBanner, CategoryChips, NeonStrip, CineHeading, StarIcon, CameraIcon, CATEGORIES, FOLDER_CATEGORIES } from '@/media/CineHome';
import { needsExternal, openExternal } from '@/media/external';
import { ChannelList, ChannelLogo, EpisodeList, AMBER } from '@/media/Lists';
import { t } from '@/i18n';

const GREEN = '#22C55E';
const card = { background: 'rgb(var(--cd) / 0.55)', border: '1px solid rgb(var(--c) / 0.18)' };
const techBtn = { border: '1px solid rgb(var(--c) / 0.45)', color: 'rgb(var(--c))', background: 'rgb(var(--cb) / 0.4)' };
const H = ({ children, right }) => (
  <h3 className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-widest mb-2" style={{ color: 'rgb(var(--c))' }}>
    <span className="truncate">[ {children} ]</span>{right && <span className="ml-auto">{right}</span>}
  </h3>
);
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const listName = (u) => { const h = hostOf(u); if (/iptv-org/.test(h)) return 'IPTV-ORG'; return h.split('.').slice(-2, -1)[0]?.toUpperCase() || 'M3U'; };

// seletor de ficheiros (tem de abrir no gesto do utilizador)
export function pickVideos(folderId = null) {
  const i = document.createElement('input');
  i.type = 'file'; i.multiple = true; i.accept = 'video/*,image/*,.mkv,.avi,.ts,.m4v,.mov';
  i.onchange = () => { if (i.files?.length) addFiles(i.files, folderId).then((r) => mediaToast(addedText(r))).catch((e) => mediaToast(e.message, true)); };
  i.click();
}
const addedText = ({ added, videos }) => (added.length === 1 ? t('Pasta {f} adicionada.', { f: added[0].name })
  : added.length ? t('{n} pastas adicionadas.', { n: added.length })
    : videos ? t('{n} vídeo(s) novos nas pastas que já tinhas.', { n: videos }) : t('Já tinhas estas pastas: nada de novo.'));
export function addMp4Folder() {
  if (canPickDir()) addFolderFromDirectory().then((r) => r && mediaToast(addedText(r))).catch((e) => mediaToast(e.message, true));
  else pickVideos(null);
}
function pickCover(folderId) {
  const i = document.createElement('input');
  i.type = 'file'; i.accept = 'image/*';
  i.onchange = () => { const f = i.files?.[0]; if (f) setCover(folderId, f).then(() => mediaToast(t('Capa atualizada.'))).catch((e) => mediaToast(e.message, true)); };
  i.click();
}

export default function MediaTab() {
  const ui = useUi(); const lib = useLib();
  useEffect(() => { loadLibrary(); loadIptv(false); }, []);
  useEffect(() => { const f = (e) => mediaToast(e.detail, true); window.addEventListener('steeldeck:media-toast', f); return () => window.removeEventListener('steeldeck:media-toast', f); }, []);
  // ao sair da aba, o leitor é desmontado (o som para) e volta-se à biblioteca na próxima vez
  useEffect(() => () => goHome(), []);
  // Botão voltar do Android/browser: dentro de uma pasta, leitor ou IPTV regressa ao ecrã SteelCine+ (sem sair da app).
  // Enquanto não se está no ecrã inicial há uma entrada extra no histórico; o voltar retira-a e trata do regresso.
  const deep = ui.screen !== 'home' || ui.full;
  useEffect(() => {
    if (deep && !window.history.state?.sdMedia) window.history.pushState({ ...(window.history.state || {}), sdMedia: 1 }, '');
    else if (!deep && window.history.state?.sdMedia) window.history.back(); // voltou ao menu por um botão: retira a entrada
  }, [deep, ui.screen, ui.full]);
  useEffect(() => {
    const onPop = () => {
      const s = getUi();
      if (s.screen === 'home' && !s.full) return;
      if (s.full) {
        setUi({ full: false, panel: false });
        try { window.screen?.orientation?.unlock?.(); } catch { /* */ }
        if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
        return;
      }
      goHome();
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (window.history.state?.sdMedia) window.history.back(); // ao sair da aba não deixa a entrada pendurada
    };
  }, []);
  // Esc / botão voltar do teclado
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape' && ui.screen !== 'home' && !ui.full && !document.querySelector('[data-hotbar-menu]')) goBack(); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [ui.screen, ui.full]);

  return (
    <div className="p-3 pb-28 max-w-3xl mx-auto" style={{ color: 'rgb(var(--c))' }}>
      {lib.busy && (
        <div className="mb-3 p-2 rounded-sm text-[11px]" style={card} role="status">
          <p className="mb-1 uppercase tracking-wider">{lib.busy.text} {lib.busy.pct}%</p>
          <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'rgb(var(--c) / 0.15)' }}><div className="h-full" style={{ width: `${lib.busy.pct}%`, background: AMBER, transition: 'width .2s' }} /></div>
        </div>
      )}
      {ui.screen === 'home' && <Home />}
      {ui.screen === 'folder' && <FolderView />}
      {ui.screen === 'video' && <VideoScreen />}
      {ui.screen === 'countries' && <Countries />}
      {ui.screen === 'country' && <CountryView />}
      {ui.screen === 'live' && <LiveScreen />}
      {lib.toast && (
        <div className="fixed left-1/2 -translate-x-1/2 bottom-36 z-[80] px-3 py-2 rounded-sm text-[11px] max-w-[90vw]" role="status"
          style={{ background: '#121412f2', border: `1px solid ${lib.toast.err ? '#EF4444' : AMBER}`, color: lib.toast.err ? '#fca5a5' : '#f3f3f3' }}>{lib.toast.text}</div>
      )}
    </div>
  );
}

// ================= ECRÃ 1: BIBLIOTECA & IPTV =================
function Home() {
  const lib = useLib(); const iptv = useIptv(); const ui = useUi();
  const folders = sortedFolders(lib);
  const cat = ui.cat || 'all';
  const shown = cat === 'all' ? folders : folders.filter((f) => f.category === cat);
  const linkRef = useRef(null);
  useEffect(() => { if (ui.linkEdit) setTimeout(() => linkRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80); }, [ui.linkEdit]);
  const counts = Object.fromEntries(FOLDER_CATEGORIES.map((c) => [c.id, folders.filter((f) => f.category === c.id).length]));
  const catLabel = CATEGORIES.find((c) => c.id === cat)?.label || 'Em cartaz';
  return (
    <>
      <CineBanner onAddFolder={addMp4Folder} onLink={() => setUi({ linkEdit: !ui.linkEdit })} linkOpen={ui.linkEdit} />
      <CategoryChips value={cat} onChange={(c) => setUi({ cat: c })} counts={counts} />
      <NeonStrip />

      {cat !== 'live' && (
        <section className="mb-6">
          <CineHeading icon={StarIcon} right={shown.length ? t('{n} títulos', { n: shown.length }) : null}>{cat === 'all' ? t('Em cartaz') : t(catLabel)}</CineHeading>
          <div className="grid grid-cols-2 min-[520px]:grid-cols-3 gap-3">
            {shown.map((f) => <FolderCard key={f.id} f={f} count={lib.videos.filter((v) => v.folderId === f.id).length} />)}
            <button type="button" onClick={addMp4Folder} className="rounded-sm flex flex-col items-center justify-center gap-2 text-[11px] uppercase tracking-wider font-bold"
              style={{ aspectRatio: '2 / 3.4', border: '2px dashed rgb(var(--c) / 0.45)', color: 'rgb(var(--c))', background: 'repeating-linear-gradient(135deg, rgb(var(--cd)) 0 14px, rgb(var(--c) / 0.05) 14px 28px)' }}>
              <FolderPlus size={34} /> {t('Adicionar pasta SteelCine+')}
            </button>
          </div>
          {MOBILE && canPickDir() && <button type="button" onClick={() => pickVideos(null)} className="block text-left text-[11px] mt-2 py-2 underline decoration-dotted" style={{ color: 'rgb(var(--c) / 0.8)' }}>{t('A pasta não abre? Escolhe os vídeos e as capas (são copiados para a app)')}</button>}
          {!canPickDir() && folders.length === 0 && <p className="text-[10px] mt-2" style={{ color: 'rgb(var(--c) / 0.7)' }}>{t('Escolhe os vídeos e as capas: são copiados para a app, separados por filme ou série, e ficam disponíveis offline.')}</p>}
          {cat !== 'all' && folders.length > 0 && !shown.length && <p className="text-[10px] mt-2" style={{ color: 'rgb(var(--c) / 0.7)' }}>{t('Nenhuma pasta nesta categoria. Usa ⋮ > Categoria numa pasta.')}</p>}
        </section>
      )}

      {(cat === 'all' || cat === 'live') && (
        <section ref={linkRef}>
          <CineHeading icon={CameraIcon} right={iptv.status === 'loading' || iptv.status === 'refreshing' ? <Loader2 size={13} className="animate-spin" /> : t('{n} canais', { n: iptv.channels.length })}>{t('TV ao vivo')} · SatWave</CineHeading>
          <button type="button" onClick={() => setUi({ linkEdit: !ui.linkEdit })} className="block w-full text-left text-[10px] truncate mb-2 underline decoration-dotted" style={{ color: 'rgb(var(--c) / 0.7)' }}>{iptv.url || t('Sem link M3U — toca para adicionar')}{iptv.extras?.length ? ` + ${t('{n} listas extra', { n: iptv.extras.length })}` : ''}</button>
          {ui.linkEdit && <LinkEditor />}
          <IptvHome />
        </section>
      )}
    </>
  );
}

function FolderCard({ f, count }) {
  const [menu, setMenu] = useState(false);
  const act = (fn) => () => { setMenu(false); fn(); };
  return (
    <div className="relative rounded-sm overflow-hidden flex flex-col" style={card}>
      <button type="button" onClick={() => openFolder(f.id)} className="block w-full" style={{ aspectRatio: '2 / 3' }} aria-label={f.name}>
        {f.cover ? <img src={f.cover} alt="" className="w-full h-full object-cover" /> : (
          <span className="w-full h-full flex items-center justify-center" style={{ background: 'rgb(var(--c) / 0.06)' }}><FolderOpen size={46} style={{ color: 'rgb(var(--c) / 0.55)' }} /></span>
        )}
      </button>
      <div className="flex items-start gap-1 px-2 py-1.5" style={{ background: '#121412', borderTop: '1px solid #2A2E2A' }}>
        <button type="button" onClick={() => openFolder(f.id)} className="flex-1 min-w-0 text-left">
          <p className="text-[12px] font-bold truncate" style={{ color: '#f0f0f0' }}>{f.name}</p>
          <p className="text-[10px]" style={{ color: 'rgb(var(--c) / 0.6)' }}>{t('{n} Episódios', { n: count })} • SteelCine+</p>
        </button>
        <button type="button" onClick={() => setMenu((m) => !m)} className="p-1 -mr-1" aria-label={t('Opções da pasta')} aria-expanded={menu} style={{ color: '#ddd' }}><MoreVertical size={15} /></button>
      </div>
      {menu && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setMenu(false)} />
          <div className="absolute right-1 bottom-11 z-50 flex flex-col min-w-[180px] rounded-sm overflow-hidden text-[11px]" style={{ background: '#121412', border: '1px solid #2A2E2A' }} role="menu">
            {[
              [ImageIcon, f.cover ? t('Alterar imagem de capa') : t('Definir imagem de capa'), () => pickCover(f.id)],
              ...(f.cover ? [[X, t('Remover capa'), () => clearCover(f.id)]] : []),
              [Pencil, t('Renomear pasta'), () => { const n = prompt(t('Novo nome da pasta'), f.name); if (n) renameFolder(f.id, n); }],
              ...(f.kind !== 'handle' ? [[Plus, t('Adicionar mais vídeos'), () => pickVideos(f.id)]] : []),
              [Trash2, t('Remover pasta'), () => { if (confirm(t('Remover {f}? Os vídeos copiados para a app são apagados (os originais ficam).', { f: f.name }))) removeFolder(f.id); }, '#EF4444'],
            ].map(([Icon, label, fn, color]) => (
              <button key={label} type="button" role="menuitem" onClick={act(fn)} className="flex items-center gap-2 px-3 py-2 text-left hover:bg-white/5" style={{ color: color || '#e8e8e8', borderBottom: '1px solid #1f221f' }}><Icon size={13} /> {label}</button>
            ))}
            <p className="px-3 pt-2 pb-1 text-[9px] uppercase tracking-wider" style={{ color: '#a8a8a8' }}>{t('Categoria')}</p>
            <div className="flex flex-wrap gap-1 px-2 pb-2">
              {FOLDER_CATEGORIES.map((c) => (
                <button key={c.id} type="button" onClick={act(() => setCategory(f.id, f.category === c.id ? null : c.id))} className="px-2 py-1 rounded-full text-[10px]"
                  style={{ border: `1px solid ${f.category === c.id ? AMBER : '#3a3e3a'}`, color: f.category === c.id ? AMBER : '#e8e8e8' }}>{t(c.label)}</button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function LinkEditor() {
  const iptv = useIptv();
  const [v, setV] = useState(iptv.url);
  const [err, setErr] = useState('');
  const save = async (u) => { setErr(''); try { await setM3uUrl(u); setUi({ linkEdit: false }); } catch (e) { setErr(e.message); } };
  return (
    <div className="p-2 rounded-sm mb-3" style={card}>
      <div className="flex items-center gap-2 p-2 rounded-sm mb-2" style={techBtn}>
        <Link2 size={13} className="shrink-0" />
        <input value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save(v)} placeholder="https://…/lista.m3u" inputMode="url" aria-label={t('Link M3U')} className="flex-1 min-w-0 bg-transparent outline-none text-[11px]" style={{ color: 'rgb(var(--c))' }} />
        <button type="button" onClick={() => save(v)} aria-label={t('Guardar')}><Check size={14} /></button>
      </div>
      {err && <p className="text-[10px] mb-2" style={{ color: '#EF4444' }}>{err}</p>}
      <div className="flex flex-wrap gap-1.5">
        {[IPTV_DEFAULT_URL, ...iptv.links.filter((l) => l !== IPTV_DEFAULT_URL)].map((l) => (
          <span key={l} className="flex items-center gap-1 pl-2 pr-1 py-1 rounded-full text-[10px]" style={{ border: `1px solid ${l === iptv.url ? AMBER : 'rgb(var(--c) / 0.25)'}`, color: l === iptv.url ? AMBER : 'rgb(var(--c) / 0.8)' }}>
            <button type="button" onClick={() => { setV(l); save(l); }} className="max-w-[200px] truncate">{l === IPTV_DEFAULT_URL ? `${t('Padrão')} (iptv-org)` : hostOf(l) + new URL(l).pathname.slice(-18)}</button>
            {l !== IPTV_DEFAULT_URL && <button type="button" onClick={() => forgetLink(l)} aria-label={t('Esquecer link')}><X size={11} /></button>}
          </span>
        ))}
      </div>
    </div>
  );
}

function CountryCard({ g, onClick }) {
  return (
    <button type="button" onClick={onClick} className="flex items-center gap-2 p-2 rounded-sm text-left" style={card}>
      <span className="text-[26px] leading-none shrink-0" aria-hidden="true">{g.flag}</span>
      <span className="min-w-0">
        <span className="block text-[12px] font-bold truncate" style={{ color: 'rgb(var(--c))' }}>{g.name}</span>
        <span className="block text-[10px]" style={{ color: 'rgb(var(--c) / 0.6)' }}>({t('{n} canais', { n: g.channels.length })})</span>
      </span>
    </button>
  );
}

function IptvState() {
  const iptv = useIptv();
  if (!iptv.url && !iptv.extras?.length) return <p className="text-[11px] p-3 rounded-sm" style={card}>{t('Adiciona um link M3U (aqui ou em Definições > SatWave) para veres os canais.')}</p>;
  if (iptv.status === 'loading') return <p className="flex items-center gap-2 text-[11px] p-3 rounded-sm" style={card}><Loader2 size={13} className="animate-spin" /> {t('A descarregar e a ler a lista M3U…')}</p>;
  if (iptv.status === 'error') return (
    <div className="p-3 rounded-sm text-[11px]" style={{ border: '1px solid #EF4444', background: '#EF444414', color: '#fca5a5' }} role="alert">
      <p className="mb-2">⚠ {iptv.error}</p>
      <button type="button" onClick={() => loadIptv(true)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-sm font-bold uppercase tracking-wider" style={{ border: `1px solid ${AMBER}`, color: AMBER }}><RefreshCw size={12} /> [ {t('SINAL INDISPONÍVEL - TENTAR NOVAMENTE')} ]</button>
    </div>
  );
  return null;
}

function IptvHome() {
  const iptv = useIptv();
  const st = <IptvState />;
  if (!iptv.groups.length) return st;
  return (
    <>
      {iptv.error && <p className="text-[10px] mb-2" style={{ color: '#fca5a5' }}>⚠ {iptv.error} — {t('a mostrar a cópia guardada')}</p>}
      <div className="grid grid-cols-2 gap-2 mb-2">
        {featuredGroups(iptv).map((g) => <CountryCard key={g.key} g={g} onClick={() => openCountry(g.key)} />)}
      </div>
      <button type="button" onClick={openCountries} className="w-full flex items-center justify-center gap-2 py-2 rounded-sm text-[11px] font-bold uppercase tracking-wider" style={techBtn}>
        <Globe size={13} /> [ {t('VER TODOS OS PAÍSES')} ] <span className="opacity-60">({iptv.groups.length})</span>
      </button>
      <p className="text-[9px] mt-1 text-right" style={{ color: 'rgb(var(--c) / 0.45)' }}>{t('{n} canais', { n: iptv.channels.length })} • {iptv.updatedAt ? new Date(iptv.updatedAt).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' }) : ''}</p>
    </>
  );
}

const Back = ({ label, onClick = goBack }) => (
  <button type="button" onClick={onClick} className="flex items-center gap-1.5 mb-3 text-[11px] uppercase tracking-wider" style={{ color: 'rgb(var(--c) / 0.8)' }}><ArrowLeft size={14} /> {label}</button>
);

// ================= PASTA: lista de episódios =================
function FolderView() {
  const lib = useLib(); const ui = useUi();
  const f = lib.folders.find((x) => x.id === ui.folderId);
  const vids = folderVideos(ui.folderId, lib);
  if (!f) return <Back label={t('Biblioteca')} onClick={goHome} />;
  const done = (v) => v.duration && v.pos >= v.duration - 15;
  let last = vids.find((v) => v.id === f.lastVideoId);
  if (last && done(last)) last = vids[vids.indexOf(last) + 1] || last; // acabou: sugere o seguinte
  if (!last) last = vids.find((v) => !done(v)) || vids[0];
  const resume = last && last.pos > 5 && (!last.duration || last.pos < last.duration - 15) ? last.pos : 0;
  return (
    <>
      <Back label={t('Biblioteca')} onClick={goHome} />
      <div className="flex gap-3 mb-3">
        <div className="w-20 shrink-0 rounded-sm overflow-hidden" style={{ ...card, aspectRatio: '2 / 3' }}>
          {f.cover ? <img src={f.cover} alt="" className="w-full h-full object-cover" /> : <span className="w-full h-full flex items-center justify-center"><FolderOpen size={28} style={{ color: 'rgb(var(--c) / 0.5)' }} /></span>}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-[14px] font-bold uppercase tracking-wider break-words">{f.name}</h2>
          <p className="text-[10px] mb-2" style={{ color: 'rgb(var(--c) / 0.6)' }}>{t('{n} Episódios', { n: vids.length })} • SteelCine+{f.kind === 'handle' ? ` • ${t('pasta ligada')}` : ''}</p>
          {last && (
            <button type="button" onClick={() => playVideo(f.id, last.id, resume)} className="flex items-center gap-1.5 px-3 py-2 rounded-sm text-[11px] font-bold uppercase tracking-wider" style={{ border: `1px solid ${AMBER}`, color: AMBER, background: `${AMBER}14` }}>
              <Play size={12} fill={AMBER} /> [ {resume ? t('CONTINUAR A VER') : t('VER AGORA')} ]
            </button>
          )}
          {last && resume > 0 && <p className="text-[10px] mt-1 truncate" style={{ color: 'rgb(var(--c) / 0.6)' }}>{last.title} • {fmtTime(resume)}</p>}
        </div>
      </div>
      <H right={f.kind !== 'handle' ? <button type="button" onClick={() => pickVideos(f.id)} className="flex items-center gap-1 text-[10px] font-normal" style={{ color: 'rgb(var(--c) / 0.8)' }}><Plus size={12} /> {t('Vídeos')}</button> : null}>{t('EPISÓDIOS')}</H>
      <div className="flex flex-col gap-2">
        {vids.map((v) => {
          const p = v.duration ? Math.min(100, (v.pos / v.duration) * 100) : 0;
          return (
            <div key={v.id} className="flex items-center gap-2 p-1.5 rounded-sm" style={{ ...card, borderColor: v.id === f.lastVideoId ? `${AMBER}88` : card.border.split(' ').slice(2).join(' ') }}>
              <button type="button" onClick={() => playVideo(f.id, v.id, v.duration && v.pos < v.duration - 15 ? v.pos : 0)} className="relative w-28 shrink-0 rounded-sm overflow-hidden" style={{ aspectRatio: '16 / 9', background: '#000' }} aria-label={v.title}>
                {v.thumb ? <img src={v.thumb} alt="" className="w-full h-full object-cover" /> : <Film size={20} className="absolute inset-0 m-auto" style={{ color: '#666' }} />}
                {p > 0 && <span className="absolute left-0 bottom-0 h-1" style={{ width: `${p}%`, background: AMBER }} />}
              </button>
              <button type="button" onClick={() => playVideo(f.id, v.id, v.duration && v.pos < v.duration - 15 ? v.pos : 0)} className="flex-1 min-w-0 text-left">
                <p className="text-[12px] leading-tight line-clamp-2" style={{ color: 'rgb(var(--c))' }}>{v.title}</p>
                <p className="text-[10px] mt-0.5" style={{ color: 'rgb(var(--c) / 0.6)' }}>{v.duration ? fmtTime(v.duration) : '--:--'}{v.size ? ` • ${fmtSize(v.size)}` : ''}{p >= 95 ? ` • ${t('visto')}` : p > 0 ? ` • ${Math.round(p)}%` : ''}</p>
              </button>
              <button type="button" onClick={() => { if (confirm(t('Remover {f} da pasta?', { f: v.title }))) removeVideo(v.id); }} className="p-1.5 shrink-0" aria-label={t('Remover vídeo')} style={{ color: 'rgb(var(--c) / 0.5)' }}><Trash2 size={13} /></button>
            </div>
          );
        })}
        {!vids.length && <p className="text-[11px] p-3 rounded-sm" style={card}>{t('Pasta vazia.')} {f.kind !== 'handle' && <button type="button" className="underline" onClick={() => pickVideos(f.id)}>{t('Adicionar vídeos')}</button>}</p>}
      </div>
    </>
  );
}

// ================= ECRÃ 2: LEITOR MP4 VERTICAL =================
function VideoScreen() {
  const lib = useLib(); const ui = useUi();
  const f = lib.folders.find((x) => x.id === ui.folderId);
  const vids = folderVideos(ui.folderId, lib);
  const i = vids.findIndex((v) => v.id === ui.videoId);
  const v = vids[i];
  if (!v) return <Back label={t('Pasta')} />;
  const next = vids[i + 1];
  const upcoming = vids.slice(i + 1, i + 11);
  return (
    <div className="-mx-3 -mt-3">
      <Player kind="video" srcKey={v.id} load={() => videoUrl(v)} title={v.title} startAt={ui.startAt}
        onProgress={(pos, dur, force) => saveProgress(v.id, pos, dur, force)}
        onNext={() => next && playVideo(f.id, next.id, 0)} hasNext={!!next} nextTitle={next?.title}
        onPrev={() => i > 0 && playVideo(f.id, vids[i - 1].id, 0)} hasPrev={i > 0}
        onBack={goBack} panelLabel={t('Episódios')}
        panel={(close) => <EpisodeList onPick={close} max={9999} />} />
      <div className="px-3 pt-3">
        <h2 className="text-[13px] font-bold uppercase tracking-wide leading-snug mb-3" style={{ color: 'rgb(var(--c))' }}>{f?.name} - <span style={{ color: 'rgb(var(--c))' }}>{v.title}</span></h2>
        <H>{t('PRÓXIMOS EPISÓDIOS')}</H>
        {upcoming.length ? (
          <div className="flex gap-2 overflow-x-auto pb-2 no-scrollbar">
            {upcoming.map((x) => (
              <button key={x.id} type="button" onClick={() => playVideo(f.id, x.id, 0)} className="w-32 shrink-0 rounded-sm overflow-hidden text-left" style={card}>
                <span className="block relative" style={{ aspectRatio: '16 / 9', background: '#000' }}>{x.thumb ? <img src={x.thumb} alt="" className="w-full h-full object-cover" /> : <Film size={18} className="absolute inset-0 m-auto" style={{ color: '#666' }} />}</span>
                <span className="block px-1.5 py-1">
                  <span className="block text-[11px] leading-tight line-clamp-2" style={{ color: 'rgb(var(--c))' }}>{x.title}</span>
                  <span className="block text-[9px]" style={{ color: 'rgb(var(--c) / 0.6)' }}>{durMin(x.duration)}</span>
                </span>
              </button>
            ))}
          </div>
        ) : <p className="text-[11px]" style={{ color: 'rgb(var(--c) / 0.6)' }}>{t('É o último vídeo da pasta.')}</p>}
        <p className="text-[10px] mt-2" style={{ color: 'rgb(var(--c) / 0.5)' }}>{t('Toca em ≡ para episódios, áudio, legendas, velocidade e bloqueio.')}</p>
      </div>
    </div>
  );
}

// ================= PAÍSES =================
function Countries() {
  const iptv = useIptv();
  const [q, setQ] = useState('');
  const list = useMemo(() => { const n = q.trim().toLowerCase(); return n ? iptv.groups.filter((g) => g.name.toLowerCase().includes(n)) : iptv.groups; }, [iptv.groups, q]);
  return (
    <>
      <Back label={t('Biblioteca')} onClick={goHome} />
      <H>{t('TODOS OS PAÍSES')} ({iptv.groups.length})</H>
      <label className="flex items-center gap-2 px-2 py-2 rounded-sm mb-3" style={techBtn}>
        <Search size={13} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Procurar país…')} className="flex-1 min-w-0 bg-transparent outline-none text-[12px]" style={{ color: 'rgb(var(--c))' }} />
      </label>
      <IptvState />
      <div className="grid grid-cols-2 gap-2">
        {list.map((g) => <CountryCard key={g.key} g={g} onClick={() => openCountry(g.key)} />)}
      </div>
      {iptv.groups.length > 0 && !list.length && <p className="text-[11px]" style={{ color: 'rgb(var(--c) / 0.6)' }}>{t('Nenhum país encontrado.')}</p>}
    </>
  );
}

function CountryView() {
  const iptv = useIptv(); const ui = useUi();
  const g = groupByKey(ui.groupKey, iptv);
  if (!g) return <><Back label={t('Países')} onClick={openCountries} /><IptvState /></>;
  return (
    <>
      <Back label={t('Países')} />
      <div className="flex items-center gap-2 mb-3">
        <span className="text-[30px] leading-none">{g.flag}</span>
        <div><h2 className="text-[14px] font-bold uppercase tracking-wider">{g.name}</h2><p className="text-[10px]" style={{ color: 'rgb(var(--c) / 0.6)' }}>{t('{n} canais', { n: g.channels.length })}</p></div>
      </div>
      <H>{t('LISTA DE CANAIS')} - {g.name}</H>
      <ChannelList search max={9999} />
    </>
  );
}

// ================= ECRÃ 3: LEITOR IPTV VERTICAL =================
function LiveScreen() {
  const iptv = useIptv(); const ui = useUi();
  const g = groupByKey(ui.groupKey, iptv);
  const ch = channelByKey(ui.channelKey, iptv);
  const srcList = useMemo(() => channelSources(ch, iptv), [ch, iptv.channels]); // eslint-disable-line react-hooks/exhaustive-deps
  const [srcIdx, setSrcIdx] = useState(0); const [srcFail, setSrcFail] = useState({}); const [nonce, setNonce] = useState(0);
  useEffect(() => { setSrcIdx(0); setSrcFail({}); }, [ch?.key]);
  if (!g || !ch) return <><Back label={t('Canais')} /><IptvState /></>;
  const i = g.channels.indexOf(ch);
  const sources = srcList; const src = sources[Math.min(srcIdx, sources.length - 1)] || ch.url;
  // Player 1/2/3: se a fonte atual falhar, passa à seguinte que ainda não falhou
  const nextSource = () => {
    const failed = { ...srcFail, [srcIdx]: true }; setSrcFail(failed);
    const n = sources.findIndex((_u, k) => k > srcIdx && !failed[k]);
    if (n < 0) return false;
    setSrcIdx(n); return true;
  };
  const pickSource = (k) => { setSrcFail((f) => { const c = { ...f }; delete c[k]; return c; }); setSrcIdx(k); setNonce((x) => x + 1); };
  // anterior/seguinte saltam os canais que só abrem no VLC
  const step = (d) => { for (let k = i + d; k >= 0 && k < g.channels.length; k += d) if (!needsExternal(g.channels[k])) return g.channels[k]; return null; };
  const go = (d) => { const n = step(d); if (n) playChannel(g.key, n.key); };
  const st = splitTitle(ch.title);
  const s = ui.stats;
  const upcoming = g.channels.slice(i + 1, i + 11);
  return (
    <div className="-mx-3 -mt-3">
      <Player kind="live" srcKey={`${ch.key}#${srcIdx}#${nonce}`} url={src} title={`${g.name} - ${st.clean}`}
        onStatus={(ok) => markChannel(ch.key, ok)} onSourceFail={sources.length > 1 ? nextSource : undefined}
        onNext={() => go(1)} onPrev={() => go(-1)} hasNext={!!step(1)} hasPrev={!!step(-1)} onExternal={() => openExternal({ ...ch, url: src })}
        onBack={goBack} panelLabel={t('Canais')} badges={{ logo: ch.logo, country: g.name }}
        panel={(close) => <ChannelList onPick={close} max={9999} search />} />
      <div className="px-3 pt-3">
        <div className="flex items-center gap-2 mb-1">
          <ChannelLogo ch={ch} size={26} />
          <h2 className="flex-1 min-w-0 text-[13px] font-bold uppercase tracking-wide truncate" style={{ color: 'rgb(var(--c))' }}>{g.name} - {st.clean} {t('DIRETO')}</h2>
        </div>
        <p className="text-[10px] mb-3 tabular-nums" style={{ color: 'rgb(var(--c) / 0.7)' }}>
          {t('Sinal')}: <span style={{ color: s?.signal >= 60 ? GREEN : s?.signal >= 25 ? AMBER : '#EF4444' }}>{s ? `${s.signal}%` : '--'}</span>
          {' | '}Buffer: {s ? `${s.buf.toFixed(1)}s` : '--'}
          {' | '}{t('Categoria')}: {ch.group || t('Geral')}
          {s?.h ? ` | ${s.h}p${s.fps ? ` ${s.fps}fps` : ''}` : st.quality ? ` | ${st.quality}` : ''}
          {st.note ? ` | ${st.note}` : ''}
        </p>
        {sources.length > 1 && (
          <div className="flex gap-1.5 mb-3" role="group" aria-label={t('Fontes do canal')}>
            {sources.map((_u, k) => {
              const on = k === srcIdx; const bad = srcFail[k] && !on;
              return (
                <button key={k} type="button" onClick={() => pickSource(k)} aria-pressed={on}
                  className="flex-1 px-2 py-1.5 rounded-sm text-[10px] font-bold uppercase tracking-wider"
                  style={{ border: `1px solid ${on ? AMBER : 'rgb(var(--c) / 0.35)'}`, color: on ? '#121412' : 'rgb(var(--c))', background: on ? AMBER : 'transparent', opacity: bad ? 0.45 : 1, textDecoration: bad ? 'line-through' : 'none' }}>
                  Player {k + 1}{on ? ' ●' : bad ? ' ✕' : ''}
                </button>
              );
            })}
          </div>
        )}
        <H>{t('PRÓXIMOS CANAIS')}</H>
        {upcoming.length ? (
          <div className="flex gap-2 overflow-x-auto pb-2 no-scrollbar">
            {upcoming.map((c) => (
              <button key={c.key} type="button" onClick={() => (needsExternal(c) ? openExternal(c) : playChannel(g.key, c.key))} className="w-28 shrink-0 p-2 rounded-sm flex flex-col items-center gap-1.5 text-center" style={card}>
                <ChannelLogo ch={c} size={40} />
                <span className="text-[10px] leading-tight line-clamp-2" style={{ color: 'rgb(var(--c))' }}>{splitTitle(c.title).clean}</span>
              </button>
            ))}
          </div>
        ) : <p className="text-[11px]" style={{ color: 'rgb(var(--c) / 0.6)' }}>{t('É o último canal da lista.')}</p>}
        <p className="text-[10px] mt-2" style={{ color: 'rgb(var(--c) / 0.5)' }}>{t('Toca em ≡ para a lista de canais e zapping rápido.')}</p>
      </div>
    </div>
  );
}
