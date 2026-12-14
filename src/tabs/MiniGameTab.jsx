import React, { useEffect, useRef, useState } from 'react';
import { Gamepad2, Swords, Shield, Zap, TrendingUp, Rocket, Worm, Heart, Crosshair, Trophy, Bug, Gauge, Joystick, CircleDot, Target, Repeat, Play, Cpu } from 'lucide-react';
import { mountEraWar, loadStats } from '../game/eraWar';
import { createGame, step, train, DIFFICULTY } from '../game/eraWar/logic';
import { render, themeColors, CANVAS } from '../game/eraWar/render';
import '../game/eraWar/eraWar.css';
import * as audio from '../game/eraWar/audio';
import { mountSpace, createSpace } from '../game/lcd/space';
import { mountSnake, createSnake } from '../game/lcd/snake';
import { createScreen, demoInput, runLoop, loadBest, getSound, setSound } from '../game/lcd/engine';
import { onGameCommand, reportGame, closeGamePanel, bumpSound, GAME_IDS, onEditControls } from '../game/gameRemote';
import ControlsConfig from '../game/roms/ControlsConfig';
import { useGameRemote } from '../game/useGameRemote';
import { mountPinball, runPreview as pinballPreview, BEST_KEY as PINBALL_BEST } from '../game/pinball';
import RomLibrary, { IMPORT_EVT, ROM_PLAY_EVT } from '../game/roms/RomLibrary';
import { mountRomPlayer } from '../game/roms/player';
import { listRoms, clearLibrary } from '../game/roms/library';
import { SYSTEM as ROM_SYSTEM } from '../game/roms/systems';
import { X, AlertTriangle } from 'lucide-react';
import '../game/lcd/lcd.css';
import { t } from '@/i18n';
import ArcadeShell, { DemoOverlay } from '../game/arcade/ArcadeShell';

const GAMES = [
  { id: 'erawar', name: t('Guerra das Eras'), sub: t('Defesa de base'), icon: Swords },
  { id: 'space', name: t('Patrulha Estelar'), sub: t('Nave · LCD'), icon: Rocket },
  { id: 'snake', name: t('Cobra'), sub: t('Cobrinha · LCD'), icon: Worm },
  { id: 'pinball', name: 'FlipperScrap', sub: t('Pinball · mesa'), icon: CircleDot },
  { id: 'atomicdrag', name: 'AtomicDrag', sub: t('Drag race'), icon: Gauge },
];
// cartões da lista de jogos (layout da estante do Manual)
const CARD = {
  erawar: { badge: t('Estratégia'), meta: t('Defesa de base · 5 eras'), text: t('Destrói o abrigo inimigo antes que ele destrua o teu. Treina tropas, ganha caricas e XP e evolui dos Primitivos à Armadura Futurista.'), foot: t('3 dificuldades · vitórias e derrotas') },
  space: { badge: t('Retro LCD'), meta: t('Shooter · rolagem lateral'), text: t('Pilota a nave, abate as vagas de inimigos, desvia-te das montanhas e enfrenta o chefe no fim de cada nível.'), foot: t('3 vidas · laser especial') },
  snake: { badge: t('Retro LCD'), meta: t('Clássico · 9 velocidades'), text: t('Come os pontos para crescer sem bater nas paredes nem no teu corpo. Apanha o bicho de bónus antes que fuja.'), foot: t('Bicho de bónus · 9 níveis') },
  pinball: { badge: t('Novo'), meta: t('Pinball · mesa'), text: t('Mesa pós-apocalíptica com rampas, túneis, o abrigo do mascote e modo noturno. Enche o núcleo para completar o bunker.'), foot: t('Missões · modo noturno · ecrã inteiro') },
  atomicdrag: { badge: t('Novo'), meta: t('Drag race · 8 carros'), text: t('Corridas de arranque numa cidade em ruínas. Faz o burnout, alinha na partida, muda de mudança no ponto certo e usa o nitro. Melhora e pinta o teu carro na garagem.'), foot: t('Apostas · upgrades · pintura') },
};
const bestOf = (id) => (id === 'atomicdrag' ? null : id === 'pinball' ? loadBest(PINBALL_BEST).toLocaleString() : id === 'erawar' ? null : String(loadBest(LCD_INFO[id].best)).padStart(LCD_INFO[id].digits, '0'));
// capa do cartão: a capa de cada jogo da casa (public/covers/), com o ícone do jogo enquanto a imagem não chega
const COVER = { erawar: 'eras', space: 'patrulha', snake: 'cobra', pinball: 'flipper', atomicdrag: 'atomicdrag' };
function GameCover({ id, name, icon: Icon }) {
  const frame = { width: 84, height: 116, border: '1px solid rgb(var(--c) / 0.35)', boxShadow: '0 4px 12px rgb(0 0 0 / 0.5)', background: 'rgb(var(--cb))' };
  return (
    <div className="shrink-0 rounded-sm overflow-hidden relative flex items-center justify-center" style={frame}>
      <Icon size={30} style={{ color: 'rgb(var(--c) / 0.4)' }} aria-hidden />
      {COVER[id] && <img src={`./covers/${COVER[id]}.webp`} alt={name} loading="lazy" decoding="async" className="absolute inset-0 w-full h-full object-cover" />}
    </div>
  );
}
const LCD_INFO = {
  space: {
    title: t('PATRULHA ESTELAR'), tag: t('Retro LCD · shooter de rolagem lateral'), best: 'pb_lcd_space_best', digits: 5,
    text: t('Pilota a nave pelo espaço, abate as vagas de inimigos que chegam pela direita, desvia-te das montanhas e enfrenta o chefe no fim de cada nível.'),
    points: [[Heart, t('3 vidas em corações e bónus de vida pelo caminho.')], [Crosshair, t('Disparo automático ao manter A e laser especial no B.')], [Zap, t('Chefes resistentes que disparam em leque.')], [Joystick, t('Analógico no ecrã ou setas/WASD no PC.')]],
  },
  snake: {
    title: t('COBRA'), tag: t('Retro LCD · o clássico da cobrinha'), best: 'pb_lcd_snake_best', digits: 4,
    text: t('Come os pontos para crescer e somar pontos. Não batas nas paredes nem no teu corpo. De vez em quando aparece um bicho de bónus por pouco tempo.'),
    points: [[Gauge, t('9 níveis de velocidade, escolhe no menu.')], [Bug, t('Bicho de bónus com contagem decrescente.')], [Joystick, t('Analógico, deslizar o dedo ou setas no PC.')], [Trophy, t('Recorde guardado no aparelho.')]],
  },
};

