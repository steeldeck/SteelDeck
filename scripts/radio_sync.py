#!/usr/bin/env python3
"""IronWave: a pasta do PC manda na rádio.

Vigia RadiowavMusic/OnMusic. Quando uma música entra ou sai, converte o que é novo (mono, 48 kbps, mesmo volume),
escreve public/audio/ironwave/lista.json e envia só public/audio/ironwave/ para o GitHub. O site publica em cerca de 5 minutos.
Só biblioteca padrão + ffmpeg + git. As credenciais são as do Git do PC: este ficheiro não lê nem guarda nenhuma.

  radio_sync.py <RadiowavMusic> --ver       mostra o que mudaria, sem enviar nada
  radio_sync.py <RadiowavMusic> --uma-vez   atualiza agora e sai
  radio_sync.py <RadiowavMusic>             fica a vigiar
"""
import array, hashlib, json, os, re, shutil, subprocess, sys, time, unicodedata
from pathlib import Path

REPO = os.environ.get('RADIO_REPO', 'https://github.com/steeldeck/SteelDeck.git')
DADOS = Path(os.environ.get('RADIO_DADOS') or Path(os.environ.get('LOCALAPPDATA', Path.home())) / 'RadioIronWave')
AUDIO = {'.mp3', '.m4a', '.aac', '.wav', '.ogg', '.opus', '.flac', '.wma', '.mp4', '.webm', '.mkv', '.mov'}
SUB = 'public/audio/ironwave'
LONGA = 900          # acima de 15 min divide-se em partes
MAX_TOTAL = 400e6    # o GitHub Pages tem limite de tamanho
VERSAO = '1'         # mudar obriga a converter tudo de novo
JANELA = {'creationflags': 0x08000000} if os.name == 'nt' else {}  # sem janelas pretas a abrir

AMB = {**os.environ, 'GIT_TERMINAL_PROMPT': '0', 'GCM_INTERACTIVE': 'never'}  # nunca ficar à espera de uma janela de senha


def corre(*a, **k):
    r = subprocess.run([str(x) for x in a], stdout=subprocess.PIPE, stderr=subprocess.PIPE, stdin=subprocess.DEVNULL, timeout=1800, env=AMB, **JANELA, **k)
    if r.returncode:
        raise RuntimeError(f"{a[0]} {a[1] if len(a) > 1 else ''}: {r.stderr.decode('utf-8', 'replace').strip()[-300:]}")
    return r.stdout


def prazo(rel):
    """"[ate 2026-12-26 00h00]" no nome do ficheiro ou da pasta: hora do PC até à qual a música toca."""
    m = re.search(r'\[at[eé] (\d{4}-\d\d-\d\d)(?: (\d\d)h(\d\d))?\]', unicodedata.normalize('NFC', str(rel)), re.I)
    return time.mktime(time.strptime(f"{m[1]} {m[2] or '00'}:{m[3] or '00'}", '%Y-%m-%d %H:%M')) if m else None


def sem_prazo(t):
    return re.sub(r'\s*\[at[^\]]*\]', '', t).strip()


def slug(t):
    t = unicodedata.normalize('NFKD', t).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', t).strip('-')[:40] or 'faixa'


def info(f):
    try:
        d = json.loads(corre('ffprobe', '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_name,channels,bit_rate:format=duration', '-of', 'json', f))
    except RuntimeError:
        raise RuntimeError('ficheiro estragado ou incompleto') from None
    if not d.get('streams'):
        raise RuntimeError('não tem som')
    s = d['streams'][0]
    return float(d['format']['duration']), s['codec_name'] == 'mp3' and s['channels'] == 1 and int(s.get('bit_rate') or 1e9) <= 64000


# ---------- gravações longas ----------
def envelope(f):
    a = array.array('h')
    a.frombytes(corre('ffmpeg', '-v', 'error', '-i', f, '-vn', '-af', 'highpass=f=200', '-ac', '1', '-ar', '4000', '-f', 's16le', '-'))
    return [sum(map(abs, a[i:i + 400:2])) / 200 for i in range(0, len(a) - 400, 400)]  # 10 valores por segundo


