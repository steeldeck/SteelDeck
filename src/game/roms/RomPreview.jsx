// Pré-visualização da ROM escolhida na Biblioteca ROM — o mesmo padrão dos "Jogos da casa": tocar num cartão escolhe o
// jogo e mostra a demonstração e os detalhes; ▶ JOGAR (ou tocar outra vez no cartão) abre o jogo.
// O que aparece no ecrã, por ordem de preferência:
//  1. DEMO REAL: o próprio jogo a correr no emulador, sem som e sem controlos (ecrã de título / modo demo do jogo).
//     Arranca sozinha nos sistemas leves (GBA até 32 MB, os outros até 8 MB); nos pesados (N64, PlayStation, arcadas) há um botão.
//     Sem resposta em 30 s fica "indisponível" (ROM que o núcleo não abre) em vez de ficar presa a "arrancar".
//  2. IMAGEM REAL: o ecrã do jogo captado da última vez que foi jogado ou da demo real (guardado no aparelho).
//  3. CAPA PERSONALIZADA escolhida na galeria (armazém 'covers').
//  4. DEMO GERADA: animação feita a partir do nome e do sistema, só enquanto não há imagem real.
import React, { useEffect, useRef, useState } from 'react';
import { Play, X, Bookmark, Clock, HardDrive, Gamepad2, AlertTriangle, CalendarDays, Square, Tv, ImagePlus, Keyboard } from 'lucide-react';
import { SYSTEM } from './systems';
import { SYS_HUE, SHORT, familyOf, GENRE_LABEL } from './romArt';
import { makeRomDemo, W, H } from './romDemo';
import { EmulatorBridge } from './bridge';
import { getRomFile, getBios, getRomShot, setRomShot, getRomCover } from './library';
import { usableShot } from './images';
import { t } from '@/i18n';
import { IS_ARTIFACT } from '@/api/base44Client';

// sistemas leves: a demo real arranca sozinha ao escolher (ROM até 8 MB)
const LIGHT = new Set(['nes', 'snes', 'gb', 'gba', 'gg', 'sms', 'md', 'pce', 'atari2600', 'a7800', 'lynx', 'ngp', 'ws', 'vb', 's32x', 'zx']);
const AUTO_MAX = { gba: 32 }; // MB: os cartuchos GBA chegam a 32 MB e o mGBA abre-os sem esforço; os outros ficam nos 8 MB
const autoLive = (rom) => LIGHT.has(rom.system) && (rom.size || 0) <= (AUTO_MAX[rom.system] || 8) * 1048576;
const LIVE_TIMEOUT = 30000; // sem arrancar neste tempo: o núcleo não abriu a ROM
const SHOT_TRIES = [6, 12, 20, 30]; // segundos: tenta até ter uma captura que sirva (os primeiros segundos são logótipos/ecrã preto)

