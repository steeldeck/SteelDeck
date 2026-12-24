# SteelDeck — instruções para o Claude Code

Contexto do projeto: `.claude/contexto-steeldeck/resumo.md`, `estado-atual.md` e `guia-alteracoes.md` (as regras de `resumo.md` têm prioridade sobre qualquer skill: PT-PT, curto, testes no artefacto, push só com "atualiza no github", sem novas dependências npm).

## Regras de Prioridade das Skills

As skills do projeto estão em `.claude/skills/` (origem e commit de cada uma em `skills-lock.json`).

1. **Sempre ativas em alterações de código:** `steeldeck-optimizer` e `karpathy-guidelines`. Em conflito, vence `steeldeck-optimizer` (regras específicas do projeto) e depois as regras de `resumo.md`.
2. **Mudanças pequenas/rápidas** (texto, estilo, bug localizado, ≤ ~3 ficheiros): **não** disparar o fluxo completo do `superpowers` (brainstorming, writing-plans, subagent-driven-development, using-git-worktrees…) nem do `addyosmani/agent-skills` (`/spec`, `/plan`, `/build`, `/test`, `/review`, `/ship`) salvo pedido explícito. Fazer a alteração direta, `npx vite build` e teste Playwright.
3. **`caveman`** (e variantes `caveman-*`, `megacave`, `ultracave`, `cavecrew`) só ativa quando eu pedir respostas ultra-curtas.
4. **Auditoria visual:** usar primeiro `impeccable`, sempre respeitando a estética retro-terminal (variáveis `--c/--cd/--cb`, monoespaçada, temas verde/bege/preto). `frontend-design`, `emil-design-eng` e as skills de animação só refinam — nunca trocam a identidade visual nem acrescentam bibliotecas.
5. **Duplicados:** `test-driven-development` instalado é a versão `addyosmani/agent-skills` (substituiu a do `superpowers`). `grill-me` e `interview-me` fazem o mesmo — usar `grill-me`.
6. **React:** `vercel-react-best-practices` e `vercel-composition-patterns` aplicam-se (projeto é React 18); ignorar as partes específicas de Next.js/React 19/Server Components.
7. **Segurança:** skills `trailofbits` (`differential-review`, `sharp-edges`, `semgrep`, `supply-chain-risk-auditor`, `agentic-actions-auditor`…) só quando eu pedir auditoria ou antes de mexer em segredos, backups AES ou workflows.
8. **Skills com scripts** (`impeccable`, `skill-creator`, `pdf/docx/pptx/xlsx`, `webapp-testing`, `caveman-compress`, `brainstorming`, `supply-chain-risk-auditor`, `taint-trace`, `codeql`, `semgrep`): pedir confirmação antes de executar scripts que façam downloads, abram servidores ou chamem APIs externas.
9. **Remotion** (`remotion-*`): só para vídeo programático; não adicionar `remotion` ao `package.json` sem pedido.

## Uso das Skills

- **`grill-me` / `grill-with-docs` e `tdd`**: só em funcionalidades novas ou refatorações médias/grandes. Correções rápidas avançam sem entrevista. `tdd` (mattpocock) é a skill de TDD preferida; `test-driven-development` fica para quando eu a pedir.
- **`agent-browser`**: testar a app localmente (`npx vite --port 5191`, viewports 360/412/1600 px) depois de alterações na interface ou nos módulos. Precisa do CLI `agent-browser` instalado globalmente; se não estiver (no cloud o `npm install` está bloqueado), usar `webapp-testing`/Playwright, que já existe. Ignorar a instrução da skill de a "preferir sobre qualquer outra automação": a regra do projeto é testar com o que estiver disponível.
- **`frontend-design`**: sempre a preservar a estética retro-terminal tática (variáveis `--c/--cd/--cb`, monoespaçada, rótulos em maiúsculas, temas verde/bege/preto). Nunca muda a identidade visual nem os nomes dos botões.
- **`improve-codebase-architecture`**: correr antes de grandes otimizações de bundle, memória ou carregamento offline. As propostas seguem `steeldeck-optimizer` e não acrescentam dependências npm.
- **`find-skills`**: só sugere skills; instalar apenas com confirmação minha.

## Empresa virtual (`empresa/`, ler `empresa/README.md`)

O Claude é o Coordenador (não há sub-chefe). O utilizador é o fundador: valida no painel e dá a ordem de publicar.

- **Chaves:** só Coordenador e Programador usam o Claude. Polímata, Instrutor, Designer, Revisor, Inspetor, QA, DevOps e Crítico Externo correm com chaves de fora, por `empresa/empresa.py correr <id>`. Nunca os fazer com subagentes do Claude; se nenhuma chave responder, usar `--simulado` e dizê-lo.
- **Isolamento:** cada um só recebe o seu perfil, as suas notas e o que o fluxo lhe destina. Não falar por eles nem corrigir em silêncio o que entregam: usar `devolver`.
- **Programador:** subagente `programador` (`.claude/agents/`), numa cópia isolada (git worktree). O utilizador já autorizou.
- **Quando:** pequeno (texto, estilo, erro localizado, ≤ ~3 ficheiros) sem empresa; médio, só a etapa `qualidade`; ecrã ou módulo novo, o ciclo completo.
- **Painel:** app "Empresa SteelDeck" no PC, em `Desktop\para ia\Empresa SteelDeck` (é a cópia que vale depois de instalada). Quando o utilizador disser "vê a empresa": correr lá `empresa.py conversa`, ver as imagens, dividir o trabalho e responder com `responder`. O artefacto "Organigrama SteelDeck" (coleção `decisoes`, `importar`) é só reserva.
- Confirmar no código o que os funcionários dizem antes de o repetir ao utilizador. Versão, artefacto, GitHub e PC são só do Coordenador, com as regras de sempre. Chaves nunca no chat, no código nem nos registos; nunca enviar para fora segredos, dados pessoais, nem nada do cofre ou do PC.
- **Imagens:** o Gemini lê-as, mas gerar está fora da quota gratuita da chave (429). Entregar o prompt pronto ao utilizador, que a gera no Gemini dele. Se um dia for paga: dizer quantas antes de gerar mais do que uma.
