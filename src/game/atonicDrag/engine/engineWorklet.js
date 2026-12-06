// AtonicDrag — AudioWorkletProcessor do motor (síntese física por ordem de ignição). Carregado por Blob URL
// (engine/carAudioEngine.js), por isso é um texto: funciona sem configurar o bundler e sem pedidos de rede.
//
// Por amostra:
//   cambota      ângulo 0..720° que avança (rpm / 60) × 360 / sampleRate (a rotação é suavizada dentro do worklet)
//   ignições     ao passar o ângulo de cada cilindro dispara um pulso assimétrico (ataque rápido + decaimento
//                exponencial) com jitter de amplitude e de timing (novo em cada ciclo) — cada explosão é diferente
//   dois troços  saída 0 = Low/Mid (pulsos largos, corpo), saída 1 = High (pulsos curtos + ressonância metálica,
//                saturados); ruído rosa de combustão modulado pelo envelope dos pulsos
//   escape       filtro pente (tubo) com realimentação em cada troço
//   corte        limiter = 1: a ignição é CORTADA a lim.hz (os pulsos deixam de existir nessa fração do ciclo) e a
//                rotação cai e volta; corre na fase contínua da cambota → loop infinito sem recomeçar
//   estalos      nos cortes (probabilidade lim.pops) e por mensagem { pop: n } (mudanças); { stop: 1 } termina
// Parâmetros (k-rate): rpm (rotação real do motor), throttle 0..1, limiter 0/1, burst (rpm alvo rápido 0/1).
export const ENGINE_WORKLET = String.raw`
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
class AdEngine extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 900, minValue: 0, maxValue: 20000, automationRate: 'k-rate' },
      { name: 'throttle', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'limiter', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'fast', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }
  constructor(o) {
    super();
    const c = o.processorOptions; this.c = c;
    this.ang = 0; this.rpm = c.idle; this.thr = 0; this.alive = true;
    this.fa = c.fires.map((f) => ((f[0] % 720) + 720) % 720); this.fw = c.fires.map((f) => f[1]);
    this.seed = 1 + Math.floor(Math.random() * 2147483000);
    this.ja = this.fa.slice(); this.jitter();
    this.P = []; this.pops = []; this.cutPh = 0; this.cutting = false;
    this.b0 = 0; this.b1 = 0; this.b2 = 0; this.lopePh = 0;
    this.dcL = 0; this.dcLx = 0; this.dcH = 0; this.dcHx = 0;
    const D = (ms) => Math.max(2, Math.round((ms * sampleRate) / 1000));
    this.cbL = new Float32Array(D(c.comb.ms)); this.cbH = new Float32Array(D(c.comb.ms * 0.71)); this.iL = 0; this.iH = 0;
    this.port.onmessage = (e) => {
      const d = e.data || {};
      if (d.stop) { this.alive = false; return; }
      if (d.pop) for (let i = 0; i < d.pop; i++) this.pops.push({ t: -i * 0.075 - this.rnd() * 0.03, a: (d.amp || 1) * (0.7 + 0.3 * this.rnd()), ph: 0 });
    };
  }
  rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  jitter() {
    const j = this.c.jitter.deg;
    for (let i = 0; i < this.fa.length; i++) { let x = this.fa[i] + (this.rnd() * 2 - 1) * j; if (x < 0) x += 720; if (x >= 720) x -= 720; this.ja[i] = x; }
  }
  fire(k) {
    const c = this.c; const degSec = Math.max(60, this.rpm) * 6; // graus por segundo
    const a = this.fw[k] * (1 + (this.rnd() * 2 - 1) * c.jitter.amp) * (0.6 + 0.4 * this.thr);
    const dec = clamp(c.low.decDeg / degSec, c.low.decMin / 1000, c.low.decMax / 1000);
    this.P.push({ t: 0, a, att: c.low.attMs / 1000, dec });
    if (this.P.length > 32) this.P.shift();
  }
  process(inputs, outputs, params) {
    const out = outputs[0]; const L = out[0]; const Hc = out[1] || out[0]; const n = L.length;
    const c = this.c; const sr = sampleRate; const dt = 1 / sr;
    const rpmIn = params.rpm[0]; const thrIn = params.throttle[0]; const limOn = params.limiter[0] > 0.5; const fast = params.fast[0] > 0.5;
    const kr = 1 - Math.exp(-1 / (sr * (limOn ? 0.012 : fast ? 0.09 : 0.035)));
    const kt = 1 - Math.exp(-1 / (sr * 0.03));
    const hDec = c.high.decMs / 1000; const hAtt = 0.00012;
    const lopeA = c.lope.depth; const lopeHz = c.lope.hz;
    for (let i = 0; i < n; i++) {
      this.thr += (thrIn - this.thr) * kt;
      // corte de giro: ignição cortada numa fração de cada período de 1 / lim.hz
      let target = rpmIn; let cut = false;
      if (limOn) {
        this.cutPh += c.lim.hz / sr; if (this.cutPh >= 1) this.cutPh -= 1;
        cut = this.cutPh < c.lim.duty;
        if (cut && !this.cutting && this.rnd() < c.lim.pops) this.pops.push({ t: 0.002, a: 0.5 + 0.5 * this.rnd(), ph: 0 });
        target = c.red * (cut ? 1 - c.lim.dip : 1.004);
      }
      this.cutting = cut;
      this.rpm += (target - this.rpm) * kr;
      // cambota
      const a0 = this.ang; const a1 = a0 + this.rpm * 6 * dt;
      for (let k = 0; k < this.ja.length; k++) { let x = this.ja[k]; if (x <= a0) x += 720; if (x <= a1 && !cut) this.fire(k); }
      if (a1 >= 720) { this.ang = a1 - 720; this.jitter(); } else this.ang = a1;
      // pulsos
      let lo = 0; let hi = 0; let env = 0;
      for (let p = this.P.length - 1; p >= 0; p--) {
        const q = this.P[p]; const t = (q.t += dt);
        const el = t < q.att ? t / q.att : Math.exp(-(t - q.att) / q.dec);
        const eh = t < hAtt ? t / hAtt : Math.exp(-(t - hAtt) / hDec);
        lo += q.a * el; env += q.a * el;
        hi += q.a * (eh + c.high.ring * Math.sin(TAU * c.high.ringHz * t) * Math.exp(-t / c.high.ringDec));
        if (t > q.att + q.dec * 8 && t > 0.01) this.P.splice(p, 1);
      }
      // ruído rosa de combustão, modulado pelos pulsos
      const w = this.rnd() * 2 - 1;
      this.b0 = 0.99765 * this.b0 + w * 0.099046; this.b1 = 0.963 * this.b1 + w * 0.2965164; this.b2 = 0.57 * this.b2 + w * 1.0526913;
      const pink = (this.b0 + this.b1 + this.b2 + w * 0.1848) * 0.18;
      const nz = pink * env * c.noiseMix * 2.2 + (cut ? pink * 0.04 : 0);
      // estalos do escape (burst de ruído com queda de tom)
      let pop = 0;
      for (let p = this.pops.length - 1; p >= 0; p--) {
        const q = this.pops[p]; q.t += dt; if (q.t <= 0) continue;
        const f = 180 + 900 * Math.exp(-q.t * 35); q.ph += (TAU * f) / sr;
        pop += q.a * Math.exp(-q.t / 0.014) * (0.55 * Math.sin(q.ph) + 0.9 * (this.rnd() * 2 - 1));
        if (q.t > 0.09) this.pops.splice(p, 1);
      }
      // lope: irregularidade só em baixas
      let lope = 1;
      if (lopeA > 0) {
        this.lopePh += lopeHz / sr; if (this.lopePh >= 1) this.lopePh -= 1;
        const fr = clamp((this.rpm - c.idle) / (c.red - c.idle), 0, 1);
        lope = 1 - lopeA * Math.max(0, 1 - fr * 4) * (0.5 + 0.5 * Math.sin(TAU * this.lopePh));
      }
      let yl = (lo + nz * 0.6) * lope;
      let yh = Math.tanh((hi + nz) * c.high.drive * (0.55 + 0.8 * this.thr)) * lope + pop * 0.9;
      // tubo de escape: pente com realimentação
      const vl = yl + c.comb.fb * this.cbL[this.iL]; this.cbL[this.iL] = vl; this.iL = (this.iL + 1) % this.cbL.length;
      const vh = yh + c.comb.fb * this.cbH[this.iH]; this.cbH[this.iH] = vh; this.iH = (this.iH + 1) % this.cbH.length;
      yl = vl * (1 - c.comb.fb * 0.6); yh = vh * (1 - c.comb.fb * 0.6);
      // tira a componente contínua (os pulsos são só positivos)
      this.dcL = yl - this.dcLx + 0.9985 * this.dcL; this.dcLx = yl;
      this.dcH = yh - this.dcHx + 0.995 * this.dcH; this.dcHx = yh;
      L[i] = this.dcL * 0.45; Hc[i] = this.dcH * 0.45;
    }
    return this.alive;
  }
}
registerProcessor('ad-engine', AdEngine);
`;
