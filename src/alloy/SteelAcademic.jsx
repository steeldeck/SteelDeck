// STEEL ACADEMIC — treino de Código Morse em 3 níveis (Fácil/Recruta, Médio/Operador, Difícil/Especialista), 5 lições × 10 perguntas.
// Visual feito com a arte original (public/alloy/sparkm/sa-*.webp): molduras, botões e cartões são recortes da imagem.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X, Flame, Star, BookOpen, Volume2, Keyboard, ArrowRight, Eye } from 'lucide-react';
import { toMorse, plain, pretty, schedule, toneOn, audio, beep, TABLE } from './morse';
import { useMorse, openPanel, onKeyChar } from './morseStore';
import { Led, MorsePanels, KeyPad, ScreenFlash, ASSET, Art, at, SANS, CREAM, BRASS } from './MorseParts';
import { t } from '@/i18n';

const Q_PER_LESSON = 10;
const AZ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const DIG = '0123456789'.split('');
const WORDS = ['ÁGUA', 'ABRIGO', 'AJUDA', 'PERIGO', 'FOGO'];
const PHRASES = ['PRECISO DE ÁGUA', 'ABRIGO A NORTE', 'PERIGO IMINENTE', 'CÂMBIO E DESLIGO', 'AJUDA MÉDICA', 'EQUIPA EM SEGURANÇA', 'SEM COMIDA', 'FOGO NO SETOR B'];
const KEYWORDS = ['SOS', 'AGUA', 'FOGO', 'SIM', 'NAO', 'OK', 'TE', 'AI'];
const LABEL = { SOS: 'S.O.S (pedido de socorro)' };

const LEVELS = [
  { id: 'easy', name: 'Fácil', rank: 'Recruta', stage: 'Treinamento básico', wpm: 9, lessons: [
    { title: 'Sinais de emergência', pool: ['SOS', 'E', 'T', 'S', 'O'], types: ['listen'] },
    { title: 'Letras E · T · A', pool: ['E', 'T', 'A'], types: ['listen'] },
    { title: 'Letras O · I · N', pool: ['O', 'I', 'N', 'E', 'T'], types: ['listen'] },
    { title: 'Letra S e S.O.S', pool: ['S', 'O', 'SOS', 'A', 'I'], types: ['listen'] },
    { title: 'Revisão de recruta', pool: ['E', 'T', 'A', 'O', 'I', 'N', 'S', 'SOS'], types: ['listen'] },
  ] },
  { id: 'medium', name: 'Médio', rank: 'Operador', stage: 'Treino de operador', wpm: 15, lessons: [
    { title: 'Alfabeto A–M', pool: AZ.slice(0, 13), types: ['listen', 'translate'] },
    { title: 'Alfabeto N–Z', pool: AZ.slice(13), types: ['listen', 'translate'] },
    { title: 'Números 0–9', pool: DIG, types: ['listen', 'translate'] },
    { title: 'Palavras de sobrevivência', pool: WORDS, types: ['listen', 'translate'] },
    { title: 'Revisão de operador', pool: [...AZ, ...DIG, ...WORDS], types: ['listen', 'translate'] },
  ] },
  { id: 'hard', name: 'Difícil', rank: 'Especialista', stage: 'Exame de especialista', wpm: 22, lessons: [
    { title: 'Escuta pura', pool: PHRASES, types: ['audio'] },
    { title: 'Sinais luminosos', pool: PHRASES, types: ['flash'] },
    { title: 'Resposta no manipulador', pool: KEYWORDS, types: ['key'] },
    { title: 'Frases táticas', pool: PHRASES, types: ['audio', 'flash'] },
    { title: 'Exame final', pool: [...PHRASES, ...KEYWORDS.map((k) => `#${k}`)], types: ['audio', 'flash', 'key'] },
  ] },
];

// ---------- progresso (localStorage) ----------
const KEY = 'pb_academy';
const BASE = { level: 'easy', lesson: { easy: 0, medium: 0, hard: 0 }, correct: 0, streak: 0, day: '' };
const loadP = () => { try { return { ...BASE, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return { ...BASE }; } };
const saveP = (p) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* sem storage */ } };
const today = () => new Date().toISOString().slice(0, 10);
const yesterday = () => new Date(Date.now() - 864e5).toISOString().slice(0, 10);

const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const labelOf = (x) => t(LABEL[x] || x);

