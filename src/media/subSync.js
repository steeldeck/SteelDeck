// Acerta uma legenda com o som do próprio vídeo, sem o enviar para lado nenhum: compara os momentos em que há fala
// (energia entre 300 e 3000 Hz, 10 valores por segundo) com os momentos em que a legenda aparece.
// Encontra o atraso, o ritmo (23,976 ↔ 25 fps) e os cortes (versões com cenas a mais ou a menos). Puro cálculo + leitura do MP4.
export const HZ = 10;
export const SYNC_RATES = [1, 25 / 23.976, 23.976 / 25];
const REACH = 120; // procura até 2 minutos para cada lado
const STEP = 0.2; const NO = Math.round((2 * REACH) / STEP) + 1;
const JUMP = 400; // custo de mudar de acerto a meio: só compensa num corte verdadeiro

const toSec = (x) => x.split(':').reduce((a, v) => a * 60 + Number(v), 0);
const CUE = /((?:\d+:)?\d{2}:\d{2}\.\d{3}) --> ((?:\d+:)?\d{2}:\d{2}\.\d{3})/g;
export const readCues = (vtt) => [...vtt.matchAll(CUE)].map((m) => [toSec(m[1]), toSec(m[2])]);

/** Som (NaN onde ainda não foi lido) → somas acumuladas da "fala": quanto está acima do normal dos 30 s à volta. */
export function speech(env) {
  const N = env.length; const P = new Float64Array(N + 1); const C = new Int32Array(N + 1);
  for (let i = 0; i < N; i++) { const ok = !Number.isNaN(env[i]); P[i + 1] = P[i] + (ok ? env[i] : 0); C[i + 1] = C[i] + (ok ? 1 : 0); }
  const f = new Float32Array(N); let v = 0;
  for (let i = 0; i < N; i++) {
    if (Number.isNaN(env[i])) continue;
    const a = Math.max(0, i - 150); const z = Math.min(N, i + 150);
    f[i] = env[i] - (P[z] - P[a]) / (C[z] - C[a]); v += f[i] * f[i];
  }
  v = Math.sqrt(v / (C[N] || 1)) || 1;
  const F = new Float64Array(N + 1); for (let i = 0; i < N; i++) F[i + 1] = F[i] + Math.max(-2.5, Math.min(2.5, f[i] / v));
  return { N, F, C };
}

const at = (s, x) => Math.max(0, Math.min(s.N, Math.round(x * HZ)));
// textos que ficam muito tempo no ecrã contam só 6 s
const span = (s, c, o, r) => { const i = at(s, c[0] * r + o); return [i, at(s, Math.min(c[1], c[0] + 6) * r + o)]; };

/** Um só acerto para o filme todo. ratio: quanto ganha ao segundo melhor (acerto errado ≈ 1). */
export function constantFit(s, cues) {
  let best = { score: -Infinity, ratio: 0 };
  for (const rate of SYNC_RATES) {
    const all = []; const sums = [];
    for (let k = 0; k <= 2 * REACH * HZ; k++) {
      const o = k / HZ - REACH; let sum = 0; let n = 0;
      for (const c of cues) { const [i, j] = span(s, c, o, rate); sum += s.F[j] - s.F[i]; n += s.C[j] - s.C[i]; }
      all.push(n > 100 ? sum / Math.sqrt(n) : 0); sums.push(sum);
    }
    let m = 0; all.forEach((x, k) => { if (x > all[m]) m = k; });
    const second = Math.max(1, ...all.filter((_, k) => Math.abs(k - m) > 3 * HZ));
    if (all[m] > best.score) best = { score: all[m], total: sums[m], ratio: all[m] / second, offset: m / HZ - REACH, rate };
  }
  return { ...best, sure: best.score > 8 && best.ratio > 1.5 };
}

