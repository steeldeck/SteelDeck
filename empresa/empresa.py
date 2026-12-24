#!/usr/bin/env python3
"""Empresa virtual SteelDeck: orquestrador de turnos. Só usa a biblioteca padrão do Python.

  empresa.py verificar                          confirma perfis, isolamento e chaves
  empresa.py novo <id> "<título>" <pedido.md> [etapas]
                                                abre um ciclo; etapas (ex.: ideia,terreno,plano) para não usar a empresa toda
  empresa.py correr <agente|etapa>              chama os funcionários com chave externa (a etapa corre em paralelo)
  empresa.py comecar <coordenador|programador>  marca o Claude como a trabalhar nesse cargo
  empresa.py entregar <agente> <ficheiro> [--tokens N] [--simulado]
                                                regista o trabalho do Claude (coordenador, programador), ou uma simulação assinalada
  empresa.py anexo <nome> <ficheiro>            junta material para as etapas (diff, testes, estado_release, resumo_publico)
  empresa.py validar <agente|projeto> aprovar|revisao|rejeitar [nota]
  empresa.py devolver <agente> "<nota>"         o Coordenador devolve um trabalho (não é uma aprovação nem uma rejeição do fundador)
  empresa.py parecer <agente> "<texto>"         resposta do Coordenador a uma entrega (fica visível ao fundador; não muda o veredito)
  empresa.py importar <ficheiro>                aplica as decisões e pedidos do fundador (texto copiado do painel ou .json)
  empresa.py conversa                           notas do fundador ainda sem resposta (com as imagens que juntou)
  empresa.py responder <id|-> "<texto>" [--agentes a,b] [--feito]
                                                responde ao fundador no painel e diz por quem dividiu o trabalho
  empresa.py descrever <agente> "<texto>"       o que o Claude viu nas imagens, para funcionários cuja IA não as lê
  empresa.py pedir-imagem <agente> "<o quê>"    pede uma imagem ao fundador em nome de um funcionário
  empresa.py ficheiro <saida.html>              painel num ficheiro único, para abrir sem servidor
  empresa.py estado                             mostra o organigrama
  empresa.py exportar <ficheiro.json>           estado para o painel do artefacto
  empresa.py painel [porta]                     painel local com botões (http://localhost:5195)

O ciclo ativo é o último aberto; para outro: CICLO=<id> empresa.py ...
"""
import base64, concurrent.futures as cf, http.server, json, os, re, sys, threading, time
import ia

AQUI = ia.AQUI
ROT = json.load(open(os.path.join(AQUI, "config", "routing.json"), encoding="utf-8"))
AG, FLUXO = ROT["agentes"], ROT["fluxo"]
DO_CLAUDE = {"coordenador", "programador"}
ACOES = {"aprovar": "APROVADO", "revisao": "BLOQUEADO", "rejeitar": "BLOQUEADO"}
TRINCO = threading.RLock()


def ler(p):
    with open(p, encoding="utf-8") as f:
        return f.read()


def agora():
    return time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime()) + " UTC"


def pasta(cid=""):
    c = os.path.join(AQUI, "ciclos")
    cid = cid or os.environ.get("CICLO") or (ler(os.path.join(c, "ativo")).strip() if os.path.isfile(os.path.join(c, "ativo")) else "")
    if not cid or not os.path.isdir(os.path.join(c, cid)):
        sys.exit("Sem ciclo aberto. Usa: empresa.py novo ...")
    return os.path.join(c, cid)


def carregar(cid=""):
    return json.loads(ler(os.path.join(pasta(cid), "estado.json")))


def do_ciclo(e):
    """Etapas e funcionários deste ciclo (por omissão, todos)."""
    fl = [f for f in FLUXO if f["id"] in e.get("etapas", []) or f["id"] == "final"] if e.get("etapas") else FLUXO
    return fl, [i for i in AG if any(i in f["agentes"] for f in fl)]


def guardar(e):
    p = os.path.join(pasta(e["id"]), "estado.json")
    with open(p + ".tmp", "w", encoding="utf-8") as f:
        json.dump(e, f, ensure_ascii=False, indent=1)
    os.replace(p + ".tmp", p)


