// SteelCine+ — peças do ecrã inicial com aspeto de cinema: letreiro com lâmpadas, bilhetes com as mascotes sentadas
// (mudam com o tema), separadores de categoria, faixa de ícones néon e títulos de secção.
// O letreiro e a faixa têm fundo escuro próprio; o resto usa as cores do tema (lê-se bem em temas claros e escuros).
import React from 'react';
import { Plus, Film, Popcorn, Clapperboard, Glasses, Drama, Video, Ticket, Megaphone, Home, Tv, Sparkles, Palette, BookOpen, Clapperboard as Series } from 'lucide-react';
import { useSettings, isLightTheme } from '@/theme';
import { t } from '@/i18n';

const SIT_THEMES = ['green', 'white', 'amber', 'blue', 'red', 'lilac', 'black', 'beige'];
const NEON = { color: 'rgb(243 223 176)' }; // cor inline: o tema claro não recolore estes ícones
const sitSrc = (theme, who) => `./mascot/sit-${SIT_THEMES.includes(theme) ? theme : 'green'}-${who}.webp?v=5`;

export const CATEGORIES = [
  { id: 'all', label: 'Início', icon: Home },
  { id: 'live', label: 'TV ao vivo', icon: Tv },
  { id: 'filmes', label: 'Filmes', icon: Film },
  { id: 'series', label: 'Séries', icon: Series },
  { id: 'anime', label: 'Anime', icon: Sparkles },
  { id: 'desenhos', label: 'Desenhos', icon: Palette },
  { id: 'docs', label: 'Documentários', icon: BookOpen },
];
export const FOLDER_CATEGORIES = CATEGORIES.filter((c) => !['all', 'live'].includes(c.id));

