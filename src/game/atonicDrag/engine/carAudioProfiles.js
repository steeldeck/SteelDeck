// AtomicDrag — receitas acústicas dos 9 carros para o motor de áudio físico (engine/carAudioEngine.js + engineWorklet.js).
// 100% síntese: nada aqui é uma gravação. O ciclo é sempre de 720° de cambota (4 tempos; no rotativo, 4 ignições a 180°).
//   idle / red     rotação real (a rotação do jogo 900..9000 é mapeada para esta gama)
//   fires          [ângulo da ignição 0..720°, peso] — a ordem de ignição real de cada motor
//   low            Troço Low/Mid (corpo e pulsação): attMs = ataque da explosão, decDeg = decaimento em graus de cambota
//                  (limitado a decMin..decMax ms)
//   high           Troço High (grito): decMs = decaimento curto, ringHz/ringDec/ring = ressonância metálica do pulso,
//                  drive = saturação dentro do worklet
//   jitter         { amp, deg } imperfeição ciclo a ciclo (amplitude ±, timing ± graus)
//   noiseMix       ruído de combustão (rosa) modulado pelos pulsos · lope { hz, depth } irregularidade em baixas
//   xfade          [início, fim] (fração da rotação) do crossfade de potência igual Low/Mid → High
//   comb           { ms, fb } tubo de escape (filtro pente com realimentação, dentro do worklet)
//   formants       3 formantes fixos [Hz, Q, ganho] em paralelo (o motor "atravessa-os" ao subir de rotação)
//   lp             [Hz em desaceleração, Hz a fundo] lowpass do acelerador · hp highpass · drive saturação a válvula
//   lim            corte de giro: hz = cadência, duty = fração do ciclo com a ignição cortada, dip = queda da rotação,
//                  pops = probabilidade de estalo em cada corte
//   shiftPops      estalos de escape nas mudanças (0 = nenhum)
//   turbo          { spool: [Hz], whistle, hiss, flutter, bov } · blower { f0, f1, vol } assobio do compressor (linear)
//   gain           volume do perfil (iguala os carros)

const even = (n, gains, offs = []) => Array.from({ length: n }, (_, i) => [(i * 720) / n + (offs[i % offs.length] || 0), gains[i % gains.length]]);
// V8 de cambota cruzada: ordem 1-8-4-3-6-5-7-2 → bancadas E D E E D E D D; a bancada direita chega uns graus depois
// (coletores de comprimento diferente) — é daqui que vem o "borbulhar"; 8 pesos diferentes = padrão de 720° (sub-harmónico 0,5×)
const crossPlane = (weights, lag) => ['L', 'R', 'L', 'L', 'R', 'L', 'R', 'R'].map((b, i) => [i * 90 + (b === 'R' ? lag : 0), weights[i % weights.length]]);
// V10 de ignição ímpar: intervalos alternados 54° / 90° (5 pares × 144° = 720°)
const oddV10 = (gains) => Array.from({ length: 10 }, (_, i) => [Math.floor(i / 2) * 144 + (i % 2) * 54, gains[i % 2]]);

