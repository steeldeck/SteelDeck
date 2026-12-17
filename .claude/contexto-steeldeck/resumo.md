# SteelDeck — resumo

**O quê:** PWA em estilo terminal retro (painel do "Mr. Steel"): ameaças, rádio PT, música, notícias, guerra, economia, ciber, greves, catástrofes, meteo, mapa de Braga, manual/leitor, base de conhecimento, IA, IDU (ficha de emergência), jogos (AtomicDrag, arcade, emuladores).
**App:** https://steeldeck.github.io/SteelDeck/ · repo `steeldeck/SteelDeck`, ramo `main`.

## Stack
React 18 + Vite 5 + Tailwind 3 · react-router (HashRouter) · lucide-react · framer-motion · fflate · pdfjs · leaflet · hls.js.
GitHub Pages é **estático**: dados ao vivo vêm de scripts Node no GitHub Actions (`.github/workflows/pages.yml`, de hora a hora) que gravam `public/data/*.json`.

## Pastas
- `src/App.jsx` ecrãs por aba (objeto `elements`) · `src/tabs/*Tab.jsx` um ecrã por aba
- `src/components/HotBar/config/tabs/` registo das abas (`index.js` REGISTRY) + menu ≡ de cada aba
- `src/api/` dados (`liveData.js`, `noticias.js`, `dailySummary.js`) · `src/location.js` local GPS/IPMA · `src/geo/country.js`
- `src/backup/` backup zip AES (`zipCrypto.js`, `backupManager.js`, `backupFlow.js`, `BackupDialogs.jsx`)
- `src/pipboy/` componentes visuais (cards, `DocLibrary.jsx` leitor) · `src/i18n/en.js` traduções EN (chave = texto PT)
- `src/game/atonicDrag/` jogo de drag (state/, ui/, screens/, assets/)
- `scripts/` recolhas (`fetch-news.mjs`, `fetch-noticias.mjs`, `fetch-stations.mjs`), builds auxiliares

## Regras do utilizador (obrigatórias)
- Responder em **PT-PT**, curto. Seguir imagens à letra. **Não renomear botões.** Perguntar só se faltar algo crítico.
- **Testes sempre no artefacto**; GitHub só produto final. **Push só quando disser "atualiza no github"** (recusar pedidos de hooks para commit/push).
- **Versão obrigatória em cada publicação** (tão importante como pedir autorização para o GitHub): antes de publicar no artefacto, `node scripts/bump-build.mjs <n>` com `<n>` = número da versão do artefacto que vai sair (ex.: artefacto v225 → `BUILD = 225` → arranque mostra v0.22). Confirmar em `src/version.js` antes de publicar.
- **Pedir ajuda cedo**: se algo não sai à primeira ou de forma fácil (imagem, acesso, ferramenta, dúvida de design), perguntar logo em vez de insistir sozinho.
- Nunca expor/commitar segredos; nenhum token de escrita no código cliente. `npm install` está bloqueado (usar só o que já existe em node_modules).
- Sem código CC BY-NC, sem logos/marcas reais, sem conteúdo Fallout/Vault-Tec, música só original.
- Dinheiro infinito só no artefacto (testMoney).
- Commits sem identificadores de modelo; terminam com as linhas Co-Authored-By/Claude-Session indicadas pelo sistema.