def mudar(fn, cid=""):
    """Lê, altera e grava o estado de uma vez (os três da Qualidade escrevem ao mesmo tempo)."""
    with TRINCO:
        e = carregar(cid); r = fn(e); guardar(e); return r


def registar(e, quem, texto, **x):
    e["log"].append({"quando": agora(), "agente": quem, "texto": texto, **x})


# ---------- regras ----------
def verificar():
    erros = []
    for i, a in AG.items():
        s = os.path.join(AQUI, "agents", i, "SKILL.md")
        if not os.path.isfile(s):
            erros.append(f"{i}: falta SKILL.md"); continue
        quer = "CLAUDE_API_KEY" if i in DO_CLAUDE else "EXTERNAL_API_KEY"
        if a["key_source"] != quer or f"key_source: {quer}" not in ler(s):
            erros.append(f"{i}: key_source devia ser {quer}")
        for r in a["rota"]:
            if (r["provider"] == "claude") != (i in DO_CLAUDE):
                erros.append(f"{i}: não pode usar {r['provider']}")
            elif r["provider"] not in ROT["providers"]:
                erros.append(f"{i}: provider desconhecido {r['provider']}")
    for n, p in ROT["providers"].items():
        if not re.fullmatch(r"[A-Z_]+_API_KEY", p["api_key_env"]):
            erros.append(f"{n}: api_key_env tem de ser o nome de uma variável, nunca uma chave")
    return erros


def etapa_de(ag):
    return next(f for f in FLUXO if ag in f["agentes"])


def entrada(e, ag):
    """O que este funcionário recebe: só as entregas previstas no fluxo. Nunca o perfil nem as notas de outro."""
    rec = etapa_de(ag)["recebe"]; rec = rec[ag] if isinstance(rec, dict) else rec
    partes, falta = [], []
    for r in rec:
        opcional = r.endswith("?"); r = r.rstrip("?")
        if r in AG:
            t = e["agentes"][r].get("entrega")
        elif r == "pedido":
            t = e["pedido"]
        else:
            t = e["anexos"].get(r)
        if not t:
            if not opcional:
                falta.append(r)
        else:
            partes.append((r, t))
    return partes, falta


def montar(ag, partes, nota="", anterior="", imagens=(), descricao=""):
    base = os.path.join(AQUI, "agents", ag)
    system = ler(os.path.join(base, "SKILL.md")).split("---", 2)[2].strip()
    notas = ler(os.path.join(base, "memoria.md")).strip()
    nomes = {i: a["nome"] for i, a in AG.items()} | {"pedido": "Pedido do fundador", "diff": "Alteração de código (diff)", "testes": "Resultados reais dos testes",
             "estado_release": "Estado real da publicação", "inventario": "O que a app já tem hoje (facto, verificado no código)", "resumo_publico": "O que a empresa mostra para fora"}
    user = "\n\n".join(f"### {nomes[r]}\n{t}" for r, t in partes)
    if nota:
        user += f"\n\n### A tua entrega anterior\n{anterior}\n\n### Pedido de revisão\n{nota}\nEntrega outra vez o trabalho completo, já corrigido."
    if imagens:
        user += "\n\n### Imagens do fundador\n" + (descricao or "Vão juntas a este pedido.") + "\nUsa só o que se vê nelas."
    elif ag not in DO_CLAUDE:
        user += "\n\nSe não conseguires mesmo trabalhar sem uma imagem do fundador, faz o que puderes e acrescenta na ENTREGA uma linha: IMAGEM: o que precisas de ver."
    return system + "\n\n## As tuas notas\n" + notas, user + "\n\nFaz agora só a tua parte, no formato pedido, em português de Portugal."


