// TAPE-pB — leitura de texto/PDF no aparelho (pdf.js, sem CDN) + limpeza + divisão em capítulos.
// Nada disto vai à internet: o PDF é lido localmente e só o texto limpo segue para o motor de voz escolhido.
import { t } from '@/i18n';

export const MAX_PDF_MB = 40;
export const MAX_PAGES = 800;
const WORDS_PER_BLOCK = 2500; // sem capítulos detetados: blocos de ~2500 palavras (~15 min de áudio)

let pdfjsP = null; // mesma estratégia do engine.js: import() só quando é preciso, promessa partilhada
const pdfjs = () => pdfjsP || (pdfjsP = Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  .then(([m, w]) => { m.GlobalWorkerOptions.workerSrc = w.default; return m; })
  .catch((e) => { pdfjsP = null; throw e; }));

// ---------- limpeza ----------
const ABBR = [
  [/\bDr\.(?=\s)/g, 'Doutor'], [/\bDra\.(?=\s)/g, 'Doutora'], [/\bSr\.(?=\s)/g, 'Senhor'], [/\bSra\.(?=\s)/g, 'Senhora'],
  [/\bEng\.(?=\s)/g, 'Engenheiro'], [/\bProf\.(?=\s)/g, 'Professor'], [/\bpág\.(?=\s*\d)/gi, 'página'], [/\bpp\.(?=\s*\d)/g, 'páginas'],
  [/\bn\.\s?º/gi, 'número'], [/\bn\.\s?os\b/gi, 'números'], [/\bex\.(?=\s)/gi, 'por exemplo'], [/\betc\.(?=\s+[a-zà-ú])/g, 'etcétera'],
  [/\bcap\.(?=\s*\d)/gi, 'capítulo'], [/\bvol\.(?=\s*\d)/gi, 'volume'], [/\bséc\.(?=\s)/gi, 'século'], [/\bAv\.(?=\s)/g, 'Avenida'],
];
export function cleanText(raw) {
  let s = String(raw || '').replace(/\r\n?/g, '\n').replace(/\u00ad/g, '').replace(/[\u200b\ufeff]/g, '');
  s = s.replace(/(\p{L})-\n\s*(\p{Ll})/gu, '$1$2');               // hifenização de fim de linha
  s = s.replace(/^\s*(?:página\s*)?\d{1,4}\s*$/gimu, '');          // números de página soltos
  s = s.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n');
  s = s.replace(/([^\n.!?:;…»"”)\]])\n(?!\n)(?=\S)/gu, '$1 ');      // quebras dentro do parágrafo
  s = s.replace(/\n{3,}/g, '\n\n');                                // mantém a pausa entre parágrafos
  for (const [re, rep] of ABBR) s = s.replace(re, rep);
  // leitura em voz alta: pontuação repetida, símbolos e horas (a pontuação normal fica: guia a entoação)
  s = s.replace(/\[(?:voz|pausa)\s*:[^\]]*\]/gi, ' ')                          // marcações internas: nunca são lidas
    .replace(/!{2,}/g, '!').replace(/\?{2,}/g, '?').replace(/([?!])[?!]+/g, '$1').replace(/\.{4,}|\.\s\.\s\./g, '…').replace(/\.{3}/g, '…')
    .replace(/(\d+(?:[.,]\d+)?)\s?%/g, '$1 por cento').replace(/€\s?(\d[\d.,]*)/g, '$1 euros').replace(/(\d[\d.,]*)\s?€/g, '$1 euros')
    .replace(/\s&\s/g, ' e ').replace(/\b([01]?\d|2[0-3])h([0-5]\d)\b/g, '$1 horas e $2').replace(/\b([01]?\d|2[0-3])h\b/g, '$1 horas')
    .replace(/[ \t]{2,}/g, ' ');
  return s.trim();
}
const ROMAN = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
const roman = (r) => { let n = 0; const a = [...r.toLowerCase()].map((c) => ROMAN[c]); a.forEach((v, i) => { n += v < (a[i + 1] || 0) ? -v : v; }); return n; };
// "Capítulo IV — O Abrigo" → "Capítulo 4 — O Abrigo" (a voz não lê numeração romana)
export const titleForSpeech = (tl) => tl.replace(/^((?:cap[ií]tulo|parte|livro|sec[çc][ãa]o|chapter)\s+)([ivxlcdm]+)\b/i, (m, a, r) => `${a}${roman(r)}`).replace(/^([ivxlcdm]+)\.\s+/i, (m, r) => `${roman(r)}. `);

// cabeçalhos/rodapés repetidos: linhas que aparecem no topo/fundo de muitas páginas
function stripRunning(pages) {
  const count = new Map();
  const edge = (lines) => [...lines.slice(0, 2), ...lines.slice(-2)].map((l) => l.trim().toLowerCase().replace(/\d+/g, '#')).filter((l) => l && l.length < 90);
  pages.forEach((p) => new Set(edge(p.split('\n'))).forEach((k) => count.set(k, (count.get(k) || 0) + 1)));
  const min = Math.max(3, Math.ceil(pages.length * 0.4));
  const bad = new Set([...count].filter(([, n]) => n >= min).map(([k]) => k));
  if (!bad.size) return pages;
  return pages.map((p) => p.split('\n').filter((l) => !bad.has(l.trim().toLowerCase().replace(/\d+/g, '#'))).join('\n'));
}

// ---------- capítulos ----------
const HEAD = /^(?:(?:cap[ií]tulo|parte|sec[çc][ãa]o|livro|chapter)\s+([0-9ivxlcdm]+|[a-zà-ú]+)\b.{0,70}|(?:[ivxlcdm]+|\d{1,3})\.\s+[A-ZÀ-Ú].{2,70}|[A-ZÀ-Ú0-9][A-ZÀ-Ú0-9 ,'’:;!?-]{3,60})$/iu;
export function splitChapters(text, title = '') {
  const paras = text.split(/\n{2,}/);
  const out = []; let cur = { title: title || t('Início'), parts: [] };
  for (const p of paras) {
    const line = p.trim();
    const isHead = line.length <= 80 && !/[.!?…]$/.test(line) && HEAD.test(line) && line.split(/\s+/).length <= 12;
    if (isHead && cur.parts.join(' ').split(/\s+/).length > 40) { out.push(cur); cur = { title: line, parts: [] }; } else if (isHead && !cur.parts.length) cur.title = line;
    else cur.parts.push(line);
  }
  out.push(cur);
  let ch = out.map((c) => ({ title: titleForSpeech(c.title), text: c.parts.join('\n\n').trim() })).filter((c) => c.text);
  if (ch.length < 2) ch = blocks(text, title);
  return ch;
}
function blocks(text, title) {
  const words = text.split(/\s+/); if (words.length <= WORDS_PER_BLOCK * 1.3) return [{ title: title || t('Texto'), text }];
  const out = []; let i = 0; let n = 1;
  while (i < words.length) {
    let j = Math.min(words.length, i + WORDS_PER_BLOCK);
    while (j < words.length && j < i + WORDS_PER_BLOCK + 300 && !/[.!?…]$/.test(words[j - 1])) j++; // acaba no fim de uma frase
    out.push({ title: `${t('Parte')} ${n++}`, text: words.slice(i, j).join(' ') }); i = j;
  }
  return out;
}

// ---------- ficheiros ----------
const isPdf = (u8) => u8[0] === 0x25 && u8[1] === 0x50 && u8[2] === 0x44 && u8[3] === 0x46; // %PDF (tipo real, não a extensão)

/** Lê .txt/.md/.pdf → { title, chapters: [{title, text}], pages?, chars }. onProgress(f 0..1, fase) */
export async function readSource(file, onProgress = () => {}) {
  const name = (file.name || 'texto').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  if (isPdf(head)) return readPdf(file, name, onProgress);
  if (/\.pdf$/i.test(file.name)) throw new Error(t('Este ficheiro diz ser PDF mas não é um PDF válido.'));
  if (file.size > 20 * 1024 * 1024) throw new Error(t('Ficheiro de texto demasiado grande (máx. 20 MB).'));
  let raw = await file.text();
  if (/\.md$/i.test(file.name)) raw = raw.replace(/^#{1,6}\s+(.+)$/gm, '\n\n$1\n\n').replace(/[*_`>]+/g, '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1');
  const text = cleanText(raw);
  if (!text) throw new Error(t('O ficheiro não tem texto.'));
  return { title: name, chapters: splitChapters(text, name), chars: text.length };
}

async function readPdf(file, name, onProgress) {
  if (file.size > MAX_PDF_MB * 1024 * 1024) throw new Error(t('PDF demasiado grande (máx. {n} MB).', { n: MAX_PDF_MB }));
  const pj = await pdfjs();
  let pdf;
  try { pdf = await pj.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise; } catch { throw new Error(t('PDF corrompido ou protegido por palavra-passe.')); }
  try {
    if (pdf.numPages > MAX_PAGES) throw new Error(t('PDF com demasiadas páginas ({n}; máx. {m}).', { n: pdf.numPages, m: MAX_PAGES }));
    const meta = await pdf.getMetadata().catch(() => null);
    const title = (meta?.info?.Title || '').trim() || name;
    const pages = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const tc = await page.getTextContent();
      let line = ''; const lines = []; let lastY = null;
      for (const it of tc.items) {
        const y = it.transform?.[5];
        if (lastY !== null && Math.abs(y - lastY) > 2) { lines.push(line); line = ''; }
        line += it.str; if (it.hasEOL) { lines.push(line); line = ''; }
        lastY = y;
      }
      if (line) lines.push(line);
      pages.push(lines.join('\n').replace(/\n\s*\n/g, '\n\n'));
      page.cleanup();
      onProgress(i / pdf.numPages, t('A extrair texto'));
    }
    const chars = pages.join('').replace(/\s/g, '').length;
    if (chars < Math.max(30, pdf.numPages * 15)) throw new Error(t('Este PDF parece digitalizado (imagens sem texto). Precisa de OCR antes de virar audiobook.'));
    const clean = stripRunning(pages).map(cleanText);
    // capítulos pelos marcadores (índice) do PDF
    let chapters = [];
    const outline = await pdf.getOutline().catch(() => null);
    if (outline?.length >= 2) {
      const marks = [];
      for (const o of outline) {
        try {
          const dest = typeof o.dest === 'string' ? await pdf.getDestination(o.dest) : o.dest;
          if (dest?.[0]) marks.push({ title: o.title.trim(), page: await pdf.getPageIndex(dest[0]) });
        } catch { /* marcador sem destino */ }
      }
      marks.sort((a, b) => a.page - b.page);
      if (marks.length >= 2) {
        if (marks[0].page > 0) marks.unshift({ title: t('Início'), page: 0 });
        chapters = marks.map((m, k) => ({ title: titleForSpeech(m.title), text: clean.slice(m.page, k + 1 < marks.length ? Math.max(m.page + 1, marks[k + 1].page) : clean.length).join('\n\n').trim() })).filter((c) => c.text);
      }
    }
    if (chapters.length < 2) chapters = splitChapters(clean.join('\n\n'), title);
    return { title, chapters, pages: pdf.numPages, chars: chapters.reduce((n, c) => n + c.text.length, 0) };
  } finally { pdf.destroy(); }
}
