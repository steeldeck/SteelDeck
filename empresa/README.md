# Empresa virtual SteelDeck

Dez funcionários isolados, um orquestrador e um painel para o fundador validar. Só Python 3 (sem instalar nada). Não faz parte da app: nada daqui entra no site.

| Pasta | O que é |
|---|---|
| `agents/<id>/SKILL.md` | Perfil de cada um: personalidade, o que faz, o que nunca faz, como entrega |
| `agents/<id>/memoria.md` | Notas próprias; só esse funcionário as recebe |
| `config/routing.json` | Que chave, serviço e modelo usa cada um, e o fluxo |
| `.env.example` | Nomes das chaves. Copia para `.env` (fica fora do Git) |
| `empresa.py` | Orquestrador (`python3 empresa.py` mostra os comandos) |
| `ia.py` | Chama as IAs de fora, em texto e imagem |
| `painel/` | Organigrama vivo com Aprovar, Pedir revisão e Rejeitar |
| `ciclos/<id>/` | Estado, entregas e registo de cada ciclo |

## Regras que o código impõe

- Só o Coordenador e o Programador usam `CLAUDE_API_KEY`. O orquestrador não arranca se outro cargo apontar para o Claude, ou se estes dois apontarem para fora.
- Cada funcionário recebe só o seu perfil, as suas notas e as entregas que o fluxo lhe destina.
- Sem nenhuma chave externa a responder, o funcionário fica `BLOQUEADO`. O trabalho só segue com `entregar <id> <ficheiro> --simulado`, e o painel mostra "Simulado".
- Uma aprovação vale para a entrega que foi vista. Entrega nova volta a pedir validação.
- O projeto só pode ser aprovado depois de todos os que entram no ciclo. Um ciclo pode usar só algumas etapas: `novo … pedido.md ideia,terreno,plano`.
- O Polímata e o Instrutor respondem no bloco `[AGENT: …]` dos perfis deles; o veredito do Instrutor é por proposta.

## Um ciclo

`Polímata → Instrutor → Claude (plano) → Designer → Programador → Revisor + Inspetor + QA → DevOps → Crítico Externo → Tu`

```bash
python3 empresa/empresa.py novo 2026-01-05-exemplo "Título" pedido.md
```

```bash
python3 empresa/empresa.py correr polimata
```

```bash
python3 empresa/empresa.py painel
```

O QA e o Crítico Externo não abrem a app: avaliam os resultados e o resumo que lhes são entregues (`anexo testes`, `anexo resumo_publico`).

## Fora do claude.ai

- **Telemóvel:** `python3 empresa.py ficheiro Empresa.html` cria um ficheiro único. As decisões e os pedidos ficam no aparelho; o botão "Copiar para o Claude" junta tudo para colar no chat. O Claude aplica-os com `importar`.
- **PC:** atalho "Empresa SteelDeck" no ambiente de trabalho (`Empresa SteelDeck.pyw`), janela própria. Fechar a janela desliga tudo. Por baixo de "Tu" está a conversa: notas com imagens (`pedidos.json`, `imagens/`) e as respostas do Claude. Com chaves em `.env` (`Chaves deste PC.bat`), "Pôr a trabalhar" chama os funcionários externos.
- **"vê a empresa"** (o fundador diz isto no chat, com o PC ligado): a pasta do PC é a que vale. O Coordenador corre lá `conversa`, abre o ciclo (`novo`), divide o trabalho e responde com `responder <id> "<texto>" --agentes a,b`; no fim, `--feito`.
- **Imagens:** quem precisar escreve `IMAGEM: …` na entrega (ou `pedir-imagem`) e o painel mostra "Pede imagem". Só o Gemini lê imagens (gerar imagens está fora da quota gratuita da chave); para os outros, o Claude vê-as e usa `descrever`. As imagens dadas a um funcionário com Gemini vão para o Google: nunca pessoais.
