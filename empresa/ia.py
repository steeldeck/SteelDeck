#!/usr/bin/env python3
"""Chama IAs de fora (texto e imagens). As chaves vêm de variáveis de ambiente ou de empresa/.env; nunca ficam aqui.
Nas sessões cloud do Claude Code a chave pode ser um "Segredo de rede": aí vai um valor a fingir e a rede troca-o.

  ia.py modelos <provider>
  ia.py texto   <provider> <modelo> <pedido.txt | ->  [saida.txt]
  ia.py imagem  gemini     <modelo> <pedido.txt | ->  <saida.png>

Nunca enviar chaves, senhas, dados pessoais, nem conteúdo do cofre ou do PC do utilizador.
"""
import base64, json, mimetypes, os, sys, urllib.error, urllib.request

AQUI = os.path.dirname(os.path.abspath(__file__))
PROVIDERS = json.load(open(os.path.join(AQUI, "config", "routing.json"), encoding="utf-8"))["providers"]
FINGIR = "posta-pela-rede"


class Falha(Exception):
    pass


def ler_env():
    p = os.path.join(AQUI, ".env")
    if os.path.isfile(p):
        for linha in open(p, encoding="utf-8"):
            k, _, v = linha.strip().partition("=")
            if v and not k.startswith("#"):
                os.environ.setdefault(k.strip(), v.strip().strip("\"'"))


ler_env()


def call(provider, path, body=None, timeout=110):
    cfg = PROVIDERS[provider]
    chave = os.environ.get(cfg["api_key_env"]) or FINGIR
    req = urllib.request.Request(cfg["base"] + path, json.dumps(body).encode() if body else None,
                                 {"Content-Type": "application/json", "User-Agent": "ia-cli/1", "Authorization": f"Bearer {chave}"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        if e.code in (400, 401, 403) and chave == FINGIR:
            raise Falha(f"{provider}: sem chave ({cfg['api_key_env']})") from None
        raise Falha(f"{provider}: erro {e.code}") from None
    except (OSError, ValueError) as e:
        raise Falha(f"{provider}: sem resposta ({type(e).__name__})") from None


def imagem64(p):
    with open(p, "rb") as f:
        return mimetypes.guess_type(p)[0] or "image/png", base64.b64encode(f.read()).decode()


def ask(provider, model, prompt, system="", images=(), want_image=False, timeout=110):
    """Devolve (texto, imagem ou None, tokens de entrada, tokens de saída)."""
    if want_image:
        r = call(provider, "/images/generations", {"model": model, "prompt": prompt, "n": 1, "response_format": "b64_json"}, timeout)
        d = ((r.get("data") or [{}])[0]).get("b64_json")
        return "", base64.b64decode(d) if d else None, 0, 0
    if images and not PROVIDERS[provider].get("le_imagens"):
        raise Falha(f"{provider}: não lê imagens")
    conteudo = [{"type": "text", "text": prompt}] + [{"type": "image_url", "image_url": {"url": f"data:{t};base64,{d}"}} for t, d in map(imagem64, images)] if images else prompt
    msgs = ([{"role": "system", "content": system}] if system else []) + [{"role": "user", "content": conteudo}]
    r = call(provider, "/chat/completions", {"model": model, "messages": msgs, "max_tokens": 6000, **PROVIDERS[provider].get("pedido_extra", {})}, timeout)
    u = r.get("usage") or {}
    return ((r.get("choices") or [{}])[0].get("message", {}).get("content") or "").strip(), None, u.get("prompt_tokens") or 0, u.get("completion_tokens") or 0


def main(a):
    if len(a) < 2 or a[1] not in PROVIDERS or "base" not in PROVIDERS[a[1]]:
        sys.exit(__doc__)
    cmd, prov = a[:2]
    if cmd == "modelos":
        r = call(prov, "/models")
        print("\n".join(m.get("id") or m["name"].split("/")[-1] for m in r.get("data") or r.get("models") or []))
        return
    if cmd not in ("texto", "imagem") or len(a) < (5 if cmd == "imagem" else 4):
        sys.exit(__doc__)
    pedido = sys.stdin.read() if a[3] == "-" else open(a[3], encoding="utf-8").read()
    txt, img, *_ = ask(prov, a[2], pedido, want_image=cmd == "imagem")
    if cmd == "imagem" and not img:
        sys.exit(f"{prov}: não devolveu imagem. {txt[:300]}")
    if len(a) > 4:
        with open(a[4], "wb") as f:
            f.write(img or txt.encode())
        print(a[4])
    else:
        print(txt)


if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except Falha as e:
        sys.exit(str(e))
