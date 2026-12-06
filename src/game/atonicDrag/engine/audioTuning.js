// AtonicDrag — parâmetros de mistura dos sons dos carros, num só sítio para afinar o equilíbrio à mão.
// Volumes em ganho linear (1 = sem alteração), frequências em Hz, tempos em segundos, reduções em dB.
export const TUNING = {
  // master
  masterLimitDb: -3, // limitador do master: acima disto comprime (ratio 20:1)
  // motor
  engineVolume: 0.55, // volume geral do motor
  engineFadeInSec: 2.0, // o motor entra devagar (frio, a carburar) ao entrar na corrida
  engineIdleLevel: 0.45, // volume no ralenti em relação ao corte de giro (sobe com a rotação)
  // nitro (N2O)
  nitroVolume: 0.5, // volume geral do nitro
  nitroHighPassFreq: 700, // HPF do canal do nitro: tira os graves (o motor fica com 80–600 Hz)
  engineDuckAmount: 2.5, // dB que o motor baixa enquanto o nitro sopra
  engineDuckPunchDb: 7, // dB do corte rápido no impacto da ignição
  engineDuckPunchSec: 0.15, // duração desse corte
  nitroWhistleHz: 2400, // assobio da sustentação (sobe até +25 % com a velocidade)
  nitroBlowoffSec: 0.45, // duração do "tsssh" do fim
  // turbo
  turboChirpVolume: 0.35, // o "grilo" (flutter / stu-tu-tu) ao levantar o pé ou trocar de mudança com pressão
  turboWhistleVolume: 0, // assobio contínuo do turbo a encher (0 = desligado: só o grilo)
};