def separar(txt, ag=""):
    m = re.search(r"\[AGENT:\s*[^\]]+\]", txt)
    if m:  # formato em bloco: o veredito é por proposta e o handoff é o do perfil
        corpo = re.sub(r"\n?```\w*\s*$", "", txt[m.start():]).strip()
        n = {k: len(re.findall(r"(?:->|→)\W*" + k + r"\b", corpo)) for k in ("SIM", "AJUSTAR", "NÃO")}
        h = re.search(r"Handoff Obrigatório:\*\*\s*(.+)", ler(os.path.join(AQUI, "agents", ag, "SKILL.md")))
        return " · ".join(f"{q} {k}" for k, q in n.items() if q) or "—", corpo, h.group(1).replace("`", "") if h else "—"
    v = re.search(r"VEREDITO\W*\s*(SIM|N[ÃA]O|AJUSTAR)", txt, re.I)
    h = re.search(r"\**HANDOFF\**\s*:?\**\s*(.+)\Z", txt, re.I | re.S)
    corpo = re.sub(r"(?i)\A.*?\**ENTREGA\**\s*:\**", "", txt, count=1, flags=re.S) if re.search(r"(?i)\bENTREGA\**\s*:", txt) else txt
    corpo = re.sub(r"\n\**HANDOFF\**\s*:?.*\Z", "", corpo, flags=re.I | re.S).strip()
    if h and len(h.group(1)) > 600:  # escreveu o handoff a meio: o texto todo fica na entrega, para não se perder nada
        return (v.group(1).upper().replace("NAO", "NÃO") if v else "—"), re.sub(r"(?i)\A\W*VEREDITO.*\n", "", txt).strip(), h.group(1).strip().split("\n")[0]
    return (v.group(1).upper().replace("NAO", "NÃO") if v else "—"), corpo or txt, (h.group(1).strip() if h else "—")


def receber(ag, txt, prov, modelo, tin, tout, simulado=False, segundos=0, cid=""):
    ver, corpo, hand = separar(txt, ag)

    def f(e):
        a = e["agentes"][ag]
        if a.get("entrega"):
            a.setdefault("anteriores", []).append({k: a.get(k) for k in ("n", "entrega", "veredito", "handoff", "decisao", "nota")})
        a.update(estado="A VALIDAR", n=a.get("n", 0) + 1, entrega=corpo, veredito=ver, handoff=hand, provider=prov, modelo=modelo,
                 simulado=simulado, tokens_in=a.get("tokens_in", 0) + tin, tokens_out=a.get("tokens_out", 0) + tout, quando=agora(), decisao="", nota="", erro="", parecer="",
                 pede_imagem=(re.findall(r"(?m)^\W*IMAGEM\W*:\W*(.{4,300})", corpo) or [""])[0])
        registar(e, ag, f"Entregou {etapa_de(ag)['titulo'].lower()}" + (" (SIMULADO)" if simulado else ""), skill=f"agents/{ag}/SKILL.md",
                 provider=prov, modelo=modelo, tokens=tin + tout, segundos=segundos, veredito=ver)
        if ag == "instrutor" and ver == "NÃO":
            e["agentes"]["polimata"].update(estado="BLOQUEADO", nota="O Instrutor recusou a ideia: " + corpo[:400])
            registar(e, "coordenador", "Handoff devolvido ao Polímata: o Instrutor disse NÃO.")
    mudar(f, cid)
    return ver


