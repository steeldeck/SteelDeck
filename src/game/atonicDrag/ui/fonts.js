// AtomicDrag — letras dos ecrãs (como nas imagens de referência): títulos em Barlow muito carregada, saldo e CART em
// letra condensada (Anton), subtítulos em Barlow Semi Condensed e etiquetas em Barlow negrito.
// Carrega as Google Fonts uma vez; enquanto não chegam, o canvas usa as alternativas.
export const DISPLAY = '"Anton", Impact, "Arial Narrow", sans-serif';
export const COND = '"Barlow Semi Condensed", "Arial Narrow", sans-serif';
export const LABEL = '"Barlow", "Segoe UI", Roboto, Arial, sans-serif';
export const TITLE = LABEL;
let done = false;
const capCache = new Map();
export function loadFonts() {
  if (done || typeof document === 'undefined') return; done = true;
  if (!document.querySelector('link[data-ad-fonts]')) {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.dataset.adFonts = '1';
    l.href = 'https://fonts.googleapis.com/css2?family=Anton&family=Barlow:ital,wght@0,600;0,700;0,800;0,900;1,700&family=Barlow+Semi+Condensed:wght@600;700&display=swap';
    document.head.appendChild(l);
  }
  try {
    document.fonts.addEventListener('loadingdone', () => capCache.clear());
    ['20px Anton', '700 20px Barlow', '800 20px Barlow', 'italic 700 20px Barlow', '700 20px "Barlow Semi Condensed"'].forEach((f) => document.fonts.load(f));
  } catch { /* sem FontFaceSet */ }
}
/** espaçamento entre letras, quando o browser o suporta */
export function spacing(ctx, px) { if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`; }
/** fonte cujas maiúsculas têm 'cap' px de altura (medido no próprio browser) */
export function capFont(ctx, weight, family, cap, style = '') {
  const key = `${style}|${weight}|${family}`; let r = capCache.get(key);
  if (!r) {
    ctx.save(); ctx.font = `${style} ${weight} 100px ${family}`; const m = ctx.measureText('H'); ctx.restore();
    r = (m.actualBoundingBoxAscent || 70) / 100; capCache.set(key, r);
  }
  return `${style} ${weight} ${(cap / r).toFixed(2)}px ${family}`;
}