/** Acerto que pode mudar a meio (cortes diferentes): o melhor caminho ao longo das falas. Devolve um acerto por fala. */
export function cutFit(s, cues, rate) {
  const back = []; let V = new Float64Array(NO); let frames = 0;
  for (const c of cues) {
    let m = 0; for (let k = 1; k < NO; k++) if (V[k] > V[m]) m = k;
    const from = new Int16Array(NO); const W = new Float64Array(NO); const top = V[m] - JUMP;
    for (let k = 0; k < NO; k++) {
      const [i, j] = span(s, c, k * STEP - REACH, rate);
      from[k] = V[k] >= top ? k : m; W[k] = Math.max(V[k], top) + s.F[j] - s.F[i];
    }
    back.push(from); V = W; frames += (Math.min(c[1] - c[0], 6)) * rate * HZ;
  }
  let k = 0; for (let i = 1; i < NO; i++) if (V[i] > V[k]) k = i;
  const total = V[k]; const offs = new Array(cues.length); let jumps = 0;
  for (let i = cues.length - 1; i >= 0; i--) { offs[i] = Math.round((k * STEP - REACH) * 10) / 10; const p = back[i][k]; if (p !== k) jumps++; k = p; }
  return { offs, jumps, total, force: total / Math.sqrt(frames || 1), rate };
}

/** Decide o acerto de uma legenda. null: esta legenda não bate certo com o som. */
export function fitSub(s, cues, whole) {
  if (cues.length < 20) return null;
  const c = constantFit(s, cues);
  if (!whole) return c.sure ? c : null;
  const cut = SYNC_RATES.map((r) => cutFit(s, cues, r)).sort((a, b) => b.total - a.total)[0];
  // se um só acerto já serve, um corte tem de provar muito mais (refrões repetidos no fim enganam)
  if (c.sure && (cut.jumps === 0 || cut.total < c.total + 500)) return c;
  const ok = cut.jumps > 0 && cut.jumps <= 6 && cut.force > 11;
  return ok ? { ...cut, score: cut.force } : c.sure ? c : null;
}

const stamp = (x) => { x = Math.max(0, x); const p = (v, n) => String(v).padStart(n, '0'); return `${p(Math.floor(x / 3600), 2)}:${p(Math.floor((x % 3600) / 60), 2)}:${(x % 60).toFixed(3).padStart(6, '0')}`; };
/** Reescreve os tempos com um acerto por fala (cortes). */
export function retime(vtt, fit) {
  let i = 0;
  return vtt.replace(CUE, (_m, a, b) => { const o = fit.offs[i++]; return `${stamp(toSec(a) * fit.rate + o)} --> ${stamp(toSec(b) * fit.rate + o)}`; });
}

// ---------- som de um MP4 do aparelho ----------
const str4 = (d, p) => String.fromCharCode(d.getUint8(p), d.getUint8(p + 1), d.getUint8(p + 2), d.getUint8(p + 3));
function* boxes(d, p, end) {
  while (p + 8 <= end) {
    let size = d.getUint32(p); let h = 8;
    if (size === 1) { size = Number(d.getBigUint64(p + 8)); h = 16; } else if (size === 0) size = end - p;
    if (size < h) return;
    yield { type: str4(d, p + 4), a: p + h, z: Math.min(end, p + size) }; p += size;
  }
}
const find = (d, b, ...path) => { let c = b; for (const t of path) { let hit = null; for (const x of boxes(d, c.a, c.z)) if (x.type === t) { hit = x; break; } if (!hit) return null; c = hit; } return c; };

