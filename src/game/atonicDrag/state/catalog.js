// AtonicDrag — catálogo da customização: cores, vinis, jantes, néon, estilos de mostrador e preços (Partes 2 e 3).
// Os valores "de origem" (STOCK) são os do carro novo; voltar a STOCK custa $ 0 (exceto a suspensão: $ 400 por qualquer afinação).

export const PRICES = { color: 100, decal: 250, rims: 500, neon: 300, susp: 400, gauge: 1000, gaugeColor: 100 };

/** customização de origem do carro */
export const STOCK = {
  color: '#ffffff', // carroçaria
  rimColor: 'none', // cor das jantes (none = prateado de origem)
  vinyl: 'none', // vinil / decal
  decalColor: 'none', // cor do vinil (none = preto de origem)
  rims: 'none', // modelo de jantes
  neon: 'none',
  suspFront: 0, suspRear: 0, // altura: 0 = STOCK, até -100 (%)
  gaugeStyle: 'STOCK',
  needleColor: 'none', faceColor: 'none', nitroColor: 'none', // none = cores do próprio estilo / N2O ciano
};
export const STOCK_SWATCH = { color: '#ffffff', rimColor: '#c3c7cc', decalColor: '#111111', needleColor: '#ff2a2a', faceColor: '#0b0d10', nitroColor: '#00d2ff' };
export const NITRO_DEFAULT = '#00d2ff';

// grelha 4x3 de pintura (sólidas/metálicas)
export const PAINT = ['#d91e1e', '#f25914', '#ff8c1a', '#f2d81e', '#189a43', '#1f5fe0', '#3cc0e8', '#8a1fd1', '#d9d4cf', '#77797d', '#1d2326', '#d1a030'];
// grelha 4x3 de néon (vibrantes)
export const NEON = ['#e00000', '#e07000', '#dcdc00', '#6fdc00', '#00dc00', '#00dc6a', '#00dcdc', '#0078dc', '#0000dc', '#6a00dc', '#dc00dc', '#dc0070'];

// 14 vinis (recortados do painel DECALS das imagens de referência)
export const DECALS = [
  { id: 'flames', name: 'FLAMES' }, { id: 'splash', name: 'SPLASH' }, { id: 'eyes', name: 'EYES' },
  { id: 'claws', name: 'CLAWS' }, { id: 'dragon', name: 'DRAGON' }, { id: 'swoosh', name: 'SWOOSH' },
  { id: 'blaze', name: 'BLAZE' }, { id: 'retro', name: 'RETRO' }, { id: 'stripes', name: 'STRIPES' },
  { id: 'wings', name: 'WINGS' }, { id: 'panels', name: 'PANELS' }, { id: 'zebra', name: 'ZEBRA' },
  { id: 'checker', name: 'CHECKER' }, { id: 'shark', name: 'SHARK' },
];
// 7 modelos de jantes (além das de origem)
export const RIMS = [
  { id: 'deep5', name: 'RIM 1' }, { id: 'split5', name: 'RIM 2' }, { id: 'mesh', name: 'RIM 3' }, { id: 'dish', name: 'RIM 4' },
  { id: 'twist', name: 'RIM 5' }, { id: 'multi', name: 'RIM 6' }, { id: 'star14', name: 'RIM 7' },
];
// estilos de mostrador: o padrão é grátis; os outros $ 1,000 cada (uma vez)
// (as imagens enviadas: o padrão, as 7 da tira e o do lobo — este com o lobo e as luzes em âmbar em vez de ciano; o antigo
// SMOKE repetia o FLAMES e foi substituído pelo WOLF: quem o tinha passa a ter o WOLF)
export const GAUGE_STYLES = [
  { id: 'STOCK', name: 'STOCK' }, { id: 'FLAMES', name: 'FLAMES' }, { id: 'DRAGON', name: 'DRAGON' }, { id: 'CAT', name: 'CAT' },
  { id: 'CHROME', name: 'CHROME' }, { id: 'CIRCUIT', name: 'CIRCUIT' }, { id: 'STUDS', name: 'STUDS' }, { id: 'VIOLET', name: 'VIOLET' },
  { id: 'WOLF', name: 'WOLF' },
];

/** ids antigos de mostrador → atuais */
export const gaugeId = (id) => (id === 'SMOKE' ? 'WOLF' : id);
export const isHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
export const decalName = (id) => DECALS.find((d) => d.id === id)?.name || 'STOCK';
export const rimName = (id) => RIMS.find((r) => r.id === id)?.name || 'STOCK';
export const gaugeName = (id) => GAUGE_STYLES.find((g) => g.id === id)?.name || 'STOCK';

