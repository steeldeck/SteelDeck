# Uso: python3 scripts/engine-gen.py src/game/atonicDrag/assets [carro ...]  (escreve engine_<carro>.mp3 e profiles.json;
#      os perfis vão para src/game/atonicDrag/engine/engineSound.js). Precisa de numpy, scipy e ffmpeg.
# Motores originais sintetizados do zero (sem gravações): cada carro com o seu tipo de motor.
# Modelo: impulsos de combustão no ritmo de ignição do motor (padrão de cilindros/bancadas próprio de cada tipo),
# cada impulso passa pelas ressonâncias do escape do carro; mais ruído de admissão, compressor (whine) ou turbo, saturação.
# Saída por carro: um ficheiro com ralenti a frio, 6 patamares de rotação em carga e um corte de giro; imprime o perfil.
import numpy as np, json, subprocess, sys, zlib
from scipy.signal import butter, sosfilt, fftconvolve
SR = 44100
def lp(x, f): return sosfilt(butter(2, min(f, SR/2-100), 'low', fs=SR, output='sos'), x)
def hp(x, f): return sosfilt(butter(2, f, 'high', fs=SR, output='sos'), x)
def bp(x, a, b): return sosfilt(butter(2, [a, b], 'band', fs=SR, output='sos'), x)

CARS = {
 # tipo, eventos por volta da cambota, padrão (ganho, desvio de tempo em fração do período), ressonâncias (Hz, ms, amp), ...
 'blower':   dict(kind='V8 cruzado + compressor', ev=4, pat=[(1,0),(.68,.05),(.86,-.04),(1.04,.03),(.7,-.05),(.95,.04),(1.08,0),(.74,-.03)],
                  res=[(80,26,1),(165,16,.6),(410,6,.3),(1050,2,.14)], noise=.22, lpf=3600, drive=1.7, whine=36, whineAmp=.05, turbo=0, rpm=(750,6400), lope=.35),
 'stallion': dict(kind='V8 cruzado + compressor', ev=4, pat=[(1,0),(.72,.045),(.88,-.035),(1.02,.025),(.74,-.045),(.94,.035),(1.06,0),(.78,-.025)],
                  res=[(98,20,1),(215,12,.6),(520,5,.34),(1300,2,.2)], noise=.25, lpf=4600, drive=1.55, whine=42, whineAmp=.04, turbo=0, rpm=(800,7200), lope=.3),
 'volt':     dict(kind='V8 cruzado atmosférico', ev=4, pat=[(1,0),(.7,.05),(.85,-.04),(1.03,.03),(.72,-.05),(.96,.04),(1.07,0),(.76,-.03)],
                  res=[(92,22,1),(198,14,.62),(470,6,.3),(1200,2,.18)], noise=.24, lpf=4000, drive=1.45, whine=0, whineAmp=0, turbo=0, rpm=(700,6500), lope=.32),
 'rotor':    dict(kind='rotativo 2 rotores', ev=2, pat=[(1,0),(.88,.02)],
                  res=[(155,8,1),(410,5,.75),(900,3,.55),(2200,1.5,.38)], noise=.45, lpf=6500, drive=2.1, whine=0, whineAmp=0, turbo=0, rpm=(1000,9000), lope=.45),
 'storm':    dict(kind='seis em linha biturbo', ev=3, pat=[(1,0),(.97,0),(1.02,0),(.98,0),(1.01,0),(.99,0)],
                  res=[(138,12,1),(330,8,.6),(800,4,.36),(1900,2,.2)], noise=.2, lpf=5200, drive=1.3, whine=0, whineAmp=0, turbo=.06, rpm=(950,8000), lope=.12),
 'z':        dict(kind='V6 atmosférico', ev=3, pat=[(1,0),(.88,.02),(1,0),(.88,.02),(1,0),(.88,.02)],
                  res=[(128,14,1),(300,9,.62),(700,4,.4),(1700,2,.25)], noise=.26, lpf=5000, drive=1.5, whine=0, whineAmp=0, turbo=0, rpm=(750,7500), lope=.15),
 'verde':    dict(kind='V10', ev=5, pat=[(1,0),(.86,.06),(1,0),(.86,.06),(1,0),(.86,.06),(1,0),(.86,.06),(1,0),(.86,.06)],
                  res=[(175,10,1),(420,6,.72),(950,3,.52),(2300,1.5,.3)], noise=.22, lpf=7200, drive=1.6, whine=0, whineAmp=0, turbo=0, rpm=(1000,8500), lope=.1),
 'rosso':    dict(kind='V8 cambota plana', ev=4, pat=[(1,0),(.9,0)]*4,
                  res=[(168,10,1),(400,6,.72),(1000,3,.52),(2500,1.5,.32)], noise=.22, lpf=7600, drive=1.5, whine=0, whineAmp=0, turbo=0, rpm=(1000,9000), lope=.1),
}

