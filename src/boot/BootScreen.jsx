// Ecrã de arranque "SteelDeck v0.xx" (versão em src/version.js) (Vanguard Atomic Systems — nomes fictícios): terminal CRT retrofuturista.
// Linha do tempo de origem (10,5 s; na app fica com 9 s + 4 s, ver part1/part2 mais abaixo):
//  0–1 s      cabeçalho e botões; som 1: modem a marcar e impressora matricial
//  1–4,5 s    dados hexadecimais a subir por baixo; as 9 verificações escritas letra a letra, cada uma com [ OK ]; som 2: fita de dados contínua
//  4,5 s      último [ OK ]: som 3 (grave ressonante com estática e bip final)
//  4,95–5,2 s os dados sobem depressa e cobrem a lista
//  5,2–5,42 s o ecrã inteiro (com os botões) desbota para cinzento, encolhe para um retângulo, uma faixa, uma linha e apaga
//  5,4–10,5 s o explorador surge a piscar no preto e "respira" (luz) enquanto a barra de 20 blocos enche (6–9 s, som 4: ping grave a subir de tom por bloco);
//             SYSTEM READY aos 9 s (a respiração para)
// Som: faixa original sintetizada (public/boot/boot.mp3: computador antigo a ligar, tubo CRT, relés, dados, apagão, cliques
// de carregamento e acorde de pronto), mais teclas de terminal e bip de [ OK ] gerados ao vivo; sempre ligada e a tocar logo no arranque; sem ela, sons sintetizados na mesma ordem.
// Se o browser só deixar tocar som depois de um toque (fora da app instalada), a faixa entra no primeiro toque/tecla, já no ponto certo.
// O início (cabeçalho e SKIP) já vem no index.html (#preboot), para aparecer logo ao abrir a app; este componente continua daí,
// com a linha do tempo contada desde que esse início apareceu (window.__bootT0) e sem voltar a "ligar" o tubo.
// Duração em duas partes (os tempos acima são os de origem, esticados): part1 = terminal até o ecrã apagar (origem 5,42 s, na app 9 s;
// a passagem final de 0,47 s, dados a cobrir + apagão, não estica), part2 = explorador e barra até entrar na app (origem 5,08 s, na app 4 s). A faixa acompanha (mais rápida ou
// mais lenta, sem mudar o tom).
// Opções: part1, part2 (ms), onComplete(), sound (false = sem som), skippable. SKIP com o botão (canto inferior direito), Enter, Espaço ou Esc.
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Mascot from '../pipboy/Mascot';
import { createBootAudio } from './bootAudio';
import { APP_VERSION } from '../version';
import './bootScreen.css';

const BASE = 10500;
export const PART1 = 5420; export const PART2 = 5080; // durações de origem (ms) das duas partes
const APP1 = 9000; const APP2 = 4000; // durações na app (escolhidas no teste): 9 s de terminal + 4 s de explorador e barra
const TRANS = 470; const BASE_A = PART1 - TRANS; // passagem final da parte 1 (fixa) e o que estica antes dela
/** instante real (ms desde o início) de um instante `ms` da sequência de origem, com as partes 1 e 2 a durar p1 e p2 */
const mapT = (ms, p1, p2) => (ms <= BASE_A ? (ms * (p1 - TRANS)) / BASE_A : ms <= PART1 ? p1 - TRANS + (ms - BASE_A) : p1 + ((ms - PART1) * p2) / PART2);
/** ponto da faixa (s) e velocidade para o instante real `e` (ms) */
const trackAt = (e, p1, p2) => {
  const r1 = BASE_A / (p1 - TRANS); const r2 = PART2 / p2;
  if (e < p1 - TRANS) return [(e * r1) / 1000, r1];
  if (e < p1) return [(BASE_A + (e - (p1 - TRANS))) / 1000, 1];
  return [(PART1 + (e - p1) * r2) / 1000, r2];
};
const TRACK_URL = './boot/boot.mp3'; // som de arranque original (sintetizado), em sincronia com esta linha do tempo
const CHECKS = [
  ['MEMORY / RAM CHECK', () => `${(navigator.deviceMemory || 4) * 1024}K OK`],
  ['BIOMETRIC & MOTION SENSORS', () => 'OK'],
  ['LOCAL NAV / OFFLINE MAP MODULE', () => 'OK'],
  ['AUDIO TRANSCEIVER · FM BAND', () => 'OK'],
  ['THREAT INDEX · NEWS UPLINK', () => (navigator.onLine ? 'OK' : 'OFFLINE')],
  ['WEATHER & ALERT RECEIVER', () => 'OK'],
  ['FIELD MANUAL · ARCHIVE INDEX', () => 'OK'],
  ['ASSISTANT CORE · LOCAL ENGINE', () => 'OK'],
  ['RECREATION MODULE · CARTRIDGES', () => 'OK'],
];
const HEX = '0123456789ABCDEF';
const hx = () => `${HEX[(Math.random() * 16) | 0]}${HEX[(Math.random() * 16) | 0]}`;
const hexLine = () => `0x${((Math.random() * 0xffffff) | 0).toString(16).toUpperCase().padStart(6, '0')}  ${Array.from({ length: 8 }, hx).join(' ')}  ${['MAP ', 'LOAD', 'LOAD', 'ALLOC'][(Math.random() * 4) | 0]} ${(Math.random() * 999) | 0}`;
const pad2 = (n) => String(n).padStart(2, '0');
const stamp = (ms) => `${pad2(Math.floor(ms / 60000))}:${pad2(Math.floor(ms / 1000) % 60)}.${pad2(Math.floor(ms / 10) % 100)}`;
const bar = (pct, n = 20) => { const k = Math.round((pct / 100) * n); return `[${'█'.repeat(k)}${'░'.repeat(n - k)}] ${String(Math.round(pct)).padStart(3, ' ')}%`; };

