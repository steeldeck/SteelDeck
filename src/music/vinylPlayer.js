import { locale, t as tr } from '../i18n';
import { attachPlayer, reportMusic, getMusic, EQ_GAINS } from './musicRemote';
// Leitor de músicas do dispositivo (offline). JavaScript puro: os ficheiros são lidos
// localmente pelo elemento <audio> e guardados no próprio browser (IndexedDB). Nada é enviado para fora.

const BLOCKS = 28;
const ARM_REST = 0; // graus: braço no descanso, fora do disco (como na imagem)
const ARM_START = 15; // agulha no sulco exterior
const ARM_END = 35; // perto da etiqueta, no fim da faixa

function grooves() {
  let s = '';
  for (let r = 92; r >= 44; r -= 6) s += `<circle class="st thin" cx="130" cy="135" r="${r}"/>`;
  return s;
}

// ícones simples (traço na cor do tema)
const ico = (d, extra = '') => `<svg class="vp-ico" viewBox="0 0 24 24" aria-hidden="true" ${extra}>${d}</svg>`;
const ICON_DISC = ico('<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/><path d="M12 5a7 7 0 0 1 7 7M5 12a7 7 0 0 0 7 7" opacity=".6"/>');
const ICON_NOTE = ico('<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>');
const ICON_WIFI_OFF = ico('<path d="M2 2l20 20M8.5 16.4a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 5.2-2.7M19 12.9a10 10 0 0 0-2.3-1.6M2 8.8a15 15 0 0 1 4.2-2.7M22 8.8A15 15 0 0 0 10.7 5"/><circle cx="12" cy="20" r="1"/>', 'data-off');
const BTN = { play: '<path d="M7 4l13 8-13 8z" fill="currentColor"/>', pause: '<path d="M7 4h4v16H7zM13 4h4v16h-4z" fill="currentColor"/>', prev: '<rect x="4" y="4" width="3" height="16" fill="currentColor"/><path d="M20 4L8 12l12 8z" fill="currentColor"/>', next: '<rect x="17" y="4" width="3" height="16" fill="currentColor"/><path d="M4 4l12 8-12 8z" fill="currentColor"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor"/>' };
// rótulo com ícone no lugar do "[" (ex.: "▶ PLAY ]")
const btn = (k, label) => `${ico(BTN[k])}<span>${label.replace(/^\[\s*/, '')}</span>`;

const TEMPLATE = `
<div class="vp-banner">
  <span class="vp-count" data-vp="count">${tr('0 faixas')}</span>
  <img class="vp-mascot l" src="./mascot/music-mr.webp?v=2" alt="" draggable="false" />
  <img class="vp-mascot r" src="./mascot/music-mrs.webp?v=2" alt="" draggable="false" />
  <span class="vp-fnotes l" aria-hidden="true"><i>♪</i><i>♫</i><i>♪</i><i>♬</i></span>
  <span class="vp-fnotes r" aria-hidden="true"><i>♫</i><i>♪</i><i>♬</i><i>♪</i></span>
  <p class="vp-kicker">★ ${tr('Música local')} ★</p>
  <h2 class="vp-title" style="color: rgb(255 244 216)">${ICON_DISC}<span>Bunker Beats</span>${ICON_NOTE}</h2>
  <p class="vp-sub">${tr('Reprodutor offline')} · MP3 · WAV · OGG · M4A</p>
  <div class="vp-clock">${tr('HORA ATUAL: ')}<b data-vp="clock">--:--:--</b></div>
</div>
<div class="vp-grid">
  <div class="vp-box vp-deck">
    <div class="vp-tt" role="img" aria-label="${tr('Gira-discos')}">
      <img src="./music/tt-base.webp" alt="" draggable="false" />
      <img class="vp-tt-disc" src="./music/tt-disc.webp" alt="" draggable="false" />
      <img class="vp-tt-arm" data-vp="arm" src="./music/tt-arm.webp" alt="" draggable="false" />
    </div>
    <div class="vp-now" data-vp="now">${tr('Modo offline')}${ICON_WIFI_OFF}<b data-vp="nowname">${tr('Adiciona músicas para começar')}</b>
      <div class="vp-levels" aria-hidden="true">${'<i></i>'.repeat(24)}</div>
    </div>
  </div>
  <div class="vp-box">
    <label class="vp-addbtn">${tr('[ + Adicionar músicas do dispositivo ]')}
      <input id="vp-files" data-vp="files" type="file" multiple accept="audio/*,.mp3,.wav,.ogg,.m4a" />
    </label>
    <p class="vp-note-txt">${tr('MP3, WAV, OGG ou M4A. As músicas ficam só neste dispositivo e tocam sem internet.')}</p>
    <ul class="vp-list" data-vp="list" hidden></ul>
    <div class="vp-empty" data-vp="empty">${tr('&gt; Lista vazia_')}</div>
    <div class="vp-prog" data-vp="prog" role="slider" tabindex="0" aria-label="${tr('Progresso da faixa')}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">${'<i></i>'.repeat(BLOCKS)}</div>
    <div class="vp-time"><span data-vp="cur">0:00</span><span data-vp="dur">0:00</span></div>
    <div class="vp-ctrl">
      <button type="button" data-vp="play">${btn('play', tr('[ PLAY ]'))}</button>
      <button type="button" data-vp="pause">${btn('pause', tr('[ PAUSE ]'))}</button>
      <button type="button" data-vp="prev">${btn('prev', tr('[ ANTERIOR ]'))}</button>
      <button type="button" data-vp="next">${btn('next', tr('[ PRÓXIMA ]'))}</button>
      <button type="button" class="wide" data-vp="stop">${btn('stop', tr('[ STOP ]'))}</button>
    </div>
    <div class="vp-msg" data-vp="msg" role="status"></div>
  </div>
</div>`;

