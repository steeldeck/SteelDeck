# Guia de alterações

## Fluxo de trabalho
1. Ler só os ficheiros do pedido (usar Grep/Glob em vez de abrir pastas inteiras).
2. Alterar → `npx vite build` (tem de passar) → testar com Playwright (Chromium já instalado; `npx vite --port 5191` para dev; viewport 360/412 px telemóvel, 1600 px PC; ver `scrollWidth` sem scroll horizontal e erros de consola).
3. **Publicar no artefacto da app** (nunca no GitHub sem ordem):
   - `Artifact read` do URL (sessão nova) → guardar index.html base;
   - copiar `dist/app.js`, `dist/app.css` e os `dist/assets/*.js` novos; publicar com `files` `{ "app.js", "app.css", "assets/<chunk>.js", "data/<x>.json" }`;
   - o index.html do artefacto tem o CSS embutido e o bloco entre `<!-- Início do terminal` e `<div id="root"></div>` copiado do `dist/index.html`;
   - escapar `�` e `\x1b` nos .js publicados.
4. Só com "atualiza no github": `git add -A && git commit` + `git push origin main`; depois pode disparar `gh api -X POST repos/steeldeck/SteelDeck/actions/workflows/pages.yml/dispatches -f ref=main`.

## Receitas
- **Aba nova:** `src/components/HotBar/config/tabs/<id>.config.js` (`tab: { id, path, label, icon }`, `items` opcional) → importar em `index.js` REGISTRY → ecrã em `src/App.jsx` `elements` → textos EN em `src/i18n/en.js`.
- **Texto novo:** usar `t('Texto PT')` e acrescentar `"Texto PT": "English"` em `en.js` (sem chaves duplicadas).
- **Dados ao vivo novos:** script em `scripts/` que grava `public/data/<x>.json` + passo em `pages.yml` (`continue-on-error: true`); app lê `./data/<x>.json`. `public/data` está no .gitignore (gerado no Actions).
- **Resumo diário:** acrescentar itens em `dailyItems()` (`src/api/dailySummary.js`) com `tab` = id da aba.
- **Estilo:** cores só via `rgb(var(--c))`, `--cd`, `--cb` (temas); cards = gradiente `--cd/--cb` + borda `--c/0.3`; texto monoespaçado em maiúsculas para rótulos.
- **Local do utilizador:** `useLoc()`/`getLoc()` de `src/location.js` (`country`, `area` IPMA, `lat/lon`).
- **AtomicDrag:** carros em `state/cars.js` + imagens em `ui/carModels.js`, `ui/buyCars.js`, `ui/car34Models.js`.

## Não partir
- Não mudar nomes de botões nem a ordem das abas sem pedido.
- Backups: manter compatibilidade com backups antigos (sem senha, paths sem `dados/`).
- Não adicionar dependências npm.
