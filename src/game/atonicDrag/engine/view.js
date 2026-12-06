// AtonicDrag — ecrã do jogo: canvas com resolução lógica fixa 960 × 540 (16:9), nítido em qualquer densidade de píxeis.
// Também o ciclo de animação (requestAnimationFrame) e a conversão de toques para coordenadas do jogo.
export const W = 960;
export const H = 540;

export function createView(canvas) {
  const ctx = canvas.getContext('2d');
  let scale = 1;
  const resize = () => {
    const r = { width: canvas.clientWidth }; // tamanho sem a rotação do ad-rot
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(r.width * dpr)); const h = Math.max(1, Math.round((r.width * dpr * H) / W));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    scale = w / W;
  };
  const ro = new ResizeObserver(resize); ro.observe(canvas); resize();
  return {
    ctx,
    get scale() { return scale; },
    /** prepara o desenho de um frame em coordenadas lógicas */
    begin() { ctx.setTransform(scale, 0, 0, scale, 0, 0); ctx.imageSmoothingQuality = 'high'; },
    /** coordenadas lógicas (0..960, 0..540) de um evento de ponteiro */
    toGame(e) {
      const r = canvas.getBoundingClientRect();
      // jogo rodado 90° pelo CSS (ad-rot): o eixo x do jogo segue o y do ecrã e o y do jogo o x (da direita para a esquerda)
      if (canvas.closest('.ad-rot')) return { x: ((e.clientY - r.top) / r.height) * W, y: ((r.right - e.clientX) / r.width) * H };
      return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
    },
    destroy() { ro.disconnect(); },
  };
}

/** ciclo de animação: fn(dt em s, t em s) a cada frame; devolve stop() */
export function startLoop(fn) {
  let raf = 0; let last = performance.now(); const t0 = last;
  const tick = (now) => { const dt = Math.min(0.05, (now - last) / 1000); last = now; fn(dt, (now - t0) / 1000); raf = requestAnimationFrame(tick); };
  raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
}
