// AtomicDrag — nitro (N2O). Configuração e depósito de uma corrida de 400 m.
// O depósito começa sempre a 100 % em cada corrida (createNitro → nova corrida, reset() → recomeçar) e não regenera.
// Gasta-se só enquanto o N2O está ativo: drainRate = 100 / duração do nível (%/s). Sem a peça (nível 0) não há nitro.
// Ativo = tecla/botão N2O premido + depósito > 0 + carro em movimento/a acelerar e engatado (quem chama decide
// estas duas últimas: ver screens/race.js). Larga a tecla ou o depósito chega a 0 % → para logo.
// O impulso (power, 0..1) entra e sai de forma suave (FADE_IN_SEC / FADE_OUT_SEC) para não dar saltos bruscos.

/** tudo o que se afina no nitro está aqui */
export const NITRO = {
  SPEED_BOOST: 0.25, // +25 % de aceleração (e, com ela, velocidade) enquanto o N2O está ativo
  RPM_BOOST: 0.25, // +25 % na rotação mostrada (o ponteiro sobe com o impulso; nunca passa do corte de giro)
  LEVEL_DURATIONS: { 1: 0.5, 2: 0.875, 3: 1.25, 4: 1.625, 5: 2.0 }, // s para gastar o depósito inteiro em cada nível
  FADE_IN_SEC: 0.08, // entrada do impulso (rápida, mas sem teletransporte)
  FADE_OUT_SEC: 0.15, // saída do impulso (a velocidade ganha mantém-se; só deixa de haver força extra)
};
export const NITRO_SPEED_BOOST = NITRO.SPEED_BOOST;
export const NITRO_LEVEL_DURATIONS = NITRO.LEVEL_DURATIONS;

const lvOf = (lv) => Math.max(0, Math.min(5, Math.round(lv || 0)));
/** duração do depósito (s) no nível; 0 = sem nitro */
export const nitroDuration = (lv) => NITRO_LEVEL_DURATIONS[lvOf(lv)] || 0;
/** consumo (% por segundo) no nível */
export const nitroDrainRate = (lv) => (nitroDuration(lv) > 0 ? 100 / nitroDuration(lv) : 0);

/**
 * depósito de nitro de uma corrida:
 *   update(dt, want)  em cada passo: want = o jogador/IA quer nitro e as condições do carro deixam
 *   active            está a gastar agora · power (0..1) impulso suavizado para a física
 *   fraction (0..1)   para a barra azul N2O · tank (0..100 %) · reset() volta a 100 %
 */
export function createNitro(level) {
  const duration = nitroDuration(level);
  const drainRate = duration > 0 ? 100 / duration : 0;
  let tank = 100; let active = false; let power = 0;
  return {
    level: lvOf(level), duration, drainRate,
    get enabled() { return duration > 0; },
    get tank() { return tank; },
    get fraction() { return duration > 0 ? tank / 100 : 0; },
    get active() { return active; },
    get power() { return power; },
    update(dt, want) {
      active = !!want && duration > 0 && tank > 0;
      if (active) { tank = Math.max(0, tank - drainRate * dt); if (tank <= 1e-9) { tank = 0; active = false; } }
      const tau = active ? NITRO.FADE_IN_SEC : NITRO.FADE_OUT_SEC;
      power += ((active ? 1 : 0) - power) * (1 - Math.exp(-dt / tau));
      if (power < 1e-3 && !active) power = 0;
    },
    reset() { tank = 100; active = false; power = 0; },
  };
}
