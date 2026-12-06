// AtomicDrag — música de fundo 16-bit (composição original, sintetizada): synth-rock de corrida de alta energia em lá
// menor, 138 BPM, ciclo de 8 compassos em loop contínuo. Vozes: baixo pulsante em colcheias com saltos de oitava (onda
// quadrada filtrada), melodia principal (quadrada com vibrato), arpejo de semicolcheias (dente de serra, discreto) e bateria
// eletrónica (bombo, tarola, pratos de choque). Agendada com antecedência no relógio do Web Audio (sem falhas de tempo).
//   createMusic(ctx, out, noiseBuffer) -> { start(), stop() }

const BPM = 138;
const STEP = 60 / BPM / 4; // semicolcheia (s)
const AHEAD = 0.15; // s agendados à frente
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

// acordes (fundamental MIDI + tipo) de cada compasso: A = Lá m · Fá · Dó · Sol | B = Fá · Sol · Mi m · Lá m
const MAJ = [0, 4, 7]; const MIN = [0, 3, 7];
const CHORDS = [[45, MIN], [41, MAJ], [48, MAJ], [43, MAJ], [41, MAJ], [43, MAJ], [40, MIN], [45, MIN]];
// melodia: [semicolcheia, nota MIDI, duração em semicolcheias] por compasso
const LEAD = [
  [[0, 69, 2], [2, 72, 2], [4, 76, 3], [8, 74, 2], [10, 72, 2], [12, 71, 2], [14, 72, 2]],
  [[0, 69, 3], [4, 65, 2], [6, 69, 2], [8, 72, 4], [12, 74, 2], [14, 72, 2]],
  [[0, 67, 2], [2, 72, 2], [4, 76, 2], [6, 79, 4], [11, 77, 1], [12, 76, 2], [14, 74, 2]],
  [[0, 74, 6], [8, 71, 2], [10, 74, 2], [12, 79, 4]],
  [[0, 77, 2], [2, 76, 2], [4, 77, 2], [6, 81, 4], [12, 79, 2], [14, 77, 2]],
  [[0, 79, 2], [2, 77, 2], [4, 79, 2], [6, 83, 4], [12, 81, 2], [14, 79, 2]],
  [[0, 76, 3], [4, 79, 3], [8, 83, 2], [10, 81, 2], [12, 79, 2], [14, 76, 2]],
  [[0, 81, 4], [6, 76, 2], [8, 72, 2], [10, 76, 2], [12, 69, 4]],
];
// bateria (16 semicolcheias): k bombo, s tarola, h prato fechado, o prato aberto
const KICK = [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0];
const KICK_FILL = [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0, 1, 0];
const SNARE = [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0];
const SNARE_FILL = [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 1];
const HAT = [1, 0, 1, 0, 1, 0, 2, 0, 1, 0, 1, 0, 1, 0, 2, 0]; // 2 = aberto

export function createMusic(ac, out, noiseBuf) {
  const mix = ac.createDynamicsCompressor(); // cola as vozes e evita picos
  mix.threshold.value = -16; mix.ratio.value = 3; mix.attack.value = 0.005; mix.release.value = 0.15;
  mix.connect(out);
  let timer = null; let step = 0; let next = 0;

  function osc(type, f, t, d, vol, { cutoff = 0, vib = 0, glideTo = 0, a = 0.005 } = {}) {
    const o = ac.createOscillator(); const g = ac.createGain(); o.type = type;
    o.frequency.setValueAtTime(f, t); if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + d);
    let node = o;
    if (cutoff) { const fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = cutoff; fl.Q.value = 2; o.connect(fl); node = fl; }
    if (vib) { const l = ac.createOscillator(); const lg = ac.createGain(); l.frequency.value = 6; lg.gain.value = f * vib; l.connect(lg); lg.connect(o.frequency); l.start(t + 0.08); l.stop(t + d + 0.05); }
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.setValueAtTime(vol, t + d * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    node.connect(g); g.connect(mix); o.start(t); o.stop(t + d + 0.05);
  }
  function hit(t, d, vol, type, f, q = 0.8) {
    const s = ac.createBufferSource(); s.buffer = noiseBuf; const fl = ac.createBiquadFilter(); const g = ac.createGain();
    fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(fl); fl.connect(g); g.connect(mix); s.start(t, (t * 7.3) % 0.8); s.stop(t + d + 0.02);
  }

  function schedule(i, t) {
    const bar = Math.floor(i / 16) % 8; const s = i % 16; const fill = bar === 3 || bar === 7;
    const [root, kind] = CHORDS[bar];
    // baixo: colcheias, fundamental e oitava alternadas (pulsante)
    if (s % 2 === 0) osc('square', mtof(root + (s % 4 === 2 ? 12 : 0)), t, STEP * 1.8, 0.16, { cutoff: 900 });
    // arpejo do acorde em semicolcheias (duas oitavas acima), discreto
    const arp = [0, 1, 2, 1]; const n = root + 24 + kind[arp[s % 4]] + (s >= 8 ? 12 : 0);
    osc('sawtooth', mtof(n), t, STEP * 0.9, 0.035, { cutoff: 2600 });
    // melodia
    for (const [at, note, len] of LEAD[bar]) if (at === s) osc('square', mtof(note), t, STEP * len * 0.95, 0.085, { vib: 0.006 });
    // bateria
    if ((fill ? KICK_FILL : KICK)[s]) osc('sine', 150, t, 0.2, 0.9, { glideTo: 42, a: 0.002 });
    if ((fill ? SNARE_FILL : SNARE)[s]) { hit(t, 0.14, 0.38, 'bandpass', 1900, 0.9); osc('triangle', 210, t, 0.08, 0.2, { glideTo: 140, a: 0.002 }); }
    if (HAT[s]) hit(t, HAT[s] === 2 ? 0.12 : 0.035, 0.13, 'highpass', 8200);
    if (bar === 0 && s === 0 && i > 0) hit(t, 0.9, 0.12, 'highpass', 5500); // prato no início de cada ciclo
  }

  function tick() {
    if (next < ac.currentTime - 0.2) next = ac.currentTime + 0.05; // o separador esteve escondido: retoma sem rajada
    while (next < ac.currentTime + AHEAD) { schedule(step, next); step++; next += STEP; }
  }

  return {
    start() { if (timer) return; step = 0; next = ac.currentTime + 0.1; tick(); timer = setInterval(tick, 25); },
    stop() { clearInterval(timer); timer = null; },
  };
}