/** customização válida a partir de um objeto qualquer (o que falta ou não presta fica de origem) */
export function cleanCustomization(c = {}) {
  const hexOr = (v, d) => (isHex(v) ? v.toLowerCase() : d);
  const pct = (v) => Math.max(-100, Math.min(0, Math.round(Number(v) || 0)));
  return {
    color: hexOr(c.color, STOCK.color),
    rimColor: hexOr(c.rimColor, 'none'),
    vinyl: DECALS.some((d) => d.id === c.vinyl) ? c.vinyl : 'none',
    decalColor: hexOr(c.decalColor, 'none'),
    rims: RIMS.some((r) => r.id === c.rims) ? c.rims : 'none',
    neon: hexOr(c.neon, 'none'),
    suspFront: pct(c.suspFront), suspRear: pct(c.suspRear),
    gaugeStyle: GAUGE_STYLES.some((g) => g.id === gaugeId(c.gaugeStyle)) ? gaugeId(c.gaugeStyle) : 'STOCK',
    needleColor: hexOr(c.needleColor, 'none'), faceColor: hexOr(c.faceColor, 'none'), nitroColor: hexOr(c.nitroColor, 'none'),
  };
}

const HEX = (v) => v.toUpperCase();
/**
 * Itens do carrinho: diferenças entre a pré-visualização (draft) e o carro guardado (saved).
 * Cada item: { key, name, detail, price, keys: [campos a repor no X] }
 */
export function cartItems(draft, saved, ownedGauges = ['STOCK']) {
  const out = [];
  const add = (key, name, detail, price, keys) => out.push({ key, name, detail, price, keys });
  if (draft.color !== saved.color) add('paint', 'PAINT', draft.color === STOCK.color ? 'STOCK' : HEX(draft.color), draft.color === STOCK.color ? 0 : PRICES.color, ['color']);
  const rm = draft.rims !== saved.rims; const rc = draft.rimColor !== saved.rimColor;
  if (rm || rc) {
    add('rims', 'RIMS', `${rimName(draft.rims)}${draft.rimColor !== 'none' ? ` · ${HEX(draft.rimColor)}` : ''}`,
      (rm && draft.rims !== 'none' ? PRICES.rims : 0) + (rc && draft.rimColor !== 'none' ? PRICES.color : 0), ['rims', 'rimColor']);
  }
  const dm = draft.vinyl !== saved.vinyl; const dc = draft.decalColor !== saved.decalColor;
  if (dm || dc) {
    add('decal', 'DECAL', `${decalName(draft.vinyl)}${draft.decalColor !== 'none' ? ` · ${HEX(draft.decalColor)}` : ''}`,
      (dm && draft.vinyl !== 'none' ? PRICES.decal : 0) + (dc && draft.decalColor !== 'none' ? PRICES.color : 0), ['vinyl', 'decalColor']);
  }
  if (draft.neon !== saved.neon) add('neon', 'NEON', draft.neon === 'none' ? 'STOCK · NO NEON' : HEX(draft.neon), draft.neon === 'none' ? 0 : PRICES.neon, ['neon']);
  if (draft.suspFront !== saved.suspFront || draft.suspRear !== saved.suspRear) {
    const lbl = (v) => (v === 0 ? 'STOCK' : `${v}%`);
    add('susp', 'SUSPENSION', `FRONT ${lbl(draft.suspFront)} · REAR ${lbl(draft.suspRear)}`, PRICES.susp, ['suspFront', 'suspRear']);
  }
  if (draft.gaugeStyle !== saved.gaugeStyle) {
    const owned = ownedGauges.includes(draft.gaugeStyle);
    add('gauge', 'GAUGE STYLE', `${gaugeName(draft.gaugeStyle)}${owned ? ' · OWNED' : ''}`, owned ? 0 : PRICES.gauge, ['gaugeStyle']);
  }
  [['needleColor', 'NEEDLE COLOR'], ['faceColor', 'GAUGE FACE'], ['nitroColor', 'N2O COLOR']].forEach(([k, name]) => {
    if (draft[k] !== saved[k]) add(k, name, draft[k] === 'none' ? 'STOCK' : HEX(draft[k]), draft[k] === 'none' ? 0 : PRICES.gaugeColor, [k]);
  });
  return out;
}
