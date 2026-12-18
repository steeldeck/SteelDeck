// ALLOY-C — motor de conversão, todo no browser (a app é estática: não há servidor).
// - MP3: o browser descodifica o áudio do vídeo/áudio (WebAudio) e o lamejs codifica em MP3 (carregado só quando é preciso).
// - PDF: pdf-lib (carregado só quando é preciso) junta fotos e PDFs; a compressão redesenha as páginas com o pdfjs em JPEG.
// - Links: só ficheiros diretos que o site autoriza a ler (CORS). Serviços de streaming (YouTube, etc.) não são suportados.
import { startJob, progress, finishJob, failJob, saveFile, fmtMB, getAlloy, toast } from './alloyStore';
import { t } from '@/i18n';
import { backendUrl, convertRemote } from './backend';

const LAME = 'https://cdn.jsdelivr.net/npm/lamejs@1.2.1/lame.min.js';
const PDFLIB = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js';
const scripts = {};
const loadScript = (src, global) => scripts[src] || (scripts[src] = new Promise((res, rej) => {
  if (window[global]) return res(window[global]);
  const s = document.createElement('script'); s.src = src; s.async = true;
  s.onload = () => (window[global] ? res(window[global]) : rej(new Error('lib')));
  s.onerror = () => { delete scripts[src]; rej(new Error(t('Sem ligação para carregar o motor de conversão. Tenta novamente com internet.'))); };
  document.head.appendChild(s);
}));
const tick = () => new Promise((r) => setTimeout(r, 0));
const aborted = (signal) => { if (signal?.aborted) throw new DOMException('cancel', 'AbortError'); };
const baseName = (n) => String(n || 'ficheiro').replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 60) || 'ficheiro';

export const STREAMING = /(youtube\.com|youtu\.be|vimeo\.com|tiktok\.com|instagram\.com|facebook\.com|fb\.watch|twitter\.com|x\.com|dailymotion\.com|twitch\.tv|soundcloud\.com|spotify\.com)/i;
export function validateUrl(u) {
  let url; try { url = new URL(String(u).trim()); } catch { return t('Link inválido. Confirma o endereço (tem de começar por https://).'); }
  if (!/^https?:$/.test(url.protocol)) return t('Link inválido. Confirma o endereço (tem de começar por https://).');
  return null;
}

// ---------- descarga com progresso ----------
async function download(url, signal) {
  let res;
  try { res = await fetch(url, { signal }); } catch (e) {
    if (e?.name === 'AbortError') throw e;
    throw new Error(t('Não foi possível ler o link: sem rede, ou o site não permite que outras apps descarreguem os ficheiros dele.'));
  }
  if (!res.ok) throw new Error(res.status === 404 ? t('Ficheiro não encontrado (404). O link pode ter expirado.') : t('O site recusou o pedido (erro {s}).', { s: res.status }));
  const total = Number(res.headers.get('content-length')) || 0; const type = res.headers.get('content-type') || '';
  const reader = res.body?.getReader(); if (!reader) return { blob: await res.blob(), type };
  const parts = []; let got = 0; const t0 = performance.now();
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    parts.push(value); got += value.length;
    const speed = got / Math.max(0.2, (performance.now() - t0) / 1000);
    progress(t('A descarregar…'), total ? 5 + (got / total) * 55 : Math.min(55, 5 + got / 2e6), total ? `${fmtMB(got)} ${t('de')} ${fmtMB(total)} • ${fmtMB(speed)}/s` : `${fmtMB(got)} • ${fmtMB(speed)}/s`);
  }
  return { blob: new Blob(parts, { type }), type };
}

// ---------- MP3 ----------
async function toMp3(blob, kbps, signal, from = 60) {
  progress(t('A descodificar áudio…'), from, '');
  const lame = await loadScript(LAME, 'lamejs');
  aborted(signal);
  const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const ac = new (window.AudioContext || window.webkitAudioContext)();
  let buf;
  try { buf = await ac.decodeAudioData(await blob.arrayBuffer()); } catch { throw new Error(t('Não foi possível ler o áudio: ficheiro corrompido ou formato sem som compatível.')); } finally { ac.close?.(); }
  void Ctx;
  const ch = Math.min(2, buf.numberOfChannels); const rate = buf.sampleRate;
  const enc = new lame.Mp3Encoder(ch, rate, kbps);
  const conv = (f32) => { const o = new Int16Array(f32.length); for (let i = 0; i < f32.length; i++) { const v = Math.max(-1, Math.min(1, f32[i])); o[i] = v < 0 ? v * 0x8000 : v * 0x7fff; } return o; };
  const L = conv(buf.getChannelData(0)); const R = ch > 1 ? conv(buf.getChannelData(1)) : null;
  const out = []; const step = 1152 * 40;
  for (let i = 0; i < L.length; i += step) {
    aborted(signal);
    const d = R ? enc.encodeBuffer(L.subarray(i, i + step), R.subarray(i, i + step)) : enc.encodeBuffer(L.subarray(i, i + step));
    if (d.length) out.push(new Uint8Array(d));
    progress(t('A converter…'), from + ((i / L.length) * (98 - from)), `${kbps} kbps • ${ch > 1 ? t('Estéreo') : t('Mono')}`);
    await tick();
  }
  const end = enc.flush(); if (end.length) out.push(new Uint8Array(end));
  return { blob: new Blob(out, { type: 'audio/mpeg' }), meta: `${kbps} kbps • ${ch > 1 ? t('Estéreo') : t('Mono')}` };
}

