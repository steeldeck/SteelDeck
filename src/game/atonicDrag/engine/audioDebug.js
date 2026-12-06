// AtomicDrag — painel de afinação do som do motor (só com devTune, no artefacto de testes). Um motor à parte, comandado à
// mão: carro, rotação, acelerador, MUDANÇA, BURNOUT e peça TURBO. Também na consola: window.adAudio
//   adAudio.car('blower') · adAudio.rpm(6000) · adAudio.throttle(1) · adAudio.shift() · adAudio.burnout(true) · adAudio.stop()
import { carsBus, unlockAudio } from './audio';
import { createCarAudioEngine } from './carAudioEngine';
import { CAR_AUDIO_PROFILES } from './carAudioProfiles';
import { stopCarSound } from './carSound';
import { IDLE, REDLINE } from '../state/race';

const NAMES = { z: 'STREET Z', rosso: 'ROSSO 8', verde: 'VERDE V10', stallion: 'STALLION GT', volt: 'VOLT S', storm: 'STORM R', rotor: 'ROTOR 7', blower: 'NIGHT BLOWER' };

export function createAudioDebug(root) {
  const S = { car: 'z', rpm: IDLE, thr: 0, burn: false, turbo: false, shiftUntil: 0 };
  let eng = null; let raf = 0; let last = 0;
  const btn = document.createElement('button');
  btn.type = 'button'; btn.textContent = 'AUDIO'; btn.className = 'ad-audiodbg-btn';
  btn.style.cssText = 'position:absolute;top:6px;left:6px;z-index:30;font:700 11px monospace;padding:4px 8px;border-radius:6px;border:1px solid #ff5a16;background:#16171c;color:#ff5a16';
  const panel = document.createElement('div');
  panel.style.cssText = 'position:absolute;top:34px;left:6px;z-index:30;display:none;width:min(300px,calc(100% - 12px));padding:10px;border-radius:10px;background:rgba(14,15,19,.95);border:1px solid #333;color:#eee;font:12px monospace;line-height:1.5';
  panel.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b>MOTOR · AFINAÇÃO</b><span data-k="kind" style="color:#888"></span></div>
    <select data-k="car" style="width:100%;margin-bottom:8px;background:#222;color:#eee;border:1px solid #444;padding:4px">
      ${Object.keys(CAR_AUDIO_PROFILES).map((id) => `<option value="${id}">${NAMES[id] || id} — ${CAR_AUDIO_PROFILES[id].ref}</option>`).join('')}
    </select>
    <label>RPM <span data-k="rpmv"></span><input data-k="rpm" type="range" min="${IDLE}" max="${REDLINE}" step="10" value="${IDLE}" style="width:100%"></label>
    <label>ACELERADOR <span data-k="thrv"></span><input data-k="thr" type="range" min="0" max="1" step="0.01" value="0" style="width:100%"></label>
    <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap">
      <button type="button" data-k="shift">MUDANÇA</button>
      <button type="button" data-k="burn">BURNOUT: OFF</button>
      <button type="button" data-k="turbo">TURBO: OFF</button>
      <button type="button" data-k="stop">PARAR</button>
    </div>`;
  panel.querySelectorAll('button').forEach((b) => { b.style.cssText = 'flex:1;padding:6px 4px;font:700 11px monospace;border-radius:6px;border:1px solid #555;background:#2a2e3a;color:#fff'; });
  const q = (k) => panel.querySelector(`[data-k="${k}"]`);
  if (getComputedStyle(root).position === 'static') root.style.position = 'relative';
  root.appendChild(btn); root.appendChild(panel);
  // os toques no painel não chegam ao jogo
  ['pointerdown', 'click', 'keydown'].forEach((ev) => panel.addEventListener(ev, (e) => e.stopPropagation()));

  function ensure() {
    unlockAudio();
    if (eng) return;
    const bus = carsBus(); if (!bus) return;
    stopCarSound(); // o som do carro do jogo cala-se enquanto se afina
    eng = createCarAudioEngine({ ctx: bus.ctx, out: bus.out }, S.car, { turbo: S.turbo });
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
  }
  function restart() { if (eng) { eng.stop(); eng = null; } ensure(); }
  function tick(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (eng) {
      const shifting = now < S.shiftUntil;
      eng.update({ rpm: S.rpm, idle: IDLE, redline: REDLINE, throttle: S.thr, isShifting: shifting, isBurnout: S.burn, limiter: S.rpm >= REDLINE * 0.99 && S.thr > 0.9, boost: S.turbo ? -30 + 60 * S.thr * (S.rpm / REDLINE) : undefined }, dt);
      q('kind').textContent = eng.kind;
    }
    q('rpmv').textContent = `${Math.round(S.rpm)} (jogo)`; q('thrv').textContent = S.thr.toFixed(2);
    raf = requestAnimationFrame(tick);
  }
  function stop() { if (eng) { eng.stop(); eng = null; } cancelAnimationFrame(raf); raf = 0; }

  btn.addEventListener('pointerdown', (e) => e.stopPropagation());
  btn.addEventListener('click', (e) => { e.stopPropagation(); const open = panel.style.display === 'none'; panel.style.display = open ? 'block' : 'none'; if (!open) stop(); });
  q('car').addEventListener('change', (e) => { S.car = e.target.value; restart(); });
  q('rpm').addEventListener('input', (e) => { S.rpm = +e.target.value; ensure(); });
  q('thr').addEventListener('input', (e) => { S.thr = +e.target.value; ensure(); });
  q('shift').addEventListener('click', () => { ensure(); S.shiftUntil = performance.now() + 250; });
  q('burn').addEventListener('click', () => { ensure(); S.burn = !S.burn; q('burn').textContent = `BURNOUT: ${S.burn ? 'ON' : 'OFF'}`; });
  q('turbo').addEventListener('click', () => { S.turbo = !S.turbo; q('turbo').textContent = `TURBO: ${S.turbo ? 'ON' : 'OFF'}`; restart(); });
  q('stop').addEventListener('click', stop);

  const api = {
    car(id) { S.car = id; q('car').value = id; restart(); },
    rpm(v) { S.rpm = v; q('rpm').value = v; ensure(); },
    throttle(v) { S.thr = v; q('thr').value = v; ensure(); },
    shift() { ensure(); S.shiftUntil = performance.now() + 250; },
    burnout(on = true) { ensure(); S.burn = !!on; q('burn').textContent = `BURNOUT: ${S.burn ? 'ON' : 'OFF'}`; },
    stop,
    get kind() { return eng ? eng.kind : 'off'; },
  };
  window.adAudio = api;
  return { destroy() { stop(); btn.remove(); panel.remove(); if (window.adAudio === api) delete window.adAudio; } };
}
