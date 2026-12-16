// SPARK-M — recetor ótico (CÂMARA RX): lê luz pela câmara traseira e descodifica Morse.
// Analisa a luminância média (0.299R + 0.587G + 0.114B) dentro da mira central num <canvas> pequeno,
// calibra a luz ambiente, deteta impulsos e mede durações (ponto/traço, espaços entre letras/palavras).
import { decodeLetter } from './morse';

const ROI = 0.22; // lado da mira em fração do lado menor do vídeo
const S = 32; // amostra 32×32 px

// onUpdate({ luma, base, peak, thr, on, code, text, unit, status })
export async function startReceiver(video, { wpm = 12, sens = 50, onUpdate }) {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
  video.srcObject = stream; video.muted = true; video.setAttribute('playsinline', '');
  await video.play().catch(() => {});
  const canvas = document.createElement('canvas'); canvas.width = S; canvas.height = S;
  const g = canvas.getContext('2d', { willReadFrequently: true });

  let raf = 0; let gone = false;
  let base = null; let peak = null; let on = false; let since = performance.now();
  let unit = 1200 / wpm; let cur = ''; let code = ''; let text = ''; let calib = performance.now() + 1200;
  let sensitivity = sens;

  const commitLetter = () => { if (!cur) return; text += decodeLetter(cur) || '?'; code += `${cur} `; cur = ''; };
  const frame = () => {
    if (gone) return;
    raf = requestAnimationFrame(frame);
    const vw = video.videoWidth; const vh = video.videoHeight; if (!vw) return;
    const side = Math.min(vw, vh) * ROI;
    g.drawImage(video, (vw - side) / 2, (vh - side) / 2, side, side, 0, 0, S, S);
    const d = g.getImageData(0, 0, S, S).data;
    let sum = 0; for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const luma = sum / (S * S);
    const now = performance.now();
    if (base === null) { base = luma; peak = luma + 60; }
    // luz ambiente: acompanha devagar quando está escuro; pico: acompanha quando está aceso
    if (now < calib) { base = base * 0.9 + luma * 0.1; peak = Math.max(peak, base + 60); }
    else if (!on) base = base * 0.985 + luma * 0.015; else peak = peak * 0.9 + Math.max(luma, base + 25) * 0.1;
    const margin = Math.max(12, (peak - base) * (0.75 - sensitivity / 200)); // sens 0..100 → 75%..25% do intervalo
    const thr = base + margin;
    const lit = now >= calib && (on ? luma > thr - margin * 0.25 : luma > thr); // histerese
    const dur = now - since;
    if (lit !== on && dur > 25) {
      if (on) { // fim de impulso
        if (dur < unit * 2) { cur += '.'; unit = unit * 0.75 + dur * 0.25; } else { cur += '-'; unit = unit * 0.75 + (dur / 3) * 0.25; }
        unit = Math.max(30, Math.min(400, unit));
      } else if (dur > unit * 2.2) { // pausa longa antes deste impulso: fim de letra (e de palavra)
        commitLetter(); if (dur > unit * 5.5 && text && !text.endsWith(' ')) { text += ' '; code += '/ '; }
      }
      on = lit; since = now;
    } else if (!on && cur && dur > unit * 3) commitLetter();
    else if (!on && dur > unit * 7 && text && !text.endsWith(' ')) { text += ' '; code += '/ '; }
    onUpdate({ luma, base, peak, thr, on, code: code + cur, text, unit, status: now < calib ? 'calib' : on ? 'on' : 'off' });
  };
  raf = requestAnimationFrame(frame);
  return {
    setSens: (v) => { sensitivity = v; },
    recalibrate: () => { calib = performance.now() + 1200; base = null; },
    clear: () => { cur = ''; code = ''; text = ''; },
    stop: () => {
      gone = true; cancelAnimationFrame(raf);
      stream.getTracks().forEach((tr) => tr.stop());
      video.pause(); video.srcObject = null;
    },
  };
}