// ---------- PDF ----------
async function imageToJpeg(file, maxSide = 2200, q = 0.85) {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error(t('Imagem corrompida ou formato não suportado: {f}', { f: file.name })); });
  const s = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', q));
  return { bytes: new Uint8Array(await b.arrayBuffer()), w: c.width, h: c.height };
}
let pdfjsP = null;
const pdfjs = () => pdfjsP || (pdfjsP = Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]).then(([m, w]) => { m.GlobalWorkerOptions.workerSrc = w.default; return m; }));
// redesenha cada página em JPEG (reduz muito PDFs digitalizados / com fotos)
async function compressPdf(bytes, signal, from, to) {
  const lib = await loadScript(PDFLIB, 'PDFLib'); const pj = await pdfjs();
  let doc; try { doc = await pj.getDocument({ data: bytes.slice() }).promise; } catch { throw new Error(t('PDF corrompido ou protegido por palavra-passe.')); }
  const out = await lib.PDFDocument.create();
  for (let p = 1; p <= doc.numPages; p++) {
    aborted(signal);
    const page = await doc.getPage(p); const v1 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: 150 / 72 });
    const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: vp }).promise;
    const jb = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.6));
    const img = await out.embedJpg(new Uint8Array(await jb.arrayBuffer()));
    out.addPage([v1.width, v1.height]).drawImage(img, { x: 0, y: 0, width: v1.width, height: v1.height });
    progress(t('A comprimir…'), from + (p / doc.numPages) * (to - from), t('Página {p} de {n}', { p, n: doc.numPages }));
  }
  const res = await out.save();
  return res.length < bytes.length ? res : bytes; // já estava otimizado: fica o original
}
async function mergeToPdf(files, signal, from, to) {
  const lib = await loadScript(PDFLIB, 'PDFLib');
  const out = await lib.PDFDocument.create();
  for (let i = 0; i < files.length; i++) {
    aborted(signal); const f = files[i];
    progress(t('A juntar…'), from + (i / files.length) * (to - from), `${i + 1}/${files.length} • ${f.name}`);
    if (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)) {
      let src; try { src = await lib.PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: false }); } catch { throw new Error(t('PDF corrompido ou protegido por palavra-passe: {f}', { f: f.name })); }
      (await out.copyPages(src, src.getPageIndices())).forEach((p) => out.addPage(p));
    } else {
      const j = await imageToJpeg(f); const img = await out.embedJpg(j.bytes);
      const W = 595.28; const H = 841.89; const s = Math.min((W - 36) / j.w, (H - 36) / j.h); // A4 com margem
      out.addPage([W, H]).drawImage(img, { x: (W - j.w * s) / 2, y: (H - j.h * s) / 2, width: j.w * s, height: j.h * s });
    }
    await tick();
  }
  return out.save();
}

// ---------- execução protegida (erros, cancelar, sem ficheiros a meio) ----------
async function run(label, key, fn) {
  let signal;
  try { signal = startJob(label, key); } catch (e) { failJob(e.message); return; }
  try {
    const { blob, name, kind, meta } = await fn(signal);
    aborted(signal);
    progress(t('A guardar…'), 99, name);
    await saveFile({ name, kind, blob, meta });
    finishJob(name);
  } catch (e) {
    if (e?.name === 'AbortError' || signal.aborted) return; // cancelado: nada foi guardado
    failJob(e?.message || t('Erro inesperado.'));
  }
}

