---
name: steeldeck-optimizer
description: Regras de desempenho, limpeza de recursos, cache offline e identidade visual do SteelDeck (PWA React 18 + Vite 5 + Tailwind, HashRouter, GitHub Pages). Usar SEMPRE que se altera código em src/, vite.config.js, scripts/sw-template.js ou index.html do SteelDeck — sobretudo em abas pesadas (mapa offline, rádio/FM, música, sensores, IA local, jogos/cartridges, SteelCine/vídeo e legendas).
---

# SteelDeck Optimizer

Aplica-se a todo o código do SteelDeck. Lê primeiro `.claude/contexto-steeldeck/guia-alteracoes.md` (fluxo, publicação no artefacto, "não partir").
Restrições fixas: **sem novas dependências npm**, sem renomear botões, cores só por variáveis de tema, build `npx vite build` tem de passar.

## 1. Lazy loading e code-splitting

O `src/App.jsx` importa hoje todas as abas de forma estática. Código pesado novo **nunca** entra no `app.js` principal:

| Módulo | Onde está | Regra |
|---|---|---|
| Mapas offline | `src/map/offline/*` (pmtiles, routing, tracker), `BragaMapTab`, leaflet | `import()` só ao abrir o mapa/painel offline |
| Rádio/FM e HLS | `src/radio/radioTuner.js`, `src/media/hlsLoader.js` | manter o padrão `hlsLib ??= import('hls.js')` com reset em erro |
| Música | `src/music/vinylPlayer.js` | carregar ao entrar na aba |
| Sensores / IDU | `src/idu/siren.js`, `strobe.js`, `src/autoFlip.js`, `src/map/offline/tracker.js` | ativar só por ação do utilizador |
| IA | `src/lib/ai/providers.js` (SDKs por `import()`), `localEngine.js`, `steelPersonaOffline.js` | SDK só quando o fornecedor é escolhido |
| PDF | `src/alloy/engine.js`, `DocLibrary` | `pdfjs-dist` + worker por `import()` em cache de promessa |
| Jogos / cartridges | `src/game/*` (atonicDrag, pinball, lcd, eraWar, roms, arcade), `emu/` | padrão de `MiniGameTab`: `import('../game/x').then(({ mount }) => …)` com flag `gone` |
| Vídeo | `src/media/*` (Player, IPTV, Cine) | player e listas M3U carregam ao abrir SteelCine+ |

Padrão para uma aba nova pesada:
```jsx
const HeavyTab = React.lazy(() => import('./tabs/HeavyTab'));
// em elements: <Suspense fallback={<TerminalLoading />}><HeavyTab /></Suspense>
```
- Partilhar a promessa do import (`p ||= import(...)`) e limpá-la em `.catch` para permitir nova tentativa offline.
- Não usar `import()` com caminhos dinâmicos não analisáveis pelo Rollup.
- Depois do build, confirmar em `dist/assets/` que o chunk novo existe e que `app.js` não cresceu sem razão.

## 2. Limpeza obrigatória ao desmontar

Todo o recurso aberto num `useEffect` ou `mount*()` devolve uma função de limpeza que o fecha. Checklist:

- **Sensores / movimento**: `removeEventListener('devicemotion' | 'deviceorientation', h)` com a **mesma** referência; `navigator.geolocation.clearWatch(id)`; Wake Lock `.release()`.
- **Áudio**: `audio.pause(); audio.removeAttribute('src'); audio.load();` · `hls.destroy()` · `AudioContext.close()` (ou suspend se partilhado, p.ex. `usePipBoySound`) · nós `disconnect()` · `MediaStream.getTracks().forEach(t => t.stop())`.
- **Rede**: `WebSocket.close()`, `EventSource.close()`, `AbortController.abort()` em `fetch` pendentes.
- **Timers / loops**: `clearInterval`, `clearTimeout`, `cancelAnimationFrame`; flag `let gone = false` → `return () => { gone = true; … }` antes de chamar `setState` em callbacks assíncronos.
- **Workers / blobs**: `worker.terminate()`, `URL.revokeObjectURL(url)` (legendas, capas, imagens geradas).
- **Leaflet**: `map.remove()`; camadas próprias `off(...)`.
- Listeners globais (`window`, `document`, `visibilitychange`) sempre removidos.

