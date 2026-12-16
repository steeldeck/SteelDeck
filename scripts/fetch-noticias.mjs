// Recolhe notícias para a aba NOTÍCIAS e grava public/data/noticias.json:
// { generated, global: [...], countries: { PT: { national, regions: { <distrito>: [...] } }, GB|US|ES|BR|…: { national } } }
// Global e nacional vêm dos feeds RSS dos jornais; as regiões portuguesas vêm do Google News (pesquisa por distrito)
// e, em Braga, também do O Minho. Corre no GitHub Actions de hora a hora (o browser não pode ler estes feeds).
import { mkdirSync, writeFileSync } from 'node:fs';

const GN = (q) => `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=pt-PT&gl=PT&ceid=PT:pt-150`;
const GLOBAL = [
  { source: 'RTP', url: 'https://www.rtp.pt/noticias/rss/mundo' },
  { source: 'Notícias ao Minuto', url: 'https://www.noticiasaominuto.com/rss/mundo' },
  { source: 'BBC News', url: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
  { source: 'The Guardian', url: 'https://www.theguardian.com/world/rss' },
];
const NATIONAL = {
  PT: [
    { source: 'RTP', url: 'https://www.rtp.pt/noticias/rss/pais' },
    { source: 'Observador', url: 'https://observador.pt/feed/' },
    { source: 'Notícias ao Minuto', url: 'https://www.noticiasaominuto.com/rss/pais' },
    { source: 'JN', url: 'https://www.jn.pt/rss' },
    { source: 'Google News', url: 'https://news.google.com/rss?hl=pt-PT&gl=PT&ceid=PT:pt-150', gn: true },
  ],
  GB: [{ source: 'BBC News', url: 'https://feeds.bbci.co.uk/news/uk/rss.xml' }, { source: 'The Guardian', url: 'https://www.theguardian.com/uk-news/rss' }],
  US: [{ source: 'NPR', url: 'https://feeds.npr.org/1003/rss.xml' }, { source: 'CBS News', url: 'https://www.cbsnews.com/latest/rss/us' }],
};
// jornais de cada país com RSS próprio (trazem capa; sem capa no RSS vai a og:image da página). O Google News fica só
// para os países sem feed que funcione (os links dele não dão acesso à imagem)
const PRESS = {
  ES: [{ source: 'El País', url: 'https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/portada' }, { source: '20minutos', url: 'https://www.20minutos.es/rss/' }],
  BR: [{ source: 'g1', url: 'https://g1.globo.com/rss/g1/' }, { source: 'Folha', url: 'https://feeds.folha.uol.com.br/emcimadahora/rss091.xml' }, { source: 'CNN Brasil', url: 'https://www.cnnbrasil.com.br/feed/' }],
  FR: [{ source: 'Le Monde', url: 'https://www.lemonde.fr/rss/une.xml' }, { source: 'France 24', url: 'https://www.france24.com/fr/france/rss' }],
  DE: [{ source: 'DW', url: 'https://rss.dw.com/xml/rss-de-all' }, { source: 'tagesschau', url: 'https://www.tagesschau.de/xml/rss2/' }],
  IT: [{ source: 'la Repubblica', url: 'https://www.repubblica.it/rss/homepage/rss2.0.xml' }, { source: 'ANSA', url: 'https://www.ansa.it/sito/ansait_rss.xml' }],
  IE: [{ source: 'RTÉ', url: 'https://www.rte.ie/feeds/rss/?index=/news/' }], NL: [{ source: 'NOS', url: 'https://feeds.nos.nl/nosnieuwsalgemeen' }],
  BE: [{ source: 'RTBF', url: 'https://rss.rtbf.be/article/rss/highlight_rtbf_info.xml' }], CH: [{ source: 'SRF', url: 'https://www.srf.ch/news/bnf/rss/1646' }],
  AT: [{ source: 'ORF', url: 'https://rss.orf.at/news.xml' }], PL: [{ source: 'TVN24', url: 'https://tvn24.pl/najnowsze.xml' }],
  CZ: [{ source: 'ČT24', url: 'https://ct24.ceskatelevize.cz/rss/hlavni-zpravy' }], SE: [{ source: 'SVT', url: 'https://www.svt.se/nyheter/rss.xml' }],
  NO: [{ source: 'NRK', url: 'https://www.nrk.no/toppsaker.rss' }], DK: [{ source: 'DR', url: 'https://www.dr.dk/nyheder/service/feeds/allenyheder' }],
  FI: [{ source: 'Yle', url: 'https://feeds.yle.fi/uutiset/v1/majorHeadlines/YLE_UUTISET.rss' }], RO: [{ source: 'Digi24', url: 'https://www.digi24.ro/rss' }],
  UA: [{ source: 'Ukrinform', url: 'https://www.ukrinform.net/rss/block-lastnews' }], CA: [{ source: 'CBC', url: 'https://www.cbc.ca/webfeed/rss/rss-topstories' }],
  MX: [{ source: 'El Universal', url: 'https://www.eluniversal.com.mx/arc/outboundfeeds/rss/?outputType=xml' }],
  AR: [{ source: 'Clarín', url: 'https://www.clarin.com/rss/lo-ultimo/' }], CL: [{ source: 'Cooperativa', url: 'https://www.cooperativa.cl/noticias/site/tax/port/all/rss_3___1.xml' }],
  CO: [{ source: 'El Tiempo', url: 'https://www.eltiempo.com/rss/colombia.xml' }], PE: [{ source: 'El Comercio', url: 'https://elcomercio.pe/arcio/rss/' }],
  VE: [{ source: 'El Nacional', url: 'https://www.elnacional.com/feed/' }], AU: [{ source: 'ABC News', url: 'https://www.abc.net.au/news/feed/51120/rss.xml' }],
  NZ: [{ source: 'RNZ', url: 'https://www.rnz.co.nz/rss/national.xml' }], IN: [{ source: 'The Hindu', url: 'https://www.thehindu.com/news/national/feeder/default.rss' }],
  KR: [{ source: 'Yonhap', url: 'https://en.yna.co.kr/RSS/news.xml' }], JP: [{ source: 'NHK', url: 'https://www3.nhk.or.jp/rss/news/cat0.xml' }],
  MZ: [{ source: 'O País', url: 'https://opais.co.mz/feed/' }, { source: 'Notícias', url: 'https://www.jornalnoticias.co.mz/feed/' }],
  CV: [{ source: 'Expresso das Ilhas', url: 'https://expressodasilhas.cv/rss' }],
};
for (const [cc, feeds] of Object.entries(PRESS)) NATIONAL[cc] ||= feeds.map((f) => ({ ...f, max: 15 }));
// outros países (escolhidos na app, ex.: Portugal + Espanha + Brasil): edição nacional do Google News de cada país;
// os que não têm edição própria vão por pesquisa na edição portuguesa. [hl, ceid]
const GN_ED = {
  ES: ['es', 'ES:es'], FR: ['fr', 'FR:fr'], DE: ['de', 'DE:de'], IT: ['it', 'IT:it'], IE: ['en-IE', 'IE:en'], NL: ['nl', 'NL:nl'], BE: ['fr', 'BE:fr'],
  CH: ['de', 'CH:de'], AT: ['de', 'AT:de'], PL: ['pl', 'PL:pl'], CZ: ['cs', 'CZ:cs'], SE: ['sv', 'SE:sv'], NO: ['no', 'NO:no'], GR: ['el', 'GR:el'],
  RO: ['ro', 'RO:ro'], HU: ['hu', 'HU:hu'], UA: ['uk', 'UA:uk'], RU: ['ru', 'RU:ru'], TR: ['tr', 'TR:tr'], CA: ['en-CA', 'CA:en'], MX: ['es-419', 'MX:es-419'],
  BR: ['pt-BR', 'BR:pt-419'], AR: ['es-419', 'AR:es-419'], CL: ['es-419', 'CL:es-419'], CO: ['es-419', 'CO:es-419'], PE: ['es-419', 'PE:es-419'],
  VE: ['es-419', 'VE:es-419'], ZA: ['en-ZA', 'ZA:en'], MA: ['fr', 'MA:fr'], EG: ['ar', 'EG:ar'], NG: ['en-NG', 'NG:en'], IL: ['he', 'IL:he'],
  SA: ['ar', 'SA:ar'], AE: ['ar', 'AE:ar'], IN: ['en-IN', 'IN:en'], CN: ['zh-CN', 'CN:zh-Hans'], JP: ['ja', 'JP:ja'], KR: ['ko', 'KR:ko'],
  AU: ['en-AU', 'AU:en'], NZ: ['en-NZ', 'NZ:en'],
};
const GN_SEARCH = { LU: 'Luxemburgo', DK: 'Dinamarca', FI: 'Finlândia', AO: 'Angola', MZ: 'Moçambique', CV: 'Cabo Verde', GW: 'Guiné-Bissau',
  ST: 'São Tomé e Príncipe', TL: 'Timor-Leste', MO: 'Macau' };
for (const [cc, [hl, ceid]] of Object.entries(GN_ED)) NATIONAL[cc] ||= [{ source: 'Google News', url: `https://news.google.com/rss?hl=${hl}&gl=${cc}&ceid=${ceid}`, gn: true, max: 15 }];
for (const [cc, name] of Object.entries(GN_SEARCH)) NATIONAL[cc] ||= [{ source: 'Google News', url: GN(name), gn: true, max: 15 }];
// distritos (mesmos códigos de área de src/location.js)
const DISTRICTS = { AVR: 'Aveiro', BJA: 'Beja', BRG: 'Braga', BGC: 'Bragança', CBO: 'Castelo Branco', CBR: 'Coimbra', EVR: 'Évora', FAR: 'Faro',
  GDA: 'Guarda', LRA: 'Leiria', LSB: 'Lisboa', PTG: 'Portalegre', PTO: 'Porto', STM: 'Santarém', STB: 'Setúbal', VCT: 'Viana do Castelo',
  VRL: 'Vila Real', VIS: 'Viseu', ACORES: 'Açores', MADEIRA: 'Madeira' };
const REGIONAL = {
  BRG: [{ source: 'O Minho', url: 'https://ominho.pt/feed/' }, { source: 'Correio do Minho', scrape: true, home: 'https://correiodominho.pt/', linkRe: /correiodominho\.pt\/noticias\/[^/]+\/\d+$/ }, { source: 'Diário do Minho', scrape: true, home: 'https://www.diariodominho.pt/', linkRe: /diariodominho\.pt\/[a-z-]+\/(?:[a-z-]+\/)?20\d\d-\d\d-\d\d-/ }],
  VCT: [{ source: 'O Minho', url: 'https://ominho.pt/feed/' }],
};

const ent = (s) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&apos;|&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_m, n) => String.fromCodePoint(parseInt(n, 16)));
const raw = (xml, name) => { const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i')); return m ? m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1') : ''; };
const text = (s) => ent(ent(s).replace(/<[^>]+>/g, ' ')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const attr = (xml, re) => { const m = xml.match(re); return m ? ent(m[1]) : ''; };

function image(it) {
  const u = attr(it, /<media:content[^>]*url="([^"]+)"/i) || attr(it, /<media:thumbnail[^>]*url="([^"]+)"/i)
    || attr(it, /<enclosure[^>]*type="image[^"]*"[^>]*url="([^"]+)"/i) || attr(it, /<enclosure[^>]*url="([^"]+\.(?:jpe?g|png|webp)[^"]*)"/i)
    ;
  return /^https:\/\//.test(u) ? u : ''; // imagens soltas no texto não servem de capa: vem a da página (pageImage)
}

async function readFeed({ source, url, gn }) {
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; rss-reader)' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  const head = new TextDecoder('latin1').decode(buf.slice(0, 300));
  const cs = ((res.headers.get('content-type') || '').match(/charset=([\w-]+)/i) || head.match(/encoding=["']([\w-]+)["']/i) || [null, 'utf-8'])[1].toLowerCase();
  const xml = new TextDecoder(/8859|latin/.test(cs) ? 'latin1' : 'utf-8').decode(buf);
  return (xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || []).map((it) => {
    let title = text(raw(it, 'title')); let src = source; let summary = text(raw(it, 'description'));
    if (gn) { // Google News: "Título - Jornal"; o resumo é só a lista de links
      src = text(raw(it, 'source')) || source;
      if (src && title.endsWith(` - ${src}`)) title = title.slice(0, -src.length - 3);
      summary = '';
    }
    const link = text(raw(it, 'link'));
    const date = Date.parse(text(raw(it, 'pubDate')) || text(raw(it, 'dc:date'))) || Date.now();
    summary = summary.replace(/\s*O conteúdo .* aparece primeiro em .*$/i, '').trim(); // rodapé do WordPress
    return { source: src, title, summary: summary.slice(0, 260), url: /^https?:\/\//.test(link) ? link : '', date, image: image(it) };
  }).filter((a) => a.title && a.url);
}

// capa da notícia: imagem de destaque da própria página (og:image, JSON-LD ou a 1.ª imagem carregada no WordPress)
const BAD_IMG = /admin-ajax|social|logo|avatar|gravatar|placeholder|default/i;
const pageCache = new Map();
async function pageImage(url) {
  if (pageCache.has(url)) return pageCache.get(url);
  let img = '';
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; rss-reader)' }, signal: AbortSignal.timeout(12000) });
    const html = (await r.text()).slice(0, 400000);
    const cands = [...html.matchAll(/<meta[^>]+(?:property|name)="(?:og:image|twitter:image)(?::src)?"[^>]+content="([^"]+)"/gi), ...html.matchAll(/<meta[^>]+content="([^"]+)"[^>]+(?:property|name)="(?:og:image|twitter:image)"/gi),
      ...html.matchAll(/"image":\{[^}]*"(?:@id|url)":"(https:[^"]+?\.(?:jpe?g|png|webp))"/gi), ...html.matchAll(/(https:\/\/[^"' ]+\/wp-content\/uploads\/[^"' ]+\.(?:jpe?g|webp))/gi)].map((m) => ent(m[1]).replace(/\\\//g, '/'));
    img = cands.find((u) => /^https:\/\//.test(u) && !BAD_IMG.test(u)) || '';
  } catch { /* página indisponível */ }
  pageCache.set(url, img); return img;
}
async function addCovers(list) {
  const todo = list.filter((a) => !a.image && !/news\.google\.com/.test(a.url));
  for (let i = 0; i < todo.length; i += 8) await Promise.all(todo.slice(i, i + 8).map(async (a) => { a.image = await pageImage(a.url); }));
  return list;
}

// Correio do Minho e Diário do Minho não têm RSS: lê a página inicial do jornal e, de cada notícia,
// o título, o resumo e a capa (og:*) da própria página.
const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const getHtml = async (u) => (await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; rss-reader)' }, signal: AbortSignal.timeout(15000) })).text();
const meta = (html, prop) => { const m = html.match(new RegExp(`<meta[^>]+(?:property|name)="${prop}"[^>]+content="([^"]*)"`, 'i')); return m ? text(m[1]) : ''; };
const ptDate = (s) => { const m = s.match(/(\d{1,2})\s+(?:de\s+)?([A-Za-zçÇ]+)\s+(?:de\s+)?(20\d\d)/); if (!m) return 0; const mo = MESES.indexOf(m[2].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')); return mo < 0 ? 0 : new Date(+m[3], mo, +m[1], 12).getTime(); };
async function scrapeSite({ source, home, linkRe, max = 15 }) {
  const html = await getHtml(home);
  const found = new Map();
  for (const m of html.matchAll(/href="([^"#]+)"/g)) {
    const u = new URL(ent(m[1]), home).href; if (!linkRe.test(u) || found.has(u)) continue;
    found.set(u, ptDate(html.slice(m.index, m.index + 600))); // data que a página inicial mostra junto ao link
  }
  // mais recentes primeiro: Correio pelo número no fim do endereço, Diário pela data no endereço
  const key = (u) => Number((u.match(/\/(\d+)$/) || [])[1]) || Date.parse((u.match(/(20\d\d-\d\d-\d\d)/) || [])[1]) || 0;
  const links = [...found.keys()].sort((a, b) => key(b) - key(a)).slice(0, max);
  const out = [];
  for (let i = 0; i < links.length; i += 6) {
    out.push(...await Promise.all(links.slice(i, i + 6).map(async (url) => {
      try {
        const p = await getHtml(url);
        const title = (meta(p, 'og:title') || '').replace(/\s+-\s+(Correio do Minho|Diário do Minho)$/i, '');
        const iso = p.match(/(20\d\d-\d\d-\d\d)[ T](\d\d:\d\d)/);
        let date = (iso && Date.parse(`${iso[1]}T${iso[2]}:00`)) || found.get(url) || Date.now();
        if (date > Date.now()) date = Date.now();
        const image = meta(p, 'og:image');
        return title ? { source, title, summary: meta(p, 'og:description').slice(0, 260), url, date, image: /^https:/.test(image) && !BAD_IMG.test(image) ? image : '' } : null;
      } catch { return null; }
    })));
  }
  return out.filter(Boolean);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function gather(feeds, max = 40) {
  const out = [];
  for (const f of feeds) {
    try { const items = f.scrape ? await scrapeSite(f) : await readFeed(f); console.log(`${f.source}: ${items.length}`); out.push(...items); }
    catch (e) { console.warn(`${f.source} (${f.url}): ${e.message}`); }
    if (f.gn) await sleep(800);
  }
  const seen = new Set();
  const key = (t) => t.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '').slice(0, 60);
  return addCovers(out.filter((a) => (seen.has(key(a.title)) ? false : seen.add(key(a.title)))).sort((a, b) => b.date - a.date).slice(0, max));
}

const result = { generated: new Date().toISOString(), global: await gather(GLOBAL), countries: {} };
const GN_FALLBACK = {};
for (const [cc, [hl, ceid]] of Object.entries(GN_ED)) GN_FALLBACK[cc] = [{ source: 'Google News', url: `https://news.google.com/rss?hl=${hl}&gl=${cc}&ceid=${ceid}`, gn: true }];
for (const [cc, feeds] of Object.entries(NATIONAL)) {
  let list = await gather(feeds, feeds[0].max || 40);
  if (!list.length && GN_FALLBACK[cc] && !feeds[0].gn) list = await gather(GN_FALLBACK[cc], 15); // jornais em baixo: Google News (sem capa)
  result.countries[cc] = { national: list };
}
result.countries.PT.regions = {};
for (const [code, name] of Object.entries(DISTRICTS)) {
  const q = code === 'ACORES' || code === 'MADEIRA' ? name : `"${name}" distrito OR concelho OR câmara`;
  // com jornais da região lidos diretamente (todos com capa), o Google News fica de fora: os links dele não dão acesso à imagem
  result.countries.PT.regions[code] = REGIONAL[code] ? await gather(REGIONAL[code], 45) : await gather([{ source: 'Google News', url: GN(q), gn: true }], 25);
}
mkdirSync('public/data', { recursive: true });
writeFileSync('public/data/noticias.json', JSON.stringify(result));
console.log('noticias.json gravado');