// Pré-visualização animada: o jogo a jogar sozinho, sem som e sem mexer nos recordes
function LcdPreview({ kind }) {
  const ref = useRef(null);
  useEffect(() => {
    const scr = createScreen(ref.current);
    const game = (kind === 'space' ? createSpace : createSnake)(scr, demoInput(), { demo: true });
    return runLoop(game.update, game.draw);
  }, [kind]);
  return (
    <div className="p-3" style={{ background: 'rgb(var(--cd) / 0.7)' }}>
      <div className="rounded overflow-hidden" style={{ background: '#86b08c', boxShadow: 'inset 0 0 0 2px rgb(0 0 0 / 0.35)' }}>
        <canvas ref={ref} width={84} height={48} className="w-full block" style={{ imageRendering: 'pixelated', aspectRatio: '84 / 48' }} aria-hidden="true" />
      </div>
    </div>
  );
}

function LcdGame({ kind, onExit, autoStart }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    const stop = (kind === 'space' ? mountSpace : mountSnake)(el, { onExit, autoStart });
    el.scrollIntoView({ block: 'start' });
    return stop;
  }, [kind, onExit]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={ref} style={{ scrollMarginTop: 46 }} />;
}

// Pinball: a mesa a jogar sozinha no cartão
function PinballPreview() {
  const ref = useRef(null);
  useEffect(() => pinballPreview(ref.current), []);
  return <canvas ref={ref} className="block mx-auto" style={{ width: 'min(100%, 240px)', aspectRatio: '1080 / 1934' }} aria-hidden="true" />;
}
function PinballGame({ onExit, autoStart }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    const stop = mountPinball(el, { onExit, autoStart });
    el.scrollIntoView({ block: 'start' });
    return stop;
  }, [onExit]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={ref} style={{ scrollMarginTop: 46 }} />;
}

// AtomicDrag: demo no cartão (duas IAs sorteadas a correr sozinhas, sem som); até o jogo descarregar mostra a capa
function AtonicDragPreview() {
  const ref = useRef(null); const [ready, setReady] = useState(false);
  useEffect(() => {
    let stop = null; let gone = false;
    import('../game/atonicDrag').then(({ mountAtonicDragDemo }) => { if (!gone && ref.current) { stop = mountAtonicDragDemo(ref.current); setReady(true); } });
    return () => { gone = true; if (stop) stop(); };
  }, []);
  return (
    <div className="p-3" style={{ background: 'rgb(var(--cd) / 0.7)' }}>
      <div className="relative rounded overflow-hidden mx-auto" style={{ maxWidth: 640, aspectRatio: '16 / 9', background: '#000', boxShadow: 'inset 0 0 0 2px rgb(0 0 0 / 0.35)' }}>
        {!ready && <img src="./covers/atomicdrag.webp" alt="" decoding="async" className="absolute inset-0 w-full h-full object-cover" style={{ opacity: 0.85 }} />}
        <canvas ref={ref} className="block w-full h-full" aria-label={t('Demo do AtomicDrag: duas IAs a correr')} />
      </div>
    </div>
  );
}

// AtomicDrag: o jogo (e as imagens e sons dele) só se descarrega quando se abre
function AtonicDragGame({ onExit }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current; let stop = null; let gone = false;
    import('../game/atonicDrag').then(({ mountAtonicDrag }) => { if (!gone) { stop = mountAtonicDrag(el, { onExit }); el.scrollIntoView({ block: 'start' }); } });
    return () => { gone = true; if (stop) stop(); };
  }, [onExit]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={ref} style={{ scrollMarginTop: 46 }} />;
}

// ecrã de jogo de uma ROM (biblioteca)
function RomGame({ rom, onExit }) {
  const ref = useRef(null);
  useEffect(() => { const el = ref.current; const stop = mountRomPlayer(el, { rom, onExit }); el.scrollIntoView({ block: 'start' }); return stop; }, [rom]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={ref} style={{ scrollMarginTop: 46 }} />;
}

const DIFFS = [
  { id: 'easy', desc: t('A IA junta caricas mais devagar e demora a evoluir.') },
  { id: 'medium', desc: t('Ritmo equilibrado de ataque e de evolução.') },
  { id: 'hard', desc: t('Gere bem as caricas, constrói defesas e usa os especiais na altura certa.') },
];

// Pré-visualização animada no cartão: uma batalha IA contra IA a correr em segundo plano
function Preview() {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current; const ctx = cv.getContext('2d');
    const g = createGame({ difficulty: 'medium', seed: 42 });
    g.sides[0].gold = 600; g.sides[1].gold = 600;
    let raf = 0; let last = performance.now(); let C = themeColors();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      // o lado esquerdo também joga sozinho
      if (Math.random() < dt * 0.9) { const t = Math.random() < 0.6 ? 0 : Math.random() < 0.7 ? 1 : 2; const sd = g.sides[0]; if (sd.queue.length < 5) { sd.gold += 30; train(g, 0, t); } }
      step(g, dt);
      if (g.over || g.t > 90) { Object.assign(g, createGame({ difficulty: 'medium', seed: Math.floor(now) })); g.sides[0].gold = 600; g.sides[1].gold = 600; }
      render(ctx, g, C, now / 1000);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const mo = new MutationObserver(() => { C = themeColors(); });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'data-pb'] });
    return () => { cancelAnimationFrame(raf); mo.disconnect(); };
  }, []);
  return <canvas ref={ref} width={CANVAS.w} height={CANVAS.h} className="w-full block" style={{ imageRendering: 'pixelated' }} aria-hidden="true" />;
}

function Game({ difficulty, onExit }) {
  const ref = useRef(null);
  useEffect(() => mountEraWar(ref.current, { difficulty, onExit }), [difficulty, onExit]);
  return <div ref={ref} />;
}

