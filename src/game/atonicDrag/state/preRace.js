// AtonicDrag — PRÉ-CORRIDA (burnout + staging), antes do sinal verde. Só regras e números (sem desenho), para afinar aqui.
//
// BURNOUT ESTÁTICO = jogo de controlo da barra, na própria linha de partida (é ela a zona de burnout; o carro nunca
// avança antes do verde). Regras exatas, sem aleatoriedade, iguais para o jogador e para a IA
// (temperatura 0..1 = 20..110 °C, começa em 0 = 20 °C):
//   1. a acelerar (traseiras a patinar) a barra SOBE: heatRate/s fora da IDEAL, idealRate/s dentro dela;
//   2. sem acelerar a barra DESCE: coolRate/s fora da IDEAL, idealRate/s dentro dela (nunca abaixo de 20 °C);
//      o jogador estabiliza a barra na IDEAL a dar toques no acelerador;
//   3. com readySec seguidos dentro da IDEAL fica VERDE (READY = pronto/alinhado). Os dois prontos → contagem
//      Amarelo → Amarelo → Verde. O controlo da barra continua durante os amarelos;
//   4. no instante da LUZ VERDE do semáforo: barra abaixo da IDEAL (frio) ou acima (vermelho, aceleração excessiva) =
//      +launchPenalty s no arranque (o carro sai exatamente esse tempo mais tarde); dentro da IDEAL = sem penalização.
// Fases do carro (car.pre): 'ready' parado na linha, a controlar a barra · 'staged' ficou READY (continua a controlar)
// · 'go' depois do verde. Quando o rival fica pronto, o jogador tem stageLimitSec para ficar READY; se não, fica pronto
// como está e a contagem começa. Queima de largada (vermelho): em MANUAL, + depois de ficar pronto e antes do verde.

export const PRE_RACE = {
  // temperatura dos pneus (0..1) e conversão para °C
  ambientC: 20, // 0.0
  maxC: 110, // 1.0
  heatRate: 0.35, // por segundo a acelerar, fora da IDEAL (20 → 83 °C em 2,0 s)
  coolRate: 0.25, // por segundo sem acelerar, fora da IDEAL
  idealRate: 0.1, // por segundo dentro da IDEAL, a subir ou a descer (atravessa-a em 1,5 s)
  readySec: 1, // tempo seguido dentro da IDEAL para ficar VERDE (READY)
  launchPenalty: 0.01, // s: barra fora da IDEAL na luz verde
  // zonas da barra
  cold: 0.4, // abaixo: COLD; até à IDEAL: WARMING UP
  ideal: [0.7, 0.85], // zona IDEAL (83–96,5 °C)
  hot: 0.92, // só a cor da barra (laranja → vermelho); acima da IDEAL já é sobreaquecido
  // burnout e alinhamento
  stageLimitSec: 10, // depois de o rival estar pronto, o jogador tem este tempo para ficar pronto (senão arranca como está)
  stageHoldSec: 0.8, // tempo entre os dois carros alinhados e o primeiro amarelo
  lightSec: 1, // cada amarelo fica aceso este tempo; depois o verde
  // adversário
  botStartSec: 1, // começa o burnout este tempo depois de abrir a corrida
  botHoldSec: 1, // fica pronto depois deste tempo seguido junto à sua temperatura alvo (±0,03)
  botBand: 0.012, // controlo da IA: acelera abaixo de alvo − banda, solta acima de alvo + banda
  // efeitos (ecrã)
  wobbleDeg: 0.35, // oscilação da traseira no burnout (graus)
  squatDeg: 0.4, // traseira a baixar com a potência (graus)
  shakePx: 1.6, // tremor da câmara no burnout intenso (px do jogo)
  tempBarFadeSec: 0.6, // a barra de temperatura desaparece este tempo depois do verde
};

const clamp01 = (v) => Math.max(0, Math.min(1, v));

/** estado do burnout estático de um carro (guardado no carro) */
export const burnState = () => ({ temp: 0, idealT: 0, ready: false });

/** um passo de dt s da barra: gas = a acelerar (sobe) ou não (desce). Divide o passo nas fronteiras da IDEAL (exato). */
export function heatStep(c, dt, gas, P = PRE_RACE) {
  const [i0, i1] = P.ideal; let left = dt;
  for (let k = 0; k < 4 && left > 1e-12; k++) {
    const inIdeal = c.temp >= i0 && c.temp <= i1;
    const rate = inIdeal ? P.idealRate : gas ? P.heatRate : P.coolRate;
    let edge; // próxima fronteira no sentido do movimento
    if (gas) edge = c.temp < i0 ? i0 : c.temp <= i1 ? i1 + 1e-9 : 1;
    else edge = c.temp > i1 ? i1 : c.temp >= i0 ? i0 - 1e-9 : 0;
    const h = Math.min(left, Math.abs(edge - c.temp) / rate);
    c.temp = Math.max(0, Math.min(1, c.temp + (gas ? rate : -rate) * h));
    if (inIdeal) { c.idealT += h; if (c.idealT >= P.readySec - 1e-9) c.ready = true; } else c.idealT = 0;
    left -= h;
  }
  if (c.temp < i0 || c.temp > i1) c.idealT = 0;
}
/** penalização do arranque, em s, pela barra no instante da luz verde: 0 dentro da IDEAL, launchPenalty fora */
export const launchPenaltyOf = (c, P = PRE_RACE) => (c.temp < P.ideal[0] - 1e-9 || c.temp > P.ideal[1] + 1e-9 ? P.launchPenalty : 0);

/** zona da temperatura: 'cold' | 'warm' | 'ideal' | 'over' */
export function tyreZone(t, P = PRE_RACE) {
  if (t < P.cold) return 'cold';
  if (t < P.ideal[0]) return 'warm';
  if (t <= P.ideal[1]) return 'ideal';
  return 'over';
}
export const tempC = (t, P = PRE_RACE) => Math.round(P.ambientC + (P.maxC - P.ambientC) * clamp01(t));
