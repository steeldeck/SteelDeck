// Botão ≡ flutuante: só orquestra (aberto/fechado, aba ativa, sons) e delega o desenho ao HotBarMenu.
// O conteúdo de cada aba vive em ./config/tabs/<aba>.config.js(x) — ver o guia em ./config/tabs/index.js.
import React, { useMemo, useState, useEffect, useRef } from 'react';
import { getBindings, CONTROLS_CHANGED } from '@/game/roms/bindings';
import { getGame } from '@/game/gameRemote';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate, useLocation } from 'react-router-dom';
import { X, Menu, LifeBuoy } from 'lucide-react';
import { usePipBoySound } from '@/usePipBoySound';
import { useRadioRemote } from '@/audio/radioRemote';
import { t } from '@/i18n';
import HotBarMenu from './HotBarMenu';
import { createHotbarApi } from './hotbarActions';
import { TABS, useVisibleTabs, getTabByPath } from './config/tabs';

export { TABS, useVisibleTabs };

const noContext = () => null;

// dentro de um jogo com lugar próprio para o ≡ (ex.: AtomicDrag, por cima do −), o botão passa para lá e segue-o
// (a página a deslizar, o ajuste dos botões no ecrã); sem lugar visível fica no canto de sempre
const FAB = 48;
function useFabSlot() {
  const [pos, setPos] = useState(null);
  useEffect(() => {
    let last = '';
    const check = () => {
      const el = document.querySelector('[data-sd-fab-slot]');
      let next = null;
      if (el && !el.closest('.ad-land')) {
        const r = el.getBoundingClientRect();
        if (el.closest('.sd-tedit')) next = { hidden: true }; // a ajustar os botões: o lugar do ≡ é que se arrasta
        else if (r.width > 0 && r.bottom > 0 && r.top < window.innerHeight) next = { left: Math.round(r.left + r.width / 2 - FAB / 2), top: Math.round(r.top + r.height / 2 - FAB / 2) };
      }
      const k = JSON.stringify(next); if (k !== last) { last = k; setPos(next); }
    };
    let raf = 0; const soon = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; check(); }); };
    const id = setInterval(check, 250); const evs = [['scroll', true], ['resize', false], ['steeldeck:touch-changed', false], ['pointermove', true]];
    evs.forEach(([ev, cap]) => window.addEventListener(ev, soon, cap)); check();
    return () => { clearInterval(id); cancelAnimationFrame(raf); evs.forEach(([ev, cap]) => window.removeEventListener(ev, soon, cap)); };
  }, []);
  return pos;
}

// Fichas de emergência: sempre no topo da navegação, por cima do Painel (abre o Manual já nas fichas)
const CAMPO = { id: 'campo', label: 'CAMPO RÁPIDO', icon: LifeBuoy, run: (_c, api) => api.navigate('/manual', { state: { campo: 1 } }) };
// Abas sem ferramentas (ex.: Painel): o menu ≡ navega entre os separadores visíveis
const navItems = (tabs, activeId) => [CAMPO, ...tabs.map((tab) => ({
  id: tab.id, label: tab.label, icon: tab.icon,
  isActive: () => tab.id === activeId,
  dot: () => !!tab.alert,
  run: (_c, api) => api.navigate(tab.path),
}))];