const CSS = `
.sc-banner{position:relative;border-radius:6px;padding:26px 14px 26px;background:radial-gradient(ellipse at 50% 35%,#2a1a12 0%,#140c08 55%,#0b0705 100%);border:2px solid #6b5332;box-shadow:inset 0 0 30px #000c,0 0 0 1px #000;overflow:hidden;color:#f5ead2}
.sc-bulbs{position:absolute;left:10px;right:10px;height:10px;display:flex;justify-content:space-between;pointer-events:none}
.sc-bulbs.top{top:8px}.sc-bulbs.bot{bottom:8px}
.sc-bulb{width:7px;height:7px;border-radius:50%;background:#ffe9a8;box-shadow:0 0 6px #ffd36a,0 0 12px #ffb93a99}
.sc-bulb:nth-child(2n){background:#7a6a50;box-shadow:none;animation:scBlink 1.6s steps(1) infinite}
.sc-bulb:nth-child(2n+1){animation:scBlink 1.6s steps(1) .8s infinite reverse}
@keyframes scBlink{0%{background:#ffe9a8;box-shadow:0 0 6px #ffd36a,0 0 12px #ffb93a99}50%{background:#7a6a50;box-shadow:none}}
.sc-kicker{font-size:9px;letter-spacing:.45em;color:#d9c08a;text-align:center;font-weight:700}
.sc-title{font-family:'Dancing Script','Segoe Script','Brush Script MT','Lucida Handwriting',cursive;font-weight:700;font-size:clamp(34px,10vw,58px);line-height:1.05;color:#fff;text-shadow:0 0 10px rgb(var(--sc-glow) / .55),0 0 2px #fff;text-align:center;white-space:nowrap}
.sc-sub{font-size:10px;letter-spacing:.08em;font-weight:800;color:#ffd77a;text-align:center;font-family:Impact,'Arial Narrow',sans-serif;text-transform:uppercase}
.sc-neonicon{color:#f3dfb0;filter:drop-shadow(0 0 4px #ffcf7a) drop-shadow(0 0 9px #ffb34788)}
.sc-tickets{--sh:84px;position:relative;display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:calc(var(--sh) * .78 + 4px)}
.sc-ticket{position:relative;display:flex;align-items:center;justify-content:center;gap:5px;min-height:44px;padding:6px 8px;background:linear-gradient(#3a3836,#262422);border-top:2px dashed #9a948a;border-bottom:2px dashed #9a948a;color:#fff;font-family:Impact,'Arial Narrow',sans-serif;font-size:11px;letter-spacing:.04em;text-transform:uppercase;text-align:center;line-height:1.15}
.sc-ticket::before,.sc-ticket::after{content:'';position:absolute;top:50%;width:14px;height:14px;margin-top:-7px;border-radius:50%;background:#120b07}
.sc-ticket::before{left:-7px}.sc-ticket::after{right:-7px}
.sc-ticket:active{filter:brightness(1.25)}
.sc-ticket[aria-pressed=true]{color:#ffd77a}
/* sentadas na borda de cima do bilhete: o assento (fim dos calções, ~78% da imagem) fica na linha do bilhete e as pernas caem por cima dele */
.sc-sit{position:absolute;top:calc(var(--sh) * -.78);height:var(--sh);width:auto;z-index:2;pointer-events:none;filter:drop-shadow(0 3px 4px #000a)}
.sc-sit.l{left:4px}.sc-sit.r{right:4px}
.sc-ticket.l{padding-left:calc(var(--sh) * .62 + 4px)}.sc-ticket.r{padding-right:calc(var(--sh) * .62 + 4px)}
.sc-ticket>span{flex:1;min-width:0;text-align:center;font-size:clamp(9.5px,2.6vw,13px);letter-spacing:0;line-height:1.15}
@media (max-width:440px){.sc-ticket>svg{display:none}}
.sc-chips{display:flex;gap:8px;overflow-x:auto;padding:12px 2px 6px;scrollbar-width:thin}
.sc-chip{display:flex;align-items:center;gap:6px;flex:none;padding:7px 14px;border-radius:999px;background:rgb(var(--cd));border:1px solid rgb(var(--c) / .3);color:rgb(var(--c));font-family:Impact,'Arial Narrow',sans-serif;font-size:12px;letter-spacing:.04em;text-transform:uppercase}
.sc-chip[aria-pressed=true]{background:rgb(var(--c));color:rgb(var(--cb));border-color:rgb(var(--c))}
.sc-strip{display:flex;justify-content:space-around;align-items:center;gap:6px;padding:12px 8px;margin:6px 0 14px;border-radius:4px;background:linear-gradient(#0d0a08,#050403);border:1px solid #2a221b;overflow:hidden;-webkit-tap-highlight-color:transparent;user-select:none}
.sc-strip.light{background:#fff;border:2px solid #000}
.sc-strip .sc-ico{transition:opacity .2s}
.sc-strip .sc-ico.flick{animation:scFlick .9s steps(1) 1}
@keyframes scFlick{0%{opacity:1}8%{opacity:.15}14%{opacity:1}22%{opacity:.3}30%{opacity:.9}38%{opacity:.1}52%{opacity:1}64%{opacity:.4}72%{opacity:1}}
.sc-h{display:flex;align-items:center;gap:8px;margin:0 0 10px;color:rgb(var(--c));font-family:Impact,'Arial Narrow',sans-serif;font-size:17px;letter-spacing:.05em;text-transform:uppercase}
@media (min-width:520px){.sc-tickets{--sh:118px}}
@media (prefers-reduced-motion:reduce){.sc-bulb{animation:none!important}}
`;

function Bulbs({ pos }) { return <div className={`sc-bulbs ${pos}`} aria-hidden="true">{Array.from({ length: 18 }, (_, i) => <span key={i} className="sc-bulb" />)}</div>; }

/** Letreiro SteelCine+ com os dois bilhetes (as mascotes do tema sentam-se nas pontas). */
export function CineBanner({ onAddFolder, onLink, linkOpen }) {
  const { theme } = useSettings();
  const glow = theme === 'beige' ? '255 200 120' : 'var(--c)';
  return (
    <section className="sc-banner mb-1" style={{ '--sc-glow': glow }}>
      <style>{CSS}</style>
      <Bulbs pos="top" /><Bulbs pos="bot" />
      <p className="sc-kicker">★ {t('SESSÃO CONTÍNUA')} ★</p>
      <div className="flex items-center justify-center gap-3 mt-1">
        <Film size={30} className="sc-neonicon shrink-0 hidden min-[400px]:block" style={NEON} aria-hidden="true" />
        <h2 className="sc-title" style={{ color: 'rgb(255 255 255)' }}>SteelCine+</h2>
        <Popcorn size={30} className="sc-neonicon shrink-0 hidden min-[400px]:block" style={NEON} aria-hidden="true" />
      </div>
      <p className="sc-sub mt-1">{t('Filmes · Séries · Anime · TV ao vivo')}</p>
      <div className="sc-tickets">
        <button type="button" className="sc-ticket l" onClick={onAddFolder}>
          <img className="sc-sit l" src={sitSrc(theme, 'mr')} alt="" />
          <Plus size={13} className="shrink-0" style={{ color: 'rgb(255 255 255)' }} /><span>{t('Adicionar pasta SteelCine+')}</span>
        </button>
        <button type="button" className="sc-ticket r" onClick={onLink} aria-pressed={!!linkOpen}>
          <img className="sc-sit r" src={sitSrc(theme, 'mrs')} alt="" />
          <Plus size={13} className="shrink-0" style={{ color: 'rgb(255 255 255)' }} /><span>{t('Link SatWave (M3U)')}</span>
        </button>
      </div>
    </section>
  );
}