function makeQuestion(level, lesson, n) {
  const L = LEVELS.find((l) => l.id === level); const les = L.lessons[lesson];
  let item = les.pool[Math.floor(Math.random() * les.pool.length)];
  let type = les.types[n % les.types.length];
  if (item.startsWith('#')) { item = item.slice(1); type = 'key'; } else if (type === 'key' && !KEYWORDS.includes(item)) type = 'audio';
  if (type === 'key') return { type, item, morse: toMorse(item), wpm: L.wpm };
  const wide = [...new Set([...les.pool, ...L.lessons.flatMap((l) => l.pool)].filter((x) => !x.startsWith('#')))];
  const same = wide.filter((x) => x !== item && (x.length > 1) === (item.length > 1));
  const others = shuffle(same.length >= 3 ? same : wide.filter((x) => x !== item)).slice(0, 3);
  return { type, item, morse: toMorse(item), wpm: L.wpm, opts: shuffle([item, ...others]) };
}

function hintFor(q) {
  const p = plain(q.item);
  if (p === 'SOS') return t('S.O.S = 3 curtos, 3 longos, 3 curtos. Nunca há pausa longa no meio.');
  if (p.length === 1) {
    const code = TABLE[p] || ''; const dots = (code.match(/\./g) || []).length;
    return t('{l} = {c} ({d} ponto(s) e {h} traço(s)).', { l: p, c: pretty(code), d: dots, h: code.length - dots });
  }
  return t('{n} letras. Começa por {l} ({c}).', { n: p.replace(/\s/g, '').length, l: p[0], c: pretty(TABLE[p[0]] || '') });
}

const SPEECH = {
  listen: 'Olá, Recruta! O que significa esta transmissão de emergência?',
  translate: 'Qual é o código Morse desta mensagem?',
  audio: 'Escuta com atenção: só tens o som. Que mensagem é esta?',
  flash: 'Observa a luz: que mensagem está a ser enviada?',
  key: 'Transmite esta mensagem no manipulador.',
};
const QTITLE = { listen: 'Pergunta de escuta e tradução', translate: 'Pergunta de tradução', audio: 'Pergunta só de áudio', flash: 'Pergunta de sinal luminoso', key: 'Exercício no manipulador' };

// ---------- peles (recortes da arte) ----------
const skin = (img, slice, width) => ({ borderStyle: 'solid', borderColor: 'transparent', borderWidth: width, borderImage: `url(${ASSET(img)}) ${slice} fill / ${width} stretch` });
const FRAME = skin('sa-frame.webp', '92', '24px');
const bg = (img) => ({ background: `url(${ASSET(img)}) center/100% 100% no-repeat` });
const label = { fontFamily: SANS, fontWeight: 700, color: CREAM, letterSpacing: '0.02em' };

function Plaque({ children }) {
  return (
    <div className="flex justify-center -mb-4 relative z-10">
      <span className="inline-flex items-center px-1 h-8 whitespace-nowrap" style={{ ...skin('sa-plaque.webp', '0 38 0 53', '0 14px 0 20px'), ...label, fontSize: 'clamp(11px,3.4vw,15px)' }}>{children}</span>
    </div>
  );
}

function Chip({ children, onClick, title }) {
  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} title={title} aria-label={title} className="shrink-0 flex items-center gap-1 h-10 rounded-lg"
      style={{ ...skin('sa-chip.webp', '24', '8px'), ...label, fontSize: 12, padding: '0 4px' }}>{children}</Tag>
  );
}

