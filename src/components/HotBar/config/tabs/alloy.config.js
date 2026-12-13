// ALLOY-C — 4 ferramentas: extrair áudio, estúdio PDF, limpar histórico e monitor em segundo plano (estado em src/alloy/alloyStore.js)
import { ArrowLeftRight, Music, FileStack, Trash2, BellRing, Server } from 'lucide-react';
import { useBackend, setBackendUrl, checkBackend, backendUrl } from '@/alloy/backend';
import { useAlloy, requestAlloy, clearHistory, toast, setMonitor, isBusy, fmtMB } from '@/alloy/alloyStore';
import { t } from '@/i18n';

export default {
  tab: { id: 'alloy', path: '/alloy', label: 'Alloy-C', icon: ArrowLeftRight },
  ariaLabel: 'Ferramentas do Alloy-C',
  minWidth: 250,
  useContext: () => ({ ...useAlloy(), server: useBackend() }),
  onEnter: () => { if (backendUrl()) checkBackend(); },
  status: (a) => (a.job && !a.job.error ? { text: `${a.job.done ? t('Concluído') : a.job.phase} ${Math.round(a.job.pct)}%` } : null),
  items: [
    // síncronos no clique: o seletor de ficheiros exige o gesto do utilizador
    { id: 'extract', label: 'Extrair áudio de vídeo', icon: Music, badge: () => 'MP4 → MP3', disabledWhen: () => isBusy(), run: () => requestAlloy('extract') },
    { id: 'studio', label: 'Estúdio PDF', icon: FileStack, badge: () => 'PDF', disabledWhen: () => isBusy(), run: () => requestAlloy('studio') },
    { id: 'clear', label: 'Limpar histórico', icon: Trash2, tone: 'danger', disabledWhen: (a) => !a.files.length || isBusy(),
      badge: (a) => (a.files.length ? String(a.files.length) : null),
      run: async () => { if (!confirm(t('Limpar todo o histórico de conversões?'))) return; const b = await clearHistory(); toast(t('Histórico limpo • {s} libertados', { s: fmtMB(b) })); } },
    { id: 'monitor', label: 'Monitor e notificações', icon: BellRing, toggle: true, keepOpen: true, isActive: (a) => a.monitor,
      badge: (a) => (a.monitor ? 'ON' : 'OFF'), run: (a) => setMonitor(!a.monitor) },
    // servidor opcional para links (páginas web → PDF, áudio/vídeo → MP3/MP4)
    { id: 'server', label: 'Servidor Alloy-C', icon: Server, keepOpen: true,
      badge: (a) => (!a.server.url ? t('NENHUM') : a.server.home ? { text: t('CASA'), color: '#22c55e' } : { online: { text: 'ONLINE', color: '#22c55e' }, offline: { text: 'OFFLINE', color: '#ef4444' }, checking: '…' }[a.server.status] || '?'),
      run: (a) => {
        const v = prompt(t('Endereço do servidor Alloy-C (ex.: https://meu-alloy-c.hf.space). Vazio = sem servidor.'), a.server.url || '');
        if (v === null) return;
        try { setBackendUrl(v); } catch (e) { toast(e.message, true); }
      } },
  ],
};
