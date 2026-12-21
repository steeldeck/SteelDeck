// IronWave — noticiário de hora a hora (a seguir ao sinal horário), ao estilo de um jornal de rádio:
// saudação com a hora e a data, Nacional e Sociedade, Ciência e Tecnologia, Política, Economia e a região do utilizador.
// Fonte: data/noticias.json (o mesmo da aba NOTÍCIAS, atualizado de hora a hora pelo GitHub Actions).
// Com uma IA configurada no Assistente (Claude, Gemini, NVIDIA…), o texto é redigido por ela a partir destas notícias
// (sem inventar factos). Sem IA, monta-se um noticiário mais simples com o título e o resumo de cada notícia.

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// ordem de leitura e palavras de cada secção (texto já sem acentos); a 1.ª secção que bater fica com a notícia
// notícias de outros países (só entram se também falarem de Portugal)
export const FOREIGN = /\b(mocambic\w*|brasil\w*|angol\w*|eua|estados unidos|trump|ucrani\w*|russ\w*|putin|israel\w*|gaza|palestin\w*|irao|china|chines\w*|espanh\w*|franc[ae]s\w*|alemanha|alema\w*|italia\w*|reino unido|britanic\w*|venezuel\w*|cabo verde|guine)\b/;
export const isForeign = (txt) => FOREIGN.test(txt) && !/\b(portug\w*|lisboa|porto|braga)\b/.test(txt);

export const NEWS_SECTIONS = [
  { id: 'politica', label: 'Política', re: /\b(governo|ministr\w*|parlamento|assembleia da republica|deputad\w*|partido|psd|ps\b|chega|iniciativa liberal|livre\b|bloco de esquerda|pcp|cds|pan\b|autarqu\w*|camara municipal|presidente da camara|presidente da republica|belem|eleic\w*|orcamento do estado|primeiro-ministro|ministerio|veto|promulg\w*)\b/ },
  { id: 'economia', label: 'Economia', re: /\b(econom\w*|financ\w*|empresa\w*|mercado\w*|bolsa|psi\b|emprego|desemprego|salari\w*|inflac\w*|bce|banco\w*|banca|impost\w*|irs|iva|pib|exporta\w*|investimento|euribor|credito|habitac\w*|rendas?|combustive\w*|precos?|gasoleo|gasolina|negocio|milhoes de euros)\b/ },
  { id: 'ciencia', label: 'Ciência e Tecnologia', re: /\b(cienc\w*|cientist\w*|investigac\w*|investigador\w*|tecnolog\w*|digital|inteligencia artificial|ia\b|espac\w*|aeroespacial|satelite\w*|nasa|esa\b|startup\w*|internet|software|robot\w*|descoberta|inovac\w*|telemove\w*|computador\w*)\b/ },
  { id: 'nacional', label: 'Nacional e Sociedade', re: /./ }, // o resto: país, saúde, educação, justiça, ambiente, quotidiano
];

const READ_KEY = 'iw_noticias_lidas';
function readSeen() { try { const o = JSON.parse(localStorage.getItem(READ_KEY) || '{}'); const t = Date.now(); return Object.fromEntries(Object.entries(o).filter(([, v]) => t - v < 2 * 864e5)); } catch { return {}; } }
function saveSeen(o) { try { localStorage.setItem(READ_KEY, JSON.stringify(o)); } catch { /* sem armazenamento */ } }
const clean = (x) => String(x || '').replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '').replace(/\s+/g, ' ').trim();
const dot = (x) => clean(x).replace(/([^.!?…])$/, '$1.');
const DISTRICT = { AVR: 'Aveiro', BJA: 'Beja', BRG: 'Braga', BGC: 'Bragança', CBO: 'Castelo Branco', CBR: 'Coimbra', EVR: 'Évora', FAR: 'Faro', GDA: 'Guarda', LRA: 'Leiria',
  LSB: 'Lisboa', PTG: 'Portalegre', PTO: 'Porto', STM: 'Santarém', STB: 'Setúbal', VCT: 'Viana do Castelo', VRL: 'Vila Real', VIS: 'Viseu', ACORES: 'Açores', MADEIRA: 'Madeira' };

async function userDistrict() {
  try {
    const { getLoc } = await import('../../location');
    const a = getLoc()?.area || '';
    const k = /^A[OC]/.test(a) ? 'ACORES' : /^M[CP]/.test(a) ? 'MADEIRA' : a;
    return DISTRICT[k] ? k : 'BRG';
  } catch { return 'BRG'; }
}

/** Notícias novas (não lidas nas últimas 48 h), separadas por secção, mais a região do utilizador. */
async function gather({ perSection = 3, regional = 3, maxAgeH = 8 } = {}) {
  let data = null;
  try { data = await fetch(`data/noticias.json?t=${Math.floor(Date.now() / 600000)}`).then((r) => (r.ok ? r.json() : null)); } catch { data = null; }
  const pt = data?.countries?.PT || {};
  const now = Date.now(); const seen = readSeen();
  const fresh = (l) => (l || []).filter((n) => n.title && !seen[n.url || n.title] && (!n.date || now - n.date < maxAgeH * 3600e3)).sort((a, b) => (b.date || 0) - (a.date || 0));
  const sections = NEWS_SECTIONS.map((s) => ({ ...s, items: [] }));
  for (const n of fresh(pt.national)) {
    const x = norm(`${n.title} ${n.summary || ''}`);
    if (isForeign(x)) continue;
    const s = sections.find((q) => q.re.test(x));
    if (s.items.length < perSection) s.items.push(n);
  }
  const dk = await userDistrict();
  const taken = new Set(sections.flatMap((s) => s.items.map((n) => n.url || n.title)));
  const region = fresh((pt.regions || {})[dk]).filter((n) => !taken.has(n.url || n.title)).slice(0, regional);
  return { sections: sections.filter((s) => s.items.length), region, regionName: DISTRICT[dk], seen, now };
}
function markRead({ sections, region, seen, now }) {
  for (const n of [...sections.flatMap((s) => s.items), ...region]) seen[n.url || n.title] = now;
  saveSeen(seen);
}