export function CategoryChips({ value, onChange, counts = {} }) {
  return (
    <div className="sc-chips" role="tablist" aria-label={t('Categorias')}>
      {CATEGORIES.map(({ id, label, icon: Icon }) => (
        <button key={id} type="button" role="tab" className="sc-chip" aria-pressed={value === id} aria-selected={value === id} onClick={() => onChange(id)}>
          <Icon size={14} /> {t(label)}{counts[id] ? <span style={{ opacity: 0.6 }}>{counts[id]}</span> : null}
        </button>
      ))}
    </div>
  );
}

const HomeCine = React.lazy(() => import('./HomeCine'));
const STRIP = [Popcorn, Clapperboard, Film, Glasses, Drama, Video, Ticket, Megaphone];
// tema claro (Bege): fundo branco com rebordo preto e cada ícone com a sua cor
const LIGHT_COLORS = ['rgb(234 88 12)', 'rgb(37 99 235)', 'rgb(220 38 38)', 'rgb(22 163 74)', 'rgb(147 51 234)', 'rgb(8 145 178)', 'rgb(202 138 4)', 'rgb(219 39 119)'];
const CREAM = 'rgb(243 223 176)';
const KEYS = [0, 2, 4, 6]; // pipoca, película, máscaras e bilhete
export function NeonStrip() {
  const [open, setOpen] = React.useState(false);
  const seq = React.useRef({ hit: new Set(), at: 0 });
  // conta o ícone mais próximo do toque; um ícone errado ou 8 s de pausa recomeça
  const tap = (e) => {
    const box = [...e.currentTarget.children].map((el) => { const r = el.getBoundingClientRect(); return Math.abs(e.clientX - (r.left + r.width / 2)); });
    const i = box.indexOf(Math.min(...box)); const s = seq.current; const now = Date.now();
    if (now - s.at > 8000 || !KEYS.includes(i)) s.hit.clear();
    s.at = now; if (!KEYS.includes(i)) return;
    s.hit.add(i); if (s.hit.size === KEYS.length) { s.hit.clear(); setOpen(true); }
  };
  const { theme } = useSettings();
  const light = isLightTheme(theme);
  const [flick, setFlick] = React.useState(-1);
  // de vez em quando um ícone pisca como um néon a falhar
  React.useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    let t = 0; let off = 0;
    const next = () => {
      t = setTimeout(() => { setFlick(Math.floor(Math.random() * STRIP.length)); off = setTimeout(() => setFlick(-1), 950); next(); }, 1400 + Math.random() * 3200);
    };
    next();
    return () => { clearTimeout(t); clearTimeout(off); };
  }, []);
  return (<>
    <div className={`sc-strip${light ? ' light' : ''}`} aria-hidden="true" onClick={tap}>
      {STRIP.map((Icon, i) => {
        // ícones alternados: cor do tema e creme (no tema claro, uma cor diferente para cada um)
        const color = light ? LIGHT_COLORS[i] : i % 2 ? 'rgb(var(--c))' : CREAM;
        const glow = light ? 'none' : i % 2 ? 'drop-shadow(0 0 4px rgb(var(--c) / .9)) drop-shadow(0 0 9px rgb(var(--c) / .5))' : undefined;
        return <Icon key={i} size={26} className={`sc-ico${light ? '' : ' sc-neonicon'}${flick === i ? ' flick' : ''}`} style={{ color, filter: glow }} />;
      })}
    </div>
    {open && <React.Suspense fallback={null}><HomeCine onClose={() => setOpen(false)} /></React.Suspense>}
  </>);
}

export function CineHeading({ icon: Icon, children, right }) {
  return (
    <h3 className="sc-h">
      {Icon && <Icon size={20} style={{ opacity: 0.7 }} />}<span className="truncate">{children}</span>
      {right && <span className="ml-auto text-[11px]" style={{ opacity: 0.7, fontFamily: 'inherit' }}>{right}</span>}
    </h3>
  );
}
export { Star as StarIcon } from 'lucide-react';
export { Video as CameraIcon } from 'lucide-react';
