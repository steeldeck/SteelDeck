# Contagem da partida do AtonicDrag, original e sintetizada: bip de cada luz amarela e o GO da luz verde.
# Uso: python3 scripts/countdown-gen.py src/game/atonicDrag/assets   (precisa de numpy, scipy e ffmpeg)
import numpy as np, subprocess, sys
from scipy.signal import butter, sosfilt
from scipy.io import wavfile
SR = 44100
def lp(x, f): return sosfilt(butter(2, f, 'low', fs=SR, output='sos'), x)
def tone(freqs, dur, att, dec, total):
    n = int(SR * total); t = np.arange(n) / SR; y = np.zeros(n)
    for f, a in freqs:
        y += a * (0.55 * np.sin(2 * np.pi * f * t) + 0.3 * lp(np.sign(np.sin(2 * np.pi * f * t)), 4500) + 0.15 * np.sin(2 * np.pi * 2 * f * t))
    e = np.clip(t / att, 0, 1) * np.where(t < dur, 1, np.exp(-(t - dur) / dec))
    return y * e
def save(y, name):
    y = y / np.max(np.abs(y)) * 0.9; w = f'/tmp/_{name}.wav'
    wavfile.write(w, SR, (y * 32767).astype(np.int16))
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', w, '-b:a', '128k', f'{sys.argv[1]}/{name}.mp3'], check=True)
# bip das luzes amarelas: tom de partida limpo (lá 5 + quinta), curto
save(tone([(880, 1), (1318.5, .35)], 0.16, 0.004, 0.09, 1.0), 'sfx_count_beep')
# GO: uma oitava acima, mais longo e cheio (lá 6 + mi 7)
save(tone([(1760, 1), (2637, .4), (880, .3)], 0.55, 0.004, 0.25, 1.1), 'sfx_count_go')
print('ok')
