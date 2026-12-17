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
  let unit = 1200 / wpm; let curD = []; let code = ''; let text = ''; let calib = performance.now() + 1200;
  let sensitivity = sens;
  const ons = []; const gaps = []; // durações recentes de luz e de escuro dentro das letras
  const push = (arr, v) => { arr.push(v); if (arr.length > 20) arr.shift(); };
  // a unidade (duração de um ponto) mede-se pelo próprio sinal: média do grupo mais curto de impulsos
  // e dos espaços curtos entre sinais. Assim lê bem mesmo que o emissor esteja noutra velocidade.
  const shortMean = (arr) => { if (!arr.length) return 0; const m = Math.min(...arr); const g = arr.filter((v) => v <= m * 2); return g.reduce((x, y) => x + y, 0) / g.length; };
  const reestimate = () => {
    const a = shortMean(ons); const g = shortMean(gaps);
    const spread = ons.length ? Math.max(...ons) / Math.min(...ons) : 0;
    const cands = [];
    if (a && (spread >= 2 || !g)) cands.push(a); // há pontos e traços: o grupo curto são pontos
    if (g) cands.push(g);
    if (cands.length) unit = Math.max(25, Math.min(600, cands.reduce((x, y) => x + y, 0) / cands.length));
  };
  const sym = (d) => (d < unit * 2 ? '.' : '-');
  const commitLetter = () => {
    if (!curD.length) return;
    reestimate();
    const c = curD.map(sym).join(''); text += decodeLetter(c) || '?'; code += `${c} `; curD = [];
  };
  const space = () => { if (text && !text.endsWith(' ')) { text += ' '; code += '/ '; } };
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
      if (on) { push(ons, dur); curD.push(dur); reestimate(); } // fim de impulso
      else if (curD.length) { // fim de um escuro
        if (dur > unit * 2) { commitLetter(); if (dur > unit * 5) space(); } else push(gaps, dur);
      }
      on = lit; since = now;
    } else if (!on && curD.length && dur > unit * 2.6) commitLetter();
    else if (!on && !curD.length && dur > unit * 5.5) space();
    onUpdate({ luma, base, peak, thr, on, code: code + curD.map(sym).join(''), text, unit, status: now < calib ? 'calib' : on ? 'on' : 'off' });
  };
  raf = requestAnimationFrame(frame);
  return {
    setSens: (v) => { sensitivity = v; },
    recalibrate: () => { calib = performance.now() + 1200; base = null; },
    clear: () => { curD = []; code = ''; text = ''; ons.length = 0; gaps.length = 0; },
    stop: () => {
      gone = true; cancelAnimationFrame(raf);
      stream.getTracks().forEach((tr) => tr.stop());
      video.pause(); video.srcObject = null;
    },
  };
}