// Montado de novo em cada aba (key = id): o hook de estado da aba corre só enquanto ela está ativa
function TabScope({ config, open, onToggle, api, tabs, globalAlert }) {
  const ctx = (config.useContext || noContext)();
  useEffect(() => { config.onEnter?.(ctx); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const items = useMemo(() => config.items || navItems(tabs, config.tab.id), [config, tabs]);
  const title = !config.items ? null : config.title ? t(config.title) : `${t('Ferramentas')} · ${t(config.tab.label)}`;
  const alert = globalAlert || !!config.fabAlert?.(ctx);
  const slot = useFabSlot();
  const place = slot?.hidden ? { display: 'none' } : slot ? { left: `${slot.left}px`, top: `${slot.top}px` } : { right: '16px', bottom: '80px' };

  return (
    <>
      <HotBarMenu open={open} config={config} items={items} ctx={ctx} api={api} title={title} />
      <motion.button
        type="button"
        data-hotbar-fab=""
        onClick={onToggle}
        whileTap={{ scale: 0.9 }}
        aria-label={t(config.ariaLabel)}
        aria-expanded={open}
        className="fixed z-50 flex items-center justify-center"
        style={{ ...place, width: `${FAB}px`, height: `${FAB}px`, borderRadius: '50%', background: 'rgb(var(--cd) / 0.87)', border: '1px solid rgb(var(--c) / 0.4)', color: 'rgb(var(--c))', backdropFilter: 'blur(10px)', boxShadow: '0 0 14px rgb(var(--c) / 0.27)' }}
      >
        {alert && !open && <span className="absolute top-1 right-1 w-2 h-2 rounded-full animate-pulse" style={{ background: '#ff0000' }} />}
        <AnimatePresence mode="wait">
          {open ? (
            <motion.span key="close" initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 90, opacity: 0 }}><X size={20} /></motion.span>
          ) : (
            <motion.span key="menu" initial={{ rotate: 90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: -90, opacity: 0 }}><Menu size={20} /></motion.span>
          )}
        </AnimatePresence>
      </motion.button>
    </>
  );
}

export default function HotBar() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { playTabSound, playSelectSound } = usePipBoySound();
  const tabs = useVisibleTabs();
  const radio = useRadioRemote(); // uma gravação em curso acende o ponto do ≡ em qualquer aba
  const config = getTabByPath(pathname);
  const api = useMemo(() => createHotbarApi({ setOpen, navigate, playSelect: playSelectSound }), [navigate, playSelectSound]);
  const onToggle = () => { playTabSound(); setOpen((o) => !o); };
  // tecla "Abrir menu rápido" (dentro de um jogo vem como evento do ecrã da ROM)
  useEffect(() => { const f = () => setOpen((o) => !o); window.addEventListener('steeldeck:open-menu', f); return () => window.removeEventListener('steeldeck:open-menu', f); }, []);
  // atalhos da interface (ecrã AJUSTAR CONTROLOS › Interface e atalhos): só fora dos jogos e fora de campos de texto
  const pathRef = useRef(pathname); pathRef.current = pathname;
  const openRef = useRef(open); openRef.current = open; // com o menu aberto, as letras são os atalhos dos itens do menu
  useEffect(() => {
    let b = getBindings(); const reload = () => { b = getBindings(); };
    const onKey = (ev) => {
      if (ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey || document.documentElement.dataset.sdKeycapture === '1') return;
      if (ev.target && (/INPUT|TEXTAREA|SELECT/.test(ev.target.tagName) || ev.target.isContentEditable)) return;
      if (getGame().inMatch) return; // dentro de um jogo mandam as teclas do jogo
      const is = (id) => (b.keys[id] || []).includes(ev.code);
      if (is('menu')) { ev.preventDefault(); setOpen((o) => !o); return; }
      if (openRef.current) return;
      if (is('chat')) { ev.preventDefault(); setOpen(false); navigate('/ia'); return; }
      if (is('map')) { ev.preventDefault(); setOpen(false); if (pathRef.current === '/mapa') navigate(-1); else navigate('/mapa'); return; }
      if (is('back') && ev.code !== 'Escape') { // ESC já fecha painéis por si; outra tecla imita-a
        ev.preventDefault(); setOpen(false);
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
        return;
      }
      if (is('confirm') && ev.code !== 'Enter' && ev.code !== 'Space') { const el = document.activeElement; if (el && el !== document.body && typeof el.click === 'function') { ev.preventDefault(); el.click(); } }
    };
    window.addEventListener('keydown', onKey); window.addEventListener(CONTROLS_CHANGED, reload);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener(CONTROLS_CHANGED, reload); };
  }, [navigate]);

  return (
    <>
      <AnimatePresence>
        {open && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} className="fixed inset-0 z-40" style={{ background: '#00000088' }} />}
      </AnimatePresence>
      <TabScope key={config.tab.id} config={config} open={open} onToggle={onToggle} api={api} tabs={tabs} globalAlert={!!radio.isRecording} />
    </>
  );
}