// ---------- Painéis do menu ≡: Recordes e Ajuda ----------
const HELP = {
  erawar: [
    [t('Objetivo'), t('Destrói o abrigo inimigo antes que ele destrua o teu.')],
    [t('Tropas'), t('3 por era: linha da frente, atiradores e pesadas. Teclas 1, 2 e 3 no PC.')],
    [t('Caricas e XP'), t('Ganhas caricas e XP a cada baixa. As caricas pagam tropas e torres; o XP faz evoluir de era (tecla E).')],
    [t('Eras'), t('Primitivos → Sucateiros → Milícia → Táticas → Futurista. Cada era traz tropas e torres mais fortes.')],
    [t('Torres'), t('Até 3 espaços na base (tecla T compra). Podes vender para recuperar caricas.')],
    [t('Especiais'), t('Ataque especial com recarga (tecla Q): destroços, morteiros, gás tóxico, bombardeamento e Mini Nuke.')],
    [t('Pausa'), t('Botão ❚❚, tecla P ou Esc.')],
  ],
  space: [
    [t('Objetivo'), t('Abate as vagas que chegam pela direita, desvia-te das montanhas e vence o chefe de cada nível.')],
    [t('Mover'), t('Analógico no ecrã ou setas/WASD.')],
    [t('Disparar'), t('Botão A ou espaço (manter = automático).')],
    [t('Laser'), t('Botão B ou X: atravessa tudo na linha, número limitado.')],
    [t('Vidas'), t('3 corações; há bónus de vida pelo caminho.')],
    [t('Pausa / sair'), t('PAUSA ou P · SAIR ou Esc.')],
  ],
  snake: [
    [t('Objetivo'), t('Come os pontos para crescer e somar pontos sem bater nas paredes nem no próprio corpo.')],
    [t('Direção'), t('Analógico, deslizar o dedo ou setas/WASD.')],
    [t('Nível'), t('9 velocidades, escolhe no menu com ◀ ▶.')],
    [t('Bónus'), t('Um bicho aparece por pouco tempo e vale mais pontos.')],
    [t('Pausa / sair'), t('Botão A ou P · SAIR ou Esc.')],
  ],
  rom: [
    [t('Controlos'), t('Analógico à esquerda, SAIR / PAUSA / SOM ao centro e os botões de ação à direita. START, SELECT, L e R aparecem nos sistemas que os usam.')],
    [t('Teclado'), t('Setas/WASD movem · espaço = A · X = B · C = X · V = Y · Q/E = L/R · Enter = START · Shift dir. = SELECT · P pausa · M som · K grava · L carrega · F ecrã inteiro · Esc sai.')],
    [t('Comando'), t('Liga um comando por USB/Bluetooth e carrega num botão: é detetado sozinho (Gamepad API).')],
    [t('Ajustar controlos'), t('Menu ≡ › Ajustar controlos: arrasta os botões, muda tamanho, opacidade e disposição, mostra/esconde botões e remapeia teclas e botões do comando. Fica guardado; podes exportar/importar em JSON.')],
    [t('Estados'), t('Menu ≡ › Gravar estado / Carregar estado guarda o progresso neste aparelho (nos sistemas emulados).')],
    [t('BIOS'), t('Neo Geo precisa de neogeo.zip. A BIOS do GBA (gba_bios.bin) é opcional. Importa-as no botão BIOS do sistema.')],
    [t('Jogos próprios'), t('Importa um ficheiro .html autónomo: corre isolado e recebe os controlos como teclas (setas, Z, X, A, S, Enter, Shift) e como mensagens steeldeck-input.')],
  ],
  pinball: [
    [t('Objetivo'), t('Enche o anel interno do núcleo (9 luzes) para completar o bunker. Começas com 3 bolas; ganhas uma bola extra a cada 4 bolinhas azuis do anel externo e sempre que a bola entra no abrigo do mascote.')],
    [t('Anel externo'), t('Cada 1000 pontos acende uma bolinha azul. Com as 18 acesas, o anel interno ganha uma luz e a mesa passa ao MODO NOTURNO: só o néon fica ligado, a bola brilha e o anel volta a contar, agora a vermelho. Ao encher outra vez, volta o dia.')],
    [t('Flippers'), t('Toca na metade esquerda/direita da mesa ou nos botões ◀ ▶. PC: ← / A / Shift esq. e → / D / Shift dir.')],
    [t('Lançar'), t('Segura LANÇAR (ou ↓ / Espaço) para carregar a mola e solta para disparar. A bola dá a volta à mesa, salta por cima dos frascos e sai pela garrafa rosa. Com meia força: SKILL SHOT.')],
    [t('Nudge e TILT'), t('Botões ⇠ ⇡ ⇢ ou Z, W, X abanam a mesa. Abanar demais dá TILT: perdes os flippers até a bola cair.')],
    [t('Multiplicador'), t('Acende as 3 pistas do topo para subir o multiplicador até 5X. O bónus no fim da bola é multiplicado.')],
    [t('Reatores de lançamento'), t('Os 3 reatores laranja do bolso da esquerda são batentes independentes: cada toque devolve a bola com impulso, acende o reator e dá pontos; a cada 6 toques o multiplicador sobe 1X.')],
    [t('Missões'), t('Segue a missão no topo: dá pontos, acende as cápsulas verdes e, a cada 4 missões, sobes de patente.')],
    [t('Firewall e rampas'), t('3 alvos à direita rompem a Firewall. Rampa rosa: desce pelos reatores até ao buraco e volta pela pista interior. Rampa do relâmpago: leva a bola ao topo. Boca ao lado do painel: abrigo do mascote. Cuidado com a órbita da esquerda: acaba no outlane.')],
    [t('Bola salva'), t('Nos primeiros 10 s depois do lançamento, a bola volta se cair (luz SAVE).')],
    [t('Pausa / sair'), t('❚❚ ou P · SAIR ou Esc · R reinicia · ♫ liga/desliga a música · CRT muda para a cor do tema.')],
  ],
};
// ELIMINAR BIBLIOTECA (jogos ROM): confirmação explícita SIM / NÃO
function ResetRomsDialog({ onClose }) {
  const [total, setTotal] = useState(null); const [busy, setBusy] = useState(false); const [done, setDone] = useState(null);
  useEffect(() => { listRoms().then((r) => setTotal(r.length)).catch(() => setTotal(0)); }, []);
  const red = { color: '#ef4444', border: '1px solid #ef4444aa' };
  const chip = { color: 'rgb(var(--c))', border: '1px solid rgb(var(--c) / 0.4)' };
  const confirm = async () => { setBusy(true); const n = await clearLibrary().catch(() => -1); setBusy(false); setDone(n); };
  return (
    <div className="fixed inset-0 z-[1100] flex items-center justify-center p-4" style={{ background: '#000000b3' }} role="alertdialog" aria-modal="true" aria-labelledby="reset-roms-title" onClick={() => !busy && onClose()}>
      <div className="w-full max-w-sm p-4 rounded-sm" style={{ background: 'rgb(var(--cd))', border: '1px solid #ef4444aa', boxShadow: '0 0 20px #ef444455' }} onClick={(e) => e.stopPropagation()}>
        <p id="reset-roms-title" className="flex items-center gap-2 text-xs uppercase tracking-wider font-bold mb-2" style={{ color: '#ef4444' }}><AlertTriangle size={15} /> {t('Eliminar biblioteca')}</p>
        {done != null ? (<>
          <p className="text-[12px] mb-4" style={{ color: 'rgb(var(--c))' }}>{done < 0 ? t('Não foi possível eliminar a biblioteca.') : t('✔ Biblioteca eliminada: {n} jogo(s) apagado(s).', { n: done })}</p>
          <div className="flex justify-end"><button type="button" onClick={onClose} autoFocus className="px-4 py-2 rounded-sm text-xs uppercase tracking-wider" style={chip}>{t('Fechar')}</button></div>
        </>) : (<>
          <p className="text-[12px] mb-2" style={{ color: 'rgb(var(--c))' }}>{t('Tens a certeza? Esta operação não se pode desfazer.')}</p>
          <p className="text-[11px] mb-4" style={{ color: 'rgb(var(--c) / 0.7)' }}>{t('Vão ser apagados {n} jogo(s) deste aparelho, com as gravações, os estados guardados, as imagens e as capas personalizadas. As BIOS ficam.', { n: total ?? '…' })}</p>
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={onClose} disabled={busy} autoFocus className="px-4 py-2 rounded-sm text-xs uppercase tracking-wider" style={chip}>{t('Não')}</button>
            <button type="button" onClick={confirm} disabled={busy || !total} className="px-4 py-2 rounded-sm text-xs uppercase tracking-wider font-bold disabled:opacity-40" style={{ background: '#ef444422', ...red }}>{busy ? t('A eliminar…') : t('Sim, eliminar')}</button>
          </div>
        </>)}
      </div>
    </div>
  );
}

