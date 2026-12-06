// AJUSTAR CONTROLOS (PC): ecrã de configuração de teclas, rato e comando, aberto pelo menu ≡ da aba Jogo ou pelo
// botão "Ajustar controlos" do jogo escolhido. Perfis: GERAL (todos os sistemas) e um por sistema (NES, Game Boy, GBA,
// Mega Drive…), com os botões e os nomes dessa consola; o que não se muda num sistema segue o GERAL.
// Grelha por secções (movimento, botões extra, sistema/emulador, interface), duas teclas por ação, botão do comando,
// modos SEGURAR/ALTERNAR, aviso de conflitos (com substituição), teclas reservadas bloqueadas, importar/exportar JSON,
// repor o padrão, desfazer e guardar. Perfis dos JOGOS DO STEELDECK (AtomicDrag, Guerra das Eras…, lista em ../gameKeys.js):
// as ações de cada jogo com as teclas dele (perfil 'g:<jogo>'). Grava em localStorage (bindings.js) e os jogos abertos passam a usar logo as teclas novas.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, RotateCcw, Upload, Download, Save, Undo2, Keyboard, Gamepad2, AlertTriangle, ChevronLeft, ChevronRight, Move, Undo, Smartphone } from 'lucide-react';
import { CONTROLS_KEY, CONTROLS_CHANGED, loadControlsCfg, SECTIONS, DEFAULT_KEYS, DEFAULT_PAD, DEFAULT_MODES, PAD_ACTIONS, sameContext, getAllBindings, saveBindings, keyLabel, padLabel, reservedReason } from './bindings';
import { SYSTEMS, SYSTEM } from './systems';
import { t } from '@/i18n';
import { getGame } from '../gameRemote';
import { getTouch, saveTouch, resetTouch, TOUCH_EDIT, TOUCH_GAMES } from '../touchAdjust';
import { GAME_KEYS, GAME_KEY, defaultGameKeys } from '../gameKeys';

const clone = (b) => JSON.parse(JSON.stringify(b));
const defaults = () => ({ keys: clone(DEFAULT_KEYS), pad: { ...DEFAULT_PAD }, modes: { ...DEFAULT_MODES }, sys: {}, games: {} });
const okCodes = (v) => v.filter((c) => typeof c === 'string' && c.length < 32 && !reservedReason(c)).slice(0, 2);
const BTN_ORDER = ['A', 'B', 'X', 'Y', 'L', 'R', 'L2', 'R2', 'START', 'SELECT'];
const slots = (arr) => [arr?.[0] || '', arr?.[1] || ''];
const LABEL_OF = Object.fromEntries(SECTIONS.flatMap((s) => s.actions.map(([id, label]) => [id, label])));

