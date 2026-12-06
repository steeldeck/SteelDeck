# Uso: python3 scripts/boot-sound-gen.py /tmp/boot.wav public/boot/boot.mp3  (precisa de numpy, scipy e ffmpeg)
# Som de arranque original (sintetizado do zero): computador antigo a ligar, tubo CRT, relés, dados a passar,
# apagão do ecrã, novo arranque e cliques de carregamento; termina num acorde de pronto. Linha do tempo de origem 10,5 s.
import numpy as np, subprocess, sys
from scipy.signal import butter, sosfilt
SR = 44100; DUR = 10.55; N = int(SR * DUR); rng = np.random.default_rng(7)
out = np.zeros(N); t = np.arange(N) / SR
def S(a): return int(a * SR)
def bp(x, lo, hi, o=2): return sosfilt(butter(o, [lo, hi], 'band', fs=SR, output='sos'), x)
def lp(x, f, o=2): return sosfilt(butter(o, f, 'low', fs=SR, output='sos'), x)
def hp(x, f, o=2): return sosfilt(butter(o, f, 'high', fs=SR, output='sos'), x)
def add(sig, at, g=1.0):
    i = S(at); n = min(len(sig), N - i)
    if n > 0: out[i:i + n] += sig[:n] * g
def env(n, a, d):  # ataque + decaimento exponencial (s)
    e = np.ones(n); na = max(1, S(a)); e[:na] = np.linspace(0, 1, na); k = np.arange(n - na) / SR; e[na:] = np.exp(-k / d); return e
def sq(f, n, ph=0): return np.sign(np.sin(2 * np.pi * f * np.arange(n) / SR + ph))
def sweep(f0, f1, dur, kind='sine'):
    n = S(dur); f = f0 * (f1 / f0) ** (np.arange(n) / n); ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) if kind == 'sine' else np.sign(np.sin(ph))
def relay(g=1.0, tone=620):  # clique de relé: estalo agudo + "toc" metálico curto
    n = S(0.09); c = hp(rng.standard_normal(n), 2500) * env(n, 0.0005, 0.004)
    k = np.sin(2 * np.pi * tone * np.arange(n) / SR) * env(n, 0.001, 0.018) + 0.5 * bp(rng.standard_normal(n), 300, 1200) * env(n, 0.001, 0.012)
    return (0.6 * c + 0.7 * k) * g
def blip(f, dur, g):  # bip de dados (onda quadrada suavizada)
    n = S(dur); return lp(sq(f, n), 7000) * env(n, 0.002, dur * 0.6) * g

# zumbido do tubo / transformador (120 Hz + harmónicos) com tremor; entra ao ligar, some no apagão, volta no 2.º arranque
hum = (np.sin(2*np.pi*120*t) + 0.5*np.sin(2*np.pi*240*t) + 0.35*np.sin(2*np.pi*262*t) + 0.2*np.sign(np.sin(2*np.pi*120*t))) * (1 + 0.08*np.sin(2*np.pi*3.1*t))
hum = lp(hum, 1400)
hg = np.interp(t, [0, 0.12, 0.7, 5.15, 5.42, 5.6, 6.1, 10.0, 10.55], [0, 0, 1, 1, 0, 0, 0.8, 0.8, 0])
out += hum * hg * 0.035
# chiado/estática leve do tubo
st = hp(rng.standard_normal(N), 3000) * np.interp(t, [0, 0.15, 0.8, 1.2, 5.2, 5.42, 5.5, 6.0, 10.5], [0, 0.9, 0.5, 0.25, 0.25, 0, 0, 0.18, 0])
out += st * 0.018

# 1) LIGAR (0–1 s): relé grosso, baque do degauss, assobio a subir do tubo a aquecer, estalidos
add(relay(1.0, 380), 0.04)
n = S(0.5); add(lp(rng.standard_normal(n), 180) * env(n, 0.004, 0.12) * 2.5 + np.sin(2*np.pi*55*np.arange(n)/SR) * env(n, 0.005, 0.18), 0.07, 0.35)  # degauss
sw = sweep(180, 2600, 0.85) * np.interp(np.arange(S(0.85)), [0, S(0.15), S(0.7), S(0.85)], [0, 1, 0.7, 0]); add(lp(sw, 5000) * (1 + 0.15*np.sin(2*np.pi*9*np.arange(S(0.85))/SR)), 0.12, 0.07)
for at in rng.uniform(0.15, 0.95, 14): n = S(0.004); add(hp(rng.standard_normal(n), 1500) * env(n, 0.0002, 0.0015), at, rng.uniform(0.05, 0.18))
add(relay(0.6, 900), 0.62); add(relay(0.5, 760), 0.84)