def correr(ag, cid=""):
    a = AG[ag]
    if ag in DO_CLAUDE:
        return f"{ag}: usa a chave do Claude. É o Claude que faz e regista com 'entregar'."
    e = carregar(cid); partes, falta = entrada(e, ag)
    if falta:
        mudar(lambda e: (e["agentes"][ag].update(estado="BLOQUEADO", erro="À espera de: " + ", ".join(falta)), registar(e, ag, "Bloqueado à espera de: " + ", ".join(falta))), cid)
        return f"{ag}: BLOQUEADO, falta {', '.join(falta)}"
    if ag == "designer" and e["agentes"]["instrutor"].get("veredito") == "NÃO":
        return "designer: o Instrutor disse NÃO; a ideia tem de voltar ao Polímata."
    imgs = [os.path.join(AQUI, "imagens", i) for i in e["agentes"][ag].get("imagens", [])]
    desc = e["agentes"][ag].get("imagens_texto", "")
    system, user = montar(ag, partes, e["agentes"][ag].get("nota", ""), e["agentes"][ag].get("entrega", ""), imgs, desc)
    e["agentes"][ag]["recebeu"] = [r for r, _ in partes]
    mudar(lambda e: (e["agentes"][ag].update(estado="A TRABALHAR", recebeu=[r for r, _ in partes], entrada=user, erro=""), registar(e, ag, "Começou a trabalhar. Recebeu: " + ", ".join(r for r, _ in partes))), cid)
    erros = []
    for r in a["rota"]:
        t = time.time()
        try:
            ve = bool(ROT["providers"][r["provider"]].get("le_imagens"))
            if imgs and not ve and not desc:
                raise ia.Falha(f"{r['provider']}: não lê imagens; falta o Claude descrevê-las (diz-lhe \"vê a empresa\")")
            txt, _, tin, tout = ia.ask(r["provider"], r["model"], user, system, images=imgs if ve else (), timeout=60)
            if not re.search(r"(?i)ENTREGA|\[AGENT:", txt) or len(txt) < 80:
                raise ia.Falha(f"{r['provider']}: resposta fora do formato")
        except ia.Falha as x:
            erros.append(str(x)); continue
        ver = receber(ag, txt, r["provider"], r["model"], tin or len(system + user) // 4, tout or len(txt) // 4, segundos=round(time.time() - t), cid=cid)
        return f"{ag}: entregue por {r['provider']} em {round(time.time() - t)} s, veredito {ver}" + (f" (antes: {'; '.join(erros)})" if erros else "")
    mudar(lambda e: (e["agentes"][ag].update(estado="BLOQUEADO", erro="Nenhuma chave externa respondeu: " + "; ".join(erros)), registar(e, ag, "Sem chave externa disponível. Precisa de simulação assinalada.")), cid)
    return f"{ag}: BLOQUEADO. {'; '.join(erros)}. Para não parar: 'entregar {ag} <ficheiro> --simulado'."


def pedidos():
    p = os.path.join(AQUI, "pedidos.json")
    return json.loads(ler(p)) if os.path.isfile(p) else []


def gravar_json(nome, x):
    p = os.path.join(AQUI, nome)
    with open(p + ".tmp", "w", encoding="utf-8") as f:
        json.dump(x, f, ensure_ascii=False, indent=1)
    os.replace(p + ".tmp", p)


def guardar_imagens(l, pid):
    """Imagens vindas do painel, em base64. Só ficam se forem mesmo imagens."""
    nomes = []
    for n, b in enumerate((l or [])[:6]):
        b = base64.b64decode(str(b).split(",")[-1], validate=True)
        ext = "png" if b[:8] == b"\x89PNG\r\n\x1a\n" else "jpg" if b[:3] == b"\xff\xd8\xff" else "webp" if b[:4] == b"RIFF" and b[8:12] == b"WEBP" else ""
        if not ext:
            raise ValueError("não é uma imagem")
        os.makedirs(os.path.join(AQUI, "imagens"), exist_ok=True)
        nomes.append(f"{pid}-{n}.{ext}")
        with open(os.path.join(AQUI, "imagens", nomes[-1]), "wb") as f:
            f.write(b)
    return nomes


def decidir(d):
    """Uma decisão ou um pedido vindo do painel. Repetir a mesma não faz nada."""
    q, acao = str(d["quem"]), str(d["acao"])
    if acao == "pedido":
        pid, txt = str(d["id"])[:40], str(d.get("nota", "")).strip()[:4000]
        if not re.fullmatch(r"[a-z0-9-]+", pid) or not txt or (q != "empresa" and q not in AG):
            return "Pedido vazio ou para alguém que não existe."
        with TRINCO:
            l = pedidos()
            if all(x["id"] != pid for x in l):
                im = guardar_imagens(d.get("imagens"), pid)
                gravar_json("pedidos.json", l + [{"id": pid, "quem": q, "texto": txt, "quando": str(d.get("quando", ""))[:30], "estado": "por ler", "imagens": im}])
        return "ok"
    cid = d.get("ciclo")
    if cid not in ciclos():
        return "Esse ciclo não existe."
    if acao == "imagem":
        if q not in AG:
            return "Funcionário desconhecido."
        im = guardar_imagens(d.get("imagens"), f"{q}-{int(time.time() * 1000)}")
        mudar(lambda e: (e["agentes"][q].update(imagens=e["agentes"][q].get("imagens", []) + im, pede_imagem="", imagens_texto=""), registar(e, "fundador", f"Deu {len(im)} imagem(ns) a {AG[q]['nome']}")), cid)
        return "ok"
    return validar(q, acao, str(d.get("nota", ""))[:1000], d.get("n"), cid, str(d.get("quando", ""))[:30])


def validar(quem, acao, nota="", n=None, cid="", quando=""):
    if acao not in ACOES:
        return "Ação desconhecida."

    def f(e):
        if quem == "projeto":
            falta = [AG[i]["nome"] for i in do_ciclo(e)[1] if e["agentes"][i]["estado"] != "APROVADO"]
            if acao == "aprovar" and falta:
                return "Falta aprovar: " + ", ".join(falta)
            if quando and quando <= e["final"].get("decidido", ""):
                return "ok"
            e["final"] = {"decisao": acao, "nota": nota, "quando": agora(), "decidido": quando}
        else:
            a = e["agentes"].get(quem)
            if not a or not a.get("entrega"):
                return f"{quem} ainda não entregou nada."
            if n and n != a["n"]:
                return f"{quem}: a decisão era sobre uma entrega antiga."
            if quando and quando <= a.get("decidido", ""):
                return "ok"
            a.update(estado=ACOES[acao], decisao=acao, nota=nota, decidido=quando or a.get("decidido", ""))
        registar(e, "fundador", {"aprovar": "Aprovou ", "revisao": "Pediu revisão a ", "rejeitar": "Rejeitou "}[acao] + (AG[quem]["nome"] if quem in AG else "o projeto") + (f": {nota}" if nota else ""))
        return "ok"
    return mudar(f, cid)


def painel(porta=5195):
    raiz = os.path.join(AQUI, "painel")

    class H(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **k):
            super().__init__(*a, directory=raiz, **k)

        def log_message(self, *_):
            pass

        def _json(self, c, x):
            b = json.dumps(x, ensure_ascii=False).encode()
            self.send_response(c); self.send_header("Content-Type", "application/json; charset=utf-8"); self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)

        def do_GET(self):
            if self.path.split("?")[0] == "/estado.json":
                with TRINCO:
                    self._json(200, tudo())
            elif re.fullmatch(r"/imagens/[a-z0-9_-]+\.(png|jpg|webp)", self.path) and os.path.isfile(os.path.join(AQUI, self.path[1:])):
                with open(os.path.join(AQUI, self.path[1:]), "rb") as f:
                    b = f.read()
                self.send_response(200); self.send_header("Content-Type", "image/" + self.path.split(".")[-1].replace("jpg", "jpeg")); self.send_header("X-Content-Type-Options", "nosniff")
                self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
            else:
                super().do_GET()

        def do_POST(self):
            # só a própria página pode decidir: um site aberto noutro separador não consegue mandar JSON para aqui
            if self.path not in ("/decisao", "/correr") or self.headers.get("Content-Type") != "application/json" or self.headers.get("Host", "").split(":")[0] not in ("localhost", "127.0.0.1"):
                self._json(403, {"erro": "recusado"}); return
            try:
                t = int(self.headers.get("Content-Length", 0))
                if not 0 < t < 30_000_000:
                    raise ValueError
                d = json.loads(self.rfile.read(t))
                if self.path == "/correr":
                    q, cid = str(d["quem"]), str(d["ciclo"])
                    if q not in AG or q in DO_CLAUDE or cid not in ciclos() or q not in do_ciclo(carregar(cid))[1]:
                        self._json(409, {"resultado": "Este trabalho é feito pelo Claude, no chat."}); return
                    if carregar(cid)["agentes"][q]["estado"] == "A TRABALHAR":
                        self._json(409, {"resultado": "Já está a trabalhar."}); return
                    threading.Thread(target=correr, args=(q, cid)).start()  # fechar a janela não corta um trabalho a meio
                    self._json(200, {"resultado": "ok"}); return
                r = decidir(d)
            except (ValueError, KeyError, TypeError):
                self._json(400, {"erro": "pedido inválido"}); return
            self._json(200 if r == "ok" else 409, {"resultado": r})
    for c in ciclos():  # quem ficou a meio quando o PC se desligou
        for i, x in carregar(c)["agentes"].items():
            if x["estado"] == "A TRABALHAR" and i not in DO_CLAUDE:
                mudar(lambda e: e["agentes"][i].update(estado="BLOQUEADO", erro="O trabalho foi interrompido. Manda trabalhar outra vez."), c)
    print(f"Painel em http://localhost:{porta}")
    http.server.ThreadingHTTPServer(("127.0.0.1", porta), H).serve_forever()


