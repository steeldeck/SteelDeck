// ALLOY-C — 4 ferramentas: extrair áudio, estúdio PDF, limpar histórico e monitor em segundo plano (estado em src/alloy/alloyStore.js)
import { ArrowLeftRight, Music, FileStack, Trash2, BellRing, Server, GraduationCap, Camera, BookOpen, Siren, Flashlight, SlidersHorizontal, Headphones, KeyRound } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useTape, openLib, setMode, setToken, probeServers, setAccent } from '@/tape/tapeStore';
import { useMorse, openPanel, toggleMenu, transmit, QUICK, setLamp, LAMP_MODES, setOut, OUT_LABEL } from '@/alloy/morseStore';
import { useBackend, setBackendUrl, checkBackend, backendUrl } from '@/alloy/backend';
import { useAlloy, requestAlloy, clearHistory, toast, setMonitor, isBusy, fmtMB } from '@/alloy/alloyStore';
import { t } from '@/i18n';

export default {
  tab: { id: 'alloy', path: '/alloy', label: 'Alloy-C', icon: ArrowLeftRight },
  ariaLabel: 'Ferramentas do Alloy-C',
  minWidth: 250,
  useContext: () => {
    const { search } = useLocation(); const m = useMorse();
    const tp = useTape();
    return { ...useAlloy(), server: useBackend(), morse: /[?&]m=(morse|academy)\b/.test(search), tape: /[?&]m=tape\b/.test(search), ms: m, tp };
  },
  onEnter: () => { if (backendUrl()) checkBackend(); },
  status: (a) => (a.job && !a.job.error ? { text: `${a.job.done ? t('Concluído') : a.job.phase} ${Math.round(a.job.pct)}%` } : null),
  items: [
    // síncronos no clique: o seletor de ficheiros exige o gesto do utilizador
    // ---- Tape-pB (audiobooks): só aparecem dentro do módulo ----
    { id: 't-lib', label: 'Audioteca (biblioteca offline)', icon: Headphones, visibleWhen: (a) => a.tape, run: () => openLib(true) },
    { id: 't-mode', label: 'Motor de voz', icon: Server, keepOpen: true, visibleWhen: (a) => a.tape,
      badge: (a) => ({ auto: 'AUTO', pc: 'PC', render: 'RENDER', browser: 'OFFLINE' }[a.tp.mode]),
      submenu: { layout: 'list', isOpen: (a) => a.ms.menu === 'tape-mode', toggle: () => toggleMenu('tape-mode'),
        options: (a) => [['auto', 'Automático (PC → Render → aparelho)'], ['pc', 'Só PC local (Piper offline)'], ['render', 'Só Render'], ['browser', 'Só o aparelho (offline)']].map(([id, label]) => ({ id, label, selected: a.tp.mode === id })),
        onPick: (o) => { setMode(o.id); probeServers(); } } },
    { id: 't-accent', label: 'Sotaque das vozes', icon: SlidersHorizontal, keepOpen: true, visibleWhen: (a) => a.tape,
      badge: (a) => (a.tp.accent === 'ptpt' ? 'PT-PT' : 'PT-BR'),
      submenu: { layout: 'list', isOpen: (a) => a.ms.menu === 'tape-accent', toggle: () => toggleMenu('tape-accent'),
        options: (a) => [['offline', 'Offline primeiro (Dora/Alex, PT-BR)'], ['ptpt', 'PT-PT primeiro (Raquel/Duarte, online)']].map(([id, label]) => ({ id, label, selected: a.tp.accent === id })),
        onPick: (o) => setAccent(o.id) } },
    { id: 't-token', label: 'Token do servidor de voz', icon: KeyRound, visibleWhen: (a) => a.tape,
      run: () => { const v = prompt('Token do servidor (API_TOKEN). Vazio = sem token.', ''); if (v !== null) setToken(v); } },
    // ---- Spark-M (Código Morse): só aparecem dentro do módulo ----
    { id: 'm-academy', label: 'Abrir Academia (Steel Academic)', icon: GraduationCap, visibleWhen: (a) => a.morse, run: (_a, api) => api.navigate('/alloy?m=academy') },
    { id: 'm-rx', label: 'Recetor ótico (Câmara RX)', icon: Camera, visibleWhen: (a) => a.morse, run: () => openPanel('rx') },
    { id: 'm-table', label: 'Tabela Morse interativa (Codex-M)', icon: BookOpen, visibleWhen: (a) => a.morse, run: () => openPanel('table') },
    { id: 'm-quick', label: 'Mensagens rápidas de emergência', icon: Siren, keepOpen: true, visibleWhen: (a) => a.morse,
      isActive: (a) => !!a.ms.tx && !a.ms.tx.quiet,
      submenu: { layout: 'list', isOpen: (a) => a.ms.menu === 'quick', toggle: () => toggleMenu('quick'),
        options: () => QUICK.map((q) => ({ id: q, label: q })), onPick: (o, _a, api) => { transmit(o.id, { label: o.id }); api.close(); } } },
    { id: 'm-lamp', label: 'Lanterna tática & estrobo', icon: Flashlight, keepOpen: true, visibleWhen: (a) => a.morse,
      badge: (a) => (a.ms.lamp !== 'off' ? { text: LAMP_MODES.find(([id]) => id === a.ms.lamp)?.[1].toUpperCase(), color: '#22c55e' } : null),
      submenu: { isOpen: (a) => a.ms.menu === 'lamp', toggle: () => toggleMenu('lamp'),
        options: (a) => LAMP_MODES.map(([id, lb]) => ({ id, label: lb, selected: a.ms.lamp === id })), onPick: (o) => setLamp(o.id) } },
    { id: 'm-out', label: 'Calibrador & modo silencioso', icon: SlidersHorizontal, keepOpen: true, visibleWhen: (a) => a.morse,
      badge: (a) => ({ all: 'ÁUDIO+LUZ', light: 'SÓ LUZ', audio: 'SÓ ÁUDIO' }[a.ms.out]),
      submenu: { layout: 'list', isOpen: (a) => a.ms.menu === 'out', toggle: () => toggleMenu('out'),
        options: (a) => Object.entries(OUT_LABEL).map(([id, lb]) => ({ id, label: lb, selected: a.ms.out === id })), onPick: (o) => setOut(o.id) } },
    { id: 'extract', visibleWhen: (a) => !a.morse && !a.tape, label: 'Extrair áudio de vídeo', icon: Music, badge: () => 'MP4 → MP3', disabledWhen: () => isBusy(), run: () => requestAlloy('extract') },
    { id: 'studio', visibleWhen: (a) => !a.morse && !a.tape, label: 'Estúdio PDF', icon: FileStack, badge: () => 'PDF', disabledWhen: () => isBusy(), run: () => requestAlloy('studio') },
    { id: 'clear', visibleWhen: (a) => !a.morse && !a.tape, label: 'Limpar histórico', icon: Trash2, tone: 'danger', disabledWhen: (a) => !a.files.length || isBusy(),
      badge: (a) => (a.files.length ? String(a.files.length) : null),
      run: async () => { if (!confirm(t('Limpar todo o histórico de conversões?'))) return; const b = await clearHistory(); toast(t('Histórico limpo • {s} libertados', { s: fmtMB(b) })); } },
    { id: 'monitor', visibleWhen: (a) => !a.morse && !a.tape, label: 'Monitor e notificações', icon: BellRing, toggle: true, keepOpen: true, isActive: (a) => a.monitor,
      badge: (a) => (a.monitor ? 'ON' : 'OFF'), run: (a) => setMonitor(!a.monitor) },
    // servidor opcional para links (páginas web → PDF, áudio/vídeo → MP3/MP4)
    { id: 'server', visibleWhen: (a) => !a.morse && !a.tape, label: 'Servidor Alloy-C', icon: Server, keepOpen: true,
      badge: (a) => (!a.server.url ? t('NENHUM') : a.server.home ? { text: t('CASA'), color: '#22c55e' } : { online: { text: 'ONLINE', color: '#22c55e' }, offline: { text: 'OFFLINE', color: '#ef4444' }, checking: '…' }[a.server.status] || '?'),
      run: (a) => {
        const v = prompt(t('Endereço do servidor Alloy-C (ex.: https://meu-alloy-c.hf.space). Vazio = sem servidor.'), a.server.url || '');
        if (v === null) return;
        try { setBackendUrl(v); } catch (e) { toast(e.message, true); }
      } },
  ],
};