Verificação: abrir e fechar a aba 5× no Playwright e confirmar que não ficam áudios a tocar, nem erros na consola, nem crescimento contínuo de `performance.memory` (Chromium).

## 3. Cache offline / PWA (GitHub Pages + HashRouter)

- `base: './'` em `vite.config.js` e caminhos **relativos** (`./data/x.json`, nunca `/data/...`) — a app vive em `/SteelDeck/`.
- Rotas por hash (`#/dashboard`, `#/radio`…); não usar `BrowserRouter` nem depender de reescritas do servidor. No artefacto o `main.jsx` usa `MemoryRouter` (`IS_ARTIFACT`) — manter as duas vias.
- `dist/sw.js` é gerado de `scripts/sw-template.js` pelo plugin `serviceWorker()`; a versão é o hash do conteúdo. Ficheiro novo pesado que **não** deve ir para a pré-cache → acrescentar ao filtro em `vite.config.js` (como `mascot/`, `icons/tempo/`, `guia-steeldeck.pdf`).
- O SW **nunca** interceta streams (`.m3u8`, `.aac`, `.mp3`…) nem APIs ao vivo; `data/*.json` é network-first. Respeitar isto em qualquer pedido novo.
- `app.js`/`app.css` com nome fixo (o artefacto aponta para eles); chunks em `assets/[name]-[hash].js`.
- Dados ao vivo novos: script em `scripts/` → `public/data/<x>.json` + passo `continue-on-error: true` em `.github/workflows/pages.yml`.
- Tiles/rotas offline ficam no IndexedDB (`src/map/offline/mapsDb.js`), não na Cache Storage do SW.

## 4. Identidade visual retro-terminal tática

- Cores **só** via `rgb(var(--c))`, `rgb(var(--cd))`, `rgb(var(--cb))` com alfa (`rgb(var(--c) / 0.3)`); temas em `src/index.css` (`data-pb="beige"`, `"black"`) e `themeDark.css` / `themeLight.css`. Nada de hex soltos em UI nova.
- Tipografia monoespaçada (`'Courier New', ui-monospace, monospace`); rótulos em MAIÚSCULAS com tracking; cards = gradiente `--cd`→`--cb` + borda `--c / 0.3`.
- Contraste: texto principal a `--c` pleno; nunca abaixo de 0.6 de opacidade para texto legível; verificar nos 3 temas.
- Mobile primeiro: testar a 360 px e 412 px (e 1600 px PC); `document.documentElement.scrollWidth <= innerWidth`; alvos de toque ≥ 40 px; respeitar `html[data-flat]` (sem `backdrop-filter`) e `prefers-reduced-motion`.
- Animação com `framer-motion` só em `transform`/`opacity`. Sem logos/marcas reais nem conteúdo Fallout/Vault-Tec.
- Textos novos com `t('Texto PT')` + entrada em `src/i18n/en.js`.

## 5. Padrão para cinema/vídeo com legendas (SteelCine+)

Base existente: `src/media/Player.jsx`, `subsOnline.js` (VTT do servidor → Blob URL), `hlsLoader.js`, `mediaDb.js`.

- Conversão `.srt`/`.ass` → WebVTT e ajuste de offset fora da thread principal: Web Worker por `new Worker(new URL('./subsWorker.js', import.meta.url), { type: 'module' })` (Vite gera o chunk), mensagens `{ text, offsetMs }` → `{ vtt }`.
- Ficheiros pequenos (< 200 KB) podem usar `requestIdleCallback` em fatias em vez de worker.
- Entregar ao `<video>` como `<track kind="subtitles" srclang="pt" default src={blobUrl}>`; `URL.revokeObjectURL` ao trocar de legenda e ao desmontar.
- Ler ficheiros locais com `file.text()` (assíncrono); detetar encoding (UTF-8 → fallback `TextDecoder('windows-1252')`) para legendas PT antigas.
- Nunca fazer parse síncrono de ficheiros grandes num handler de `onChange`; nunca guardar o vídeo inteiro em memória — usar `URL.createObjectURL(file)` ou streaming HLS.
- `hls.destroy()` e `video.removeAttribute('src'); video.load()` ao sair; não tocar em segundo plano sem ação do utilizador.
- Estilo das legendas com `::cue` usando as variáveis de tema e fundo semi-opaco legível.