function GamePanel({ kind, game, onClose }) {
  const stats = loadStats();
  const [roms, setRoms] = useState([]);
  useEffect(() => { if (kind === 'stats') listRoms().then((r) => setRoms(r.filter((x) => x.plays).sort((a, b) => (b.time || 0) - (a.time || 0)).slice(0, 8))).catch(() => {}); }, [kind]);
  const box = { background: 'rgb(var(--cd))', border: '1px solid rgb(var(--c) / 0.6)', boxShadow: '0 0 18px rgb(var(--c) / 0.35)' };
  return (
    <div className="fixed inset-0 z-[1100] flex items-center justify-center p-3" style={{ background: '#000000b3' }} role="dialog" aria-modal="true" onClick={onClose}>
      <div className="w-full max-w-md max-h-[85vh] overflow-y-auto p-4 rounded-sm" style={box} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 mb-3">
          {kind === 'stats' ? <Trophy size={15} /> : <Gamepad2 size={15} />}
          <h3 className="flex-1 text-xs uppercase tracking-wider font-bold">{kind === 'stats' ? t('Recordes e estatísticas') : `${t('Ajuda')} — ${game === 'rom' ? t('Jogos ROM') : GAMES.find((g) => g.id === game)?.name}`}</h3>
          <button type="button" onClick={onClose} aria-label={t('Fechar')} className="p-1 rounded-sm" style={{ border: '1px solid rgb(var(--c) / 0.3)' }}><X size={14} /></button>
        </div>
        {kind === 'stats' ? (
          <div className="space-y-3 text-[11px]">
            <div>
              <p className="uppercase tracking-wider font-bold mb-1.5" style={{ color: '#ffb000' }}>{t('Guerra das Eras')}</p>
              <table className="w-full"><tbody>
                {DIFFS.map((d) => { const st = stats[d.id] || { w: 0, l: 0 }; const n = st.w + st.l; return (
                  <tr key={d.id} style={{ borderTop: '1px solid rgb(var(--c) / 0.15)' }}>
                    <td className="py-1">{DIFFICULTY[d.id].label}</td>
                    <td className="py-1 text-right tabular-nums">{t('{w} vitórias · {l} derrotas', { w: st.w, l: st.l })}</td>
                    <td className="py-1 text-right tabular-nums w-14" style={{ color: 'rgb(var(--c) / 0.6)' }}>{n ? `${Math.round((st.w / n) * 100)}%` : '—'}</td>
                  </tr>); })}
              </tbody></table>
            </div>
            <div className="flex items-center justify-between p-2 rounded-sm" style={{ border: '1px solid rgb(var(--c) / 0.2)' }}>
              <span className="uppercase tracking-wider font-bold" style={{ color: '#ffb000' }}>FlipperScrap</span>
              <span className="tabular-nums">{t('Recorde')}: <b>{loadBest(PINBALL_BEST).toLocaleString()}</b></span>
            </div>
            {['space', 'snake'].map((k) => (
              <div key={k} className="flex items-center justify-between p-2 rounded-sm" style={{ border: '1px solid rgb(var(--c) / 0.2)' }}>
                <span className="uppercase tracking-wider font-bold" style={{ color: '#ffb000' }}>{GAMES.find((g) => g.id === k).name}</span>
                <span className="tabular-nums">{t('Recorde')}: <b>{String(loadBest(LCD_INFO[k].best)).padStart(LCD_INFO[k].digits, '0')}</b></span>
              </div>
            ))}
            {roms.length > 0 && (
              <div>
                <p className="uppercase tracking-wider font-bold mb-1.5" style={{ color: '#ffb000' }}>{t('Jogos ROM mais jogados')}</p>
                {roms.map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-2 py-1" style={{ borderTop: '1px solid rgb(var(--c) / 0.15)' }}>
                    <span className="truncate">{r.name} <span style={{ color: 'rgb(var(--c) / 0.5)' }}>· {ROM_SYSTEM[r.system]?.label}</span></span>
                    <span className="tabular-nums shrink-0">{t('{n} sessões', { n: r.plays })} · {Math.round((r.time || 0) / 60)} min</span>
                  </div>
                ))}
              </div>
            )}
            <p className="text-[10px]" style={{ color: 'rgb(var(--c) / 0.55)' }}>{t('Os jogos LCD guardam só o melhor resultado; a Guerra das Eras conta vitórias e derrotas por dificuldade. Tudo fica neste aparelho.')}</p>
          </div>
        ) : (
          <dl className="space-y-2 text-[11px]">
            {HELP[game].map(([k, v]) => (
              <div key={k}><dt className="uppercase tracking-wider font-bold" style={{ color: '#ffb000' }}>{k}</dt><dd style={{ color: 'rgb(var(--c) / 0.85)' }}>{v}</dd></div>
            ))}
          </dl>
        )}
      </div>
    </div>
  );
}

