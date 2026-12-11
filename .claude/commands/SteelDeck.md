---
description: Carrega o contexto do projeto SteelDeck e trabalha numa alteração (uso: /SteelDeck [pedido])
argument-hint: [pedido opcional]
---
Estás a trabalhar no projeto **SteelDeck** (este repositório). O objetivo é sempre introduzir novas funcionalidades ou alterar o SteelDeck.

1. Lê APENAS estes 3 ficheiros, e nada mais do repositório por agora:
   - `.claude/contexto-steeldeck/resumo.md`
   - `.claude/contexto-steeldeck/estado-atual.md`
   - `.claude/contexto-steeldeck/guia-alteracoes.md`
2. Segue as regras do utilizador descritas em `resumo.md` (PT-PT, curto, testes no artefacto, push só com "atualiza no github", etc.).
3. Poupa contexto: não explores pastas inteiras; usa Grep/Glob para encontrar só os ficheiros do pedido e lê apenas as partes necessárias.

Pedido: $ARGUMENTS

- Se o pedido estiver vazio: confirma numa linha que o contexto do SteelDeck está carregado e pergunta o que vamos adicionar ou alterar.
- Se houver pedido: analisa só os ficheiros relevantes e executa a alteração seguindo `guia-alteracoes.md` (build, teste, publicar no artefacto).

No fim de qualquer alteração relevante, atualiza `.claude/contexto-steeldeck/estado-atual.md` (secções "Feito recentemente", "Decisões técnicas", "Pendente" e a data), em poucas linhas, para a sessão seguinte começar com a memória em dia.