// hora e data por extenso, em Lisboa
function when() {
  const d = new Date(); const tz = 'Europe/Lisbon';
  const hh = Number(new Intl.DateTimeFormat('pt-PT', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(d));
  const mm = new Intl.DateTimeFormat('pt-PT', { timeZone: tz, minute: '2-digit' }).format(d).padStart(2, '0');
  const wd = new Intl.DateTimeFormat('pt-PT', { timeZone: tz, weekday: 'long' }).format(d);
  const day = new Intl.DateTimeFormat('pt-PT', { timeZone: tz, day: 'numeric', month: 'long', year: 'numeric' }).format(d);
  const greet = hh < 6 || hh >= 20 ? 'muito boa noite' : hh < 13 ? 'muito bom dia' : 'muito boa tarde';
  return { greet, hora: `${hh}h${mm === '00' ? '' : mm}`, wd: wd.replace(/-feira$/, '-feira'), day, wdShort: wd };
}

// ---------- texto sem IA ----------
function templateText(g) {
  const w = when();
  const lines = [`Olá, ${w.greet}! São ${w.hora} desta ${w.wd}, ${w.day}. Este é o noticiário da IronWave, com o que marca a atualidade em Portugal e na região de ${g.regionName}.`];
  for (const s of g.sections) {
    lines.push(`${s.label}.`);
    s.items.forEach((n, i) => lines.push(`${i ? 'E ainda: ' : ''}${dot(n.title)} ${n.summary && n.summary.length > 12 ? dot(n.summary) : ''}`.trim()));
  }
  if (g.region.length) {
    lines.push(`Por ${g.regionName}.`);
    g.region.forEach((n) => lines.push(`${dot(n.title)} ${n.summary && n.summary.length > 12 ? dot(n.summary) : ''}`.trim()));
  }
  lines.push('E é assim que fechamos esta edição das notícias. Voltamos dentro de instantes com mais música. Mantenha-se sintonizado!');
  return lines.join('\n');
}

// ---------- texto redigido pela IA do Assistente ----------
async function aiText(g) {
  let mods;
  try { mods = await Promise.all([import('../../lib/ai/config'), import('../../lib/ai/providers')]); } catch { return null; }
  const [{ activeProvider }, { streamChat }] = mods;
  const act = activeProvider && activeProvider();
  if (!act) return null;
  const w = when();
  const fmt = (n) => `- ${clean(n.title)}${n.summary ? ` — ${clean(n.summary)}` : ''} (${clean(n.source)})`;
  const notes = [
    ...g.sections.map((s) => `### ${s.label}\n${s.items.map(fmt).join('\n')}`),
    g.region.length ? `### Região de ${g.regionName}\n${g.region.map(fmt).join('\n')}` : '',
  ].filter(Boolean).join('\n\n');
  const system = [
    'És o locutor do noticiário da rádio IronWave (1923 AM), uma rádio portuguesa com estética retro.',
    'Escreves o texto que vai ser LIDO EM VOZ ALTA por uma voz sintetizada, em português de Portugal, num tom caloroso e dinâmico de jornal de rádio.',
    'Regras: usa SÓ os factos das notícias fornecidas (não inventes números, nomes nem citações); não acrescentes opiniões;',
    'sem markdown, sem asteriscos, sem emojis, sem indicações de cena entre parênteses; escreve os títulos das secções numa linha própria e sozinhos;',
    'frases curtas e claras; números e horas por extenso quando ajudar a leitura.',
  ].join(' ');
  const prompt = [
    `Hora: ${w.hora} de ${w.wd}, ${w.day}. Região do ouvinte: ${g.regionName}.`,
    'Escreve o noticiário com esta estrutura:',
    `1) Saudação ("Olá, ${w.greet}! São ${w.hora} desta ${w.wd}, ${w.day}.") e uma frase de abertura que fale de Portugal e da região de ${g.regionName};`,
    '2) as secções que tiverem notícias, por esta ordem e com estes títulos: Nacional e Sociedade, Ciência e Tecnologia, Política, Economia — junta em cada secção as notícias da região que lhe pertençam, ou faz uma secção própria para a região;',
    '3) fecho curto ("E é assim que fechamos esta edição… Mantenha-se sintonizado…").',
    'Entre 300 e 450 palavras no total. Liga as notícias com transições naturais de rádio.',
    '',
    'NOTÍCIAS:',
    notes,
  ].join('\n');
  try {
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 60000);
    const r = await streamChat(act.id, act.cfg, { system, messages: [{ role: 'user', content: prompt }], onText: () => {}, signal: ctl.signal }).finally(() => clearTimeout(tm));
    const txt = String(r?.text || '').replace(/[*#_`>]/g, '').replace(/\([^)]*(música|som|indicativo|jingle)[^)]*\)/gi, '').trim();
    return txt.length > 200 ? txt : null;
  } catch { return null; }
}

/**
 * Prepara o noticiário desta hora. Devolve null se não houver notícias novas.
 * @returns {Promise<{ text: string, byAi: boolean } | null>}
 */
export async function buildNewscast() {
  const g = await gather();
  if (!g.sections.length && !g.region.length) return null;
  const ai = await aiText(g);
  markRead(g);
  return { text: ai || templateText(g), byAi: !!ai };
}
