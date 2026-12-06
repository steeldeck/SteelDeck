// AtomicDrag — nitro (Parte 5). Carga total de N2O em % da duração da corrida: LV0 0% (sem nitro), LV1 10%, LV2 15%,
// LV3 20%, LV4 25%, LV5 30%. totalNitroDurationSec = baseRaceDurationSec × (nitroDurationPercent / 100).
// Cada toque em N2O dá 3 s de impulso enquanto houver carga; a barra gasta-se na proporção do tempo ativo.
export const NITRO_PERCENT = [0, 10, 15, 20, 25, 30];
export const NITRO_BOOST_SEC = 3;
export const NITRO_SPEED_BOOST = 0.2; // +20% de potência enquanto o impulso está ativo
// duração de referência da corrida (Parte 7): o carro base de origem, em AUTO, faz o 1/4 de milha em ~14 s
// (state/race.js: simulate('z')) → LV1 1,4 s · LV2 2,1 s · LV3 2,8 s · LV4 3,5 s · LV5 4,2 s de N2O
export const BASE_RACE_SEC = 14;

export const nitroPercent = (lv) => NITRO_PERCENT[Math.max(0, Math.min(5, Math.round(lv || 0)))];
export const nitroTotalSec = (lv, baseRaceDurationSec = BASE_RACE_SEC) => baseRaceDurationSec * (nitroPercent(lv) / 100);

/** carga de nitro de uma corrida: activate() no botão N2O, update(dt) em cada frame, fraction (0..1) para a barra */
export function createNitro(level, baseRaceDurationSec = BASE_RACE_SEC) {
  const total = nitroTotalSec(level, baseRaceDurationSec);
  let left = total; let active = 0;
  return {
    total,
    get enabled() { return total > 0; },
    get left() { return left; },
    get fraction() { return total > 0 ? left / total : 0; },
    get active() { return active > 0; },
    /** liga 3 s de impulso (ou o que restar); não faz nada sem carga ou com um impulso já ativo */
    activate() { if (active > 0 || left <= 0) return false; active = Math.min(NITRO_BOOST_SEC, left); return true; },
    update(dt) {
      if (active <= 0) return;
      const used = Math.min(dt, active, left); active -= used; left -= used;
      if (left <= 1e-6) { left = 0; active = 0; }
    },
    reset() { left = total; active = 0; },
  };
}