const fmtSize = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const fmtDate = (ms) => (ms ? new Date(ms).toLocaleDateString('pt-PT') : '—');
const fmtDur = (s) => { const m = Math.round((s || 0) / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`; };
// cor do tema da app (variável --c, "r g b") para o texto da demonstração
const themeColor = (el) => { const v = el && getComputedStyle(el).getPropertyValue('--c').trim(); return v ? `rgb(${v.split(/[\s,]+/).join(',')})` : '#f5b82e'; };

/** Demonstração animada da ROM. Pára fora do ecrã, com a app escondida e com "reduzir movimento"; limpa tudo ao trocar. */
function RomDemo({ rom, onGenre }) {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current; const ctx = cv?.getContext('2d'); if (!ctx) return undefined;
    const demo = makeRomDemo(rom, themeColor(cv)); onGenre?.(demo.genre);
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const t0 = performance.now(); let raf = 0; let last = 0; let visible = true;
    demo.draw(ctx, reduce ? 6 : 0); // primeiro quadro já: nunca fica à vista a ROM anterior
    const frame = (now) => { raf = 0; if (now - last >= 33) { last = now; demo.draw(ctx, (now - t0) / 1000); } loop(); }; // ~30 fps
    const loop = () => { if (!raf && visible && !document.hidden && !reduce) raf = requestAnimationFrame(frame); };
    const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; };
    const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) loop(); else stop(); }) : null;
    io?.observe(cv);
    const onVis = () => (document.hidden ? stop() : loop());
    document.addEventListener('visibilitychange', onVis);
    loop();
    return () => { stop(); io?.disconnect(); document.removeEventListener('visibilitychange', onVis); };
  }, [rom.id, rom.name, rom.system]); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} width={W} height={H} className="block w-full" style={{ aspectRatio: `${W} / ${H}`, imageRendering: 'pixelated', background: '#000' }} role="img" aria-label={t('Demonstração de {n}', { n: rom.name })} />;
}

// imagem real (captada) ou, sem ela, a capa personalizada; URL temporário libertado ao trocar
function useRomImage(rom, hasCover, coverRev) {
  const [img, setImg] = useState(null); // { url, real }
  useEffect(() => {
    let tmp = null; let dead = false;
    const use = (src, real) => {
      if (src instanceof Blob) { tmp = URL.createObjectURL(src); setImg({ url: tmp, real }); return true; }
      if (typeof src === 'string' && /^(data:image\/|blob:|https?:\/\/|\.?\/)/i.test(src)) { setImg({ url: src, real }); return true; }
      return false;
    };
    (async () => {
      let shot = rom.hasShot ? await getRomShot(rom.id) : null; if (dead) return;
      if (shot && !(await usableShot(shot))) shot = null; // captura antiga preta/de uma cor: não conta
      if (dead) return;
      if (use(shot, true)) return;
      const cover = hasCover ? await getRomCover(rom.id) : null; if (dead) return;
      if (!use(cover, false)) setImg(null);
    })();
    return () => { dead = true; if (tmp) URL.revokeObjectURL(tmp); };
  }, [rom.id, rom.hasShot, hasCover, coverRev]);
  return img;
}

// miniatura da capa personalizada
function useCoverUrl(id, hasCover, coverRev) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!hasCover) { setUrl(null); return undefined; }
    let tmp = null; let dead = false;
    getRomCover(id).then((b) => { if (!dead && b) { tmp = URL.createObjectURL(b); setUrl(tmp); } });
    return () => { dead = true; if (tmp) URL.revokeObjectURL(tmp); };
  }, [id, hasCover, coverRev]);
  return url;
}

/** DEMO REAL: o jogo verdadeiro no emulador, sem som e sem controlos. Pára fora do ecrã e é destruído ao trocar de ROM. */
function RomLive({ rom, onState }) {
  const host = useRef(null);
  useEffect(() => {
    let dead = false; let started = false; let vis = true; const timers = [];
    const sync = () => { if (started) bridge.pause(!(vis && !document.hidden)); };
    const bridge = new EmulatorBridge(host.current, {
      onStatus: (m) => {
        if (dead) return;
        if (m.type === 'started') {
          started = true; onState('on'); sync();
          // guarda uma imagem real do ecrã para a próxima vez (só se ainda não houver uma que sirva; ao jogar é captada outra, de dentro do jogo)
          (async () => {
            if (rom.hasShot && (await usableShot(await getRomShot(rom.id)))) return;
            if (dead) return;
            let saved = false;
            SHOT_TRIES.forEach((sec) => timers.push(setTimeout(async () => {
              if (dead || saved || document.hidden || !vis) return;
              const d = await bridge.screenshot();
              if (!dead && !saved && (await usableShot(d))) { saved = true; setRomShot(rom.id, new Blob([d], { type: 'image/png' })).catch(() => {}); }
            }, sec * 1000)));
          })();
        } else if (m.type === 'error') onState('fail', IS_ARTIFACT && /download|network|cdn/i.test(m.text) ? t('no claude.ai o motor não pode ser descarregado; no site funciona') : m.text);
        else if (m.type === 'loadfail') onState('fail', t('o motor não conseguiu abrir este jogo'));
        else if (m.type === 'romset') onState('fail', m.unknown ? t('jogo de arcada desconhecido (nome do .zip)') : t('romset de arcada incompatível ({k} ficheiros em falta)', { k: (m.missing || []).length }));
      },
    });
    bridge.muted = true; // sem som
    timers.push(setTimeout(() => { if (!dead && !started) onState('fail', t('o jogo não arrancou (ROM que este núcleo não abre, danificada ou sem a BIOS certa)')); }, LIVE_TIMEOUT));
    (async () => {
      try {
        const S = SYSTEM[rom.system] || {};
        const arcade = rom.system === 'mame' || rom.system === 'neogeo';
        const [blob, bios] = await Promise.all([getRomFile(rom.id), arcade ? getBios('neogeo') : S.bios ? getBios(rom.system) : null]);
        if (dead) return;
        if (!blob) throw new Error(t('ficheiro da ROM em falta'));
        if (S.bios?.required && !bios) throw new Error(t(S.bios.note));
        await bridge.load({ system: rom.system, name: rom.name, file: rom.file, blob, bios: bios?.blob });
      } catch (e) { if (!dead) onState('fail', e.message || String(e)); }
    })();
    const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver(([e]) => { vis = e.isIntersecting; sync(); }) : null;
    io?.observe(host.current);
    document.addEventListener('visibilitychange', sync);
    return () => { dead = true; timers.forEach(clearTimeout); io?.disconnect(); document.removeEventListener('visibilitychange', sync); bridge.destroy(); };
  }, [rom.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // a camada por cima impede toques/teclas no jogo (é só para ver)
  return <><div ref={host} className="absolute inset-0" /><div className="absolute inset-0" aria-hidden="true" /></>;
}

// moldura à volta do ecrã, conforme o tipo de máquina
function Frame({ rom, children }) {
  const h = SYS_HUE[rom.system] ?? 40; const fam = familyOf(rom.system); const label = SHORT[rom.system] || rom.system;
  if (fam === 'handheld') {
    return (
      <div className="rp-dev mx-auto max-w-md p-3 pb-2 rounded-2xl" style={{ background: `linear-gradient(160deg, hsl(${h} 25% 30%), hsl(${h} 30% 14%))`, boxShadow: '0 6px 18px rgb(0 0 0 / 0.5), inset 0 1px 0 rgb(255 255 255 / 0.15)' }}>
        <div className="rp-dev-in p-2 rounded-lg" style={{ background: '#111', boxShadow: 'inset 0 0 0 2px #000' }}>{children}</div>
        <div className="flex items-center gap-1.5 mt-1.5 px-1 text-[8px] font-bold tracking-widest" style={{ color: `hsl(${h} 60% 80%)` }}>
          <span className="w-1.5 h-1.5 rounded-full" style={{ background: '#ff3b3b', boxShadow: '0 0 6px #ff3b3b' }} /> {label}
        </div>
      </div>
    );
  }
  if (fam === 'arcade') {
    return (
      <div className="rp-dev mx-auto max-w-md rounded-md overflow-hidden" style={{ background: '#0b0b0b', boxShadow: '0 6px 18px rgb(0 0 0 / 0.5)' }}>
        <div className="px-3 py-1.5 text-center text-[11px] font-black tracking-widest truncate" style={{ background: `linear-gradient(90deg, hsl(${h} 70% 25%), hsl(${h + 40} 80% 45%), hsl(${h} 70% 25%))`, color: '#fff6c8', textShadow: `0 0 8px hsl(${h + 40} 90% 60%)` }}>{rom.name}</div>
        <div className="p-2.5">{children}</div>
        <div className="pb-1.5 text-center text-[8px] font-bold tracking-widest" style={{ color: `hsl(${h} 60% 70%)` }}>{label} · 1 CREDIT</div>
      </div>
    );
  }
  return ( // TV (consolas de sala e PlayStation)
    <div className="rp-dev mx-auto max-w-md p-2.5 rounded-xl" style={{ background: 'linear-gradient(180deg, #2a2a2a, #121212)', boxShadow: '0 6px 18px rgb(0 0 0 / 0.5), inset 0 1px 0 rgb(255 255 255 / 0.12)' }}>
      <div className="rounded-lg overflow-hidden" style={{ boxShadow: `inset 0 0 0 2px #000, 0 0 16px hsl(${h} 70% 50% / 0.25)` }}>{children}</div>
      <div className="flex items-center justify-between mt-1.5 px-1 text-[8px] font-bold tracking-widest" style={{ color: '#9a9a9a' }}>
        <span>{label}{fam === 'disc' ? ' · CD' : ''}</span><span className="w-1.5 h-1.5 rounded-full" style={{ background: '#5dff7a', boxShadow: '0 0 6px #5dff7a' }} />
      </div>
    </div>
  );
}