def cor(x, y):
    n = min(len(x), len(y)); mx, my = sum(x[:n]) / n, sum(y[:n]) / n
    xy = xx = yy = 0.0
    for i in range(n):
        p, q = x[i] - mx, y[i] - my; xy += p * q; xx += p * p; yy += q * q
    return xy / ((xx * yy) ** .5 or 1)


def bloco(e):
    """Duração (s) do bloco que se repete na gravação, ou None."""
    s = [sum(e[i:i + 10]) for i in range(0, len(e) - 10, 10)]
    n = len(s)
    if n < 600:
        return None
    r, l = max((cor(s[:n - k], s[k:]), k) for k in range(180, n // 2))
    if r < .5:
        return None
    r, l = max((cor(e[:len(e) - k], e[k:]), k) for k in range(l * 10 - 10, l * 10 + 11))
    return l / 10 if r > .85 else None


def cortes(e):
    """Pontos calmos para dividir em partes de 3 a 6 minutos; se a gravação for um bloco repetido, só um bloco."""
    total = len(e) / 10
    viz = lambda i: sum(e[max(0, i - 15):i + 16]) / len(e[max(0, i - 15):i + 16])
    calmo = lambda a, b: min(range(int(a * 10), int(b * 10), 5), key=viz) / 10
    b = bloco(e)
    ini, fim = 0.0, total
    if b:
        ini = calmo(5, min(b, total - b - 5)); fim = ini + b
    c = [ini]
    while fim - c[-1] > 400:
        c.append(calmo(c[-1] + 180, min(c[-1] + 370, fim - 120)))
    return c + [fim], total


def converte(f, saida, ini=None, dur=None):
    tmp = saida.with_suffix('.tmp.mp3')
    corre('ffmpeg', '-v', 'error', '-y', *(['-ss', f'{ini:.2f}', '-t', f'{dur:.2f}'] if dur else []), '-i', f, '-vn', '-map_metadata', '-1',
          '-af', 'loudnorm=I=-16.7:TP=-1.5:LRA=11', '-ac', '1', '-ar', '32000', '-b:a', '48k', tmp)
    tmp.replace(saida)


# ---------- pasta → lista ----------
def ficheiros(on):
    return sorted(f for f in on.rglob('*') if f.is_file() and f.suffix.lower() in AUDIO and not f.name.startswith(('.', '~')))


def retrato(on):
    return [(str(f.relative_to(on)), f.stat().st_size, int(f.stat().st_mtime), (prazo(f.relative_to(on)) or 9e12) > time.time()) for f in ficheiros(on)]


def prepara(f, chave, feitas):
    """Converte (uma vez só) e devolve [(nome, segundos)]. As convertidas ficam em cache no PC."""
    reg = feitas / f'{chave}.json'
    if reg.exists():
        p = json.loads(reg.read_text())
        if all((feitas / n).exists() for n, _ in p):
            return p
    dur, pronta = info(f)
    base = f'{slug(sem_prazo(f.stem))}-{chave[:8]}'
    if dur < 5:
        raise RuntimeError('tem menos de 5 segundos')
    if dur > LONGA:
        c, total = cortes(envelope(f)); p = []
        for i in range(len(c) - 1):  # 2 s a mais de cada lado: o crossfade de 4 s da rádio cola as partes
            a, b = max(0, c[i] - 2), min(total, c[i + 1] + 2)
            n = f'{base}-{i + 1:02d}.mp3'; converte(f, feitas / n, a, b - a); p.append((n, round(b - a)))
    else:
        n = f'{base}.mp3'
        if pronta:
            shutil.copyfile(f, feitas / n)
        else:
            converte(f, feitas / n)
        p = [(n, round(dur))]
    reg.write_text(json.dumps(p))
    return p


def titulo(stem):
    m = re.fullmatch(r'(anos50|country|jazz)-(\d\d)', stem)
    if m:  # as músicas que já estavam na rádio
        n = int(m[2])
        return {'anos50': ('Anos 50 nº %d', 'Lofimantic'), 'country': ('Country Clássico nº %d', 'Country Kelana'), 'jazz': ('Jazz Noir nº %d', "Tom's Jazz Lounge")}[m[1]][0] % n, \
               {'anos50': 'Lofimantic', 'country': 'Country Kelana', 'jazz': "Tom's Jazz Lounge"}[m[1]]
    a, s, t = stem.partition(' - ')
    return (t.strip(), a.strip()) if s and t.strip() else (stem.strip(), 'IronWave')


def monta(on, repo, diz):
    feitas = DADOS / 'convertidas'; feitas.mkdir(parents=True, exist_ok=True)
    musica = repo / SUB / 'musica'
    atuais = {hashlib.sha1(x.read_bytes()).hexdigest(): x.name for x in musica.glob('*.mp3')}
    faixas, usar, erros, vistos = [], {}, [], set()
    for f in ficheiros(on):
        rel = f.relative_to(on)
        try:
            fim = prazo(rel)
            if fim and fim <= time.time():
                continue
            h = hashlib.sha1()
            with open(f, 'rb') as fh:
                for b in iter(lambda: fh.read(1 << 20), b''):
                    h.update(b)
            chave = h.hexdigest()
            if chave in vistos:
                continue  # a mesma música em duas pastas conta uma vez
            if chave in atuais:  # já está na rádio tal e qual
                partes = [(atuais[chave], round(info(f)[0]))]
            else:
                partes = prepara(f, hashlib.sha1((VERSAO + chave).encode()).hexdigest(), feitas)
                for n, _ in partes:
                    usar[n] = feitas / n
            vistos.add(chave)
        except Exception as e:  # um ficheiro estragado não para a rádio
            erros.append(f'{rel}: {e}'); diz(f'Ignorado {rel}: {e}'); continue
        t, a = titulo(sem_prazo(f.stem)); cat = sem_prazo(rel.parts[0]) if len(rel.parts) > 1 else 'All'
        for n, s in partes:
            faixas.append({'title': t, 'artist': a, 'category': cat, 'src': f'audio/ironwave/musica/{n}', 'duration': s, **({'serie': chave[:8]} if len(partes) > 1 else {}), **({'ate': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(fim))} if fim else {})})
    for x in feitas.iterdir():  # cópias que já ninguém usa há 60 dias
        if x.name not in usar and x.suffix == '.mp3' and time.time() - x.stat().st_mtime > 60 * 86400:
            x.unlink(missing_ok=True)
    return faixas, usar, erros


def clone(diz):
    repo = DADOS / 'repo'
    if not (repo / '.git').exists():
        diz('Primeira vez: a preparar a cópia do projeto…')
        shutil.rmtree(repo, ignore_errors=True); DADOS.mkdir(parents=True, exist_ok=True)
        corre('git', 'clone', '-q', '--depth', '1', '--filter=blob:none', '--sparse', '--branch', 'main', REPO, repo)
        corre('git', '-C', repo, 'sparse-checkout', 'set', SUB)
        for k, v in (('user.name', 'Radio IronWave'), ('user.email', 'radio-ironwave@users.noreply.github.com'), ('core.autocrlf', 'false')):
            corre('git', '-C', repo, 'config', k, v)
    corre('git', '-C', repo, 'fetch', '-q', '--depth', '1', 'origin', 'main')
    corre('git', '-C', repo, 'reset', '-q', '--hard', 'origin/main')
    corre('git', '-C', repo, 'clean', '-fdq', '--', SUB)
    return repo


def sincroniza(on, diz, enviar=True):
    for tentativa in range(3):  # se alguém enviou entretanto, recomeça da versão nova
        repo = clone(diz)
        faixas, usar, erros = monta(on, repo, diz)
        if not faixas:
            raise RuntimeError('OnMusic não tem nenhuma música: a rádio fica como estava')
        musica = repo / SUB / 'musica'; musica.mkdir(parents=True, exist_ok=True)
        for n, f in usar.items():
            shutil.copyfile(f, musica / n)
        ficam = {x['src'].rsplit('/', 1)[1] for x in faixas}
        for x in musica.glob('*.mp3'):
            if x.name not in ficam:
                x.unlink()
        if sum(x.stat().st_size for x in musica.glob('*.mp3')) > MAX_TOTAL:
            raise RuntimeError('músicas a mais: passam de 400 MB')
        (repo / SUB / 'lista.json').write_bytes((json.dumps({'tracks': faixas}, ensure_ascii=False, indent=1) + '\n').encode('utf-8'))
        corre('git', '-C', repo, 'add', '-A', '--', SUB)
        mud = corre('git', '-C', repo, 'diff', '--cached', '--no-renames', '--name-status').decode('utf-8', 'replace').split('\n')
        mais = sum(l.startswith('A') and l.endswith('.mp3') for l in mud); menos = sum(l.startswith('D') for l in mud)
        res = f"{len({(x['title'], x['artist'], x.get('serie')) for x in faixas})} músicas na rádio (+{mais} ficheiros, -{menos})"
        if not any(mud):
            return 'Sem alterações. ' + res, erros
        if not enviar:
            return 'Ensaio, nada enviado. ' + res, erros
        corre('git', '-C', repo, 'commit', '-q', '-m', f'IronWave: músicas atualizadas a partir da pasta do PC (+{mais}, -{menos})')
        try:
            corre('git', '-C', repo, 'push', '-q', 'origin', 'HEAD:main')
            return 'Enviado: passa a tocar em cerca de 5 minutos. ' + res, erros
        except RuntimeError as e:
            if tentativa == 2 or not re.search(r'rejected|fetch first|non-fast', str(e)):
                raise


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if not args:
        sys.exit(__doc__)
    raiz = Path(args[0]); on = raiz / 'OnMusic'; DADOS.mkdir(parents=True, exist_ok=True)

    def diz(t):
        l = f"{time.strftime('%d/%m %H:%M')}  {t}"
        with open(DADOS / 'registo.txt', 'a', encoding='utf-8') as r:
            r.write(l + '\n')
        if sys.stdout:
            print(l, flush=True)

    def estado(t, erros=()):
        try:
            (raiz / 'ESTADO DA RADIO.txt').write_text('\n'.join([time.strftime('%d/%m/%Y %H:%M'), t, *(['', 'Ficheiros ignorados:', *erros] if erros else [])]) + '\n', encoding='utf-8-sig')
        except OSError:
            pass  # aberto noutro programa: fica para a próxima
        diz(t)

    if '--ver' in sys.argv or '--uma-vez' in sys.argv:
        t, e = sincroniza(on, diz, '--ver' not in sys.argv)
        return estado(t, e) if '--ver' not in sys.argv else diz(t)
    import socket
    tranca = socket.socket()  # só um a vigiar de cada vez
    try:
        tranca.bind(('127.0.0.1', 5194))
    except OSError:
        return
    diz('A vigiar a pasta.')
    feito, visto, desde, espera = None, None, 0, 0
    while True:
        try:
            if on.is_dir():
                r = retrato(on)
                if r != visto:
                    visto, desde, espera = r, time.time(), 0
                elif r != feito and time.time() - desde > 45 + espera:  # 45 s sem mexer: a cópia acabou
                    try:
                        estado(*sincroniza(on, diz)); feito = r
                    except Exception as e:
                        espera = min(3600, espera * 2 or 120); desde = time.time()
                        estado(f'Não consegui atualizar: {e}. Volto a tentar.')
        except Exception as e:
            diz(f'Erro: {e}')
        time.sleep(10)


if __name__ == '__main__':
    main()