export const CAR_AUDIO_PROFILES = {
  // STREET Z — V6 3.7 L atmosférico: 120°, 3.ª ordem forte + ligeiro desequilíbrio de 1,5.ª (bancadas alternadas);
  // metálico e nasal ("trompete")
  z: {
    ref: 'nissan_370z_nismo', idle: 750, red: 7500, fires: even(6, [1, 0.84]),
    low: { attMs: 0.5, decDeg: 34, decMin: 1.2, decMax: 9 }, high: { decMs: 0.55, ringHz: 1350, ringDec: 0.0022, ring: 0.55, drive: 2.2 },
    jitter: { amp: 0.04, deg: 1 }, noiseMix: 0.2, lope: { hz: 0, depth: 0 }, xfade: [0.3, 0.75],
    comb: { ms: 2.6, fb: 0.45 }, formants: [[280, 3.2, 1.1], [950, 4, 1.0], [2100, 4.5, 0.8]],
    lp: [700, 16000], hp: 45, drive: 2.0, lim: { hz: 14, duty: 0.45, dip: 0.035, pops: 0.12 }, shiftPops: 1, gain: 1,
  },
  // ROSSO 8 — V8 3.9 L biturbo de cambota plana: 90° perfeitamente simétrico (dois 4 cilindros em uníssono), agudo e limpo
  rosso: {
    ref: 'ferrari_488_gtb', idle: 900, red: 8000, fires: even(8, [1, 0.97]),
    low: { attMs: 0.4, decDeg: 26, decMin: 0.9, decMax: 7 }, high: { decMs: 0.4, ringHz: 1900, ringDec: 0.0016, ring: 0.45, drive: 1.6 },
    jitter: { amp: 0.025, deg: 0.6 }, noiseMix: 0.16, lope: { hz: 0, depth: 0 }, xfade: [0.28, 0.7],
    comb: { ms: 2.0, fb: 0.3 }, formants: [[320, 2.8, 0.9], [1100, 3.5, 1.0], [2800, 4, 0.9]],
    lp: [700, 16000], hp: 70, drive: 1.5, lim: { hz: 17, duty: 0.4, dip: 0.03, pops: 0.15 }, shiftPops: 1,
    turbo: { spool: [3000, 7500], whistle: 0.035, hiss: 0.02, flutter: 0, bov: 0.35 }, gain: 0.95,
  },
  // VERDE V10 — V10 5.2 L atmosférico de ignição ímpar 54°/90°: ênfase na 5.ª e 2,5.ª ordem, uivo agudo e aberto
  verde: {
    ref: 'lamborghini_gallardo', idle: 950, red: 8500, fires: oddV10([1, 0.82]),
    low: { attMs: 0.4, decDeg: 22, decMin: 0.8, decMax: 6 }, high: { decMs: 0.38, ringHz: 2200, ringDec: 0.0015, ring: 0.5, drive: 1.5 },
    jitter: { amp: 0.03, deg: 0.8 }, noiseMix: 0.15, lope: { hz: 0, depth: 0 }, xfade: [0.26, 0.66],
    comb: { ms: 1.8, fb: 0.3 }, formants: [[350, 2.6, 0.9], [1400, 3.5, 1.05], [3200, 4, 0.95]],
    lp: [700, 16000], hp: 70, drive: 1.4, lim: { hz: 18, duty: 0.4, dip: 0.03, pops: 0.1 }, shiftPops: 0, gain: 0.95,
  },
  // STALLION GT — V8 5.0 L de cambota cruzada: pesos 1.0 / 0.75 / 1.0 / 0.85 e sub-harmónico 0,5× (burble americano)
  stallion: {
    ref: 'ford_mustang_gt', idle: 650, red: 7000, fires: crossPlane([1, 0.75, 1, 0.85, 0.9, 0.68, 0.96, 0.8], 9),
    low: { attMs: 0.7, decDeg: 46, decMin: 1.8, decMax: 14 }, high: { decMs: 0.8, ringHz: 900, ringDec: 0.0028, ring: 0.4, drive: 2.4 },
    jitter: { amp: 0.05, deg: 1.2 }, noiseMix: 0.22, lope: { hz: 1.7, depth: 0.18 }, xfade: [0.35, 0.82],
    comb: { ms: 5.5, fb: 0.4 }, formants: [[110, 1.6, 1.2], [380, 2.6, 1.0], [1200, 3.2, 0.7]],
    lp: [700, 14000], hp: 28, drive: 2.6, lim: { hz: 11, duty: 0.5, dip: 0.045, pops: 0.3 }, shiftPops: 1, gain: 1.05,
  },
  // VOLT S — seis em linha 2.6 L biturbo (tipo RB26): 120° perfeitamente equilibrado, jitter baixo, suave e metálico;
  // turbo audível e "stututu" nas mudanças
  volt: {
    ref: 'skyline_r34_yellow', idle: 850, red: 8000, fires: even(6, [1, 0.98]),
    low: { attMs: 0.5, decDeg: 30, decMin: 1, decMax: 8 }, high: { decMs: 0.5, ringHz: 1600, ringDec: 0.002, ring: 0.5, drive: 1.8 },
    jitter: { amp: 0.02, deg: 0.4 }, noiseMix: 0.17, lope: { hz: 0, depth: 0 }, xfade: [0.3, 0.72],
    comb: { ms: 3.0, fb: 0.35 }, formants: [[220, 2.8, 1.0], [820, 3.6, 1.0], [2400, 4.2, 0.85]],
    lp: [700, 15000], hp: 45, drive: 1.8, lim: { hz: 15, duty: 0.42, dip: 0.03, pops: 0.12 }, shiftPops: 0,
    turbo: { spool: [2200, 6500], whistle: 0.06, hiss: 0.03, flutter: 0.9, bov: 0.25 }, gain: 1,
  },
  // STORM R — o mesmo seis em linha, preparado: escape de competição (mais saturação, pente mais metálico), turbo mais
  // agudo até 8,5 kHz, blow-off/flutter fortes e estalo nas mudanças
  storm: {
    ref: 'skyline_r34_blue', idle: 900, red: 8500, fires: even(6, [1, 0.92, 0.97, 0.9, 1, 0.94]),
    low: { attMs: 0.45, decDeg: 28, decMin: 0.9, decMax: 7 }, high: { decMs: 0.45, ringHz: 1900, ringDec: 0.0022, ring: 0.65, drive: 2.5 },
    jitter: { amp: 0.035, deg: 0.7 }, noiseMix: 0.21, lope: { hz: 0, depth: 0 }, xfade: [0.28, 0.7],
    comb: { ms: 2.4, fb: 0.52 }, formants: [[260, 2.8, 1.0], [1050, 3.6, 1.1], [2900, 4.2, 1.0]],
    lp: [700, 16000], hp: 45, drive: 2.4, lim: { hz: 16, duty: 0.45, dip: 0.04, pops: 0.4 }, shiftPops: 2,
    turbo: { spool: [2600, 8500], whistle: 0.065, hiss: 0.035, flutter: 0.6, bov: 0.85 }, gain: 1,
  },
  // ROTOR 7 — rotativo biturbo de 2 rotores: ignição a cada 180° com pulsos longos (rico em harmónicos ímpares, tipo
  // dente de serra), quase sem graves, "brap" em baixas e grito tipo abelha em altas
  rotor: {
    ref: 'mazda_rx7_veilside', idle: 1000, red: 9000, fires: even(4, [1, 0.9]),
    low: { attMs: 0.25, decDeg: 95, decMin: 2.5, decMax: 22 }, high: { decMs: 1.4, ringHz: 2600, ringDec: 0.0012, ring: 0.35, drive: 2.8 },
    jitter: { amp: 0.04, deg: 1 }, noiseMix: 0.24, lope: { hz: 3.2, depth: 0.3 }, xfade: [0.28, 0.7],
    comb: { ms: 2.2, fb: 0.35 }, formants: [[450, 2.6, 0.9], [1350, 3.4, 1.05], [3100, 4, 1.0]],
    lp: [700, 16000], hp: 150, drive: 2.4, lim: { hz: 19, duty: 0.4, dip: 0.03, pops: 0.2 }, shiftPops: 1,
    turbo: { spool: [2400, 6800], whistle: 0.05, hiss: 0.025, flutter: 0.75, bov: 0.3 }, gain: 0.9,
  },
  // NIGHT BLOWER — V8 clássico de cambota cruzada com compressor volumétrico: irregularidade forte, lope pronunciado,
  // sub-harmónicos 0,5× e 1×, ronco escuro e distorcido + assobio do compressor (600 Hz ao ralenti → 4800 Hz no corte)
  blower: {
    ref: 'dodge_charger_1970', idle: 650, red: 6500, fires: crossPlane([1, 0.62, 0.95, 0.7, 0.8, 0.5, 0.88, 0.66], 12),
    low: { attMs: 0.9, decDeg: 52, decMin: 2.2, decMax: 16 }, high: { decMs: 0.9, ringHz: 700, ringDec: 0.003, ring: 0.35, drive: 3 },
    jitter: { amp: 0.06, deg: 1.5 }, noiseMix: 0.25, lope: { hz: 1.3, depth: 0.26 }, xfade: [0.4, 0.88],
    comb: { ms: 7, fb: 0.45 }, formants: [[85, 1.4, 1.25], [260, 2.4, 1.0], [900, 3, 0.65]],
    lp: [700, 12000], hp: 24, drive: 3.2, lim: { hz: 9, duty: 0.5, dip: 0.05, pops: 0.45 }, shiftPops: 1,
    blower: { f0: 600, f1: 4800, vol: 0.05 }, gain: 1.05,
  },
  // ESCADA 1.0 (carro secreto) — 4 cilindros em linha 1.0 L carburado: ignição a 0/180/360/540° (2.ª ordem dominante),
  // ralenti irregular de carburador (jitter ±8 % / ±2,5°), batida das válvulas/tuchos a 0,5× (2,5–4 kHz).
  // Low/Mid até ~3800 rpm: ronco oco de caixa de filtro de ar; High 3800–6800: zumbido agudo e esforçado com chapa fina a
  // vibrar e saturação assimétrica. Escape fino (pente 4,5 ms, fb 0,40) e formantes 160 / 620 / 1950 Hz. Sem turbo:
  // assobio do vento na escada do tejadilho (780 + 1560 Hz) nas altas, pipocos em desaceleração, engate da alavanca nas
  // mudanças, corte de giro tipo distribuidor antigo a 12 Hz (irregular) e guincho de pneus estreitos.
  escada: {
    ref: 'fiasa_1_0_carb_1990', idle: 850, red: 6500, fires: even(4, [1, 0.93]),
    low: { attMs: 0.6, decDeg: 40, decMin: 1.4, decMax: 12 }, high: { decMs: 0.6, ringHz: 1950, ringDec: 0.0026, ring: 0.6, drive: 2.8, asym: 0.35 },
    jitter: { amp: 0.03, deg: 0.8, ampIdle: 0.08, degIdle: 2.5 }, noiseMix: 0.3, lope: { hz: 2.2, depth: 0.12 }, xfade: [0.44, 0.6],
    comb: { ms: 4.5, fb: 0.4 }, formants: [[160, 2.2, 1.1], [620, 3, 1.0], [1950, 3.4, 0.9]],
    lp: [600, 11000], hp: 60, drive: 2.6, lim: { hz: 12, duty: 0.48, dip: 0.06, pops: 0.35, irregular: 0.6 }, shiftPops: 1,
    valves: { gain: 0.12, hz: 3200, q: 2.5, off: 110 },
    throttleTau: 0.08, shift: { duck: 0.45, ms: 220, click: 0.5 }, decelPops: { rate: 2.2, from: 0.45 },
    ladder: { f: [780, 1560], q: 11, from: 4500, vol: 0.05 }, squeal: [2200, 2700], gain: 1,
  },
};

/** turbo da peça TURBO da oficina, nos carros sem turbo de série */
export const UPGRADE_TURBO = { spool: [2300, 6200], whistle: 0.045, hiss: 0.025, flutter: 0.6, bov: 0.45 };