// valida um ficheiro importado: só ações conhecidas, teclas permitidas, botões 0–31 e modos válidos
function sanitize(obj) {
  if (!obj || typeof obj !== 'object' || !obj.keys || typeof obj.keys !== 'object') throw new Error('formato');
  const out = defaults();
  Object.keys(DEFAULT_KEYS).forEach((id) => {
    const v = obj.keys[id]; if (!Array.isArray(v)) return;
    out.keys[id] = v.filter((c) => typeof c === 'string' && c.length < 32 && !reservedReason(c)).slice(0, 2);
    if (id === 'exit' || id === 'back') { if (!out.keys[id].length) out.keys[id] = DEFAULT_KEYS[id].slice(); } // ESC de origem pode ficar
  });
  if (obj.pad && typeof obj.pad === 'object') PAD_ACTIONS.forEach((id) => { const i = obj.pad[id]; if (Number.isInteger(i) && i >= 0 && i < 32) out.pad[id] = i; else if (i === null) out.pad[id] = -1; });
  if (obj.modes && typeof obj.modes === 'object') Object.keys(DEFAULT_MODES).forEach((id) => { if (obj.modes[id] === 'hold' || obj.modes[id] === 'toggle') out.modes[id] = obj.modes[id]; });
  if (obj.sys && typeof obj.sys === 'object') {
    Object.keys(SYSTEM).forEach((sid) => {
      const o = obj.sys[sid]; if (!o || typeof o !== 'object') return; const r = {};
      if (o.keys && typeof o.keys === 'object') { r.keys = {}; Object.keys(DEFAULT_KEYS).forEach((id) => { if (Array.isArray(o.keys[id])) r.keys[id] = o.keys[id].filter((c) => typeof c === 'string' && c.length < 32 && !reservedReason(c)).slice(0, 2); }); }
      if (o.pad && typeof o.pad === 'object') { r.pad = {}; PAD_ACTIONS.forEach((id) => { const i = o.pad[id]; if (Number.isInteger(i) && i >= -1 && i < 32) r.pad[id] = i; }); }
      if (r.keys || r.pad) out.sys[sid] = r;
    });
  }
  if (obj.games && typeof obj.games === 'object') {
    GAME_KEYS.forEach(({ id: gid }) => {
      const o = obj.games[gid]; if (!o || typeof o !== 'object') return; const r = {};
      Object.keys(defaultGameKeys(gid)).forEach((a) => { if (Array.isArray(o[a])) r[a] = okCodes(o[a]); });
      if (Object.keys(r).length) out.games[gid] = r;
    });
  }
  return out;
}