/** Conversão principal (aba). src: { url } | { file }; format: 'pdf'|'mp3'|'mp4'; profile: id do dropdown */
export function convert({ url, file }, format, profile) {
  if (url) {
    const err = validateUrl(url); if (err) { failJob(err); return; }
  } else if (!file) { failJob(t('Escolhe um ficheiro ou cola um link.')); return; }
  const key = url || `${file.name}|${file.size}`;
  if (getAlloy().job?.key === key && !getAlloy().job?.error) return;
  const label = url ? new URL(url).pathname.split('/').pop() || url : file.name;
  return run(label, key, async (signal) => {
    if (url && backendUrl()) { // servidor configurado: links (páginas → PDF, áudio/vídeo → MP3/MP4) convertidos lá
      const r = await convertRemote(url, format, profile, signal);
      const kind = format; const meta = { 'mp3-320': '320 kbps', 'mp3-192': '192 kbps', 'mp3-128': '128 kbps', 'mp4-1080': '1080p', 'mp4-720': '720p', 'mp4-480': '480p', 'pdf-ebook': t('E-book') }[profile] || '';
      return { blob: r.blob, name: r.name, kind, meta };
    }
    progress(url ? t('A analisar link…') : t('A ler ficheiro…'), 3, '');
    const src = url ? await download(url, signal) : { blob: file, type: file.type };
    const nm = baseName(url ? decodeURIComponent(new URL(url).pathname.split('/').pop()) : file.name);
    const type = src.type || src.blob.type || '';
    if (format === 'mp3') {
      if (/html|json|text/.test(type)) throw new Error(t('O link não aponta para um ficheiro de áudio ou vídeo.'));
      const r = await toMp3(src.blob, profile === 'mp3-128' ? 128 : profile === 'mp3-192' ? 192 : 320, signal);
      return { ...r, name: `${nm}.mp3`, kind: 'mp3' };
    }
    if (format === 'mp4') {
      if (!/video\/(mp4|quicktime|webm)|octet-stream/.test(type) && !/\.(mp4|m4v|mov|webm)$/i.test(url || file.name)) throw new Error(t('Para MP4 usa um vídeo MP4/MOV/WEBM (o browser não consegue recodificar vídeo sem servidor).'));
      progress(t('A converter…'), 90, '');
      return { blob: new Blob([src.blob], { type: 'video/mp4' }), name: `${nm}.mp4`, kind: 'mp4', meta: t('Qualidade original') };
    }
    // PDF
    if (/html/.test(type)) throw new Error(t('Para converter páginas web em PDF configura o servidor Alloy-C no menu ≡ (ou abre a página e usa Partilhar › Imprimir › Guardar como PDF).'));
    if (/pdf/.test(type) || /\.pdf$/i.test(url || file?.name || '')) {
      const bytes = new Uint8Array(await src.blob.arrayBuffer());
      const out = profile === 'pdf-ebook' ? await compressPdf(bytes, signal, 60, 97) : bytes;
      return { blob: new Blob([out], { type: 'application/pdf' }), name: `${nm}.pdf`, kind: 'pdf', meta: profile === 'pdf-ebook' ? `${fmtMB(bytes.length)} → ${fmtMB(out.length)}` : '' };
    }
    if (/^image\//.test(type)) {
      const f = new File([src.blob], `${nm}.jpg`, { type });
      const out = await mergeToPdf([f], signal, 60, 97);
      return { blob: new Blob([out], { type: 'application/pdf' }), name: `${nm}.pdf`, kind: 'pdf', meta: '' };
    }
    throw new Error(t('Este ficheiro não pode ser convertido em PDF. Usa um PDF ou uma imagem (JPG, PNG, WEBP).'));
  });
}

