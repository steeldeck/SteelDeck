// TAPE-pB — efeitos ligados ao estado único isPlaying (tapeStore):
//  • Bobinas: rodam com a velocidade (0.75x–2.0x); ao pausar param no ângulo em que estão (sem salto ao retomar).
//  • Mascote com livro: lâmpadas que nascem apagadas, acendem e se apagam a subir (máx. 7).
//  • Mascote com walkman: notas musicais em trajetória ondulada (máx. 12).
//  • Ecrã CRT (onda): AnalyserNode do <audio>; na voz do aparelho (sem stream de áudio) simula movimento.
// Desempenho: camadas com pointer-events:none, sem mexer no layout; emissão parada com document.hidden;
// prefers-reduced-motion desliga partículas e rotação contínua.
import React, { useEffect, useRef } from 'react';
import { useTape, getTape, getAnalyser } from './tapeStore';

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const rnd = (a, b) => a + Math.random() * (b - a);

// ---------- bobinas ----------
export function Reels({ left, right, srcL, srcR }) {
  const l = useRef(null); const r = useRef(null);
  useEffect(() => {
    let raf = 0; let ang = 0; let vel = 0; let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      const s = getTape();
      const target = s.isPlaying && !reduced() ? 120 * s.speed : 0; // graus/s
      vel += (target - vel) * Math.min(1, dt * 4); // arranca e abranda suavemente
      if (Math.abs(vel) > 0.05) { ang = (ang + vel * dt) % 360; const tr = `rotate(${ang}deg)`; if (l.current) l.current.style.transform = tr; if (r.current) r.current.style.transform = tr; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  // Para trocar pelas bobinas finais: public/alloy/tapepb/tp-reel-l.webp e tp-reel-r.webp (recortes circulares, eixo ao centro)
  return (
    <>
      <img ref={l} src={srcL} alt="" aria-hidden draggable={false} className="pointer-events-none" style={{ ...left, willChange: 'transform' }} />
      <img ref={r} src={srcR} alt="" aria-hidden draggable={false} className="pointer-events-none" style={{ ...right, willChange: 'transform' }} />
    </>
  );
}

// ---------- partículas ----------
const BULB = `<svg viewBox="0 0 24 34" width="100%" height="100%"><defs><radialGradient id="bg" cx="50%" cy="40%" r="60%"><stop offset="0" stop-color="#fff6cf"/><stop offset=".6" stop-color="#ffc85a"/><stop offset="1" stop-color="#ffb02e" stop-opacity="0"/></radialGradient></defs>
<circle class="halo" cx="12" cy="12" r="12" fill="url(#bg)"/><path d="M12 2a9 9 0 0 0-5 16.5c1 .8 1.5 1.8 1.5 3V23h7v-1.5c0-1.2.5-2.2 1.5-3A9 9 0 0 0 12 2Z" fill="rgba(255,236,190,.18)" stroke="#d9b46a" stroke-width="1.4"/>
<path class="fil" d="M9.5 20 10.5 12l1.5 3 1.5-3 1 8" fill="none" stroke="#8a6a35" stroke-width="1.1"/><rect x="8.5" y="23.5" width="7" height="2.4" rx=".8" fill="#b08a48"/><rect x="9" y="26.4" width="6" height="2.2" rx=".8" fill="#8a6a35"/><path d="M10.5 29h3l-.6 1.8h-1.8z" fill="#6b5228"/></svg>`;
const NOTES = ['♪', '♫', '♬', '♩'];
const NOTE_COLORS = ['#ffcf6e', '#f3e2b5', '#e5b84b', '#ffe6a8'];
const CSS = `
@keyframes tp-bulb{0%{opacity:0;transform:translate(-50%,0) scale(.85)}12%{opacity:.45}30%{opacity:1;transform:translate(-50%,-18px) scale(1)}42%{transform:translate(-50%,-24px) scale(1.15)}78%{opacity:1;transform:translate(-50%,-30px) scale(1.12)}100%{opacity:0;transform:translate(-50%,-48px) scale(1.05)}}
@keyframes tp-lit{0%,28%{opacity:0}40%,78%{opacity:1}100%{opacity:0}}
@keyframes tp-fil{0%,28%{stroke:#8a6a35}40%,78%{stroke:#fff2b8}100%{stroke:#8a6a35}}
.tp-bulb{position:absolute;width:var(--w);height:calc(var(--w)*1.42);animation:tp-bulb var(--d) ease-out forwards;pointer-events:none}
.tp-bulb .halo{animation:tp-lit var(--d) ease-out forwards}.tp-bulb .fil{animation:tp-fil var(--d) ease-out forwards}
.tp-bulb svg{overflow:visible;filter:drop-shadow(0 0 0 transparent);animation:tp-glow var(--d) ease-out forwards}
@keyframes tp-glow{0%,28%{filter:none}40%,78%{filter:drop-shadow(0 0 6px #ffc85a) drop-shadow(0 0 12px #ffb02e88)}100%{filter:none}}
@keyframes tp-note{0%{opacity:0;transform:translate(0,0) rotate(0) scale(.8)}15%{opacity:1}35%{transform:translate(calc(var(--dx)*.4),-22px) rotate(calc(var(--r)*.4)) scale(1)}65%{transform:translate(calc(var(--dx)*-.3),-46px) rotate(calc(var(--r)*-.3)) scale(1.05)}100%{opacity:0;transform:translate(var(--dx),-72px) rotate(var(--r)) scale(.95)}}
.tp-note{position:absolute;font-weight:700;line-height:1;pointer-events:none;text-shadow:0 0 6px #ffb02e99;animation:tp-note var(--d) ease-in-out forwards}
`;

/** Emissor de partículas por cima da arte. area = {x,y,w,h} em % da arte onde nascem; kind 'bulb' | 'note' */
export function Particles({ area, kind, max }) {
  const box = useRef(null);
  useEffect(() => {
    if (reduced()) return undefined;
    let timer = 0; let gone = false;
    const spawn = () => {
      if (gone) return;
      const s = getTape(); const el = box.current;
      if (s.isPlaying && !document.hidden && el && el.childElementCount < max) {
        const p = document.createElement('span');
        const x = area.x + Math.random() * area.w; const y = area.y + Math.random() * area.h;
        p.style.left = `${x}%`; p.style.top = `${y}%`;
        if (kind === 'bulb') {
          p.className = 'tp-bulb'; p.style.setProperty('--w', `${rnd(3.2, 4.4)}cqw`); p.style.setProperty('--d', `${rnd(1.9, 2.5)}s`); p.innerHTML = BULB;
        } else {
          p.className = 'tp-note'; p.textContent = NOTES[Math.floor(Math.random() * NOTES.length)];
          p.style.color = NOTE_COLORS[Math.floor(Math.random() * NOTE_COLORS.length)]; p.style.fontSize = `${rnd(2.6, 4)}cqw`;
          p.style.setProperty('--dx', `${rnd(-26, 26)}px`); p.style.setProperty('--r', `${rnd(-30, 30)}deg`); p.style.setProperty('--d', `${rnd(1.8, 2.8)}s`);
        }
        p.addEventListener('animationend', (e) => { if (e.target === p) p.remove(); });
        el.appendChild(p);
      }
      const s2 = getTape();
      timer = setTimeout(spawn, s2.isPlaying ? (kind === 'bulb' ? rnd(900, 1600) : rnd(320, 620)) / Math.sqrt(s2.speed) : 300);
    };
    spawn();
    return () => { gone = true; clearTimeout(timer); };
  }, [area.x, area.y, area.w, area.h, kind, max]);
  return <div ref={box} aria-hidden className="absolute inset-0 pointer-events-none" style={{ overflow: 'visible' }}><style>{CSS}</style></div>;
}

// ---------- CRT + contador ----------
export function Crt({ style }) {
  const cv = useRef(null);
  useEffect(() => {
    let raf = 0; let last = 0; let ph = 0; const buf = new Uint8Array(1024);
    const draw = (now) => {
      raf = requestAnimationFrame(draw);
      if (now - last < 33) return; last = now; // ~30 fps
      const c = cv.current; if (!c) return; const g = c.getContext('2d');
      const w = c.width = c.clientWidth * 2; const h = c.height = c.clientHeight * 2;
      g.clearRect(0, 0, w, h);
      const s = getTape(); const an = s.isPlaying && s.src === 'audio' ? getAnalyser() : null;
      g.lineWidth = Math.max(2, w / 220); g.strokeStyle = '#ffae3a'; g.shadowColor = '#ff9a1f'; g.shadowBlur = 10; g.beginPath();
      if (an && s.isPlaying) {
        an.getByteTimeDomainData(buf); const n = buf.length;
        for (let i = 0; i < n; i += 4) { const x = (i / n) * w; const y = h / 2 + ((buf[i] - 128) / 128) * h * 0.42; i ? g.lineTo(x, y) : g.moveTo(x, y); }
      } else if (s.isPlaying && !reduced()) { // voz do aparelho: onda simulada (em rajadas, como fala)
        ph += 0.25; const env = 0.25 + 0.75 * Math.abs(Math.sin(ph * 0.21)) * (0.6 + 0.4 * Math.sin(ph * 0.53));
        for (let x = 0; x <= w; x += 3) { const k = x / w; const y = h / 2 + Math.sin(k * 38 + ph) * Math.sin(k * 7 - ph * 0.6) * h * 0.32 * env * Math.sin(Math.PI * k); x ? g.lineTo(x, y) : g.moveTo(x, y); }
      } else { g.moveTo(0, h / 2); g.lineTo(w, h / 2); }
      g.stroke();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={cv} aria-hidden className="pointer-events-none" style={style} />;
}

const hms = (s) => { s = Math.max(0, Math.floor(s || 0)); return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':'); };
export function Counter({ style }) {
  const { time } = useTape();
  return (
    <div className="flex items-center justify-center tabular-nums pointer-events-none" style={{ ...style, fontFamily: "'Courier New',ui-monospace,monospace", fontWeight: 700, lineHeight: 1, paddingTop: '0.36em', color: '#ffae3a', textShadow: '0 0 6px #ff8c1a, 0 0 2px #ffd27a' }}>
      {/* ":" mais estreitos: os 8 caracteres cabem na janela da arte com algarismos maiores */}
      {hms(time).split(':').map((n, i) => <React.Fragment key={i}>{i > 0 && <span style={{ margin: '0 -0.14em' }}>:</span>}{n}</React.Fragment>)}
    </div>
  );
}
export { hms };
