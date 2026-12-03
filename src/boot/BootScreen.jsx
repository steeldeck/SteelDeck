// Ecrã de arranque "SteelDeck v0.12" (Vanguard Atomic Systems — nomes fictícios): terminal CRT retrofuturista.
// Linha do tempo (10,5 s, escala com `duration`):
//  0–1 s      cabeçalho e botões; modem a marcar e cliques de impressora
//  1–4,5 s    dados hexadecimais a subir por baixo; as 9 verificações escritas letra a letra, cada uma com [ OK ]; som de cassete
//  4,5 s      último [ OK ]: grave ressonante com estática; os dados enchem o ecrã
//  4,9–5,4 s  a imagem encolhe até uma linha (tubo a desligar) e fica preto; bip aos 5 s
//  5,4–10,5 s o explorador surge a piscar no preto e "respira" (luz) enquanto a barra de 20 blocos enche (6–9 s, ping por bloco);
//             SYSTEM READY aos 9 s (a respiração para)
// Opções: duration (ms), onComplete(), sound, skippable. SKIP com o botão, Enter, Espaço ou Esc.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Mascot from '../pipboy/Mascot';
import { createBootAudio } from './bootAudio';
import './bootScreen.css';

const SOUND_KEY = 'sd_boot_sound';
const BASE = 10500;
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

export default function BootScreen({ onComplete, duration, sound, skippable = true }) {
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const total = duration ?? (reduce ? 4200 : BASE);
  const S = total / BASE;
  const [soundOn, setSoundOn] = useState(() => sound ?? (localStorage.getItem(SOUND_KEY) !== '0'));
  const [phase, setPhase] = useState('logs'); // logs → flood → off → hero → ready → out
  const [dump, setDump] = useState([]);
  const [lines, setLines] = useState([]);
  const [pct, setPct] = useState(0);
  const [blocked, setBlocked] = useState(false);
  const audio = useRef(null); const finished = useRef(false); const t0 = useRef(performance.now());
  const doneCb = useRef(onComplete); doneCb.current = onComplete;

  const finish = useCallback(() => {
    if (finished.current) return; finished.current = true;
    setPhase('out');
    setTimeout(() => { audio.current?.close(); doneCb.current?.(); }, reduce ? 200 : 450);
  }, [reduce]);

  useEffect(() => {
    const a = createBootAudio({ enabled: soundOn }); audio.current = a;
    a.unlock().then((ok) => { if (ok) { a.dial(); setTimeout(() => a.tape(3.5 * S), 1000 * S); } setBlocked(a.blocked); });
    return () => { if (!finished.current) a.close(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { audio.current?.setEnabled(soundOn); try { localStorage.setItem(SOUND_KEY, soundOn ? '1' : '0'); } catch { /* sem armazenamento */ } }, [soundOn]);

  useEffect(() => {
    const timers = []; const at = (ms, fn) => timers.push(setTimeout(fn, ms * S));
    let iv = null;
    at(1000, () => { iv = setInterval(() => setDump((d) => [...d.slice(-90), hexLine(), ...(Math.random() < 0.5 ? [hexLine()] : [])]), 26); });
    const span = 3400 / CHECKS.length;
    CHECKS.forEach(([label, res], i) => {
      const start = 1100 + i * span;
      at(start, () => setLines((l) => [...l, { label, res: res(), ts: stamp(performance.now() - t0.current), shown: 0, ok: false }]));
      for (let s = 1; s <= 10; s++) at(start + (span * 0.75 * s) / 10, () => setLines((l) => l.map((x, j) => (j === i ? { ...x, shown: Math.ceil((label.length * s) / 10) } : x))));
      at(start + span * 0.85, () => { setLines((l) => l.map((x, j) => (j === i ? { ...x, ok: true } : x))); audio.current?.click(); });
    });
    at(4500, () => { setPhase('flood'); audio.current?.thud(); });
    at(4900, () => { clearInterval(iv); setPhase('off'); });
    at(5000, () => audio.current?.beep());
    at(5400, () => setPhase('hero'));
    for (let k = 1; k <= 20; k++) at(6000 + (3000 * k) / 20, () => { setPct(k * 5); audio.current?.ping(k); });
    at(9050, () => { setPhase('ready'); audio.current?.done(); });
    at(BASE, finish);
    return () => { clearInterval(iv); timers.forEach(clearTimeout); };
  }, [S, finish]);

  useEffect(() => {
    const onKey = (e) => { if (skippable && ['Enter', ' ', 'Escape'].includes(e.key)) { e.preventDefault(); audio.current?.unlock(); finish(); } };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [skippable, finish]);

  const onPointer = async () => { if (audio.current?.blocked) { const ok = await audio.current.unlock(); setBlocked(!ok && audio.current.blocked); if (ok) audio.current.click(); } };
  const hero = phase === 'hero' || phase === 'ready' || (phase === 'out' && pct > 0);
  const logs = phase === 'logs' || phase === 'flood' || phase === 'off' || (phase === 'out' && !pct);

  return (
    <div className={`boot${phase === 'out' ? ' boot-out' : ''}`} role="dialog" aria-label="SteelDeck — a arrancar" onPointerDown={onPointer}>
      {blocked && soundOn && <div className="boot-audio" aria-hidden>[ CLICK ANYWHERE FOR AUDIO ]</div>}
      <div className="boot-tube">
        {logs && (
          <div className={`boot-main${phase === 'off' ? ' boot-collapse' : ''}`}>
            <div className="boot-head">
              <b>SteelDeck v0.12</b>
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
          <button type="button" onClick={() => { const v = !soundOn; setSoundOn(v); if (v) audio.current?.unlock().then(() => setBlocked(audio.current?.blocked)); }} aria-pressed={soundOn}>
            {soundOn ? '[ SOUND: ON ]' : '[ SOUND: OFF ]'}
          </button>
          {skippable && <button type="button" onClick={(e) => { e.stopPropagation(); audio.current?.unlock(); finish(); }}>[ SKIP / ENTER SYSTEM ]</button>}
        </div>
      </div>
    </div>
  );
}
