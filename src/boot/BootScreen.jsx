// Ecrã de arranque "CHRONO-WRIST OS v3.4" (Vanguard Atomic Systems — nomes fictícios): terminal CRT retrofuturista.
// Fases: o tubo liga (linha que se abre) → despejo rápido de memória → diagnóstico dos módulos da app com [ OK ] →
// mascote com barra de progresso em blocos → "SYSTEM READY" e passagem suave para a app.
// Opções: duration (ms), onComplete(), sound (true/false; por omissão a última escolha), skippable.
// SKIP com o botão, Enter, Espaço ou Esc. Som feito com Web Audio; se o browser o bloquear, um toque liga-o.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Mascot from '../pipboy/Mascot';
import { createBootAudio } from './bootAudio';
import './bootScreen.css';

const SOUND_KEY = 'sd_boot_sound';
// módulos verificados (os da própria app)
const CHECKS = [
  ['MEMORY / RAM CHECK', () => `${(navigator.deviceMemory || 4) * 1024}K OK`],
  ['BIOMETRIC & MOTION SENSORS', () => 'OK'],
  ['LOCAL NAV / OFFLINE MAP MODULE', () => 'OK'],
  ['AUDIO TRANSCEIVER · FM BAND', () => 'OK'],
  ['THREAT INDEX · NEWS UPLINK', () => (navigator.onLine ? 'OK' : 'OFFLINE CACHE')],
  ['WEATHER & ALERT RECEIVER', () => 'OK'],
  ['FIELD MANUAL · ARCHIVE INDEX', () => 'OK'],
  ['ASSISTANT CORE · LOCAL ENGINE', () => 'OK'],
  ['RECREATION MODULE · CARTRIDGES', () => 'OK'],
];
const HEX = '0123456789ABCDEF';
const hexLine = () => {
  const a = (Math.random() * 0xffffff) | 0;
  let s = `0x${a.toString(16).toUpperCase().padStart(6, '0')}  `;
  for (let i = 0; i < 8; i++) s += `${HEX[(Math.random() * 16) | 0]}${HEX[(Math.random() * 16) | 0]} `;
  return `${s} ${Math.random() < 0.15 ? 'ALLOC' : Math.random() < 0.5 ? 'LOAD' : 'MAP '} ${(Math.random() * 999) | 0}`;
};
const pad2 = (n) => String(n).padStart(2, '0');
const stamp = (ms) => `${pad2(Math.floor(ms / 60000))}:${pad2(Math.floor(ms / 1000) % 60)}.${pad2(Math.floor(ms / 10) % 100)}`;
const bar = (pct, n = 20) => { const k = Math.round((pct / 100) * n); return `[${'█'.repeat(k)}${'░'.repeat(n - k)}] ${String(Math.round(pct)).padStart(3, ' ')}%`; };

export default function BootScreen({ onComplete, duration, sound, skippable = true }) {
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const total = duration ?? (reduce ? 2600 : 6500);
  const [soundOn, setSoundOn] = useState(() => sound ?? (localStorage.getItem(SOUND_KEY) !== '0'));
  const [phase, setPhase] = useState(reduce ? 'main' : 'dump'); // dump → main → ready → out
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

  // som: cria o contexto e tenta tocar o "ligar"; se o browser bloquear, mostra o aviso
  useEffect(() => {
    const a = createBootAudio({ enabled: soundOn }); audio.current = a;
    a.unlock().then((ok) => { if (ok) a.powerOn(); setBlocked(a.blocked); });
    return () => { if (!finished.current) a.close(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { audio.current?.setEnabled(soundOn); try { localStorage.setItem(SOUND_KEY, soundOn ? '1' : '0'); } catch { /* sem armazenamento */ } }, [soundOn]);

  // linha do tempo
  useEffect(() => {
    const timers = []; const at = (ms, fn) => timers.push(setTimeout(fn, ms));
    const dumpEnd = reduce ? 0 : Math.round(total * 0.24);
    const mainEnd = total - (reduce ? 300 : 700);
    if (!reduce) { // despejo de memória a correr depressa
      const iv = setInterval(() => setDump((d) => [...d.slice(-60), hexLine()]), 28); timers.push({ iv });
      at(dumpEnd, () => { clearInterval(iv); setPhase('main'); });
    }
    const step = (mainEnd - dumpEnd - 400) / CHECKS.length;
    CHECKS.forEach(([label, res], i) => at(dumpEnd + 250 + i * step, () => {
      setLines((l) => [...l, { label, res: res(), ts: stamp(performance.now() - t0.current) }]); audio.current?.click();
    }));
    // barra: 20 blocos ao longo do diagnóstico
    for (let k = 1; k <= 20; k++) at(dumpEnd + ((mainEnd - dumpEnd) * k) / 20, () => { setPct(k * 5); if (k % 2 === 0) audio.current?.tick(k); });
    at(mainEnd, () => { setPhase('ready'); audio.current?.done(); });
    at(total, finish);
    return () => timers.forEach((x) => (x.iv ? clearInterval(x.iv) : clearTimeout(x)));
  }, [total, reduce, finish]);

  // teclas: Enter / Espaço / Esc saltam o arranque
  useEffect(() => {
    const onKey = (e) => { if (skippable && ['Enter', ' ', 'Escape'].includes(e.key)) { e.preventDefault(); audio.current?.unlock(); finish(); } };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [skippable, finish]);

  // o primeiro toque liga o som (se estava bloqueado)
  const onPointer = async () => { if (audio.current?.blocked) { const ok = await audio.current.unlock(); setBlocked(!ok && audio.current.blocked); if (ok) audio.current.click(); } };

  return (
    <div className={`boot${phase === 'out' ? ' boot-out' : ''}`} role="dialog" aria-label="CHRONO-WRIST OS — a arrancar" onPointerDown={onPointer}>
      {blocked && soundOn && <div className="boot-audio" aria-hidden>[ CLICK ANYWHERE FOR AUDIO ]</div>}
      <div className="boot-tube">
        {phase === 'dump' ? (
          <div className="boot-dump" aria-hidden>{dump.join('\n')}</div>
        ) : (
          <div className="boot-main">
            <div className="boot-head">
              <b>CHRONO-WRIST OS v3.4</b>
              <span>(C) VANGUARD ATOMIC SYSTEMS · PERSONAL FIELD TERMINAL · STEELDECK</span>
            </div>
            <div aria-live="polite">
              {lines.map((l) => (
                <div key={l.label} className="boot-line"><i>{l.ts}</i><span>{l.label}</span><em>[ {l.res} ]</em></div>
              ))}
              {phase === 'main' && <div className="boot-line boot-cursor"><i>{stamp(performance.now() - t0.current)}</i><span>…</span></div>}
            </div>
            <div className="boot-hero">
              {/* a mascote da app, desenhada em fósforo verde */}
              <div className="boot-mascot" style={{ '--c': '20 254 23', '--cb': '5 8 5' }}><Mascot mode="base" mono style={{ width: '100%', height: 'auto' }} /></div>
              <div className="boot-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>{bar(pct)}</div>
              {phase !== 'main' && <div className="boot-ready">SYSTEM READY</div>}
            </div>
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
