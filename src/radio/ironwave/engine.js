// IronWave — Radio System (1620 AM). Motor de áudio da estação:
//  · playlist (MP3 livres ou música original gerada no aparelho)
//  · som de rádio antigo: passa-banda 300–3200 Hz + leve saturação (+ chiado opcional)
//  · locutor pt-PT (Web Speech API ou ficheiros gravados) com "ducking" da música
//  · sinal horário (Europe/Lisbon) e comunicados de alerta com bip
// O AudioContext vem do sintonizador, que só o cria depois de um toque (regras de autoplay).
import { createSynth } from './synth';
import { IRONWAVE_PLAYLIST, IRONWAVE_VIGNETTES, IRONWAVE_VOICE_FILES } from './playlist';

const DUCK = 0.18; // volume da música enquanto o locutor fala (18%)
const VINYL = false; // chiado de vinil por baixo da música (desligado: true para ligar)
const TZ = 'Europe/Lisbon';

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const lisbonHour = () => {
  const p = new Intl.DateTimeFormat('pt-PT', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  return { hh: p.find((x) => x.type === 'hour').value, mm: p.find((x) => x.type === 'minute').value };
};

// voz pt-PT, de preferência masculina/grave
function pickVoice() {
  const ss = window.speechSynthesis; if (!ss) return null;
  const vs = ss.getVoices() || [];
  const pt = vs.filter((v) => /^pt[-_]PT/i.test(v.lang));
  const any = pt.length ? pt : vs.filter((v) => /^pt/i.test(v.lang));
  return any.find((v) => /duarte|joaquim|male|homem|masculin/i.test(v.name)) || any[0] || null;
}

/**
 * @param {AudioContext} ctx
 * @param {AudioNode} dest
 * @param {{ onTrack?: (t: {title: string, artist: string, category: string}) => void, onSay?: (text: string|null) => void }} [opts]
 */
export function createIronWave(ctx, dest, opts = {}) {
  // cadeia: música → duck → passa-altos 300 → passa-baixos 3200 → saturação → volume → saída
  const duck = ctx.createGain(); duck.gain.value = 1;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 300; hp.Q.value = 0.7;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200; lp.Q.value = 0.9;
  const sat = ctx.createWaveShaper();
  const curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 1.6) / Math.tanh(1.6); }
  sat.curve = curve;
  const out = ctx.createGain(); out.gain.value = 0;
  const pre = ctx.createGain(); pre.gain.value = 1.4; // a síntese sai baixa: compensa
  duck.connect(hp).connect(lp).connect(sat).connect(out).connect(dest);

  const synth = createSynth(ctx, pre); pre.connect(duck);

  // MP3: um leitor só, ligado ao mesmo filtro (ficheiros locais ou URLs com CORS)
  const mp3 = new Audio(); mp3.preload = 'auto'; mp3.crossOrigin = 'anonymous';
  let mp3Node = null;
  const mp3Out = () => { if (!mp3Node) { mp3Node = ctx.createMediaElementSource(mp3); mp3Node.connect(duck); } };

  // chiado de vinil opcional (sobe e desce com o volume da estação)
  let vinylSrc = null;
  if (VINYL) {
    const b = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate); const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * 0.012 + (Math.random() < 0.0005 ? (Math.random() * 2 - 1) * 0.4 : 0);
    vinylSrc = ctx.createBufferSource(); vinylSrc.buffer = b; vinylSrc.loop = true; vinylSrc.connect(lp); vinylSrc.start();
  }

  let running = false; let idx = Math.floor(Math.random() * IRONWAVE_PLAYLIST.length);
  let hourTimer = null; let lastHour = null; let vol = 0;

  // ---------- Ducking ----------
  let ducks = 0;
  const duckDown = () => { ducks++; duck.gain.cancelScheduledValues(ctx.currentTime); duck.gain.setTargetAtTime(DUCK, ctx.currentTime, 0.15); };
  const duckUp = () => { ducks = Math.max(0, ducks - 1); if (!ducks) { duck.gain.cancelScheduledValues(ctx.currentTime); duck.gain.setTargetAtTime(1, ctx.currentTime, 0.35); } };

  // ---------- Locutor (uma fala de cada vez, por ordem) ----------
  let queue = Promise.resolve(); let speaking = false; let voiceAudio = null;
  function playFile(src) {
    return new Promise((resolve) => {
      const a = new Audio(src); voiceAudio = a; a.volume = Math.min(1, vol * 1.3);
      const end = () => { voiceAudio = null; resolve(true); };
      a.onended = end; a.onerror = () => { voiceAudio = null; resolve(false); };
      a.play().catch(() => { voiceAudio = null; resolve(false); });
    });
  }
  function speak(text) {
    return new Promise((resolve) => {
      const ss = window.speechSynthesis;
      if (!ss || !window.SpeechSynthesisUtterance) { setTimeout(resolve, 1500); return; }
      let done = false; const fin = () => { if (done) return; done = true; clearTimeout(guard); resolve(); };
      const guard = setTimeout(fin, Math.max(6000, text.length * 95)); // há telemóveis que não avisam o fim
      try {
        const u = new SpeechSynthesisUtterance(text);
        const v = pickVoice(); if (v) u.voice = v;
        u.lang = v ? v.lang : 'pt-PT'; u.rate = 0.95; u.pitch = 0.82; u.volume = Math.min(1, vol * 1.3);
        u.onend = fin; u.onerror = fin;
        ss.speak(u);
      } catch (e) { fin(); }
    });
  }
  /** Fala (ou toca um ficheiro gravado) com a música em fundo a 18%. */
  function say(text, file = null, { before = null } = {}) {
    const job = queue.then(async () => {
      if (!running) return;
      speaking = true; duckDown(); if (opts.onSay) opts.onSay(text);
      await new Promise((r) => setTimeout(r, 450));
      if (before) await before();
      const ok = file ? await playFile(file) : false;
      if (!ok && running) await speak(text);
      speaking = false; if (opts.onSay) opts.onSay(null);
      await new Promise((r) => setTimeout(r, 250));
      duckUp();
    });
    queue = job.catch(() => {});
    return job;
  }

  // bip retro de alerta (não passa pelo ducking, passa pelo filtro de rádio)
  function beep(level) {
    const t = ctx.currentTime + 0.05;
    const tones = level === 'red' ? [880, 660, 880, 660, 880] : [740, 990, 740];
    tones.forEach((f, i) => {
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f;
      const g = ctx.createGain(); const s = t + i * 0.22;
      g.gain.setValueAtTime(0.0001, s); g.gain.linearRampToValueAtTime(0.12, s + 0.01); g.gain.setValueAtTime(0.12, s + 0.16); g.gain.linearRampToValueAtTime(0.0001, s + 0.19);
      o.connect(g).connect(hp); o.start(s); o.stop(s + 0.2);
    });
    // rajada de estática antes da voz
    const n = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate); const d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const s = ctx.createBufferSource(); s.buffer = n; const g = ctx.createGain(); g.gain.value = 0.18;
    s.connect(g).connect(hp); s.start(t + tones.length * 0.22);
    return new Promise((r) => setTimeout(r, (tones.length * 0.22 + 0.5) * 1000));
  }

  // ---------- Playlist ----------
  function playMp3(src) {
    return new Promise((resolve) => {
      try { mp3Out(); } catch (e) { resolve(null); return; }
      const clean = () => { mp3.onended = null; mp3.onerror = null; };
      mp3.onended = () => { clean(); resolve(true); };
      mp3.onerror = () => { clean(); resolve(null); }; // falhou: o leitor passa à versão gerada
      mp3.src = src;
      mp3.play().catch(() => { clean(); resolve(null); });
      stopMp3 = () => { clean(); mp3.pause(); resolve(false); };
    });
  }
  let stopMp3 = null;
  async function loop() {
    let first = true;
    while (running) {
      const tr = IRONWAVE_PLAYLIST[idx % IRONWAVE_PLAYLIST.length]; idx++;
      if (opts.onTrack) opts.onTrack(tr);
      // vinheta curta: ao ligar e, de vez em quando, à entrada de uma música
      if (first || Math.random() < 0.3) {
        const files = IRONWAVE_VOICE_FILES.vignettes || [];
        say(pick(IRONWAVE_VIGNETTES), files.length ? pick(files) : null);
      }
      first = false;
      let ended = null;
      if (tr.src) ended = await playMp3(tr.src);
      if (ended === null && running) ended = await synth.play(tr.category || 'swing');
      if (!running) break;
      await new Promise((r) => setTimeout(r, 700));
    }
  }

  // ---------- Sinal horário ----------
  function checkHour() {
    if (!running) return;
    const { hh, mm } = lisbonHour();
    if (mm !== '00' || hh === lastHour) return;
    lastHour = hh;
    announceHour(hh);
  }
  function announceHour(hh = lisbonHour().hh) {
    const f = IRONWAVE_VOICE_FILES.hour ? IRONWAVE_VOICE_FILES.hour.replace('{HH}', hh) : null;
    return say(`São ${hh}:00 em Portugal. Estás a ouvir a IronWave.`, f, { before: () => pip() });
  }
  // sinal horário: três pips curtos e um longo
  function pip() {
    const t = ctx.currentTime + 0.05;
    [0, 1, 2, 3].forEach((i) => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 1000;
      const g = ctx.createGain(); const s = t + i * 0.5; const len = i === 3 ? 0.5 : 0.1;
      g.gain.setValueAtTime(0.0001, s); g.gain.linearRampToValueAtTime(0.2, s + 0.005); g.gain.setValueAtTime(0.2, s + len - 0.01); g.gain.linearRampToValueAtTime(0.0001, s + len);
      o.connect(g).connect(hp); o.start(s); o.stop(s + len + 0.02);
    });
    return new Promise((r) => setTimeout(r, 2200));
  }

  // ---------- Comunicados de alerta ----------
  const LEVELS = { yellow: 'amarelo', orange: 'laranja', red: 'vermelho', amarelo: 'amarelo', laranja: 'laranja', vermelho: 'vermelho' };
  /**
   * Interrompe a emissão com um comunicado.
   * @param {'yellow'|'orange'|'red'|'amarelo'|'laranja'|'vermelho'} level
   * @param {string} district  ex.: 'Braga'
   * @param {string} [message] ex.: 'Fortes chuvas das 18h até às 20h.'
   * @returns {boolean} false se a IronWave não estiver a tocar
   */
  function triggerAlert(level, district, message = '') {
    if (!running) return false;
    const lv = LEVELS[String(level).toLowerCase()] || 'amarelo';
    const msg = message ? ` ${String(message).trim().replace(/([^.!?])$/, '$1.')}` : '';
    const text = lv === 'vermelho'
      ? `Atenção! Interrompemos a emissão da IronWave para um comunicado urgente. Foi acionado alerta vermelho para ${district}.${msg} Procure abrigo imediatamente.`
      : `Interrompemos a emissão para avisar que foi acionado alerta ${lv} para ${district}.${msg} Mantenha-se em segurança.`;
    const file = lv === 'vermelho' ? IRONWAVE_VOICE_FILES.alertRed : (lv === 'amarelo' ? IRONWAVE_VOICE_FILES.alertYellow : null);
    say(text, file, { before: () => beep(lv === 'vermelho' ? 'red' : 'yellow') });
    return true;
  }

  return {
    start() {
      if (running) return;
      running = true; ducks = 0; duck.gain.value = 1;
      lastHour = lisbonHour().mm === '00' ? lisbonHour().hh : null;
      hourTimer = setInterval(checkHour, 10000);
      loop();
    },
    stop() {
      if (!running) return;
      running = false;
      clearInterval(hourTimer); hourTimer = null;
      synth.stop();
      if (stopMp3) { stopMp3(); stopMp3 = null; }
      mp3.pause();
      if (voiceAudio) { voiceAudio.pause(); voiceAudio = null; }
      if (speaking && window.speechSynthesis) { try { window.speechSynthesis.cancel(); } catch (e) { /* nada */ } }
      speaking = false; queue = Promise.resolve(); ducks = 0;
      if (opts.onSay) opts.onSay(null);
      out.gain.cancelScheduledValues(ctx.currentTime); out.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
    },
    /** volume da estação (0–1): botão de volume × sintonia */
    setVolume(v) { vol = Math.max(0, Math.min(1, v)); out.gain.setTargetAtTime(vol, ctx.currentTime, 0.05); },
    get running() { return running; },
    triggerAlert,
    testHour: () => (running ? announceHour() : null),
    destroy() {
      this.stop(); synth.destroy();
      try { if (vinylSrc) vinylSrc.stop(); } catch (e) { /* nada */ }
      try { out.disconnect(); } catch (e) { /* nada */ }
      mp3.removeAttribute('src');
    },
  };
}