def publico(e):
    """Estado para o painel: junta os dados do roteamento (nomes de variáveis, nunca chaves)."""
    ag = {i: {**{k: AG[i][k] for k in ("nome", "papel", "equipa", "key_source")}, "rota": [f"{r['provider']} · {r['model']}" for r in AG[i]["rota"]],
              "key_env": ROT["providers"][e["agentes"][i].get("provider") or AG[i]["rota"][0]["provider"]]["api_key_env"],
              "skill": ler(os.path.join(AQUI, "agents", i, "SKILL.md")).split("---", 2)[2].strip(), **e["agentes"][i], "fora": i not in do_ciclo(e)[1]} for i in AG}
    return {**{k: e[k] for k in ("id", "titulo", "pedido", "criado", "log", "final")}, "agentes": ag, "fluxo": do_ciclo(e)[0], "checklist": e["anexos"].get("checklist", ""), "sumario": e["anexos"].get("sumario", "")}


def ciclos():
    d = os.path.join(AQUI, "ciclos")
    return [c for c in os.listdir(d) if os.path.isfile(os.path.join(d, c, "estado.json"))]


def tudo():
    """Todos os ciclos, o mais recente primeiro."""
    return {"ciclos": sorted((publico(carregar(c)) for c in ciclos()), key=lambda e: e["criado"], reverse=True), "pedidos": pedidos()}