const preboot = () => (typeof document !== 'undefined' ? document.getElementById('preboot') : null);

export default function BootScreen({ onComplete, part1, part2, sound, skippable = true }) {
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const P1 = Math.max(1500, part1 ?? (reduce ? 2170 : APP1)); const P2 = Math.max(1000, part2 ?? (reduce ? 2030 : APP2));
  const T = (ms) => mapT(ms, P1, P2);
  const [phase, setPhase] = useState('logs'); // logs → flood → off → hero → ready → out
  const [dump, setDump] = useState([]);
  const [lines, setLines] = useState([]);
  const [pct, setPct] = useState(0);
  const audio = useRef(null); const typeReady = useRef(false); const trackMode = useRef('synth'); const finished = useRef(false); const cont = useRef(!!preboot() && typeof window.__bootT0 === 'number'); const t0 = useRef(cont.current ? window.__bootT0 : performance.now());
  const doneCb = useRef(onComplete); doneCb.current = onComplete;

  const finish = useCallback(() => {
    if (finished.current) return; finished.current = true;
    setPhase('out');
    setTimeout(() => { audio.current?.close(); doneCb.current?.(); }, reduce ? 200 : 450);
  }, [reduce]);

  useLayoutEffect(() => { preboot()?.remove(); }, []); // o início do HTML dá lugar a este (já desenhado por cima, igual)

  useEffect(() => {
    const a = createBootAudio({ enabled: sound !== false }); audio.current = a;
    // toca a faixa do vídeo, a acompanhar as duas partes; se não carregar, usa os sons sintetizados
    const elapsedMs = () => performance.now() - t0.current;
    const syncTrack = () => { if (trackMode.current === 'track' && !finished.current) a.playTrack(...trackAt(elapsedMs(), P1, P2)); }; // entra no ponto atual
    typeReady.current = true; // teclas e bip sintetizados: estão sempre prontos
    trackMode.current = 'loading';
    a.loadTrack(TRACK_URL).then((ok) => { trackMode.current = ok ? 'track' : 'synth'; syncTrack(); });
    const sv = setInterval(syncTrack, 400); // mantém a faixa acertada com a imagem (só salta se fugir mais de 0,12 s)
    a.unlock().then((ok) => { if (ok && trackMode.current === 'synth') a.dial(); });
    // se o browser exigir um gesto, qualquer toque ou tecla liga o som (pointerup/touchend contam como gesto no telemóvel; pointerdown não)
    const kick = () => { if (a.blocked) a.unlock(); if (a.trackBlocked) syncTrack(); };
    const evs = ['pointerup', 'touchend', 'mousedown', 'keydown', 'click'];
    evs.forEach((e) => window.addEventListener(e, kick, true));
    return () => { clearInterval(sv); evs.forEach((e) => window.removeEventListener(e, kick, true)); if (!finished.current) a.close(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const timers = []; const at = (ms, fn) => timers.push(setTimeout(fn, Math.max(0, T(ms) - (performance.now() - t0.current)))); // relativo ao início
    let iv = null; let stopTape = () => {};
    const synth = () => trackMode.current !== 'track' && trackMode.current !== 'loading';
    // texto das linhas: teclado de terminal antigo sintetizado e bip de confirmação no [ OK ], por cima da faixa (dados a passar)
    const typing = () => typeReady.current;
    at(1000, () => { if (synth() && !typing()) stopTape = audio.current?.tape((T(4500) - T(1000)) / 1000) || (() => {}); }); // 2) fita de dados até ao último [ OK ]
    at(1000, () => { iv = setInterval(() => setDump((d) => [...d.slice(-90), hexLine(), ...(Math.random() < 0.5 ? [hexLine()] : [])]), 26); });
    const span = 3400 / CHECKS.length;
    CHECKS.forEach(([label, res], i) => {
      const start = 1100 + i * span;
      at(start, () => setLines((l) => [...l, { label, res: res(), ts: stamp(T(start) + Math.random() * 12), shown: 0, ok: false }]));
      for (let s = 1; s <= 10; s++) at(start + (span * 0.75 * s) / 10, () => { setLines((l) => l.map((x, j) => (j === i ? { ...x, shown: Math.ceil((label.length * s) / 10) } : x))); if (typing() && s % 2) audio.current?.key(); });
      at(start + span * 0.85, () => { setLines((l) => l.map((x, j) => (j === i ? { ...x, ok: true } : x))); if (typing()) audio.current?.ok(); else if (synth()) audio.current?.tick(); });
    });
    at(4500, () => { stopTape(); if (synth()) audio.current?.conclude(); }); // 3) último [ OK ]: conclusão + bip
    // na passagem de uma parte para a outra, a faixa muda logo de velocidade (from = início da parte nova)
    const sync = (from) => { const a = audio.current; if (a && trackMode.current === 'track') a.playTrack(...trackAt(Math.max(performance.now() - t0.current, from + 1), P1, P2)); };
    at(BASE_A, () => { setPhase('flood'); audio.current?.setTrackVolume(1); sync(T(BASE_A)); }); // (a faixa passa à velocidade da parte seguinte) // os dados sobem depressa e cobrem a lista
    at(5200, () => { clearInterval(iv); setPhase('off'); }); // ecrã inteiro desbota, encolhe, vira linha e apaga (5,2–5,42 s)
    at(PART1, () => { setPhase('hero'); sync(T(PART1)); });
    for (let k = 1; k <= 20; k++) at(6000 + (3000 * k) / 20, () => { setPct(k * 5); if (synth()) audio.current?.ping(k); });
    at(9050, () => setPhase('ready'));
    at(BASE, finish);
    return () => { clearInterval(iv); stopTape(); timers.forEach(clearTimeout); };
  }, [P1, P2, finish]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e) => { if (skippable && ['Enter', ' ', 'Escape'].includes(e.key)) { e.preventDefault(); audio.current?.unlock(); finish(); } };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [skippable, finish]);

  const hero = phase === 'hero' || phase === 'ready' || (phase === 'out' && pct > 0);
  const logs = phase === 'logs' || phase === 'flood' || phase === 'off' || (phase === 'out' && !pct);

  return (
    <div className={`boot${phase === 'out' ? ' boot-out' : ''}`} role="dialog" aria-label="SteelDeck — a arrancar">
      <div className={`boot-tube${phase === 'off' ? ' boot-collapse' : ''}${hero ? ' boot-after' : ''}${cont.current ? ' boot-cont' : ''}`}>
        {logs && (
          <div className={`boot-main${phase === 'flood' ? ' boot-flooding' : ''}`}>
            <div className="boot-head">
              <b>SteelDeck {APP_VERSION}</b>
              <span>(C) VANGUARD ATOMIC SYSTEMS · PERSONAL FIELD TERMINAL</span>
            </div>
            <div className="boot-stack">
              <div className="boot-list" aria-live="polite">
                {lines.map((l) => (
                  <div key={l.label} className="boot-line"><i>{l.ts}</i><span>{l.label.slice(0, l.shown)}{l.ok ? '' : <b className="boot-caret">█</b>}</span><em>{l.ok ? `[ ${l.res} ]` : ''}</em></div>
                ))}
              </div>
              <div className={`boot-dump${phase !== 'logs' ? ' boot-dump-full' : ''}`} aria-hidden>{dump.join('\n')}</div>
            </div>
          </div>
        )}
        {hero && (
          <div className="boot-hero boot-hero-solo">
            {/* explorador: pisca ao entrar e "respira" (luz) enquanto a barra carrega */}
            <div className="boot-mascot boot-flick" style={{ '--c': '20 254 23', '--cb': '5 8 5' }}>
              <div className={phase === 'hero' ? 'boot-breathe' : undefined}><Mascot mode="base" mono style={{ width: '100%', height: 'auto' }} /></div>
            </div>
            <div className="boot-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} style={{ visibility: pct ? 'visible' : 'hidden' }}>{bar(pct)}</div>
            <div className="boot-ready" style={{ visibility: phase === 'ready' || (phase === 'out' && pct === 100) ? 'visible' : 'hidden' }}>SYSTEM READY</div>
          </div>
        )}
        <div className="boot-foot">
          {skippable && <button type="button" className="boot-skip" onClick={finish} aria-label="Saltar o arranque">[ SKIP ]</button>}
        </div>
      </div>
    </div>
  );
}