/** Lê o índice do MP4 e devolve a primeira faixa AAC: { dur, slice(t0, t1) → { t, bytes } }. */
export async function openMp4(blob) {
  let p = 0; let moov = null;
  while (p + 16 <= blob.size && !moov) {
    const d = new DataView(await blob.slice(p, p + 16).arrayBuffer()); let size = d.getUint32(0); const type = str4(d, 4);
    if (size === 1) size = Number(d.getBigUint64(8)); else if (size === 0) size = blob.size - p;
    if (size < 8 || (p === 0 && type !== 'ftyp')) return null;
    if (type === 'moov') { if (size > 60e6) return null; moov = new DataView(await blob.slice(p, p + size).arrayBuffer()); }
    p += size;
  }
  if (!moov) return null;
  const d = moov; const root = [...boxes(d, 0, d.byteLength)][0]; const mvhd = find(d, root, 'mvhd');
  const movieScale = mvhd ? d.getUint32(mvhd.a + (d.getUint8(mvhd.a) ? 20 : 12)) : 1000;
  for (const trak of boxes(d, root.a, root.z)) {
    if (trak.type !== 'trak') continue;
    const hdlr = find(d, trak, 'mdia', 'hdlr'); if (!hdlr || str4(d, hdlr.a + 8) !== 'soun') continue;
    const stbl = find(d, trak, 'mdia', 'minf', 'stbl'); const mdhd = find(d, trak, 'mdia', 'mdhd'); if (!stbl || !mdhd) continue;
    const scale = d.getUint32(mdhd.a + (d.getUint8(mdhd.a) ? 20 : 12));
    const box = (t) => find(d, stbl, t); const stsd = box('stsd'); const entry = stsd && [...boxes(d, stsd.a + 8, stsd.z)][0];
    if (!entry || entry.type !== 'mp4a') continue;
    // configuração AAC: descritor 5 dentro da caixa esds
    const ver = d.getUint16(entry.a + 8); const esds = find(d, { a: entry.a + 28 + (ver === 1 ? 16 : ver === 2 ? 36 : 0), z: entry.z }, 'esds'); if (!esds) continue;
    let q = esds.a + 4; let cfg = null;
    const len = () => { let n = 0; let b; do { b = d.getUint8(q++); n = (n << 7) | (b & 127); } while (b & 128); return n; };
    while (q < esds.z - 2 && !cfg) { const tag = d.getUint8(q++); const n = len(); if (tag === 3) { const fl = d.getUint8(q + 2); q += 3 + (fl & 128 ? 2 : 0) + (fl & 64 ? 1 + d.getUint8(q + 3) : 0) + (fl & 32 ? 2 : 0); } else if (tag === 4) q += 13; else if (tag === 5) cfg = [d.getUint8(q), d.getUint8(q + 1)]; else q += n; }
    if (!cfg) continue;
    const freq = ((cfg[0] & 7) << 1) | (cfg[1] >> 7); const chan = (cfg[1] >> 3) & 15; if (freq > 12) continue;
    // tabelas: duração, tamanho e posição de cada pedaço
    const stsz = box('stsz'); const fixed = d.getUint32(stsz.a + 4); const count = d.getUint32(stsz.a + 8);
    const sizeOf = (i) => fixed || d.getUint32(stsz.a + 12 + i * 4);
    const stco = box('stco'); const co64 = box('co64'); const co = stco || co64; const chunks = co ? d.getUint32(co.a + 4) : 0; if (!count || !chunks) continue;
    const chunkAt = (i) => (stco ? d.getUint32(co.a + 8 + i * 4) : Number(d.getBigUint64(co.a + 8 + i * 8)));
    const pos = new Float64Array(count); const stsc = box('stsc'); const nsc = d.getUint32(stsc.a + 4);
    for (let e = 0, i = 0; e < nsc; e++) {
      const first = d.getUint32(stsc.a + 8 + e * 12) - 1; const per = d.getUint32(stsc.a + 12 + e * 12); const next = e + 1 < nsc ? d.getUint32(stsc.a + 20 + e * 12) - 1 : chunks;
      for (let c = first; c < next; c++) { let o = chunkAt(c); for (let k = 0; k < per && i < count; k++, i++) { pos[i] = o; o += sizeOf(i); } }
    }
    const time = new Float64Array(count + 1); const stts = box('stts');
    for (let e = 0, i = 0, T = 0; e < d.getUint32(stts.a + 4); e++) { const n = d.getUint32(stts.a + 8 + e * 8); const dt = d.getUint32(stts.a + 12 + e * 8); for (let k = 0; k < n && i < count; k++) { time[i++] = T; T += dt; time[i] = T; } }
    // lista de edição: silêncio inicial (som que começa mais tarde) e amostras a saltar
    let shift = 0; const elst = find(d, trak, 'edts', 'elst');
    if (elst) { const v1 = d.getUint8(elst.a); let e = elst.a + 8; for (let k = 0; k < d.getUint32(elst.a + 4); k++) { const dur = v1 ? Number(d.getBigUint64(e)) : d.getUint32(e); const mt = v1 ? Number(d.getBigInt64(e + 8)) : d.getInt32(e + 4); if (mt < 0) shift += dur / movieScale; else { shift -= mt / scale; break; } e += v1 ? 20 : 12; } }
    const sec = (i) => time[i] / scale + shift;
    const index = (t) => { let a = 0; let z = count; while (a < z) { const m = (a + z) >> 1; if (sec(m) < t) a = m + 1; else z = m; } return a; };
    return {
      dur: sec(count),
      async slice(t0, t1) {
        const a = index(t0); const z = index(t1); if (z - a < 20) return null;
        let total = 0; for (let i = a; i < z; i++) total += sizeOf(i) + 7;
        const out = new Uint8Array(total); let w = 0;
        for (let i = a; i < z;) { // o som vem aos bocadinhos no meio da imagem: lê blocos grandes em vez de milhares de pedaços
          let j = i; const from = pos[i]; let end = from;
          while (j < z && pos[j] >= end && pos[j] - end < 65536 && pos[j] - from < 8e6) { end = pos[j] + sizeOf(j); j++; }
          const raw = new Uint8Array(await blob.slice(from, end).arrayBuffer());
          for (; i < j; i++) { // cabeçalho ADTS: assim o browser descodifica cada troço sozinho
            const n = sizeOf(i); const L = n + 7; const r = pos[i] - from;
            out.set([0xff, 0xf1, 0x40 | (freq << 2) | (chan >> 2), ((chan & 3) << 6) | (L >> 11), (L >> 3) & 255, ((L & 7) << 5) | 31, 0xfc], w);
            out.set(raw.subarray(r, r + n), w + 7); w += L;
          }
        }
        return { t: sec(a), bytes: out };
      },
    };
  }
  return null;
}

