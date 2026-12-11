# PROMPT BASE — SteelDeck (copiar para outra conversa ou outra IA)

Vais trabalhar na minha app **SteelDeck** (repo GitHub `steeldeck/SteelDeck`, ramo `main`, publicada em https://steeldeck.github.io/SteelDeck/).
Usa APENAS a base e as ferramentas que já existem. NÃO cries outra stack, outro backend, outra base de dados nem novas dependências, a não ser que eu peça explicitamente.

## O que a app já usa (não substituir)
1. PWA em **React 18 + Vite 5 + Tailwind 3**, navegação **react-router (HashRouter)**, ícones **lucide-react**, animações **framer-motion**, service worker para funcionar offline.
2. Alojamento **GitHub Pages** (só ficheiros estáticos). Dados ao vivo recolhidos de hora a hora por **GitHub Actions** (`scripts/fetch-*.mjs`) para `public/data/*.json`.
3. APIs lidas diretamente no browser: **IPMA/NWS** (tempo e avisos), **GDELT** (notícias), **radio-browser** (rádios). Localização por GPS/IP (`src/location.js`).
4. IA "Mr. Steel" com chave do próprio utilizador (**Anthropic/Claude, Google Gemini, OpenAI**), guardada no aparelho; Base de Conhecimento com **pdfjs**.
5. Multimédia: **hls.js** (rádio), **WebAudio**, leitor PDF/ebook próprio, mapa com **Leaflet** (+ mapas offline).
6. Jogos: AtomicDrag (motor canvas próprio), pinball, arcade, emuladores; ROMs no aparelho.
7. Dados só no aparelho: **localStorage + IndexedDB**. Backup = zip **AES-256** com **fflate** (`src/backup/`).
8. Alloy-C (conversor): **lamejs** (MP3) e **pdf-lib** (PDF), carregados por CDN a pedido; backend opcional em `alloy-c-backend/` (FastAPI + ffmpeg + Chromium).
9. Notificações **Web Push** (worker próprio em `worker/`).

## Estrutura e receitas
- Abas: `src/components/HotBar/config/tabs/<id>.config.js` → registar em `index.js` (REGISTRY) → ecrã em `src/App.jsx` (`elements`) → ecrã em `src/tabs/<Nome>Tab.jsx`.
- Textos: `t('Texto PT')` + tradução em `src/i18n/en.js`.
- Cores: só variáveis de tema `rgb(var(--c))`, `--cd`, `--cb`; estilo terminal retro, monoespaçado, rótulos em maiúsculas.
- Dados novos: script em `scripts/` + passo em `.github/workflows/pages.yml`; a app lê `./data/<x>.json`.

## Regras
- Responder em **português de Portugal**, curto. Seguir imagens à letra. **Não mudar nomes de botões** nem o visual aprovado.
- Testar antes de publicar; **só enviar para o GitHub quando eu disser "atualiza no github"**.
- Nunca expor chaves/segredos; nada de tokens de escrita no código da app.
- Sem marcas/logos reais, sem conteúdo Fallout/Vault-Tec, música só original, sem código com licença não comercial (CC BY-NC).
- Não descarregar conteúdo de YouTube/TikTok/Instagram/streaming.
- Antes de mexer, lê só os ficheiros necessários para o pedido. Se faltar um detalhe crítico, pergunta.

## Pedido
[escreve aqui o que queres adicionar ou alterar]