# 2) DADOS (1–4,5 s): chilreio de dados em rajadas (tons quadrados curtos 1,9–5,4 kHz) e tiques do disco, por baixo das teclas
FR = [1900, 2500, 3100, 3700, 5400]
tt = 1.05
while tt < 4.5:
    burst = rng.integers(3, 9)
    for _ in range(burst):
        d = rng.uniform(0.018, 0.04); add(blip(rng.choice(FR), d, 1.0), tt, 0.035); tt += d * 0.9
    tt += rng.uniform(0.06, 0.22)
for at in np.arange(1.1, 4.5, 0.37) + rng.uniform(-0.05, 0.05, len(np.arange(1.1, 4.5, 0.37))):
    n = S(0.03); add(bp(rng.standard_normal(n), 600, 3000) * env(n, 0.0005, 0.006), at, 0.12)  # cabeça do disco
# 3) CONCLUSÃO (4,5 s): baque grave e bip curto de sistema
n = S(0.9); add(np.sin(2*np.pi*np.cumsum(np.linspace(70, 40, n))/SR) * env(n, 0.005, 0.3), 4.5, 0.25)
add(blip(1180, 0.12, 1.0), 4.95 - 0.42, 0.06)
# 4) DADOS A COBRIR (4,95–5,2 s): rajada densa a acelerar e a subir
tt = 4.95
while tt < 5.2:
    d = 0.012; add(blip(rng.choice(FR) * (1 + (tt - 4.95) * 2), d, 1.0), tt, 0.04 + (tt - 4.95) * 0.12); tt += d
# 5) APAGÃO (5,2–5,42 s): o tubo desliga — assobio a descer, estalo e silêncio
add(lp(sweep(3200, 90, 0.24), 6000) * np.linspace(1, 0, S(0.24)) ** 0.5, 5.2, 0.08)
add(relay(0.7, 300), 5.41)
# 6) NOVO ARRANQUE (5,45–6,0 s): subida rápida tipo "zip", tom estável curto e relés
add(lp(sweep(300, 3400, 0.18, 'square'), 6000) * np.linspace(0.3, 1, S(0.18)), 5.48, 0.035)
n = S(0.32); add(np.sin(2*np.pi*3400*np.arange(n)/SR) * np.interp(np.arange(n), [0, S(0.02), S(0.25), n], [0, 1, 1, 0]), 5.66, 0.025)
add(relay(0.8, 680), 5.98)
# 7) CARREGAR (6–9 s): um clique de relé + bip curto por bloco (20 blocos), o bip sobe um pouco a cada bloco
for k in range(1, 21):
    at = 6.0 + 3.0 * k / 20; add(relay(0.55, 560 + k * 6), at)
    add(blip(700 + k * 35, 0.035, 1.0), at + 0.01, 0.03)
# 8) PRONTO (9,05 s): acorde positivo (três notas a subir) com cauda de sino
for i, f in enumerate([783.99, 1046.5, 1567.98]):
    n = S(0.7); s = (0.6*np.sin(2*np.pi*f*np.arange(n)/SR) + 0.25*lp(sq(f, n), 5000) + 0.15*np.sin(2*np.pi*2*f*np.arange(n)/SR)) * env(n, 0.004, 0.22)
    add(s, 9.05 + i * 0.085, 0.09)
out = out / max(1e-9, np.max(np.abs(out))) * 0.89
wav = sys.argv[1]; mp3 = sys.argv[2]
from scipy.io import wavfile; wavfile.write(wav, SR, (out * 32767).astype(np.int16))
subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', wav, '-b:a', '128k', mp3], check=True)
print('ok', DUR)
