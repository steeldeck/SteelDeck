// MULTIMÉDIA — o menu ≡ muda com o ecrã:
//  biblioteca -> [ ≡ GESTÃO MULTIMÉDIA ]   (importar pasta, links M3U, atualizar cache, ordenar)
//  leitor MP4 -> [ ≡ FERRAMENTAS & EPISÓDIOS ] (episódios da pasta, áudio, legendas, velocidade, bloquear)
//  leitor IPTV -> [ ≡ LISTA DE CANAIS - <PAÍS> ] (canais do país, mudar país, atualizar lista)
import React from 'react';
import { Tv, ArrowLeft, FolderPlus, Link2, RefreshCw, ArrowDownUp, ListVideo, AudioLines, Subtitles, Gauge, Lock, Globe, FolderInput } from 'lucide-react';
import { useUi, setUi, goHome, openCountries, toggleMenu, cycleSpeed, toggleLock, pickSubtitle, playerCtl } from '@/media/mediaUi';
import { useLib, setSort, createFolder, mediaToast } from '@/media/library';
import { useIptv, loadIptv, groupByKey } from '@/media/iptv';
import { EpisodeList, ChannelList } from '@/media/Lists';
import { addMp4Folder } from '@/tabs/MediaTab';
import { t } from '@/i18n';

const isVideo = (c) => c.ui.screen === 'video';
const isLive = (c) => c.ui.screen === 'live';
const isLib = (c) => !isVideo(c) && !isLive(c);
const box = (children) => <div className="ml-6" style={{ width: 'min(300px, calc(100vw - 72px))' }}>{children}</div>;

export default {
  tab: { id: 'multimedia', path: '/multimedia', label: 'Holotape', icon: Tv },
  ariaLabel: 'Ferramentas Holotape',
  title: 'Holotape',
  minWidth: 260,
  fitViewport: true,
  useContext: () => ({ ui: useUi(), lib: useLib(), iptv: useIptv() }),
  status: (c) => {
    if (isVideo(c)) return { text: `[ ≡ ${t('FERRAMENTAS & EPISÓDIOS')} ]`, color: '#E08A1E' };
    if (isLive(c)) return { text: `[ ≡ ${t('LISTA DE CANAIS')} - ${(groupByKey(c.ui.groupKey, c.iptv)?.name || '').toUpperCase()} ]`, color: '#E08A1E' };
    return { text: `[ ≡ ${t('GESTÃO MULTIMÉDIA')} ]` };
  },
  items: [
    // ---- dentro de uma pasta, do leitor (Cine) ou do IPTV: regressar ao ecrã SteelCine+ ----
    { id: 'home', label: 'Voltar ao menu', icon: ArrowLeft, visibleWhen: (c) => c.ui.screen !== 'home', run: () => goHome() },

    // ---- biblioteca ----
    { id: 'import', label: 'Importar pasta SteelCine+', icon: FolderPlus, visibleWhen: isLib, run: () => addMp4Folder() },
    { id: 'newfolder', label: 'Criar pasta vazia', icon: FolderInput, visibleWhen: isLib,
      run: () => { const n = prompt(t('Nome da nova pasta')); if (n) createFolder(n).then((f) => mediaToast(t('Pasta {f} criada.', { f: f.name }))); } },
    { id: 'links', label: 'Adicionar/Gerir links M3U', icon: Link2, visibleWhen: isLib, badge: (c) => (c.iptv.url ? null : t('NENHUM')),
      run: () => { goHome(); setUi({ linkEdit: true }); } },
    { id: 'refresh', label: 'Atualizar cache SatWave', icon: RefreshCw, visibleWhen: isLib, keepOpen: true, disabledWhen: (c) => !c.iptv.url,
      busy: (c) => c.iptv.status === 'loading' || c.iptv.status === 'refreshing', badge: (c) => (c.iptv.channels.length ? String(c.iptv.channels.length) : null), run: () => loadIptv(true) },
    { id: 'sort', label: 'Ordenar pastas', icon: ArrowDownUp, visibleWhen: isLib,
      submenu: { isOpen: (c) => c.ui.menu.sort, toggle: () => toggleMenu('sort'),
        options: (c) => [['recent', 'Recentes'], ['name', 'Nome'], ['count', 'Nº de vídeos']].map(([id, label]) => ({ id, label, selected: c.lib.sort === id })),
        onPick: (o) => setSort(o.id) } },

    // ---- leitor MP4 ----
    { id: 'episodes', label: 'Episódios', icon: ListVideo, visibleWhen: isVideo,
      badge: (c) => String(c.lib.videos.filter((v) => v.folderId === c.ui.folderId).length),
      submenu: { isOpen: (c) => c.ui.menu.episodes, toggle: () => toggleMenu('episodes'), render: (_c, api) => box(<EpisodeList onPick={api.close} max={260} />) } },
    { id: 'audio', label: (c) => `${t('Áudio')}: ${c.ui.audio.list[c.ui.audio.idx]?.label || t('Faixa 1')}`, icon: AudioLines, visibleWhen: isVideo, keepOpen: true,
      disabledWhen: (c) => c.ui.audio.list.length < 2,
      run: (c) => playerCtl.setAudio((c.ui.audio.idx + 1) % c.ui.audio.list.length) },
    { id: 'subs', label: (c) => `${t('Legendas')}: ${c.ui.subs.idx >= 0 ? c.ui.subs.list[c.ui.subs.idx]?.label : t('Desligadas')}`, icon: Subtitles, visibleWhen: isVideo,
      submenu: { isOpen: (c) => !!c.ui.menu.subs, toggle: () => toggleMenu('subs'),
        options: (c) => [{ id: -1, label: 'Desligadas', selected: c.ui.subs.idx < 0 }, ...c.ui.subs.list.map((s) => ({ id: s.i, key: `s${s.i}`, label: s.label, selected: c.ui.subs.idx === s.i })), { id: 'file', label: '+ Carregar .srt / .vtt / .ass', run: () => pickSubtitle() }],
        onPick: (o) => playerCtl.setSubIdx(o.id) } },
    { id: 'speed', label: (c) => `${t('Vel')}: ${c.ui.speed.toFixed(c.ui.speed % 0.5 ? 2 : 1)}x`, icon: Gauge, visibleWhen: isVideo, keepOpen: true, toggle: true,
      isActive: (c) => c.ui.speed !== 1, run: () => cycleSpeed() },

    // ---- leitor IPTV ----
    { id: 'channels', label: 'Canais', icon: ListVideo, visibleWhen: isLive,
      badge: (c) => String(groupByKey(c.ui.groupKey, c.iptv)?.channels.length || 0),
      submenu: { isOpen: (c) => c.ui.menu.channels, toggle: () => toggleMenu('channels'), render: (_c, api) => box(<ChannelList onPick={api.close} max={280} search />) } },
    { id: 'country', label: 'Mudar país', icon: Globe, visibleWhen: isLive, run: () => openCountries() },
    { id: 'reload', label: 'Atualizar lista M3U', icon: RefreshCw, visibleWhen: isLive, keepOpen: true,
      busy: (c) => c.iptv.status === 'refreshing' || c.iptv.status === 'loading', run: () => loadIptv(true) },

    // ---- comum aos leitores ----
    { id: 'lock', label: 'Bloquear', icon: Lock, visibleWhen: (c) => isVideo(c) || isLive(c), toggle: true, isActive: (c) => c.ui.locked,
      badge: (c) => (c.ui.locked ? 'ON' : 'OFF'), run: () => toggleLock() },
  ],
};