export default function MiniGameTab() {
  const [playing, setPlaying] = useState(null);
  const [game, setGame] = useState(() => { try { return localStorage.getItem('pb_minijogo_game') || 'erawar'; } catch { return 'erawar'; } });
  const [lcdPlaying, setLcdPlaying] = useState(false);
  const [view, setView] = useState(() => { try { return localStorage.getItem('pb_jogo_view') || 'home'; } catch { return 'home'; } });
  const [romPlaying, setRomPlaying] = useState(null);
  const exitRom = React.useCallback(() => setRomPlaying(null), []);
  const pickView = (v) => { setView(v); try { localStorage.setItem('pb_jogo_view', v); } catch { /* sem armazenamento */ } };
  const exitLcd = React.useCallback(() => setLcdPlaying(false), []);
  const pickGame = (id) => {
    audio.ui.select(); setGame(id); setLcdPlaying(false);
    try { localStorage.setItem('pb_minijogo_game', id); } catch { /* sem armazenamento */ }
    if (id === 'erawar') { audio.unlock(); audio.playMusic('menu'); } else audio.stopMusic();
  };
  const [diff, setDiff] = useState(() => { try { return localStorage.getItem('pb_erawar_diff') || 'medium'; } catch { return 'medium'; } });
  const [stats, setStats] = useState(loadStats);
  const [snd, setSnd] = useState(audio.getPrefs);
  const exit = React.useCallback(() => { setPlaying(null); setStats(loadStats()); }, []);
  // ao voltar do jogo, a música do menu recomeça depois de o jogo fechar (o fecho do jogo pára a música dele)
  const wasPlaying = useRef(false);
  useEffect(() => { if (playing) wasPlaying.current = true; else if (wasPlaying.current) audio.playMusic('menu'); }, [playing]);
  const choose = (d) => { audio.ui.select(); setDiff(d); try { localStorage.setItem('pb_erawar_diff', d); } catch { /* sem armazenamento */ } };
  const toggle = (k) => { audio.unlock(); audio.setPref(k, !snd[k]); setSnd(audio.getPrefs()); audio.ui.select(); if (k === 'music' && !snd.music) audio.playMusic('menu'); };
  // música do menu: começa no primeiro toque nesta aba (os browsers não deixam tocar som antes) e pára ao sair
  const startMenuMusic = () => { if (!playing && game === 'erawar') { audio.unlock(); audio.playMusic('menu'); } };
  useEffect(() => () => audio.stopMusic(), []);

  // ---------- Menu ≡ da aba MINI JOGO (src/game/gameRemote.js) ----------
  const remote = useGameRemote();
  const inMatch = !!playing || (lcdPlaying && game !== 'erawar') || !!romPlaying;
  useEffect(() => { if (!romPlaying) reportGame({ game, inMatch, ...(inMatch ? {} : { paused: false }) }); }, [game, inMatch, romPlaying]);
  useEffect(() => () => reportGame({ inMatch: false, paused: false }), []);
  useEffect(() => { setSnd(audio.getPrefs()); }, [remote.tick]); // som mudado pelo menu: atualiza MÚSICA / EFEITOS
  const cmdRef = useRef(null);
  cmdRef.current = (cmd) => {
    if (cmd === 'import') { // ⬆ importar jogos: abre logo o seletor de ficheiros da biblioteca
      if (romPlaying) { setRomPlaying(null); pickView('roms'); return; }
      setPlaying(null); setLcdPlaying(false); pickView('roms'); window.dispatchEvent(new Event(IMPORT_EVT)); return;
    }
    if (cmd === 'sort') { if (!inMatch) pickView('roms'); return; } // ≡ › Ordenar: mostra a biblioteca ROM com o painel
    if (romPlaying) { if (cmd === 'switch') { setRomPlaying(null); pickView('roms'); } return; } // o resto é tratado pelo ecrã da ROM
    if (cmd === 'switch') { // próximo jogo, de volta ao seletor
      setPlaying(null); setLcdPlaying(false); pickView('home');
      pickGame(GAME_IDS[(GAME_IDS.indexOf(game) + 1) % GAME_IDS.length]);
    } else if (cmd === 'restart' && !inMatch && view === 'roms') { // Biblioteca ROM: abre a ROM escolhida
      window.dispatchEvent(new Event(ROM_PLAY_EVT));
    } else if (cmd === 'restart' && !inMatch) { // no seletor: começa já com a dificuldade escolhida
      audio.ui.confirm();
      if (game === 'erawar') setPlaying(diff); else setLcdPlaying('auto');
    } else if (cmd === 'sound') {
      if (game === 'erawar') {
        // TUDO -> SÓ MÚSICA -> SÓ EFEITOS -> MUDO -> TUDO (os mesmos interruptores MÚSICA / EFEITOS)
        const p = audio.getPrefs(); audio.unlock();
        const next = p.music && p.sfx ? [true, false] : p.music ? [false, true] : p.sfx ? [false, false] : [true, true];
        audio.setPref('music', next[0]); audio.setPref('sfx', next[1]);
        if (next[0] && !playing) audio.playMusic('menu');
        window.dispatchEvent(new CustomEvent('steeldeck:game-cmd', { detail: 'sound-sync' }));
      } else if (!inMatch) setSound(!getSound()); // em partida, o próprio jogo LCD trata do som (tecla virtual)
      bumpSound();
    }
  };
  useEffect(() => onGameCommand((cmd) => cmdRef.current(cmd)), []);
  const panelEl = remote.panel === 'resetRoms' ? <ResetRomsDialog onClose={closeGamePanel} />
    : remote.panel === 'controlsPc' ? <ControlsConfig onClose={closeGamePanel} inRom={!!romPlaying} system={remote.panelArg || romPlaying?.system || null} onEditLayout={() => { closeGamePanel(); onEditControls(); }} />
      : remote.panel ? <GamePanel kind={remote.panel} game={romPlaying ? 'rom' : game} onClose={closeGamePanel} /> : null;

  if (romPlaying) return <div className="pt-3"><RomGame rom={romPlaying} onExit={exitRom} />{panelEl}</div>;

  if (playing) return <div className="pt-3"><Game difficulty={playing} onExit={exit} />{panelEl}</div>;
  if (lcdPlaying && game === 'atomicdrag') return <div className="pt-3"><AtonicDragGame onExit={exitLcd} />{panelEl}</div>;
  if (lcdPlaying && game === 'pinball') return <div className="pt-3"><PinballGame onExit={exitLcd} autoStart={lcdPlaying === 'auto'} />{panelEl}</div>;
  if (lcdPlaying && game !== 'erawar') return <div className="pt-3"><LcdGame kind={game} onExit={exitLcd} autoStart={lcdPlaying === 'auto'} />{panelEl}</div>;
  const sndBtn = (k, label) => (
    <button type="button" aria-pressed={snd[k]} onClick={() => toggle(k)} className="px-2 py-1 rounded-sm text-[10px] tracking-wider"
      style={{ border: `1px solid rgb(var(--c) / ${snd[k] ? 0.8 : 0.25})`, color: `rgb(var(--c) / ${snd[k] ? 1 : 0.5})`, textDecoration: snd[k] ? 'none' : 'line-through', background: 'rgb(var(--cb) / 0.8)' }}>
      {label}
    </button>
  );

  const box = { background: 'rgb(var(--cd) / 0.45)', border: '2px solid rgb(var(--c) / 0.3)' };
  return (
    <div className="px-2 sm:px-4" onPointerDown={startMenuMusic}>
      {panelEl}
      <ArcadeShell right={<span className="flex gap-1.5">{sndBtn('music', t('♫ MÚSICA'))}{sndBtn('sfx', t('♬ EFEITOS'))}</span>}>

      <div className="p-3 rounded-sm mb-4" style={{ background: '#ffaa0011', border: '1px solid #ffaa0033' }}>
        <p className="text-[10px] uppercase tracking-wider" style={{ color: '#ffaa0099' }}>{view === 'roms'
          ? t('⚠️ Usa só ROMs e BIOS que tens o direito de usar (jogos teus, homebrew ou cópias dos teus cartuchos). Nada é enviado para fora do aparelho.')
          : t('⚠️ Jogos offline — funcionam sem rede. Os recordes ficam só neste aparelho. Faz pausas em missão real.')}</p>
      </div>

      <div className="grid grid-cols-2 gap-2 mb-4" role="tablist" aria-label={t('Secção de jogos')}>
        {[['home', t('Jogos da casa'), Joystick], ['roms', t('Biblioteca ROM'), Cpu]].map(([v, l, Icon]) => (
          <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => { audio.ui.select(); pickView(v); }}
            className="flex items-center justify-center gap-2 py-2 rounded-sm text-[11px] uppercase tracking-wider font-bold"
            style={{ background: view === v ? 'rgb(var(--c))' : 'rgb(var(--cb) / 0.6)', color: view === v ? 'rgb(var(--cb))' : 'rgb(var(--c))', border: '1px solid rgb(var(--c) / 0.5)' }}>
            <Icon size={14} /> {l}
          </button>
        ))}
      </div>

      <div hidden={view !== 'roms'}><RomLibrary onPlay={(r) => {
        audio.stopMusic();
        // PSP: abre na página isolada do motor PPSSPP (precisa de threads); o resto abre aqui, no ecrã das ROMs
        if (ROM_SYSTEM[r.system]?.isolated) { window.location.href = `${import.meta.env.BASE_URL || './'}emu/psp.html?id=${encodeURIComponent(r.id)}`; return; }
        setRomPlaying(r);
      }} /></div>
      <div hidden={view !== 'home'}>

      <div className="flex items-center gap-2 mb-2">
        <h3 className="flex-1 flex items-center gap-2 text-xs uppercase tracking-wider font-bold"><Joystick size={14} />{' '}{t('Jogos')} ({GAMES.length})</h3>
        <button type="button" onClick={() => { audio.ui.confirm(); if (game === 'erawar') setPlaying(diff); else setLcdPlaying(true); }}
          className="flex items-center gap-1.5 px-2 py-1.5 rounded-sm text-[10px] uppercase tracking-wider rd-card"
          style={{ background: 'rgb(var(--cb) / 0.6)', border: '1px solid rgb(var(--c) / 0.3)', color: 'rgb(var(--c))' }}>
          <Play size={13} /> {t('Jogar {g}', { g: GAMES.find((g) => g.id === game)?.name })}
        </button>
      </div>
      <p className="text-[10px] mb-3" style={{ color: 'rgb(var(--c) / 0.55)' }}>{t('Toca num jogo para o escolher e ver os detalhes por baixo da lista. O botão à direita começa logo a partida do jogo escolhido.')}</p>

      <ul className="grid gap-2.5 sm:grid-cols-2 mb-4" role="tablist" aria-label={t('Escolher jogo')}>
        {GAMES.map((gm) => {
          const on = game === gm.id; const c = CARD[gm.id]; const best = bestOf(gm.id);
          return (
            <li key={gm.id}>
              <button type="button" role="tab" aria-selected={on} onClick={() => pickGame(gm.id)} className="w-full flex gap-3 p-2.5 rounded-md text-left rd-card"
                style={{ background: on ? 'linear-gradient(180deg, rgb(var(--c) / 0.14), rgb(var(--cb) / 0.85))' : 'linear-gradient(180deg, rgb(var(--cd) / 0.55), rgb(var(--cb) / 0.85))', border: `1px solid rgb(var(--c) / ${on ? 0.9 : 0.3})`, boxShadow: 'inset 0 0 0 1px rgb(0 0 0 / 0.4)' }}>
                <GameCover id={gm.id} name={gm.name} icon={gm.icon} />
                <span className="flex-1 min-w-0 flex flex-col">
                  <span className="self-start text-[9px] font-bold uppercase tracking-widest px-1.5 py-0.5 mb-1 rounded-sm" style={{ background: on ? '#ffb000' : 'rgb(var(--c))', color: 'rgb(var(--cb))' }}>{on ? t('◆ Escolhido') : c.badge}</span>
                  <span className="text-sm font-bold leading-snug" style={{ color: 'rgb(var(--c))' }}>{gm.name}</span>
                  <span className="text-[10px] mt-0.5 uppercase tracking-wider" style={{ color: 'rgb(var(--c) / 0.6)' }}>{c.meta}{best != null ? ` · ${t('Recorde')} ${best}` : ''}</span>
                  <span className="text-[11px] mt-1 leading-snug" style={{ color: 'rgb(var(--c) / 0.75)', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{c.text}</span>
                  <span className="mt-auto pt-2 text-[10px]" style={{ color: 'rgb(var(--c) / 0.55)' }}>{c.foot} · {t('offline')}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {game === 'pinball' && (
        <section className="rounded-md overflow-hidden" style={box}>
          <div className="relative py-3" style={{ borderBottom: '2px solid rgb(var(--c) / 0.3)', background: 'rgb(var(--cb) / 0.8)' }}>
            <PinballPreview />
            <DemoOverlay name="FlipperScrap" score={loadBest(PINBALL_BEST).toLocaleString()} />
          </div>
          <div className="p-4">
            <h3 className="text-xl font-bold tracking-widest" style={{ textShadow: '0 0 10px rgb(var(--c) / 0.6)' }}>FLIPPERSCRAP</h3>
            <p className="text-[11px] uppercase tracking-wider mb-3" style={{ color: '#ffb000' }}>{t('Pinball clássico · mesa industrial pós-apocalíptica')}</p>
            <p className="text-xs leading-relaxed mb-3" style={{ color: 'rgb(var(--c) / 0.8)' }}>{t('Flippers rápidos, mola com carga, bumpers, slingshots, rampas, túneis e o abrigo do mascote. Cada 1000 pontos acende o anel do núcleo; a cada 4 bolinhas ganhas uma bola extra. Com o anel cheio a mesa entra em modo noturno.')}</p>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] mb-4" style={{ color: 'rgb(var(--c) / 0.8)' }}>
              {[[Target, t('Missões progressivas e patentes, de Recruta a Lenda do Bunker.')], [Zap, t('Modo noturno com iluminação própria e bola extra a cada 4 bolinhas azuis.')], [Repeat, t('Nudge para salvar a bola, cuidado com o TILT.')], [Joystick, t('Toque, rato ou teclado. Modo CRT na cor do tema.')]].map(([Icon, txt]) => <li key={txt} className="flex gap-2"><Icon size={14} className="shrink-0" /> {txt}</li>)}
            </ul>
            <div className="flex items-center justify-between gap-2 p-3 mb-4 rounded-sm" style={{ background: 'rgb(var(--cb) / 0.8)', border: '2px solid rgb(var(--c) / 0.25)' }}>
              <span className="flex items-center gap-2 text-[10px] uppercase tracking-wider" style={{ color: 'rgb(var(--c) / 0.7)' }}><Trophy size={14} />{' '}{t('Recorde')}</span>
              <span className="text-lg font-bold tabular-nums" style={{ color: '#ffb000' }}>{loadBest(PINBALL_BEST).toLocaleString()}</span>
            </div>
            <button type="button" onClick={() => { audio.ui.confirm(); setLcdPlaying(true); }} className="w-full py-3 rounded-sm text-sm font-bold tracking-widest"
              style={{ background: 'rgb(var(--c))', color: 'rgb(var(--cb))', boxShadow: '0 0 16px rgb(var(--c) / 0.4)' }}>
              {t('▶ JOGAR')}
            </button>
            <p className="text-[10px] mt-2 text-center" style={{ color: 'rgb(var(--c) / 0.55)' }}>{t('Telemóvel: toca nos lados da mesa para os flippers. PC: setas ou A/D e Espaço. Funciona sem internet.')}</p>
          </div>
        </section>
      )}

      {game === 'atomicdrag' && (
        <section className="rounded-md overflow-hidden" style={box}>
          <div className="relative" style={{ borderBottom: '2px solid rgb(var(--c) / 0.3)' }}>
            <AtonicDragPreview />
          </div>
          <div className="p-4">
            <h3 className="text-xl font-bold tracking-widest" style={{ textShadow: '0 0 10px rgb(var(--c) / 0.6)' }}>ATOMICDRAG</h3>
            <p className="text-[11px] uppercase tracking-wider mb-3" style={{ color: '#ffb000' }}>{t('Drag race · arranque em reta numa cidade em ruínas')}</p>
            <p className="text-xs leading-relaxed mb-3" style={{ color: 'rgb(var(--c) / 0.8)' }}>{t('Aquece os pneus no burnout, alinha nas luzes e arranca no verde. Muda de mudança no ponto certo, usa o nitro e vence as IAs. Ganha dinheiro com as apostas para melhorar, comprar e pintar carros.')}</p>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] mb-4" style={{ color: 'rgb(var(--c) / 0.8)' }}>
              {[[Gauge, t('8 carros, cada um com o seu som de motor.')], [Zap, t('Turbo, nitro e caixa manual ou automática.')], [Trophy, t('Apostas contra 3 IAs com estilos diferentes.')], [Joystick, t('Consola no ecrã, toque ou teclado no PC.')]].map(([Icon, txt]) => <li key={txt} className="flex gap-2"><Icon size={14} className="shrink-0" /> {txt}</li>)}
            </ul>
            <button type="button" onClick={() => { audio.ui.confirm(); setLcdPlaying(true); }} className="w-full py-3 rounded-sm text-sm font-bold tracking-widest"
              style={{ background: 'rgb(var(--c))', color: 'rgb(var(--cb))', boxShadow: '0 0 16px rgb(var(--c) / 0.4)' }}>
              {t('▶ JOGAR')}
            </button>
            <p className="text-[10px] mt-2 text-center" style={{ color: 'rgb(var(--c) / 0.55)' }}>{t('Melhor com o telemóvel na horizontal. Funciona sem internet.')}</p>
          </div>
        </section>
      )}

      {(game === 'space' || game === 'snake') && (
        <section className="rounded-md overflow-hidden" style={box}>
          <div className="relative" style={{ borderBottom: '2px solid rgb(var(--c) / 0.3)' }}>
            <LcdPreview kind={game} />
            <DemoOverlay name={GAMES.find((g) => g.id === game)?.name} score={String(loadBest(LCD_INFO[game].best)).padStart(LCD_INFO[game].digits, '0')} />
          </div>
          <div className="p-4">
            <h3 className="text-xl font-bold tracking-widest" style={{ textShadow: '0 0 10px rgb(var(--c) / 0.6)' }}>{LCD_INFO[game].title}</h3>
            <p className="text-[11px] uppercase tracking-wider mb-3" style={{ color: '#ffb000' }}>{LCD_INFO[game].tag}</p>
            <p className="text-xs leading-relaxed mb-3" style={{ color: 'rgb(var(--c) / 0.8)' }}>{LCD_INFO[game].text}</p>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] mb-4" style={{ color: 'rgb(var(--c) / 0.8)' }}>
              {LCD_INFO[game].points.map(([Icon, t]) => <li key={t} className="flex gap-2"><Icon size={14} className="shrink-0" /> {t}</li>)}
            </ul>
            <div className="flex items-center justify-between gap-2 p-3 mb-4 rounded-sm" style={{ background: 'rgb(var(--cb) / 0.8)', border: '2px solid rgb(var(--c) / 0.25)' }}>
              <span className="flex items-center gap-2 text-[10px] uppercase tracking-wider" style={{ color: 'rgb(var(--c) / 0.7)' }}><Trophy size={14} />{' '}{t('Recorde')}</span>
              <span className="text-lg font-bold tabular-nums" style={{ color: '#ffb000' }}>{String(loadBest(LCD_INFO[game].best)).padStart(LCD_INFO[game].digits, '0')}</span>
            </div>
            <button type="button" onClick={() => { audio.ui.confirm(); setLcdPlaying(true); }} className="w-full py-3 rounded-sm text-sm font-bold tracking-widest"
              style={{ background: 'rgb(var(--c))', color: 'rgb(var(--cb))', boxShadow: '0 0 16px rgb(var(--c) / 0.4)' }}>
              {t('▶ JOGAR')}
            </button>
            <p className="text-[10px] mt-2 text-center" style={{ color: 'rgb(var(--c) / 0.55)' }}>
              {t('Telemóvel: analógico à esquerda, botões A e B à direita. PC: setas/WASD e espaço. Funciona sem internet.')}
            </p>
          </div>
        </section>
      )}

      {game === 'erawar' && (
      <section className="rounded-md overflow-hidden" style={box}>
        <div className="relative" style={{ borderBottom: '2px solid rgb(var(--c) / 0.3)' }}>
          <Preview />
          <DemoOverlay name={t('Guerra das Eras')} />
          <div className="scan-ov absolute inset-0 pointer-events-none" style={{ background: 'repeating-linear-gradient(0deg, rgb(0 0 0 / 0.06) 0 1px, transparent 1px 3px)' }} />
        </div>
        <div className="p-4">
          <h3 className="text-xl font-bold tracking-widest" style={{ textShadow: '0 0 10px rgb(var(--c) / 0.6)' }}>{t('GUERRA DAS ERAS')}</h3>
          <p className="text-[11px] uppercase tracking-wider mb-3" style={{ color: '#ffb000' }}>{t('Retro 8-bit · defesa de base pós-apocalíptica')}</p>
          <p className="text-xs leading-relaxed mb-3" style={{ color: 'rgb(var(--c) / 0.8)' }}>
            {t('Destrói o abrigo inimigo antes que ele destrua o teu. Treina exploradores, ganha caricas e XP a cada baixa e faz o teu grupo avançar dos Sobreviventes Primitivos até à Armadura Futurista.')}
          </p>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] mb-4" style={{ color: 'rgb(var(--c) / 0.8)' }}>
            <li className="flex gap-2"><Swords size={14} className="shrink-0" />{' '}{t('3 tropas por era: linha da frente, atiradores e pesadas.')}</li>
            <li className="flex gap-2"><TrendingUp size={14} className="shrink-0" />{' '}{t('5 eras: Primitivos, Sucateiros, Milícia, Táticas e Futurista.')}</li>
            <li className="flex gap-2"><Shield size={14} className="shrink-0" />{' '}{t('Torres na base, até 3 espaços.')}</li>
            <li className="flex gap-2"><Zap size={14} className="shrink-0" />{' '}{t('Especiais com recarga: destroços, morteiros, gás tóxico, bombardeamento e Mini Nuke.')}</li>
          </ul>

          <p className="text-[10px] uppercase tracking-wider mb-2" style={{ color: 'rgb(var(--c) / 0.6)' }}>{t('Dificuldade da IA')}</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-4" role="radiogroup" aria-label={t('Dificuldade')}>
            {DIFFS.map((d) => {
              const on = diff === d.id; const s = stats[d.id];
              return (
                <button key={d.id} type="button" role="radio" aria-checked={on} onClick={() => choose(d.id)}
                  className="text-left p-3 rounded-sm"
                  style={{ background: on ? 'rgb(var(--c) / 0.15)' : 'rgb(var(--cb) / 0.8)', border: `2px solid rgb(var(--c) / ${on ? 0.9 : 0.25})`, color: 'rgb(var(--c))' }}>
                  <span className="block text-sm font-bold">{DIFFICULTY[d.id].label}{on ? ' ◆' : ''}</span>
                  <span className="block text-[10px] mt-1" style={{ color: 'rgb(var(--c) / 0.7)' }}>{d.desc}</span>
                  <span className="block text-[10px] mt-1" style={{ color: '#ffb000' }}>{s ? t('{w} vitórias · {l} derrotas', { w: s.w, l: s.l }) : t('Ainda não jogado')}</span>
                </button>
              );
            })}
          </div>
          <button type="button" onClick={() => { audio.ui.confirm(); setPlaying(diff); }} className="w-full py-3 rounded-sm text-sm font-bold tracking-widest"
            style={{ background: 'rgb(var(--c))', color: 'rgb(var(--cb))', boxShadow: '0 0 16px rgb(var(--c) / 0.4)' }}>
            {t('▶ JOGAR')}
          </button>
          <p className="text-[10px] mt-2 text-center" style={{ color: 'rgb(var(--c) / 0.55)' }}>{t('Funciona sem internet. Melhor com o telemóvel na horizontal.')}</p>
        </div>
      </section>
      )}
      </div>
      </ArcadeShell>
    </div>
  );
}