/**
 * Painel da ROM escolhida. Props: rom, onPlay, onClose, fav (bool), onToggleFav(e), bios (Set de sistemas com BIOS), onBios(systemId),
 * hasCover (bool), coverRev (muda ao substituir), onPickCover() abre a galeria para escolher a capa deste jogo,
 * onControls(sistema) abre o AJUSTAR CONTROLOS (PC) já no perfil do sistema deste jogo
 */
export default function RomPreview({ rom, onPlay, onClose, fav, onToggleFav, bios, onBios, hasCover, coverRev, onPickCover, onControls }) {
  const S = SYSTEM[rom.system] || {}; const img = useRomImage(rom, hasCover, coverRev); const coverUrl = useCoverUrl(rom.id, hasCover, coverRev); const [imgOk, setImgOk] = useState(true); const [genre, setGenre] = useState(null);
  useEffect(() => setImgOk(true), [img?.url]);
  // demo real: 'off' | 'loading' | 'on' | 'fail' (o painel é recriado para cada ROM, por isso o estado começa sempre do zero)
  const canLive = !!S.core && !S.isolated && !(S.bios?.required && !bios?.has(rom.system)); // PSP: só na página própria (threads)
  const [live, setLive] = useState(() => (canLive && autoLive(rom) ? 'loading' : 'off'));
  const [liveErr, setLiveErr] = useState('');
  const onLive = (st, msg) => { setLive(st); if (msg) setLiveErr(msg); };
  const ext = (rom.file || '').split('.').pop().toUpperCase();
  const needBios = S.bios?.required && !bios?.has(rom.system);
  const buttons = (S.buttons || []).map((b) => S.names?.[b] || b);
  const showImg = !!img && imgOk;
  const mode = live === 'on' ? 'live' : showImg ? (img.real ? 'shot' : 'cover') : 'gen';
  const BADGE = { live: t('Demo real'), shot: t('Imagem real'), cover: t('Capa'), gen: t('Demo gerada') };
  const box = { background: 'rgb(var(--cd) / 0.45)', border: '2px solid rgb(var(--c) / 0.3)' };
  return (
    <section id="rom-preview" className="rounded-md overflow-hidden scroll-mt-16" style={box} aria-label={t('Pré-visualização de {n}', { n: rom.name })} aria-live="polite">
      <div className="relative p-3" style={{ borderBottom: '2px solid rgb(var(--c) / 0.3)', background: 'rgb(var(--cb) / 0.8)' }}>
        <Frame rom={rom}>
          <div className="relative overflow-hidden" style={{ background: '#000' }}>
            {showImg
              ? <img src={img.url} alt={t('Imagem de {n}', { n: rom.name })} onError={() => setImgOk(false)} className="block w-full object-contain" style={{ aspectRatio: `${W} / ${H}`, background: '#000', imageRendering: img.real ? 'pixelated' : 'auto' }} />
              : <RomDemo rom={rom} onGenre={setGenre} />}
            {(live === 'loading' || live === 'on') && (
              <div className="absolute inset-0 transition-opacity duration-500" style={{ opacity: live === 'on' ? 1 : 0, background: '#000' }}><RomLive rom={rom} onState={onLive} /></div>
            )}
            {live === 'loading' && <span className="absolute bottom-1.5 left-1/2 -translate-x-1/2 text-[9px] uppercase tracking-widest px-2 py-0.5 rounded-sm whitespace-nowrap" style={{ background: 'rgb(0 0 0 / 0.75)', color: '#fff' }}>{t('A arrancar o jogo verdadeiro…')}</span>}
            <div className="absolute inset-0 pointer-events-none" style={{ background: 'repeating-linear-gradient(0deg, rgb(0 0 0 / 0.12) 0 1px, transparent 1px 3px)' }} />
          </div>
        </Frame>
        <span className="absolute top-2 left-2 text-[9px] font-bold uppercase tracking-widest px-1.5 py-0.5 rounded-sm" style={{ background: mode === 'gen' ? 'rgb(var(--cb))' : '#ffb000', color: mode === 'gen' ? 'rgb(var(--c))' : '#1a1200', border: mode === 'gen' ? '1px dashed rgb(var(--c) / 0.6)' : 'none' }}>{BADGE[mode]}</span>
        <button type="button" onClick={onClose} aria-label={t('Fechar pré-visualização')} className="absolute top-2 right-2 p-1 rounded-sm" style={{ background: 'rgb(var(--cb) / 0.8)', border: '1px solid rgb(var(--c) / 0.4)', color: 'rgb(var(--c))' }}><X size={14} /></button>
      </div>
      <div className="p-4">
        <h3 className="text-xl font-bold tracking-widest break-words" style={{ textShadow: '0 0 10px rgb(var(--c) / 0.6)' }}>{rom.name}</h3>
        <p className="text-[11px] uppercase tracking-wider mb-3" style={{ color: '#ffb000' }}>{t(S.label || rom.system)} · {ext} · {fmtSize(rom.size || 0)}</p>
        <p className="text-xs leading-relaxed mb-3" style={{ color: 'rgb(var(--c) / 0.8)' }}>
          {mode === 'live' ? t('Isto é o jogo verdadeiro a correr no emulador {c}, sem som e sem controlos: o ecrã de título e a demo do próprio jogo.', { c: S.core })
            : mode === 'shot' ? t('Imagem real do jogo, captada da última vez que foi jogado ou da demo real.')
              : mode === 'cover' ? t('A tua capa para este jogo. A imagem real aparece aqui depois de veres a demo real ou de jogares.')
                : t('Ainda não há imagem deste jogo: isto é uma animação gerada (estilo {g}), não é o jogo verdadeiro. Carrega em Ver demo real para veres o próprio jogo.', { g: t(GENRE_LABEL[genre] || 'retro') })}
        </p>
        {canLive && (
          <div className="flex flex-wrap items-center gap-2 mb-3">
            {live === 'on' || live === 'loading'
              ? <button type="button" onClick={() => setLive('off')} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-sm text-[10px] uppercase tracking-wider font-bold" style={{ background: 'rgb(var(--cb) / 0.6)', border: '1px solid rgb(var(--c) / 0.4)', color: 'rgb(var(--c))' }}><Square size={12} /> {t('Parar demo real')}</button>
              : <button type="button" onClick={() => { setLiveErr(''); setLive('loading'); }} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-sm text-[10px] uppercase tracking-wider font-bold" style={{ background: 'rgb(var(--cb) / 0.6)', border: '1px solid #ffb000aa', color: '#ffb000' }}><Tv size={12} /> {t('Ver demo real (sem som)')}</button>}
            {live === 'fail' && <span className="text-[10px]" style={{ color: '#ff6a4a' }}>{t('Demo real indisponível')}{liveErr ? `: ${liveErr}` : ''}</span>}
          </div>
        )}
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] mb-4" style={{ color: 'rgb(var(--c) / 0.8)' }}>
          <li className="flex gap-2"><Gamepad2 size={14} className="shrink-0" /> {buttons.length ? t('Botões: {b}', { b: buttons.join(' · ') }) : t('Controlos por teclado')}</li>
          <li className="flex gap-2"><Clock size={14} className="shrink-0" /> {rom.plays ? t('Jogado {n} vez(es) · {d} no total', { n: rom.plays, d: fmtDur(rom.time) }) : t('Ainda não jogado')}</li>
          <li className="flex gap-2"><CalendarDays size={14} className="shrink-0" /> {t('Importado {d}', { d: fmtDate(rom.added) })}{rom.last ? ` · ${t('última vez {d}', { d: fmtDate(rom.last) })}` : ''}</li>
          <li className="flex gap-2 min-w-0"><HardDrive size={14} className="shrink-0" /> <span className="truncate" title={rom.file}>{rom.file}</span></li>
        </ul>
        {onControls && (
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 mb-2 rounded-sm" style={{ background: 'rgb(var(--cb) / 0.8)', border: '2px solid rgb(var(--c) / 0.25)' }}>
            <span className="flex items-center gap-2 text-[10px] uppercase tracking-wider" style={{ color: 'rgb(var(--c) / 0.7)' }}><Keyboard size={14} /> {t('Teclas no PC para {s}', { s: t(S.label || rom.system) })}</span>
            <button type="button" onClick={() => onControls(rom.system)} className="px-2 py-1 rounded-sm text-[10px] uppercase tracking-wider font-bold" style={{ border: '1px solid rgb(var(--c) / 0.4)', color: 'rgb(var(--c))', background: 'rgb(var(--cb) / 0.6)' }}>
              {t('Ajustar controlos')}
            </button>
          </div>
        )}
        {(needBios || S.note) && (
          <div className="p-3 rounded-sm mb-4 text-[10px] uppercase tracking-wider" style={{ background: '#ffaa0011', border: '1px solid #ffaa0033', color: '#ffaa00bb' }}>
            <p className="flex gap-2"><AlertTriangle size={13} className="shrink-0" /> {[needBios && t(S.bios.note), S.note && t(S.note)].filter(Boolean).join(' ')}</p>
            {needBios && onBios && <button type="button" onClick={() => onBios(rom.system)} className="mt-2 px-2 py-1 rounded-sm" style={{ background: 'rgb(var(--cb) / 0.6)', border: '1px solid rgb(var(--c) / 0.3)', color: 'rgb(var(--c))' }}>{t('Importar BIOS')} ({S.bios.file})</button>}
          </div>
        )}
        <div className="flex items-center justify-between gap-3 p-3 mb-2 rounded-sm" style={{ background: 'rgb(var(--cb) / 0.8)', border: '2px solid rgb(var(--c) / 0.25)' }}>
          <span className="flex items-center gap-2 min-w-0">
            {coverUrl
              ? <img src={coverUrl} alt={t('Capa de {n}', { n: rom.name })} className="shrink-0 rounded-sm object-cover" style={{ width: 36, height: 50, border: '1px solid rgb(var(--c) / 0.4)' }} />
              : <span className="shrink-0 flex items-center justify-center rounded-sm" style={{ width: 36, height: 50, border: '1px dashed rgb(var(--c) / 0.4)', color: 'rgb(var(--c) / 0.6)' }}><ImagePlus size={15} /></span>}
            <span className="text-[10px] uppercase tracking-wider" style={{ color: 'rgb(var(--c) / 0.7)' }}>{hasCover ? t('Capa personalizada') : t('Sem capa personalizada')}</span>
          </span>
          <button type="button" onClick={onPickCover} className="shrink-0 px-2 py-1 rounded-sm text-[10px] uppercase tracking-wider font-bold" style={{ border: '1px solid rgb(var(--c) / 0.4)', color: 'rgb(var(--c))', background: 'rgb(var(--cb) / 0.6)' }}>
            {hasCover ? t('Substituir capa') : t('Escolher da galeria')}
          </button>
        </div>
        <div className="flex items-center justify-between gap-2 p-3 mb-4 rounded-sm" style={{ background: 'rgb(var(--cb) / 0.8)', border: '2px solid rgb(var(--c) / 0.25)' }}>
          <span className="flex items-center gap-2 text-[10px] uppercase tracking-wider" style={{ color: 'rgb(var(--c) / 0.7)' }}><Bookmark size={14} fill={fav ? 'currentColor' : 'none'} /> {fav ? t('Nos favoritos') : t('Fora dos favoritos')}</span>
          <button type="button" onClick={onToggleFav} aria-pressed={fav} className="px-2 py-1 rounded-sm text-[10px] uppercase tracking-wider font-bold" style={{ border: `1px solid ${fav ? '#ffc531' : 'rgb(var(--c) / 0.4)'}`, color: fav ? '#ffc531' : 'rgb(var(--c))', background: 'rgb(var(--cb) / 0.6)' }}>
            {t(fav ? 'Remover dos favoritos' : 'Adicionar aos favoritos')}
          </button>
        </div>
        <button type="button" onClick={() => onPlay(rom)} disabled={needBios} className="w-full py-3 rounded-sm text-sm font-bold tracking-widest flex items-center justify-center gap-2 disabled:opacity-50"
          style={{ background: 'rgb(var(--c))', color: 'rgb(var(--cb))', boxShadow: '0 0 16px rgb(var(--c) / 0.4)' }}>
          <Play size={15} /> {t('JOGAR')}
        </button>
        <p className="text-[10px] mt-2 text-center" style={{ color: 'rgb(var(--c) / 0.55)' }}>{t('Toca outra vez no cartão ou em JOGAR para abrir. O motor de emulação descarrega-se na primeira vez de cada sistema.')}</p>
      </div>
    </section>
  );
}