def main(a):
    if not a:
        sys.exit(__doc__)
    erros = verificar()
    if erros:
        sys.exit("Regras quebradas:\n- " + "\n- ".join(erros))
    c = a[0]
    if c == "verificar":
        print(f"{len(AG)} perfis em ordem. Chave do Claude só em: {', '.join(sorted(DO_CLAUDE))}.")
    elif c == "novo":
        if not re.fullmatch(r"[a-z0-9-]+", a[1]):
            sys.exit("O id do ciclo só leva letras minúsculas, números e hífenes.")
        et = a[4].split(",") if len(a) > 4 else []
        if set(et) - {f["id"] for f in FLUXO}:
            sys.exit("Etapa desconhecida.")
        d = os.path.join(AQUI, "ciclos", a[1]); os.makedirs(d)
        with open(os.path.join(AQUI, "ciclos", "ativo"), "w") as f:
            f.write(a[1])
        e = {"id": a[1], "etapas": et, "titulo": a[2], "pedido": ler(a[3]).strip(), "criado": agora(), "agentes": {i: {"estado": "IDLE"} for i in AG}, "anexos": {}, "log": [], "final": {"decisao": ""}}
        registar(e, "fundador", "Abriu o ciclo: " + a[2]); os.environ["CICLO"] = a[1]; guardar(e); print("Ciclo aberto:", a[1])
    elif c == "correr":
        quem = next((f["agentes"] for f in FLUXO if f["id"] == a[1]), [a[1]])
        if quem == [a[1]] and a[1] not in AG:
            sys.exit("Funcionário ou etapa desconhecida.")
        with cf.ThreadPoolExecutor(4) as p:
            for r in p.map(correr, quem):
                print(r)
    elif c == "entregar":
        sim = "--simulado" in a
        if (a[1] not in DO_CLAUDE) and not sim:
            sys.exit(f"{a[1]} trabalha com chave externa: usa 'correr', ou '--simulado' se nenhuma chave responder.")
        tk = int(a[a.index("--tokens") + 1]) if "--tokens" in a else 0
        txt = ler(a[2]); partes, _ = entrada(carregar(), a[1])
        mudar(lambda e: e["agentes"][a[1]].update(recebeu=[r for r, _ in partes], entrada=montar(a[1], partes)[1]))
        print(receber(a[1], txt, AG[a[1]]["rota"][0]["provider"], "simulado no chat" if sim else "sessão do Claude Code", tk or sum(len(t) for _, t in partes) // 4, 0 if tk else len(txt) // 4, sim))
    elif c == "anexo":
        t = ler(a[2]).strip(); mudar(lambda e: e["anexos"].update({a[1]: t})); print("ok")
    elif c == "validar":
        print(validar(a[1], a[2], " ".join(a[3:])))
    elif c == "comecar" and a[1] in DO_CLAUDE:
        partes, falta = entrada(carregar(), a[1])
        if falta:
            sys.exit(f"{a[1]}: falta {', '.join(falta)}")
        mudar(lambda e: (e["agentes"][a[1]].update(estado="A TRABALHAR", recebeu=[r for r, _ in partes], entrada=montar(a[1], partes)[1]), registar(e, a[1], "Começou a trabalhar. Recebeu: " + ", ".join(r for r, _ in partes))))
        print("ok")
    elif c == "devolver":
        def f(e):
            x = e["agentes"][a[1]]
            if not x.get("entrega"):
                sys.exit(f"{a[1]} ainda não entregou nada.")
            x.update(estado="BLOQUEADO", nota=a[2]); registar(e, "coordenador", f"Devolveu o trabalho a {AG[a[1]]['nome']}: {a[2]}")
        mudar(f); print("devolvido")
    elif c == "parecer":
        mudar(lambda e: (e["agentes"][a[1]].update(parecer=a[2]), registar(e, "coordenador", f"Respondeu à entrega de {AG[a[1]]['nome']}: {a[2]}"))); print("ok")
    elif c == "importar":
        t = ler(a[1]); m = re.search(r"DADOS:\s*(\[.*\])", t, re.S); d = json.loads(m.group(1) if m else t)
        for x in d if isinstance(d, list) else [d]:
            print(x.get("ciclo", ""), x["quem"], x["acao"], "->", decidir(x))
    elif c == "conversa":
        print(json.dumps([x for x in pedidos() if x.get("de") != "claude" and x["estado"] != "feito"], ensure_ascii=False, indent=1))
    elif c == "responder":
        ags = a[a.index("--agentes") + 1].split(",") if "--agentes" in a else []
        l = pedidos(); alvo = next((x for x in l if x["id"] == a[1]), None)
        if set(ags) - set(AG) or (a[1] != "-" and not alvo):
            sys.exit("Funcionário ou nota desconhecida.")
        if alvo:
            alvo["estado"] = "feito" if "--feito" in a else "em curso"
        l.append({"id": f"c{int(time.time() * 1000)}", "de": "claude", "texto": a[2], "quando": agora(), "agentes": ags, "a": a[1]})
        gravar_json("pedidos.json", l); print("ok")
    elif c == "descrever":
        mudar(lambda e: (e["agentes"][a[1]].update(imagens_texto=a[2]), registar(e, "coordenador", f"Descreveu as imagens a {AG[a[1]]['nome']}"))); print("ok")
    elif c == "pedir-imagem":
        mudar(lambda e: (e["agentes"][a[1]].update(pede_imagem=a[2]), registar(e, a[1], "Precisa de uma imagem: " + a[2]))); print("ok")
    elif c == "ficheiro":
        h = ler(os.path.join(AQUI, "painel", "index.html"))
        with open(os.path.join(AQUI, "painel", "equipa.webp"), "rb") as f:
            h = h.replace("url(equipa.webp)", "url(data:image/webp;base64," + base64.b64encode(f.read()).decode() + ")")
        dados = json.dumps(tudo(), ensure_ascii=False).replace("<", "\\u003c")
        with open(a[1], "w", encoding="utf-8") as f:
            f.write(h.replace("<script>", "<script>window.EMPRESA=" + dados + "</script>\n<script>", 1))
        print(a[1])
    elif c == "estado":
        e = carregar(); print(e["titulo"])
        for i, x in e["agentes"].items():
            print(f"  {AG[i]['nome']:<20}{x['estado']:<13}{x.get('veredito', ''):<9}{AG[i]['key_source']:<18}{x.get('modelo', '')}{'  SIMULADO' if x.get('simulado') else ''}")
    elif c == "exportar":
        with open(a[1], "w", encoding="utf-8") as f:
            json.dump(tudo(), f, ensure_ascii=False)
        print(a[1])
    elif c == "painel":
        painel(int(a[1]) if len(a) > 1 else 5195)
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