// passa-banda 300–3000 Hz e energia por décimo de segundo
export function fillEnv(env, pcm, rate, t) {
  const bq = (f, high) => { const w = (2 * Math.PI * f) / rate; const al = Math.sin(w) / Math.SQRT2; const c = Math.cos(w); const a0 = 1 + al; const k = high ? (1 + c) / 2 : (1 - c) / 2; return [k / a0, (high ? -2 : 2) * k / a0, k / a0, (-2 * c) / a0, (1 - al) / a0]; };
  const H = bq(300, true); const L = bq(3000, false); let a1 = 0; let a2 = 0; let b1 = 0; let b2 = 0; let c1 = 0; let c2 = 0;
  const step = rate / HZ; let slot = Math.ceil(t * HZ); let next = (slot / HZ - t) * rate; let sum = 0; let n = 0; let open = false;
  for (let i = 0; i < pcm.length; i++) {
    const x = pcm[i]; const y = H[0] * x + H[1] * a1 + H[2] * a2 - H[3] * b1 - H[4] * b2; a2 = a1; a1 = x;
    const z = L[0] * y + L[1] * b1 + L[2] * b2 - L[3] * c1 - L[4] * c2; b2 = b1; b1 = y; c2 = c1; c1 = z;
    if (i >= next) { if (open && slot >= 0 && slot < env.length) env[slot] = Math.log(Math.sqrt(sum / n) * 32768 + 20); if (open) slot++; open = true; sum = 0; n = 0; next += step; }
    sum += z * z; n++;
  }
}

/**
 * Som de um ficheiro MP4 em troços de 1 minuto, espalhados pelo filme: onPart(env, parte lida) é chamado a 25% e no fim.
 * Devolver true em still() mantém a leitura; false para (o utilizador mudou de vídeo).
 */
export async function envFromFile(blob, still, onPart) {
  const mp4 = await openMp4(blob); if (!mp4 || !(mp4.dur > 60)) return null;
  const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext; let ctx;
  for (const r of [8000, 16000, 44100]) { try { ctx = new Ctx(1, 1, r); break; } catch { /* ritmo não suportado */ } }
  if (!ctx) return null;
  const env = new Float32Array(Math.ceil(mp4.dur * HZ)).fill(NaN); const n = Math.ceil(mp4.dur / 60); const order = [];
  for (let s = 0; s < 4; s++) for (let i = s; i < n; i += 4) order.push(i);
  const first = Math.ceil(n / 4); let good = 0;
  for (let k = 0; k < order.length; k++) {
    if (!still()) return null;
    const part = await mp4.slice(order[k] * 60, order[k] * 60 + 60.5);
    if (part) {
      try { const b = await ctx.decodeAudioData(part.bytes.buffer); const L = b.getChannelData(0); const pcm = b.numberOfChannels > 1 ? b.getChannelData(1).map((x, i) => (x + L[i]) / 2) : L; fillEnv(env, pcm, b.sampleRate, part.t); good++; } catch { if (k > 3 && !good) return null; }
    }
    if (k + 1 === first && good) await onPart?.(env);
  }
  return good > n / 2 ? env : null;
}
