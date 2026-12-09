// NOTÍCIAS — feed global, nacional e regional (ecrã em src/tabs/NoticiasTab.jsx; estado em src/news/newsTools.js)
// Menu ≡ «FERRAMENTAS · NOTÍCIAS»: 7 ferramentas, por esta ordem. Os filtros combinam-se entre si (ver filterNews).
import { Newspaper } from 'lucide-react';
import {
  useNewsTools, onToggleBreakingNews, onSelectCategory, onSelectSource, onFocusNewsSearch, onToggleSavedNews,
  onRefreshNewsFeed, onScrollNewsToTop, toggleNewsSub, categoryLabel,
} from '@/news/newsTools';
import { t } from '@/i18n';
import { hhmm, queryBadge, countBadge, allOption } from '../helpers';

const LIST = 'noticias-lista'; // secção da lista de cartões (destacada depois de filtrar)

/** @typedef {import('@/news/newsTools').NewsToolsState} S */

/** Badge do ↻: a sincronizar → feedback de concluído (~2,5 s) → hora da última sincronização. @param {S} s */
const refreshBadge = (s) => (s.loading ? t('A ATUALIZAR...') : s.justSynced ? { text: `✓ ${t('ATUALIZADO')}`, color: 'rgb(var(--c))' } : s.lastSync ? hhmm(s.lastSync) : '');

/** @type {import('../hotbarSchema').HotBarTabConfig} */
export default {
  tab: { id: 'noticias', path: '/noticias', label: 'Notícias', icon: Newspaper },
  ariaLabel: 'Ferramentas das notícias',
  minWidth: 240,
  fitViewport: true, // 7 itens + submenus: altura limitada ao ecrã, com scroll interno e barra âmbar
  useContext: useNewsTools,
  items: [
    // 1. 🚨 Última hora / urgentes (indicador vermelho quando há notícias de última hora)
    { id: 'breaking', label: 'Última hora / Urgentes', symbol: '🚨', toggle: true, shortcut: 'u',
      isActive: (/** @type {S} */ s) => s.onlyBreakingNews, alert: (/** @type {S} */ s) => s.breakingCount > 0,
      badge: (/** @type {S} */ s) => countBadge(s.onlyBreakingNews, s.breakingCount),
      run: (_s, api) => { onToggleBreakingNews(); api.focus(LIST); } },

    // 2. 🏷️ Filtrar por categoria (chips inline com as categorias presentes no feed)
    { id: 'category', label: 'Filtrar por categoria', symbol: '🏷️',
      isActive: (/** @type {S} */ s) => !!s.selectedCategory,
      badge: (/** @type {S} */ s) => t(categoryLabel(s.selectedCategory)).toUpperCase(),
      submenu: {
        isOpen: (/** @type {S} */ s) => s.sub === 'category', toggle: () => toggleNewsSub('category'), layout: 'chips',
        options: (/** @type {S} */ s) => {
          const present = s.categories.map(([id, n]) => ({ id, label: categoryLabel(id), count: n, selected: s.selectedCategory === id }));
          // a categoria ativa continua visível mesmo que o feed atual já não a tenha (para a poder desligar)
          if (s.selectedCategory && !present.some((o) => o.id === s.selectedCategory)) present.push({ id: s.selectedCategory, label: categoryLabel(s.selectedCategory), count: 0, selected: true });
          return [allOption('Todas', !s.selectedCategory), ...present];
        },
        onPick: (o, _s, api) => { onSelectCategory(/** @type {any} */ (o.id)); toggleNewsSub('category'); api.goSection(LIST); },
      } },

    // 3. 📰 Filtrar por fonte (lista gerada a partir das fontes reais carregadas)
    { id: 'source', label: 'Filtrar por fonte', symbol: '📰',
      isActive: (/** @type {S} */ s) => !!s.selectedSource,
      badge: (/** @type {S} */ s) => (s.selectedSource ? s.selectedSource.toUpperCase() : t('TODAS')),
      submenu: {
        isOpen: (/** @type {S} */ s) => s.sub === 'source', toggle: () => toggleNewsSub('source'), layout: 'chips',
        options: (/** @type {S} */ s) => {
          const list = s.sources.map(([name, n]) => ({ id: name, key: `src:${name}`, label: name, count: n, selected: s.selectedSource === name }));
          if (s.selectedSource && !list.some((o) => o.id === s.selectedSource)) list.push({ id: s.selectedSource, key: `src:${s.selectedSource}`, label: s.selectedSource, count: 0, selected: true });
          return [allOption('Todas', !s.selectedSource), ...list];
        },
        onPick: (o, _s, api) => { onSelectSource(o.id); toggleNewsSub('source'); api.goSection(LIST); },
      } },

    // 4. 🔍 Pesquisar: fecha o menu e abre/foca a barra de pesquisa no topo da aba (com ✕ para limpar)
    { id: 'search', label: 'Pesquisar / Palavra-chave', symbol: '🔍', shortcut: 's',
      isActive: (/** @type {S} */ s) => !!s.searchQuery.trim(), badge: (/** @type {S} */ s) => queryBadge(s.searchQuery),
      run: () => onFocusNewsSearch() },

    // 5. 🔖 Guardados / ler depois (persistidos em localStorage: steeldeck_saved_news)
    { id: 'saved', label: 'Guardados / Ler depois', symbol: '🔖', toggle: true, shortcut: 'g',
      isActive: (/** @type {S} */ s) => s.showSavedOnly, badge: (/** @type {S} */ s) => `(${s.savedNewsIds.length})`,
      run: (_s, api) => { onToggleSavedNews(); api.focus(LIST); } },

    // 6. ↻ Atualizar feed (o menu fica aberto para se ver o estado da sincronização)
    { id: 'refresh', label: 'Atualizar feed', symbol: '↻', shortcut: 'r', keepOpen: true,
      busy: (/** @type {S} */ s) => s.loading, disabledWhen: (/** @type {S} */ s) => s.loading, badge: refreshBadge,
      run: () => onRefreshNewsFeed() },

    // 7. ↑ Voltar ao topo (scroll suave; espera o menu sair)
    { id: 'top', label: 'Voltar ao topo', symbol: '↑', runDelay: 120, run: () => onScrollNewsToTop() },
  ],
};