def kernel(c, load, rng):
    n = int(SR * 0.06); k = np.arange(n) / SR; out = np.zeros(n)
    bright = 0.45 + 0.55 * load
    for i, (f, d, a) in enumerate(c['res']):
        amp = a * (bright ** i)
        out += amp * np.sin(2 * np.pi * f * k + rng.uniform(0, 6.28)) * np.exp(-k / (d / 1000))
    nz = bp(rng.standard_normal(n), 400, 5000) * np.exp(-k / 0.004) * c['noise'] * bright
    return out + nz

def layer(c, rpm, dur, load, rng, cold=False, cut=None):
    N = int(SR * dur); crank = rpm / 60; fire = crank * c['ev']; T = 1 / fire
    imps = np.zeros((3, N + 4))
    n = 0; pat = c['pat']; L = len(pat)
    while True:
        g, off = pat[n % L]
        jit = rng.normal(0, 0.012 + (c['lope'] * 0.06 if cold else 0))
        t = (n + off + jit) * T
        if t >= dur: break
        if t >= 0:
            amp = g * (1 + rng.normal(0, 0.05 + (c['lope'] * 0.25 if cold else 0)))
            if cold and rng.random() < c['lope'] * 0.08: amp *= 0.25  # falha de ignição a frio
            if cut and (t * cut) % 1 < 0.42: amp *= 0.04  # corte de giro: ignição cortada
            p = t * SR; i = int(p); fr = p - i
            v = rng.integers(3); imps[v, i] += amp * (1 - fr); imps[v, i + 1] += amp * fr
        n += 1
    ks = [kernel(c, load, rng) for _ in range(3)]
    x = sum(fftconvolve(imps[k], ks[k])[:N] for k in range(3)); imp = imps.sum(0)
    # admissão: ruído modulado pelos impulsos
    e = lp(np.abs(imp[:N]), 40) * 60
    x += bp(rng.standard_normal(N), 800, 4000) * e * 0.12 * load
    t = np.arange(N) / SR
    if c['whine']: x += np.sin(2 * np.pi * crank * c['whine'] * t) * c['whineAmp'] * load ** 2 * (1 + 0.1 * np.sin(2 * np.pi * 5 * t)) * 1.2 * np.std(x)
    if c['turbo']: x += (hp(rng.standard_normal(N), 3500) * c['turbo'] * load * 2 + np.sin(2*np.pi*(2200 + rpm*0.6)*t) * c['turbo'] * load * 0.4) * np.std(x)
    if cut:  # estalos do escape no fim de cada corte
        for k in range(int(dur * cut)):
            tt = (k + 0.42) / cut; i = int(tt * SR); m = int(0.03 * SR)
            if i + m < N: x[i:i + m] += lp(rng.standard_normal(m), 1800) * np.exp(-np.arange(m) / (0.006 * SR)) * 1.2
    x = hp(lp(x, c['lpf'] * (0.55 + 0.45 * load)), 35)
    x = np.tanh(x * c['drive'] / (np.std(x) * 3 + 1e-9))
    return x / (np.sqrt(np.mean(x ** 2)) + 1e-9) * 0.18

def build(cid, outmp3):
    c = CARS[cid]; rng = np.random.default_rng(zlib.crc32(cid.encode()))
    lo, hi = c['rpm']; fire = lambda r: r / 60 * c['ev']
    parts = []; layers = []; tpos = 0.0; GAP = 0.05
    def put(sig, f, key):
        nonlocal tpos
        fade = int(0.01 * SR); sig = sig.copy(); sig[:fade] *= np.linspace(0, 1, fade); sig[-fade:] *= np.linspace(1, 0, fade)
        n = len(sig) / SR; z = {'t0': round(tpos + 0.03, 3), 't1': round(tpos + n - 0.03, 3), 'f': round(f, 2)}
        parts.extend([sig, np.zeros(int(GAP * SR))]); tpos += n + GAP; return z
    layers.append(put(layer(c, lo, 2.0, 0.25, rng, cold=True), fire(lo), 'idle'))
    for fr in [0.08, 0.17, 0.28, 0.4, 0.55, 0.7, 0.85, 1.0]:
        r = lo + (hi - lo) * fr if fr < 1 else hi * 0.985
        layers.append(put(layer(c, r, 0.8, 0.75 + 0.25 * fr, rng), fire(r), 'load'))
    lim = put(layer(c, hi, 1.4, 1.0, rng, cut=14 if c['ev'] != 2 else 16), fire(hi), 'lim')
    y = np.concatenate(parts); y = y / np.max(np.abs(y)) * 0.95
    from scipy.io import wavfile; wavfile.write(f'/tmp/_e_{cid}.wav', SR, (y * 32767).astype(np.int16))
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', f'/tmp/_e_{cid}.wav', '-b:a', '96k', outmp3], check=True)
    prof = {'layers': layers, 'fIdle': round(fire(lo), 2), 'fMax': round(fire(hi), 2), 'lim': lim}
    return prof

if __name__ == '__main__':
    res = {}
    for cid in (sys.argv[2:] or CARS):
        res[cid] = build(cid, f'{sys.argv[1]}/engine_{cid}.mp3'); print(cid, CARS[cid]['kind'], json.dumps(res[cid]))
    json.dump(res, open('/tmp/engine-profiles.json', 'w'), indent=1); print('perfis em /tmp/engine-profiles.json')