/** Menu ≡: extrair áudio de um vídeo local (320 kbps) */
export function extractAudio(file) {
  if (!file) return;
  if (!/^(video|audio)\//.test(file.type) && !/\.(mp4|mkv|mov|webm|m4v|avi)$/i.test(file.name)) { failJob(t('Escolhe um ficheiro de vídeo.')); return; }
  return run(file.name, `${file.name}|${file.size}|mp3`, async (signal) => {
    const r = await toMp3(file, 320, signal, 5);
    return { ...r, name: `${baseName(file.name)}.mp3`, kind: 'mp3' };
  });
}

/** Menu ≡: Estúdio PDF — 1 PDF comprime; várias fotos/PDFs juntam num só (compress = comprimir o resultado) */
export function pdfStudio(files, compress) {
  files = [...(files || [])]; if (!files.length) return;
  const bad = files.find((f) => !/pdf|image\/(jpeg|png|webp)/.test(f.type) && !/\.(pdf|jpe?g|png|webp)$/i.test(f.name));
  if (bad) { failJob(t('Formato não suportado: {f}. Usa JPG, PNG, WEBP ou PDF.', { f: bad.name })); return; }
  const single = files.length === 1 && /\.pdf$/i.test(files[0].name);
  return run(single ? files[0].name : t('{n} ficheiros', { n: files.length }), files.map((f) => `${f.name}|${f.size}`).join(','), async (signal) => {
    const before = files.reduce((s, f) => s + f.size, 0);
    let bytes = single ? new Uint8Array(await files[0].arrayBuffer()) : await mergeToPdf(files, signal, 5, compress ? 50 : 97);
    if (single || compress) bytes = await compressPdf(bytes, signal, single ? 5 : 50, 97);
    const name = single ? `${baseName(files[0].name)}_comprimido.pdf` : `Juntos_${new Date().toISOString().slice(0, 10)}.pdf`;
    return { blob: new Blob([bytes], { type: 'application/pdf' }), name, kind: 'pdf', meta: `${fmtMB(before)} → ${fmtMB(bytes.length)}` };
  });
}


// ---------- IMAGEM PARA PDF (ecrã "Imagem para PDF") ----------
// mode: 'merge' (grupo em 1 PDF) | 'single' (1 PDF por imagem) | 'compressed' (1 PDF, imagens reduzidas)
// page: 'a4' | 'letter' | 'fit' (página do tamanho da imagem) · orient: 'portrait' | 'landscape' | 'auto'
const PAGES = { a4: [595.28, 841.89], letter: [612, 792] };
async function imagesPdfBytes(lib, imgs, { page, orient, compressed }, signal, from, to) {
  const out = await lib.PDFDocument.create();
  for (let i = 0; i < imgs.length; i++) {
    aborted(signal); const f = imgs[i];
    progress(t('A converter…'), from + (i / imgs.length) * (to - from), `${i + 1}/${imgs.length} • ${f.name}`);
    const j = compressed ? await imageToJpeg(f, 1400, 0.6) : await imageToJpeg(f, 2400, 0.9);
    const img = await out.embedJpg(j.bytes);
    let W; let H;
    if (page === 'fit') { W = j.w * 0.75; H = j.h * 0.75; } else {
      [W, H] = PAGES[page] || PAGES.a4;
      const land = orient === 'landscape' || (orient === 'auto' && j.w > j.h);
      if (land) [W, H] = [H, W];
    }
    const m = page === 'fit' ? 0 : 18; const sc = Math.min((W - m * 2) / j.w, (H - m * 2) / j.h);
    out.addPage([W, H]).drawImage(img, { x: (W - j.w * sc) / 2, y: (H - j.h * sc) / 2, width: j.w * sc, height: j.h * sc });
    await tick();
  }
  out.setTitle?.(imgs.length === 1 ? baseName(imgs[0].name) : t('Grupo de imagens')); out.setProducer?.('SteelDeck Alloy-C');
  return out.save();
}
export async function imagesToPdf(files, { mode = 'merge', page = 'a4', orient = 'portrait' } = {}) {
  const imgs = [...(files || [])];
  if (!imgs.length) { toast(t('Escolhe pelo menos uma imagem.'), true); return; }
  const bad = imgs.find((f) => !/image\/(jpeg|png|webp)/.test(f.type) && !/\.(jpe?g|png|webp)$/i.test(f.name));
  if (bad) { failJob(t('Formato não suportado: {f}. Usa JPG, PNG ou WEBP.', { f: bad.name })); return; }
  let signal;
  try { signal = startJob(imgs.length === 1 ? imgs[0].name : t('{n} imagens', { n: imgs.length }), imgs.map((f) => `${f.name}|${f.size}`).join(',')); } catch (e) { failJob(e.message); return; }
  try {
    const lib = await loadScript(PDFLIB, 'PDFLib');
    const stamp = new Date().toISOString().slice(0, 10);
    const groups = mode === 'single' ? imgs.map((f) => [f]) : [imgs];
    let last = '';
    for (let g = 0; g < groups.length; g++) {
      const grp = groups[g]; const a = 3 + (g / groups.length) * 94; const b = 3 + ((g + 1) / groups.length) * 94;
      const bytes = await imagesPdfBytes(lib, grp, { page, orient, compressed: mode === 'compressed' }, signal, a, b);
      aborted(signal);
      const name = grp.length === 1 ? `${baseName(grp[0].name)}${mode === 'compressed' ? '_comprimido' : ''}.pdf`
        : `grupo_imagens_${stamp}${mode === 'compressed' ? '_comprimido' : ''}.pdf`;
      progress(t('A guardar…'), b, name);
      await saveFile({ name, kind: 'pdf', blob: new Blob([bytes], { type: 'application/pdf' }), meta: '', origin: 'img', count: grp.length });
      last = name;
    }
    finishJob(groups.length > 1 ? t('{n} PDF criados', { n: groups.length }) : last);
  } catch (e) {
    if (e?.name === 'AbortError' || signal.aborted) return;
    failJob(e?.message || t('Erro inesperado.'));
  }
}