export default function SteelAcademic({ onBack }) {
  const { vol } = useMorse();
  const [p, setP] = useState(loadP);
  useEffect(() => saveP(p), [p]);
  const level = LEVELS.find((l) => l.id === p.level) || LEVELS[0];
  const lesson = Math.min(p.lesson[level.id] || 0, 4);
  const [n, setN] = useState(0);
  const [score, setScore] = useState(0);
  const [q, setQ] = useState(() => makeQuestion(level.id, lesson, 0));
  const [pick, setPick] = useState(null);
  const [res, setRes] = useState(null); // null | 'ok' | 'bad'
  const [hint, setHint] = useState(false);
  const [play, setPlay] = useState({ on: false, lit: false, idx: -1 });
  const [keyed, setKeyed] = useState('');
  const [done, setDone] = useState(false);
  const stopRef = useRef(null);

  const stopPlay = () => { stopRef.current?.(); stopRef.current = null; setPlay({ on: false, lit: false, idx: -1 }); };
  useEffect(() => () => stopRef.current?.(), []);

  const listen = useCallback((qq = q) => {
    audio(); stopRef.current?.();
    let off = null; const sound = qq.type !== 'flash';
    setPlay({ on: true, lit: false, idx: -1 });
    stopRef.current = schedule(qq.morse, qq.wpm, (on, idx) => {
      off?.(); off = null; if (on && sound) off = toneOn(vol / 100);
      setPlay((s) => ({ ...s, lit: on, idx: on ? idx : s.idx }));
    }, { onDone: () => { stopRef.current = null; setPlay({ on: false, lit: false, idx: -1 }); } });
  }, [q, vol]);

  const newQ = (lv, ls, k) => {
    stopPlay(); const nq = makeQuestion(lv, ls, k);
    setQ(nq); setPick(null); setRes(null); setHint(false); setKeyed('');
    if (nq.type === 'audio' || nq.type === 'flash') setTimeout(() => listen(nq), 350);
  };
  const restart = (lv, ls) => { setN(0); setScore(0); setDone(false); newQ(lv, ls, 0); };
  const chooseLevel = (id) => { setP((x) => ({ ...x, level: id })); restart(id, Math.min(p.lesson[id] || 0, 4)); };

  // exercício no manipulador: junta as letras tocadas
  useEffect(() => (q.type === 'key' && !res ? onKeyChar((ch) => setKeyed((x) => (ch === ' ' ? x : x + ch))) : undefined), [q, res]);

  const answer = q.type === 'key' ? keyed : pick;
  const verify = () => {
    if (!answer) return;
    stopPlay();
    const ok = q.type === 'key' ? plain(keyed).replace(/\s/g, '') === plain(q.item).replace(/\s/g, '') : pick === q.item;
    setRes(ok ? 'ok' : 'bad');
    beep(ok ? [660, 880, 1320] : [220, 160], vol / 100);
    navigator.vibrate?.(ok ? 40 : [80, 60, 80]);
    if (ok) {
      setScore((s) => s + 1);
      setP((x) => { const d = today(); const streak = x.day === d ? x.streak : x.day === yesterday() ? x.streak + 1 : 1; return { ...x, correct: x.correct + 1, streak, day: d }; });
    }
  };
  const next = () => {
    if (n + 1 >= Q_PER_LESSON) {
      setDone(true); stopPlay();
      if (score >= 7) setP((x) => ({ ...x, lesson: { ...x.lesson, [level.id]: Math.min((x.lesson[level.id] || 0) + 1, 4) } }));
      return;
    }
    setN(n + 1); newQ(level.id, lesson, n + 1);
  };
  const skip = () => { setRes(null); next(); };
  const answered = n + (res ? 1 : 0);
  const pct = Math.round((answered / Q_PER_LESSON) * 100);
  const hideCode = q.type === 'audio' || q.type === 'flash';
  const speech = res === 'ok' ? t('Excelente, {r}! Resposta certa.', { r: t(level.rank) }) : res === 'bad' ? t('Quase! A resposta certa era: {a}', { a: q.type === 'translate' ? pretty(q.morse) : labelOf(q.item) }) : t(SPEECH[q.type]);

  return (
    <div className="px-3 pt-2 pb-6 max-w-3xl mx-auto select-none" style={{ background: 'radial-gradient(120% 60% at 50% 0%, #2a2114, #1b150c 60%, #151009)', minHeight: '100%', fontFamily: SANS }}>

      {/* barra superior */}
      <div className="flex items-center gap-1.5 mb-3">
        <button type="button" onClick={onBack} aria-label={t('Fechar')} className="p-1 -ml-1 shrink-0" style={{ color: CREAM }}><X size={26} /></button>
        <div className="flex-1 min-w-0">
          <p className="text-[10px] min-[400px]:text-[11px] uppercase tracking-wide truncate font-mono" style={{ color: CREAM }}>{t('Lição')} {lesson + 1}/5: {t(level.lessons[lesson].title)}</p>
          <div className="flex items-center gap-1.5 mt-1">
            <div className="flex-1 flex gap-[3px] p-[3px] rounded-full" style={{ border: '1.5px solid #6b5530', background: '#0d0a06' }}>
              {Array.from({ length: Q_PER_LESSON }, (_, i) => <span key={i} className="flex-1 h-2.5 rounded-sm" style={{ background: i < answered ? 'linear-gradient(180deg,#ffe08a,#e7a93c)' : '#2a2116', boxShadow: i < answered ? '0 0 6px #f5b94a99' : 'none' }} />)}
            </div>
            <span className="text-[11px] tabular-nums font-mono" style={{ color: '#d8c9a3' }}>{pct}%</span>
          </div>
        </div>
        <Chip title={t('Dias seguidos')}><Flame size={15} style={{ color: '#f59e0b' }} /> {p.streak}<span className="hidden min-[420px]:inline">&nbsp;{t('DIAS')}</span></Chip>
        <Chip title={t('Respostas certas')}><Star size={15} fill="#f5c451" style={{ color: '#f5c451' }} /> {p.correct}</Chip>
        <Chip onClick={() => openPanel('table')} title={t('Tabela')}><BookOpen size={15} style={{ color: BRASS }} /><span className="hidden min-[400px]:inline">{t('TABELA')}</span></Chip>
      </div>

      {/* seletor de dificuldade */}
      <div className="grid grid-cols-3 gap-2 mb-3" role="tablist" aria-label={t('Dificuldade')}>
        {LEVELS.map((l) => {
          const on = l.id === level.id;
          return (
            <button key={l.id} type="button" role="tab" aria-selected={on} onClick={() => chooseLevel(l.id)} className="py-2 rounded-lg text-center min-h-[48px]"
              style={on ? { ...bg('sa-verify.webp'), ...label, color: '#2a1b05' } : { ...skin('sa-chip.webp', '24', '8px'), ...label }}>
              <span className="block text-[13px] uppercase">{t(l.name)}</span>
              <span className="block text-[9px] uppercase opacity-85">{t(l.rank)} • {l.wpm} WPM</span>
            </button>
          );
        })}
      </div>

      {/* instrutora */}
      <Art src="sa-top.webp" w={1372} h={502} alt="Steel Academic" className="mb-1">
        <div className="flex items-center" style={{ ...at(1372, 502, [530, 196, 1220, 320]), ...label, fontWeight: 500, fontSize: '3.1cqw', lineHeight: 1.25 }} aria-live="polite">
          <span style={{ color: res === 'ok' ? '#b7f7c4' : res === 'bad' ? '#fecaca' : CREAM }}>{speech}</span>
        </div>
        <p className="flex items-center whitespace-nowrap overflow-hidden font-mono" style={{ ...at(1372, 502, [500, 366, 1240, 414]), fontSize: '2.3cqw', color: '#d8c9a3', letterSpacing: '0.04em' }}>[ {t('NÍVEL')} {LEVELS.indexOf(level) + 1} • {t(level.stage).toUpperCase()} ]</p>
      </Art>

      {done ? (
        <>
          <Plaque>{t('LIÇÃO CONCLUÍDA')}</Plaque>
          <section className="rounded-xl" style={FRAME}>
            <div className="px-1 pt-5 pb-1">
              <p className="text-center text-[44px] font-bold" style={{ ...label, color: '#ffd77a' }}>{score}/{Q_PER_LESSON}</p>
              <p className="text-center text-[13px] mb-4" style={{ color: CREAM }}>{score >= 7 ? t('Aprovado! A próxima lição está desbloqueada.') : t('Precisas de 7 certas para avançar. Tenta outra vez.')}</p>
              <button type="button" onClick={() => restart(level.id, Math.min(p.lesson[level.id] || 0, 4))} className="w-full flex items-center justify-center gap-2 h-14"
                style={{ ...skin('sa-verify.webp', '30 60', '10px 22px'), ...label, color: '#2a1b05', fontSize: 17 }}>{score >= 7 ? t('PRÓXIMA LIÇÃO') : t('REPETIR LIÇÃO')} <ArrowRight size={20} /></button>
            </div>
          </section>
        </>
      ) : q.type !== 'key' ? (
        <Art src="sa-q.webp" w={1372} h={1648} className="mb-2">
          <p className="flex items-center justify-center whitespace-nowrap overflow-hidden" style={{ ...at(1372, 1648, [350, 20, 1030, 70]), ...label, fontSize: '2.5cqw' }}>[ {t(QTITLE[q.type]).toUpperCase()} ]</p>
          {/* visor */}
          <div className="flex items-center justify-center px-[3cqw] overflow-hidden" style={at(1372, 1648, [92, 134, 1282, 260])}>
            {q.type === 'flash' ? (
              <span className="rounded-full" aria-label={t('Sinal luminoso')} style={{ width: '6cqw', height: '6cqw', background: play.lit ? '#fff3c4' : '#2a2116', boxShadow: play.lit ? '0 0 30px 10px #f5c451cc' : 'inset 0 0 8px #000', transition: 'background .03s' }} />
            ) : q.type === 'translate' ? (
              <span className="font-bold tracking-wider text-center" style={{ ...label, color: '#ffd77a', fontSize: '5cqw' }}>{labelOf(q.item)}</span>
            ) : (
              <Led morse={q.morse} idx={play.on ? play.idx : -1} size="2.8cqw" hidden={hideCode && res !== 'bad'} className="justify-center" />
            )}
          </div>
          {/* escutar / ver */}
          <button type="button" onClick={() => (play.on ? stopPlay() : listen())} className="flex items-center justify-center gap-[1.2cqw] rounded-lg"
            style={{ ...at(1372, 1648, [78, 310, 1296, 422]), ...label, fontSize: '2.55cqw', padding: '0 25%', whiteSpace: 'nowrap', filter: play.on ? 'brightness(1.35) drop-shadow(0 0 8px #f5c45188)' : 'none', transition: 'filter .2s' }}>
            {q.type === 'flash' ? <Eye style={{ width: '3.4cqw', height: '3.4cqw', color: CREAM }} /> : <Volume2 style={{ width: '3.4cqw', height: '3.4cqw', color: CREAM }} />}
            {q.type === 'flash' ? t('VER TRANSMISSÃO (LUZ)') : q.type === 'translate' ? t('OUVIR O CÓDIGO CERTO') : t('ESCUTAR TRANSMISSÃO (ÁUDIO)')}
          </button>
          {/* respostas */}
          {q.opts.map((o, i) => {
            const y0 = [545, 711, 878, 1045][i]; const sel = pick === o; const right = res && o === q.item; const wrong = res === 'bad' && sel;
            return (
              <button key={o} type="button" role="radio" aria-checked={sel} disabled={!!res} onClick={() => setPick(o)} className="rounded-xl text-left" style={at(1372, 1648, [76, y0, 1297, y0 + 141])}>
                {sel && <img src={ASSET('sa-opt-on.webp')} alt="" className="absolute inset-0 w-full h-full pointer-events-none" />}
                {(right || wrong) && <span className="absolute inset-0 rounded-xl pointer-events-none" style={{ boxShadow: `0 0 0 2px ${right ? '#22c55e' : '#ef4444'}, 0 0 14px ${right ? '#22c55e88' : '#ef444488'}` }} />}
                <span className="absolute flex flex-col justify-center overflow-hidden" style={{ left: sel ? '9%' : '15.5%', right: '3%', top: 0, bottom: 0 }}>
                  {q.type === 'translate'
                    ? <span className="flex items-center gap-[1.5cqw]">{sel && <span style={{ ...label, fontSize: '3.3cqw', color: '#fff4d6' }}>{'ABCD'[i]})</span>}<Led morse={toMorse(o)} size="1.9cqw" nowrap /></span>
                    : <>
                      <span className="flex items-center gap-[2cqw] min-w-0">
                        <span className="uppercase truncate" style={{ ...label, fontSize: '3.3cqw', color: sel ? '#fff4d6' : CREAM }}>{sel ? `${'ABCD'[i]}) ` : ''}{labelOf(o)}</span>
                        {level.id === 'easy' && <Led morse={toMorse(o)} size="1.6cqw" nowrap />}
                      </span>
                    </>}
                </span>
              </button>
            );
          })}
          <button type="button" onClick={() => setHint((h) => !h)} aria-label={t('Dica Morse')} className="rounded-lg" style={{ ...at(1372, 1648, [1095, 1185, 1322, 1240]), boxShadow: hint ? '0 0 12px #f5c451' : 'none' }} />
          <button type="button" onClick={() => openPanel('practice')} aria-label={t('Praticar no manipulador')} className="rounded-lg" style={at(1372, 1648, [738, 1242, 1298, 1316])} />
          {hint && <p className="flex items-center px-[2cqw] rounded-md" style={{ ...at(1372, 1648, [80, 1205, 720, 1320]), border: '1px dashed #8a6d3a', color: CREAM, background: '#0d0a06e6', fontSize: '2.6cqw', lineHeight: 1.2 }}>💡 {hintFor(q)}</p>}
          <button type="button" onClick={res ? next : verify} disabled={!res && !answer} aria-label={res ? t('Continuar') : t('Verificar resposta')} className="rounded-xl disabled:opacity-80" style={{ ...at(1372, 1648, [78, 1395, 1296, 1505]), boxShadow: res === 'bad' ? '0 0 0 2px #ef4444, 0 0 16px #ef444488' : res === 'ok' ? '0 0 0 2px #22c55e, 0 0 16px #22c55e88' : 'none' }}>
            {res && <span className="absolute inset-0 flex items-center rounded-xl" style={{ background: `url(${ASSET('sa-verify.webp')}) center/100% 100% no-repeat` }}>
              <span className="flex-1 text-center uppercase" style={{ ...label, color: '#2a1b05', fontSize: '4.2cqw' }}>{n + 1 >= Q_PER_LESSON ? t('Ver resultado') : t('Continuar')}</span>
              <ArrowRight style={{ width: '4.5cqw', height: '4.5cqw', color: '#2a1b05', marginRight: '4cqw' }} />
            </span>}
          </button>
          <button type="button" onClick={skip} aria-label={t('Pular questão')} style={at(1372, 1648, [360, 1528, 628, 1592])} />
          <button type="button" onClick={() => openPanel('table')} aria-label={t('Ver tabela Morse')} style={at(1372, 1648, [695, 1528, 1012, 1592])} />
        </Art>
      ) : (
        <>
          <Plaque>[ {t(QTITLE[q.type]).toUpperCase()} ]</Plaque>
          <section className="rounded-xl" style={FRAME}>
            <div className="px-0.5 pt-4 pb-0.5">
              {/* visor */}
              <div className="flex items-center justify-center min-h-[64px] mb-3" style={skin('sa-visor.webp', '28', '10px')}>
                {q.type === 'flash' ? (
                  <span className="w-11 h-11 rounded-full" aria-label={t('Sinal luminoso')} style={{ background: play.lit ? '#fff3c4' : '#2a2116', boxShadow: play.lit ? '0 0 30px 10px #f5c451cc' : 'inset 0 0 8px #000', transition: 'background .03s' }} />
                ) : q.type === 'translate' || q.type === 'key' ? (
                  <span className="text-[22px] min-[400px]:text-[26px] font-bold tracking-wider text-center" style={{ ...label, color: '#ffd77a' }}>{labelOf(q.item)}</span>
                ) : (
                  <Led morse={q.morse} idx={play.on ? play.idx : -1} size="clamp(12px,4vw,20px)" hidden={hideCode && res !== 'bad'} className="justify-center" />
                )}
              </div>

              {q.type !== 'key' && (
                <button type="button" onClick={() => (play.on ? stopPlay() : listen())} className="relative w-full flex items-center justify-center gap-2 h-[52px] mb-4 rounded-lg"
                  style={{ ...bg('sa-listen.webp'), ...label, fontSize: 'clamp(10px,3vw,14px)', padding: '0 19%', filter: play.on ? 'brightness(1.3) drop-shadow(0 0 8px #f5c45188)' : 'none', transition: 'filter .2s' }}>
                  {q.type === 'flash' ? <Eye size={18} style={{ color: BRASS }} /> : <Volume2 size={18} style={{ color: BRASS }} />}
                  {q.type === 'flash' ? t('VER TRANSMISSÃO (LUZ)') : q.type === 'translate' ? t('OUVIR O CÓDIGO CERTO') : t('ESCUTAR TRANSMISSÃO (ÁUDIO)')}
                </button>
              )}

              {q.type === 'key' ? (
                <div className="mb-3">
                  <p className="text-center text-[12px] uppercase mb-2" style={label}>{t('Responde tocando no manipulador')}:</p>
                  <KeyPad compact />
                  <p className="mt-2 text-center text-[13px] font-mono" style={{ color: CREAM }}>{t('Resposta')}: <b style={{ color: '#ffd77a' }}>{keyed || '…'}</b></p>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-2 mb-3"><span className="flex-1 h-px" style={{ background: '#6b5530' }} /><span className="text-[12px] min-[400px]:text-[13px] uppercase" style={label}>{t('Selecione a resposta correta')}:</span><span className="flex-1 h-px" style={{ background: '#6b5530' }} /></div>
                  <div className="grid gap-2 mb-3" role="radiogroup">
                    {q.opts.map((o, i) => {
                      const sel = pick === o; const right = res && o === q.item; const wrong = res === 'bad' && sel;
                      return (
                        <button key={o} type="button" role="radio" aria-checked={sel} disabled={!!res} onClick={() => setPick(o)} className="relative text-left min-h-[60px] flex flex-col justify-center"
                          style={{ ...skin(sel ? 'sa-opt-on.webp' : 'sa-opt.webp', '30 30 30 80', '10px 12px 10px 46px'), }}>
                          {(right || wrong) && <span className="absolute -inset-[8px] -left-[44px] rounded-lg pointer-events-none" style={{ boxShadow: `0 0 0 2px ${right ? '#22c55e' : '#ef4444'}, 0 0 14px ${right ? '#22c55e88' : '#ef444488'}` }} />}
                          {q.type === 'translate'
                            ? <span className="flex items-center gap-2"><span className="text-[14px]" style={label}>{'ABCD'[i]})</span><Led morse={toMorse(o)} size="clamp(8px,2.6vw,11px)" /></span>
                            : <>
                              <span className="block text-[14px] min-[400px]:text-[16px] uppercase" style={{ ...label, color: sel ? '#fff4d6' : CREAM }}>{'ABCD'[i]}) {labelOf(o)}</span>
                              {level.id === 'easy' && <Led morse={toMorse(o)} size="clamp(7px,2.2vw,10px)" className="mt-1.5" />}
                            </>}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              <div className="flex flex-col items-end gap-1.5 mb-3">
                <button type="button" onClick={() => setHint((h) => !h)} className="flex items-center justify-end pr-3 h-9 rounded-lg" style={{ ...bg('sa-pill.webp'), ...label, fontSize: 12, width: 124, filter: hint ? 'brightness(1.25)' : 'none' }}>{t('DICA MORSE')}</button>
                <button type="button" onClick={() => openPanel('practice')} className="flex items-center gap-2 px-4 h-11 rounded-lg" style={{ ...bg('sa-btn.webp'), ...label, fontSize: 'clamp(11px,3.3vw,14px)' }}><Keyboard size={16} style={{ color: BRASS }} /> {t('PRATICAR NO MANIPULADOR')}</button>
              </div>
              {hint && <p className="mb-3 px-3 py-2 rounded-md text-[13px]" style={{ border: '1px dashed #8a6d3a', color: CREAM, background: '#0d0a0688' }}>💡 {hintFor(q)}</p>}

              <div className="h-px mb-3" style={{ background: '#4a3b22' }} />
              <button type="button" onClick={res ? next : verify} disabled={!res && !answer} className="w-full flex items-center h-14 disabled:opacity-60"
                style={{ ...skin('sa-verify.webp', '30 60', '10px 22px'), boxShadow: res === 'bad' ? '0 0 0 2px #ef4444, 0 0 16px #ef444488' : res === 'ok' ? '0 0 0 2px #22c55e, 0 0 16px #22c55e88' : 'none', borderRadius: 12 }}>
                <span className="flex-1 text-center uppercase" style={{ ...label, color: '#2a1b05', fontSize: 'clamp(15px,4.6vw,20px)' }}>{res ? (n + 1 >= Q_PER_LESSON ? t('Ver resultado') : t('Continuar')) : t('Verificar resposta')}</span>
                <ArrowRight size={24} style={{ color: '#2a1b05' }} />
              </button>
              <p className="mt-3 mb-1 text-center text-[13px] uppercase" style={{ ...label, color: '#cdbb92' }}>
                <button type="button" onClick={skip} className="underline underline-offset-4">{t('Pular questão')}</button>
                <span className="mx-2 normal-case font-normal">{t('ou')}</span>
                <button type="button" onClick={() => openPanel('table')} className="underline underline-offset-4">{t('Ver tabela Morse')}</button>
              </p>
            </div>
          </section>
        </>
      )}

      <MorsePanels />
      <ScreenFlash />
    </div>
  );
}
