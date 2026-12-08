// Recolhe notícias para a aba NOTÍCIAS e grava public/data/noticias.json:
// { generated, global: [...], countries: { PT: { national, regions: { <distrito>: [...] } }, GB: { national }, US: { national } } }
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
// distritos (mesmos códigos de área de src/location.js)
const DISTRICTS = { AVR: 'Aveiro', BJA: 'Beja', BRG: 'Braga', BGC: 'Bragança', CBO: 'Castelo Branco', CBR: 'Coimbra', EVR: 'Évora', FAR: 'Faro',
  GDA: 'Guarda', LRA: 'Leiria', LSB: 'Lisboa', PTG: 'Portalegre', PTO: 'Porto', STM: 'Santarém', STB: 'Setúbal', VCT: 'Viana do Castelo',
  VRL: 'Vila Real', VIS: 'Viseu', ACORES: 'Açores', MADEIRA: 'Madeira' };
const REGIONAL = {
  BRG: [{ source: 'O Minho', url: 'https://ominho.pt/feed/' }, { source: 'Correio do Minho', url: GN('site:correiodominho.pt'), gn: true }, { source: 'Diário do Minho', url: GN('site:diariodominho.pt'), gn: true }],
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function gather(feeds, max = 40) {
  const out = [];
  for (const f of feeds) {
    try { const items = await readFeed(f); console.log(`${f.source}: ${items.length}`); out.push(...items); }
    catch (e) { console.warn(`${f.source} (${f.url}): ${e.message}`); }
    if (f.gn) await sleep(800);
  }
  const seen = new Set();
  const key = (t) => t.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '').slice(0, 60);
  return addCovers(out.filter((a) => (seen.has(key(a.title)) ? false : seen.add(key(a.title)))).sort((a, b) => b.date - a.date).slice(0, max));
}

const result = { generated: new Date().toISOString(), global: await gather(GLOBAL), countries: {} };
for (const [cc, feeds] of Object.entries(NATIONAL)) result.countries[cc] = { national: await gather(feeds) };
result.countries.PT.regions = {};
for (const [code, name] of Object.entries(DISTRICTS)) {
  const q = code === 'ACORES' || code === 'MADEIRA' ? name : `"${name}" distrito OR concelho OR câmara`;
  result.countries.PT.regions[code] = await gather([...(REGIONAL[code] || []), { source: 'Google News', url: GN(q), gn: true }], 25);
}
mkdirSync('public/data', { recursive: true });
writeFileSync('public/data/noticias.json', JSON.stringify(result));
console.log('noticias.json gravado');