// ---- armazenamento local (IndexedDB), para a lista sobreviver a recarregar a página ----
function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('pipboy_music', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('tracks', { keyPath: 'id', autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function tx(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction('tracks', mode);
    const req = fn(t.objectStore('tracks'));
    t.oncomplete = () => resolve(req && req.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

const fmt = (s) => { if (!Number.isFinite(s)) return '0:00'; const m = Math.floor(s / 60); return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`; };
const isAudio = (f) => /^audio\//.test(f.type) || /\.(mp3|wav|ogg|oga|m4a|aac|flac)$/i.test(f.name);

export function mountVinylPlayer(root) {
  root.classList.add('vp-root');
  root.innerHTML = TEMPLATE;
  const el = {};
  root.querySelectorAll('[data-vp]').forEach((n) => { el[n.dataset.vp] = n; });
  const blocks = [...el.prog.children];

  const audio = new Audio();
  audio.preload = 'metadata';
  let tracks = []; // { id, name, url }
  let current = -1;
  let db = null;
  let destroyed = false;
  let report = () => {}; // envia o estado ao menu ≡ (definido mais abaixo)

  const say = (t) => { el.msg.textContent = t || ''; };
  const playing = () => !audio.paused && !audio.ended && current >= 0;

  function renderList() {
    el.count.textContent = `${tracks.length} ${tracks.length === 1 ? tr('faixa') : tr('faixas')}`;
    el.list.hidden = !tracks.length; el.empty.hidden = !!tracks.length;
    el.list.innerHTML = '';
    tracks.forEach((t, i) => {
      const li = document.createElement('li');
      if (i === current) li.className = 'sel';
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'vp-track';
      b.textContent = `${i === current && playing() ? '▶ ' : ''}${t.name}`;
      b.addEventListener('click', () => select(i, true));
      const d = document.createElement('button');
      d.type = 'button'; d.className = 'vp-del'; d.textContent = '✕'; d.setAttribute('aria-label', `Remover ${t.name}`);
      d.addEventListener('click', () => removeTrack(i));
      li.append(b, d); el.list.appendChild(li);
    });
    const none = !tracks.length;
    for (const k of ['play', 'pause', 'prev', 'next', 'stop']) el[k].disabled = none;
  }

  function renderState() {
    const on = playing();
    report(); msUpdate();
    root.classList.toggle('vp-playing', on);
    el.play.classList.toggle('act', on);
    el.pause.classList.toggle('act', !on && current >= 0 && audio.currentTime > 0);
    const t = tracks[current];
    el.now.firstChild.textContent = on ? tr('A tocar:') : (t ? tr('Em pausa — prime PLAY') : tr('Modo offline'));
    el.nowname.textContent = t ? t.name : tr('Adiciona músicas para começar');
    renderProgress();
    // marca ▶ na faixa a tocar sem redesenhar a lista toda
    [...el.list.children].forEach((li, i) => {
      li.classList.toggle('sel', i === current);
      const b = li.firstChild; const name = tracks[i]?.name || '';
      const txt = `${i === current && on ? '▶ ' : ''}${name}`;
      if (b.textContent !== txt) b.textContent = txt;
    });
  }

  function renderProgress() {
    const d = audio.duration; const c = audio.currentTime || 0;
    const p = Number.isFinite(d) && d > 0 ? c / d : 0;
    const n = Math.round(p * BLOCKS);
    blocks.forEach((b, i) => b.classList.toggle('on', i < n));
    el.cur.textContent = fmt(c); el.dur.textContent = fmt(d);
    el.prog.setAttribute('aria-valuenow', Math.round(p * 100));
    // braço: no descanso quando parado; no sulco exterior ao tocar, avançando para o centro com a faixa
    const angle = playing() ? ARM_START + (ARM_END - ARM_START) * p : ARM_REST;
    el.arm.style.transform = `rotate(${angle.toFixed(2)}deg)`;
  }

  function select(i, autoplay) {
    if (i < 0 || i >= tracks.length) return;
    current = i;
    audio.src = tracks[i].url;
    say('');
    if (autoplay) play(); else renderState();
  }
  // o rádio começou a tocar: pôr a música em pausa
  const onOtherAudio = (e) => { if (e.detail === 'music') return; if (!audio.paused) pause(); msRelease(); };
  window.addEventListener('pb-audio-start', onOtherAudio);
  // o Tape-pB regista os seus próprios controlos: deixa de mexer nos do sistema
  const onTape = (e) => { if (e.detail?.kind === 'tape' && e.detail.playing) msMine = false; };
  window.addEventListener('pb-now-playing', onTape);

  function play() {
    window.dispatchEvent(new CustomEvent('pb-audio-start', { detail: 'music' })); // o rádio desliga-se
    if (!tracks.length) { say(tr('Adiciona músicas para começar')); return; }
    ensureFx();
    if (current < 0) { select(0, true); return; }
    audio.play().catch(() => { say(tr('Não foi possível tocar esta faixa.')); renderState(); });
  }
  function pause() { audio.pause(); }

  // ---- Controlos do sistema (ecrã bloqueado, auscultadores, relógio): play/pausa/anterior/seguinte ----
  // Sem isto o "play" do relógio só mexe no <audio> e a cadeia de EQ pode ficar suspensa (faixa anda, mas sem som).
  const ms = navigator.mediaSession;
  const msActions = { play, pause, stop, previoustrack: prev, nexttrack: () => next() };
  let msMine = false;
  const msSet = (k, f) => { try { ms.setActionHandler(k, f); } catch (e) { /* ação não suportada */ } };
  function msTake() { if (!ms) return; msMine = true; Object.entries(msActions).forEach(([k, f]) => msSet(k, f)); }
  function msRelease() {
    if (!ms || !msMine) return; msMine = false;
    Object.keys(msActions).forEach((k) => msSet(k, null));
    try { ms.metadata = null; ms.playbackState = 'none'; } catch (e) { /* */ }
  }
  let msName = null;
  function msUpdate() {
    if (!ms || !msMine) return;
    try {
      const name = tracks[current]?.name || '';
      if (name !== msName || !ms.metadata) { msName = name; ms.metadata = new window.MediaMetadata({ title: name || 'SteelDeck', artist: 'SteelDeck' }); }
      ms.playbackState = playing() ? 'playing' : 'paused';
    } catch (e) { /* browsers sem MediaMetadata */ }
  }
  function stop() { audio.pause(); try { audio.currentTime = 0; } catch (e) { /* sem faixa */ } renderState(); }
  // Histórico das faixas tocadas: no modo aleatório, "anterior" volta à que tocou antes (e não a uma ao acaso)
  const history = [];
  function next(auto) {
    if (!tracks.length) return;
    let i = (current + 1) % tracks.length;
    if (getMusic().shuffle && tracks.length > 1) { do { i = Math.floor(Math.random() * tracks.length); } while (i === current); }
    if (current >= 0) history.push(current);
    if (history.length > 100) history.shift();
    select(i, auto === true || playing() || audio.ended);
  }
  // Anterior: depois dos primeiros 4 s reinicia a faixa; logo no início, ou com dois toques seguidos (< 1,5 s), recua
  let lastPrev = 0;
  function prev() {
    if (!tracks.length) return;
    const now = Date.now(); const double = now - lastPrev < 1500; lastPrev = now;
    if (audio.currentTime > 4 && !double) { audio.currentTime = 0; renderProgress(); return; }
    const back = history.length ? history.pop() : (current - 1 + tracks.length) % tracks.length;
    select(back, playing() || double);
  }

  // ---- Cadeia de áudio: EQ de 5 bandas + Bass Boost + Loudness (Web Audio, criada no 1.º play) ----
  let fx = null;
  function ensureFx() {
    if (fx !== null) { if (fx && fx.ctx.state !== 'running') fx.ctx.resume().catch(() => {}); return; }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx();
      const src = ctx.createMediaElementSource(audio); // ficheiros locais (blob:) -> sem problemas de origem
      const bands = [60, 230, 910, 3600, 14000].map((f, i) => {
        const b = ctx.createBiquadFilter();
        b.type = i === 0 ? 'lowshelf' : i === 4 ? 'highshelf' : 'peaking'; b.frequency.value = f; b.Q.value = 1; return b;
      });
      const bass = ctx.createBiquadFilter(); bass.type = 'lowshelf'; bass.frequency.value = 110;
      const loudLow = ctx.createBiquadFilter(); loudLow.type = 'lowshelf'; loudLow.frequency.value = 90;
      const loudHigh = ctx.createBiquadFilter(); loudHigh.type = 'highshelf'; loudHigh.frequency.value = 9000;
      const out = ctx.createGain();
      [src, ...bands, bass, loudLow, loudHigh, out].reduce((a, b) => a.connect(b));
      out.connect(ctx.destination);
      fx = { ctx, bands, bass, loudLow, loudHigh, out };
      applyFx();
    } catch (e) { fx = false; /* sem Web Audio: toca sem EQ */ }
  }
  function applyFx() {
    if (!fx) return;
    const m = getMusic();
    const g = EQ_GAINS[m.eq] || EQ_GAINS.normal;
    const t = fx.ctx.currentTime;
    fx.bands.forEach((b, i) => b.gain.setTargetAtTime(g[i], t, 0.05));
    const bassOn = m.boost === 'bass' || m.boost === 'both';
    const loudOn = m.boost === 'loud' || m.boost === 'both';
    fx.bass.gain.setTargetAtTime(bassOn ? 8 : 0, t, 0.05);
    fx.loudLow.gain.setTargetAtTime(loudOn ? 5 : 0, t, 0.05);
    fx.loudHigh.gain.setTargetAtTime(loudOn ? 4 : 0, t, 0.05);
    // reforços somam ganho: baixa um pouco o volume geral para não distorcer
    const boostDb = Math.max(0, ...g) + (bassOn ? 8 : 0) + (loudOn ? 5 : 0);
    fx.out.gain.setTargetAtTime(Math.pow(10, -Math.min(boostDb, 12) * 0.5 / 20), t, 0.05);
  }
  let lastFx = '';
  const fxKey = () => { const m = getMusic(); return `${m.eq}|${m.boost}|${m.shuffle}`; };
  const offRemote = attachPlayer((cmd) => {
    if (cmd === 'toggle') { if (playing()) pause(); else play(); }
    else if (cmd === 'next') next(playing());
    else if (cmd === 'prev') prev();
  }, () => {
    const k = fxKey(); if (k === lastFx) return; lastFx = k;
    applyFx();
    const m = getMusic();
    say(`EQ: ${m.eq.toUpperCase()} · ${tr('Graves')}: ${m.boost.toUpperCase()} · ${m.shuffle ? tr('Aleatório') : tr('Sequencial')}`);
  });
  lastFx = fxKey();
  let lastAnn = '';
  report = () => {
    reportMusic({ isPlaying: playing(), track: tracks[current]?.name || null, hasTracks: tracks.length > 0 });
    // painel principal: "Aba Musica - [Nome da Música]" enquanto toca
    const key = playing() ? tracks[current]?.name || '' : '';
    if (key !== lastAnn) {
      lastAnn = key;
      // a tocar -> faixa; em pausa -> o Painel mostra "musica pause"; sem faixas -> limpa o widget
      window.dispatchEvent(new CustomEvent('pb-now-playing', { detail: { kind: 'music', playing: !!key, track: key || tracks[current]?.name || '', clear: !tracks.length } }));
    }
  };

  async function addFiles(fileList) {
    const files = [...(fileList || [])];
    const good = files.filter(isAudio);
    const bad = files.length - good.length;
    for (const f of good) {
      let id = null;
      try { if (db) id = await tx(db, 'readwrite', (s) => s.add({ name: f.name, blob: f })); } catch (e) { id = null; }
      tracks.push({ id, name: f.name.replace(/\.[^.]+$/, ''), url: URL.createObjectURL(f) });
    }
    renderList();
    if (current < 0 && tracks.length) select(0, false);
    renderState();
    say(good.length ? `${good.length} ${good.length === 1 ? tr('faixa adicionada') : tr('faixas adicionadas')}${bad ? ` · ${bad} ${tr('ficheiro(s) ignorado(s) por não serem áudio')}` : ''}.` : (bad ? tr('Esses ficheiros não são de áudio.') : ''));
    el.files.value = '';
  }

  function removeTrack(i) {
    const t = tracks[i];
    if (!t) return;
    const wasCurrent = i === current;
    if (wasCurrent) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
    URL.revokeObjectURL(t.url);
    if (db && t.id != null) tx(db, 'readwrite', (s) => s.delete(t.id)).catch(() => {});
    tracks.splice(i, 1);
    if (wasCurrent) current = -1; else if (i < current) current--;
    renderList();
    if (wasCurrent && tracks.length) select(Math.min(i, tracks.length - 1), false);
    renderState();
  }

  // ---- eventos ----
  const offs = [];
  const on = (t, type, fn, opts) => { t.addEventListener(type, fn, opts); offs.push(() => t.removeEventListener(type, fn, opts)); };
  on(el.files, 'change', () => addFiles(el.files.files));
  on(el.play, 'click', play);
  on(el.pause, 'click', pause);
  on(el.stop, 'click', stop);
  on(el.next, 'click', () => next());
  on(el.prev, 'click', prev);
  for (const ev of ['play', 'playing', 'pause', 'loadedmetadata', 'emptied']) on(audio, ev, renderState);
  on(audio, 'play', () => { msTake(); msUpdate(); ensureFx(); }); // também quando é o sistema a mandar tocar
  on(audio, 'timeupdate', renderProgress);
  on(audio, 'ended', () => { if (tracks.length > 1) next(true); else stop(); });
  on(audio, 'error', () => { if (current >= 0 && audio.getAttribute('src')) { say(tr('Este ficheiro não pôde ser lido pelo browser.')); renderState(); } });

  const seekAt = (e) => {
    const d = audio.duration; if (!Number.isFinite(d) || d <= 0) return;
    const r = el.prog.getBoundingClientRect();
    audio.currentTime = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * d;
    renderProgress();
  };
  let seeking = false;
  on(el.prog, 'pointerdown', (e) => { seeking = true; el.prog.setPointerCapture(e.pointerId); seekAt(e); });
  on(el.prog, 'pointermove', (e) => { if (seeking) seekAt(e); });
  on(el.prog, 'pointerup', () => { seeking = false; });
  on(el.prog, 'pointercancel', () => { seeking = false; });
  on(el.prog, 'keydown', (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 5); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); audio.currentTime = Math.max(0, audio.currentTime - 5); }
  });

  // Relógio: hora local do dispositivo, a cada segundo
  const tick = () => { el.clock.textContent = new Date().toLocaleTimeString(locale(), { hour12: false }); };
  tick();
  const clockTimer = setInterval(tick, 1000);

  // ---- carregar a lista guardada ----
  renderList(); renderState();
  (async () => {
    try {
      db = await openDb();
      const saved = await tx(db, 'readonly', (s) => s.getAll());
      if (destroyed || !saved || !saved.length) return;
      tracks = saved.map((r) => ({ id: r.id, name: r.name.replace(/\.[^.]+$/, ''), url: URL.createObjectURL(r.blob) })).concat(tracks);
      renderList();
      if (current < 0) select(0, false);
      renderState();
    } catch (e) { db = null; /* sem IndexedDB: a lista dura até fechar a página */ }
  })();

  return function destroy() {
    destroyed = true;
    offRemote();
    reportMusic({ isPlaying: false });
    if (lastAnn) window.dispatchEvent(new CustomEvent('pb-now-playing', { detail: { kind: 'music', playing: false, track: '' } }));
    if (fx) fx.ctx.close().catch(() => {});
    clearInterval(clockTimer);
    window.removeEventListener('pb-audio-start', onOtherAudio);
    window.removeEventListener('pb-now-playing', onTape); msRelease();
    offs.forEach((f) => f());
    audio.pause(); audio.removeAttribute('src'); audio.load();
    tracks.forEach((t) => URL.revokeObjectURL(t.url));
    if (db) db.close();
    root.innerHTML = '';
  };
}