export default function ControlsConfig({ onClose, inRom, onEditLayout, system }) {
  const saved = useRef(clone(getAllBindings()));
  // 'general', id do sistema ou 'g:<jogo do SteelDeck>' (abre no jogo que estiver a ser jogado)
  const [profile, setProfile] = useState(() => (system && SYSTEM[system] ? system : !inRom && getGame().inMatch && GAME_KEY[getGame().game] ? `g:${getGame().game}` : 'general'));
  const gid = profile.startsWith('g:') ? profile.slice(2) : null;
  const G = gid ? GAME_KEY[gid] : null;
  const S = !G && profile !== 'general' ? SYSTEM[profile] : null;
  const [draft, setDraft] = useState(() => clone(saved.current));
  const [tab, setTab] = useState('kb'); // 'kb' teclado e rato | 'pad' comando | 'touch' botões no ecrã tátil
  // ECRÃ TÁTIL: jogo escolhido (por omissão o que está aberto); fica guardado logo (não precisa de GUARDAR)
  const [tgame, setTgame] = useState(() => (inRom ? 'rom' : getGame().inMatch && TOUCH_GAMES.some(([g]) => g === getGame().game) ? getGame().game : 'atomicdrag'));
  const romTouch = () => { const c = loadControlsCfg(); return { opacity: c.opacity ?? 1, scale: c.scale ?? 1, screen: c.screen ?? 1 }; };
  const [touch, setTouch] = useState(() => (tgame === 'rom' ? romTouch() : getTouch(tgame)));
  const [listen, setListen] = useState(null); // { id, slot } (teclado) ou { id, pad: true }
  const [conflict, setConflict] = useState(null); // { id, slot?, code?, idx?, other, pad? }
  const [warn, setWarn] = useState('');
  const [toast, setToast] = useState(null);
  const [leaving, setLeaving] = useState(false); // confirmação de sair com alterações por guardar
  const fileRef = useRef(null); const toastT = useRef(0);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved.current);
  const say = (text, ok = true) => { setToast({ text, ok }); clearTimeout(toastT.current); toastT.current = setTimeout(() => setToast(null), 2600); };

  // enquanto este ecrã está aberto, as teclas não chegam ao jogo nem aos atalhos da app
  useEffect(() => {
    document.documentElement.dataset.sdKeycapture = '1';
    return () => { delete document.documentElement.dataset.sdKeycapture; clearTimeout(toastT.current); };
  }, []);

  // ---------- perfil: teclas efetivas (sistema por cima do GERAL) e onde se escreve ----------
  // jogo do SteelDeck: teclas de origem do jogo + as mudadas (games[jogo][ação])
  const ownG = (d) => (G && d.games && d.games[gid]) || {};
  const own = (d) => (S && d.sys && d.sys[profile]) || {};
  const effKeys = (d, id) => (G ? (ownG(d)[id] !== undefined ? ownG(d)[id] : defaultGameKeys(gid)[id]) : own(d).keys && own(d).keys[id] !== undefined ? own(d).keys[id] : d.keys[id]);
  const effPad = (d, id) => (own(d).pad && own(d).pad[id] !== undefined ? own(d).pad[id] : d.pad[id]);
  const isOwn = (id) => (G ? tab === 'kb' && ownG(draft)[id] !== undefined : !!S && ((tab === 'kb' && own(draft).keys?.[id] !== undefined) || (tab === 'pad' && own(draft).pad?.[id] !== undefined)));
  const writeKeys = (d, id, arr) => {
    if (G) { d.games = d.games || {}; d.games[gid] = { ...(d.games[gid] || {}), [id]: arr }; return; }
    if (S) { const o = (d.sys[profile] = d.sys[profile] || {}); o.keys = { ...(o.keys || {}), [id]: arr }; } else d.keys[id] = arr;
  };
  const writePad = (d, id, i) => { if (S) { const o = (d.sys[profile] = d.sys[profile] || {}); o.pad = { ...(o.pad || {}), [id]: i }; } else d.pad[id] = i; };
  const backToGeneral = (id) => setDraft((d0) => {
    const d = clone(d0);
    if (G) { const o = d.games?.[gid]; if (o) { delete o[id]; if (!Object.keys(o).length) delete d.games[gid]; } return d; }
    const o = d.sys[profile]; if (o) { if (tab === 'kb' && o.keys) delete o.keys[id]; if (tab === 'pad' && o.pad) delete o.pad[id]; } return d;
  });

  // ações deste perfil: no GERAL todas; num sistema só as direções, os botões dessa consola (com os nomes dela) e o sistema/emulador
  const sections = useMemo(() => {
    if (G) return [[{ id: 'game', title: `${t('Teclas do jogo')} · ${t(G.label)}`, raw: true, actions: G.actions.map(([id, label]) => [id, label]) }]];
    if (!S) return [SECTIONS.filter((x) => x.id === 'move' || x.id === 'pad'), SECTIONS.filter((x) => x.id === 'system'), SECTIONS.filter((x) => x.id === 'ui')];
    const name = (b) => { const n = S.names?.[b]; return n && n !== b ? `${t('Botão')} ${n} (${b})` : `${t('Botão')} ${b}`; };
    const move = SECTIONS.find((x) => x.id === 'move');
    const btns = BTN_ORDER.filter((b) => S.buttons.includes(b)).map((b) => [b, name(b), null, true]);
    const actions = [...move.actions.filter(([id]) => ['up', 'down', 'left', 'right'].includes(id)), ...btns, ...(S.buttons.includes('A') ? [move.actions.find(([id]) => id === 'turbo')] : [])];
    return [[{ ...move, title: `${t('Comando')} · ${t(S.label)}`, raw: true, actions }], [SECTIONS.find((x) => x.id === 'system')]];
  }, [profile]); // eslint-disable-line react-hooks/exhaustive-deps
  const scope = useMemo(() => sections.flat().flatMap((x) => x.actions.map((a) => a[0])), [sections]);
  const labelOf = (id) => { for (const sec of sections.flat()) { const a = sec.actions.find((x) => x[0] === id); if (a) return a[3] ? a[1] : t(a[1]); } return t(LABEL_OF[id] || id); };

  // ---------- atribuir ----------
  const setKey = (d, id, slot, code) => { const s = slots(effKeys(d, id)); s[slot] = code; let arr = s.filter((c, i) => c || i === 0).slice(0, 2); if (!arr[0] && arr[1]) arr = [arr[1]]; writeKeys(d, id, arr); };
  const whoHasKey = (code, id, slot) => {
    for (const other of scope) {
      if (!G && !sameContext(other, id)) continue;
      const s = slots(effKeys(draft, other));
      for (let i = 0; i < 2; i++) if (s[i] === code && !(other === id && i === slot)) return other;
    }
    return null;
  };
  const assignKey = (id, slot, code) => {
    const why = reservedReason(code);
    if (why) { setWarn(t(why)); return false; } // continua à escuta: pode carregar noutra tecla
    const other = whoHasKey(code, id, slot);
    setListen(null); setWarn('');
    if (other) { setConflict({ id, slot, code, other }); return true; }
    setDraft((d0) => { const d = clone(d0); setKey(d, id, slot, code); return d; });
    return true;
  };
  const assignPad = (id, idx) => {
    setListen(null);
    const other = PAD_ACTIONS.find((a) => a !== id && scope.includes(a) && effPad(draft, a) === idx);
    if (other) { setConflict({ id, idx, other, pad: true }); return; }
    setDraft((d0) => { const d = clone(d0); writePad(d, id, idx); return d; });
  };
  const replace = () => {
    const c = conflict; if (!c) return;
    setDraft((d0) => {
      const d = clone(d0);
      if (c.pad) { writePad(d, c.other, -1); writePad(d, c.id, c.idx); }
      else { const s = slots(effKeys(d, c.other)); s.forEach((code, i) => { if (code === c.code) setKey(d, c.other, i, ''); }); setKey(d, c.id, c.slot, c.code); }
      return d;
    });
    setConflict(null); say(t('Tecla passada para «{a}».', { a: labelOf(conflict.id) }));
  };
  const clearSlot = (id, slot) => setDraft((d0) => { const d = clone(d0); setKey(d, id, slot, ''); return d; });

  // ---------- captura: teclado, rato e comando ----------
  useEffect(() => {
    const onKey = (ev) => {
      if (listen && !listen.pad) {
        ev.preventDefault(); ev.stopPropagation();
        if (ev.code === 'Escape') { setListen(null); setWarn(''); return; } // ESC cancela
        assignKey(listen.id, listen.slot, ev.code); return;
      }
      // o ESC/ENTER usados aqui não seguem para o jogo nem para a app (o ESC fechava o jogo por trás)
      if (conflict) { if (ev.code === 'Escape') { ev.preventDefault(); ev.stopPropagation(); setConflict(null); } else if (ev.code === 'Enter') { ev.preventDefault(); ev.stopPropagation(); replace(); } return; }
      if (listen?.pad && ev.code === 'Escape') { ev.preventDefault(); ev.stopPropagation(); setListen(null); return; }
      if (ev.code === 'Escape') { ev.preventDefault(); ev.stopPropagation(); if (leaving) setLeaving(false); else requestClose(); }
    };
    const onMouse = (ev) => {
      if (!listen || listen.pad) return;
      if (ev.button === 0) { if (!ev.target.closest('.ccfg-slot')) { setListen(null); setWarn(''); } return; } // clicar fora cancela
      ev.preventDefault(); ev.stopPropagation();
      assignKey(listen.id, listen.slot, `Mouse${ev.button}`);
    };
    const noMenu = (ev) => { if (listen && !listen.pad) ev.preventDefault(); };
    window.addEventListener('keydown', onKey, true); window.addEventListener('mousedown', onMouse, true); window.addEventListener('contextmenu', noMenu, true);
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('mousedown', onMouse, true); window.removeEventListener('contextmenu', noMenu, true); };
  });
  useEffect(() => {
    if (!listen?.pad) return undefined;
    let raf = 0; let armed = false; // espera que nenhum botão esteja premido antes de aceitar
    const poll = () => {
      raf = requestAnimationFrame(poll);
      const gp = [...(navigator.getGamepads?.() || [])].find(Boolean); if (!gp) return;
      const i = gp.buttons.findIndex((b) => b.pressed);
      if (i < 0) { armed = true; return; }
      if (armed) { cancelAnimationFrame(raf); assignPad(listen.id, i); }
    };
    raf = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(raf);
  }, [listen]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- rodapé ----------
  const doSave = () => { try { saveBindings(draft); saved.current = clone(draft); say(t('✔ Controlos guardados. Os jogos abertos já usam as teclas novas.')); return true; } catch { say(t('Não foi possível guardar neste browser.'), false); return false; } };
  const doUndo = () => { setDraft(clone(saved.current)); setListen(null); setConflict(null); say(t('Alterações desfeitas.')); };
  const doDefaults = () => {
    setListen(null); setConflict(null);
    if (G) { setDraft((d0) => { const d = clone(d0); if (d.games) delete d.games[gid]; return d; }); say(t('Teclas de origem repostas neste jogo. Carrega em GUARDAR para ficar.')); return; }
    if (S) { setDraft((d0) => { const d = clone(d0); delete d.sys[profile]; return d; }); say(t('Teclas gerais repostas neste sistema. Carrega em GUARDAR para ficar.')); return; }
    setDraft((d0) => ({ ...defaults(), sys: clone(d0.sys || {}), games: clone(d0.games || {}) })); say(t('Padrão reposto. Carrega em GUARDAR para ficar.'));
  };
  const changeProfile = (p) => { setProfile(p); setListen(null); setConflict(null); setWarn(''); };
  const doExport = () => {
    const data = { app: 'SteelDeck', kind: 'controls', version: 2, exported: new Date().toISOString(), ...draft };
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = 'steeldeck-controlos.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    say(t('Configuração exportada (steeldeck-controlos.json).'));
  };
  const onImport = async (ev) => {
    const f = ev.target.files?.[0]; ev.target.value = ''; if (!f) return;
    try { setDraft(sanitize(JSON.parse(await f.text()))); say(t('Configuração importada. Carrega em GUARDAR para ficar.')); } catch { say(t('Ficheiro de configuração inválido.'), false); }
  };
  // ---------- ECRÃ TÁTIL ----------
  const isRomT = tgame === 'rom';
  const tOpen = isRomT ? !!(inRom && onEditLayout) : getGame().game === tgame && getGame().inMatch;
  const pickT = (g) => { setTgame(g); setTouch(g === 'rom' ? romTouch() : getTouch(g)); };
  const setTouchK = (k, v) => {
    if (!isRomT) { setTouch(saveTouch(tgame, { ...touch, [k]: v })); return; }
    try { localStorage.setItem(CONTROLS_KEY, JSON.stringify({ ...loadControlsCfg(), [k]: v })); window.dispatchEvent(new Event(CONTROLS_CHANGED)); } catch { /* sem armazenamento */ }
    setTouch(romTouch());
  };
  const resetT = () => {
    if (isRomT) { ['opacity', 'scale', 'screen'].forEach((k) => setTouchK(k, 1)); } else setTouch(resetTouch(tgame));
    say(t('Botões no ecrã repostos.'));
  };
  const editOnScreen = () => {
    if (dirty) { setLeaving(true); return; }
    if (isRomT) { onEditLayout?.(); return; }
    onClose(); setTimeout(() => window.dispatchEvent(new CustomEvent(TOUCH_EDIT, { detail: { game: tgame } })), 60);
  };
  const tName = isRomT ? 'ROM' : t(TOUCH_GAMES.find(([g]) => g === tgame)?.[1] || '');
  const pct = (v) => `${Math.round(v * 100)}%`;
  const renderTouch = () => (
    <div className="ccfg-body">
      <div className="ccfg-head">
        <div>
          <p className="ccfg-cur">{t('Botões no ecrã tátil')}</p>
          <p className="ccfg-name">{tName}</p>
        </div>
        <div className="ccfg-games" role="group" aria-label={t('Jogo')}>
          {[...TOUCH_GAMES, ['rom', 'ROM']].map(([g, l]) => <button key={g} type="button" className={`ccfg-btn ${tgame === g ? 'is-main' : ''}`} aria-pressed={tgame === g} onClick={() => pickT(g)}>{g === 'rom' ? l : t(l)}</button>)}
        </div>
        <label className="ccfg-range"><span>{t('Opacidade dos botões')} <b>{pct(touch.opacity)}</b></span>
          <input type="range" min="0.15" max="1" step="0.05" value={touch.opacity} onChange={(e) => setTouchK('opacity', Number(e.target.value))} /></label>
        <label className="ccfg-range"><span>{t('Tamanho dos botões')} <b>{pct(touch.scale)}</b></span>
          <input type="range" min="0.6" max="1.8" step="0.05" value={touch.scale} onChange={(e) => setTouchK('scale', Number(e.target.value))} /></label>
        <label className="ccfg-range"><span>{t('Tamanho do ecrã do jogo')} <b>{pct(touch.screen)}</b></span>
          <input type="range" min="0.5" max="1.6" step="0.05" value={touch.screen} onChange={(e) => setTouchK('screen', Number(e.target.value))} /></label>
        <button type="button" className="ccfg-btn is-main" disabled={!tOpen} onClick={editOnScreen}><Move size={13} /> {t('Ajustar no ecrã')}</button>
        <button type="button" className="ccfg-btn" onClick={resetT}><RotateCcw size={13} /> {t('Repor botões')}</button>
        <p className="ccfg-note"><AlertTriangle size={12} /> {tOpen
          ? t('Em «Ajustar no ecrã» toca num botão e arrasta-o para onde der mais jeito; muda também o tamanho e a opacidade de cada um. Toca no ecrã do jogo para lhe mudar o tamanho (a imagem não perde qualidade). No ecrã inteiro/deitado as posições ficam à parte. Fica guardado logo.')
          : t('Abre este jogo e volta aqui (menu ≡ › Ajustar controlos) para arrastar os botões no ecrã. A opacidade e os tamanhos ficam guardados logo.')}</p>
      </div>
    </div>
  );

  function requestClose() { if (dirty) setLeaving(true); else onClose(); }

  const isListening = (id, slot) => listen && !listen.pad && listen.id === id && listen.slot === slot;
  const isConflict = (id) => conflict && (conflict.other === id || conflict.id === id);

  // funções de desenho (não componentes: assim os botões não são recriados a cada tecla e não perdem o foco)
  const renderKey = (id, slot) => {
    const code = slots(effKeys(draft, id))[slot]; const on = isListening(id, slot);
    return (
      <span key={`k${slot}`} className={`ccfg-slot ${on ? 'is-listen' : ''} ${code ? '' : 'is-empty'}`}>
        <button type="button" onClick={() => { setConflict(null); setWarn(''); setListen(on ? null : { id, slot }); }} aria-label={`${labelOf(id)} — ${t('tecla')} ${slot + 1}: ${code ? keyLabel(code) : t('sem tecla')}`}>
          {on ? <span className="ccfg-wait">{t('Prime uma tecla…')}</span> : code ? <kbd>{keyLabel(code)}</kbd> : <span className="ccfg-none">—</span>}
        </button>
        {code && !on && <button type="button" className="ccfg-clear" onClick={() => clearSlot(id, slot)} aria-label={t('Limpar')}>×</button>}
      </span>
    );
  };
  const renderPad = (id) => {
    if (G || !PAD_ACTIONS.includes(id)) return <span className="ccfg-slot is-na"><span className="ccfg-none">{t('só teclado')}</span></span>;
    const i = effPad(draft, id); const on = listen?.pad && listen.id === id;
    return (
      <span className={`ccfg-slot ccfg-slot-wide ${on ? 'is-listen' : ''}`}>
        <button type="button" onClick={() => { setConflict(null); setListen(on ? null : { id, pad: true }); }}>
          {on ? <span className="ccfg-wait">{t('Carrega num botão do comando…')}</span> : i >= 0 ? <kbd>{padLabel(i)}</kbd> : <span className="ccfg-none">—</span>}
        </button>
      </span>
    );
  };
  const renderMode = (id) => {
    const m = draft.modes[id]; const flip = () => setDraft((d0) => ({ ...clone(d0), modes: { ...d0.modes, [id]: m === 'hold' ? 'toggle' : 'hold' } }));
    return (
      <div className="ccfg-mode">
        <button type="button" onClick={flip} aria-label={t('Modo anterior')}><ChevronLeft size={14} /></button>
        <span><b>{t(m === 'hold' ? 'SEGURAR' : 'ALTERNAR')}</b><i className={m === 'hold' ? 'a' : 'b'} /></span>
        <button type="button" onClick={flip} aria-label={t('Modo seguinte')}><ChevronRight size={14} /></button>
      </div>
    );
  };

  return (
    <div className="ccfg" role="dialog" aria-modal="true" aria-labelledby="ccfg-title">
      <div className="ccfg-top">
        <h2 id="ccfg-title">{t('CONFIG.')}</h2>
        <span className="ccfg-sub">{t('Ajustar controlos')} · PC</span>
        <button type="button" className="ccfg-x" onClick={requestClose} aria-label={t('Fechar')}><X size={16} /></button>
      </div>
      <div className="ccfg-tabs" role="tablist">
        {[['kb', t('Teclado e rato'), Keyboard], ['pad', t('Comando'), Gamepad2], ['touch', t('Ecrã tátil'), Smartphone]].map(([id, label, Icon]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => { setTab(id); setListen(null); }}><Icon size={13} /> {label}</button>
        ))}
      </div>

      {tab === 'touch' ? renderTouch() : <div className="ccfg-body">
        <div className="ccfg-head">
          <div>
            <p className="ccfg-cur">{t('Configurações atuais')}</p>
            <p className="ccfg-name">{G ? t(G.label).toUpperCase() : S ? t(S.label).toUpperCase() : t('GERAL')}{dirty ? <span className="ccfg-dirty"> · {t('por guardar')}</span> : null}</p>
          </div>
          <label className="ccfg-prof">
            <span>{t('Perfil')}</span>
            <select value={profile} onChange={(e) => changeProfile(e.target.value)}>
              <option value="general">{t('GERAL (todos os sistemas)')}</option>
              <optgroup label={t('Jogos do SteelDeck')}>
                {GAME_KEYS.map((g) => <option key={g.id} value={`g:${g.id}`}>{t(g.label)}{saved.current.games?.[g.id] ? ' •' : ''}</option>)}
              </optgroup>
              <optgroup label={t('Sistemas (ROMs)')}>
                {SYSTEMS.map((x) => <option key={x.id} value={x.id}>{t(x.label)}{saved.current.sys?.[x.id] ? ' •' : ''}</option>)}
              </optgroup>
            </select>
          </label>
          <button type="button" className="ccfg-btn" onClick={doDefaults}><RotateCcw size={13} /> {G ? t('Repor as teclas do jogo') : S ? t('Usar as teclas gerais') : t('Reverter para o padrão')}</button>
          {inRom && onEditLayout && <button type="button" className="ccfg-btn" onClick={onEditLayout}><Move size={13} /> {t('Posição dos botões no ecrã')}</button>}
          <p className="ccfg-note"><AlertTriangle size={12} /> {G ? t(tab === 'pad' ? 'Este jogo ainda não usa comando: muda as teclas no separador TECLADO E RATO.' : 'Teclas só deste jogo (● = tecla mudada; clica para voltar à de origem). Valem quando o jogo está aberto; não chocam com as das ROMs. F1–F12 e ESC estão reservadas.') : S ? t('O que não mudares aqui segue o perfil GERAL (● = tecla própria deste sistema). Os atalhos da interface estão no perfil GERAL. F1–F12 e ESC estão reservadas.')
            : t('Teclas entre F1–F12 e ESC estão reservadas pelo sistema. As teclas do jogo e as da interface não chocam: a interface só funciona fora dos jogos.')}</p>
        </div>
        {warn && <p className="ccfg-warn" role="alert"><AlertTriangle size={13} /> {warn}</p>}
        {conflict && (
          <div className="ccfg-conflict" role="alertdialog">
            <AlertTriangle size={14} />
            <span>{conflict.pad
              ? t('O botão {k} já está em «{a}». Substituir?', { k: padLabel(conflict.idx), a: labelOf(conflict.other) })
              : t('A tecla {k} já está em «{a}». Substituir?', { k: keyLabel(conflict.code), a: labelOf(conflict.other) })}</span>
            <button type="button" className="ccfg-btn is-main" onClick={replace}>{t('Substituir')} <kbd>ENTER</kbd></button>
            <button type="button" className="ccfg-btn" onClick={() => setConflict(null)}>{t('Cancelar')} <kbd>ESC</kbd></button>
          </div>
        )}

        <div className="ccfg-cols">
          {sections.map((col, ci) => (
            <div key={ci} className="ccfg-col">
              {col.map((sec) => (
                <section key={sec.id}>
                  <h3>{sec.raw ? sec.title : t(sec.title)}{sec.context === 'app' ? <small> · {t('fora dos jogos')}</small> : null}</h3>
                  {sec.actions.map(([id, label, kind, raw]) => (
                    <React.Fragment key={id}>
                      <div className={`ccfg-row ${isConflict(id) ? 'is-conflict' : ''} ${isOwn(id) ? 'is-own' : ''}`}>
                        <span className="ccfg-label">
                          {isOwn(id) && <button type="button" className="ccfg-own" onClick={() => backToGeneral(id)} title={G ? t('Tecla mudada — clica para voltar à de origem do jogo') : t('Tecla própria deste sistema — clica para voltar à do GERAL')} aria-label={G ? t('Tecla mudada — clica para voltar à de origem do jogo') : t('Tecla própria deste sistema — clica para voltar à do GERAL')}>●<Undo size={10} /></button>}
                          {raw ? label : t(label)}
                        </span>
                        {tab === 'kb' ? [renderKey(id, 0), renderKey(id, 1)] : renderPad(id)}
                      </div>
                      {kind === 'mode' && renderMode(id)}
                    </React.Fragment>
                  ))}
                </section>
              ))}
            </div>
          ))}
        </div>
      </div>}

      <div className="ccfg-foot">
        <button type="button" className="ccfg-btn" onClick={requestClose}><kbd>ESC</kbd> {t('Voltar')}</button>
        <span className="ccfg-hint">{tab === 'touch' ? t('Os botões no ecrã ficam guardados logo.') : tab === 'kb' ? t('Clica numa caixa e carrega na tecla (ou num botão do meio/lateral do rato). ESC cancela.') : t('Clica numa caixa e carrega no botão do comando.')}</span>
        <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={onImport} />
        <button type="button" className="ccfg-btn" onClick={() => fileRef.current?.click()}><Upload size={13} /> {t('Importar config.')}</button>
        <button type="button" className="ccfg-btn" onClick={doExport}><Download size={13} /> {t('Exportar config.')}</button>
        <button type="button" className="ccfg-btn" onClick={doUndo} disabled={!dirty}><Undo2 size={13} /> {t('Redefinir')}</button>
        <button type="button" className="ccfg-btn is-main" onClick={doSave} disabled={!dirty}><Save size={13} /> {t('Guardar')}</button>
      </div>

      {leaving && (
        <div className="ccfg-leave" role="alertdialog" aria-label={t('Alterações por guardar')}>
          <div>
            <p>{t('Há alterações por guardar.')}</p>
            <div>
              <button type="button" className="ccfg-btn is-main" onClick={() => { if (doSave()) onClose(); }}>{t('Guardar e sair')}</button>
              <button type="button" className="ccfg-btn" onClick={onClose}>{t('Sair sem guardar')}</button>
              <button type="button" className="ccfg-btn" onClick={() => setLeaving(false)}>{t('Continuar a editar')}</button>
            </div>
          </div>
        </div>
      )}
      {toast && <div className={`ccfg-toast ${toast.ok ? '' : 'is-err'}`} role="status" aria-live="polite">{toast.text}</div>}
    </div>
  );
}
