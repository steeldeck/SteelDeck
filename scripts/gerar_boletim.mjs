#!/usr/bin/env node
// Boletim horário de notícias da IronWave (Portugal e Braga), no estilo de locutor de rádio.
// Corre de hora a hora no GitHub Actions (pages.yml), depois de recolher as notícias, ou no PC (cron / Agendador de Tarefas).
//
// Entradas:  public/data/noticias.json (recolhido por scripts/fetch-noticias.mjs; sem ele, usa o publicado no site)
//            boletim da hora anterior (publicado no site, ou state/last_items.json no modo --local) → anti-repetição
// Saídas:    public/data/boletim.json            { slot, generated, script, guiao, items, byAi }  (lido pela IronWave)
//            public/audio/boletim/boletim.mp3      voz pt-PT (edge-tts; se falhar, o servidor da app)
//            --local: output/AAAA-MM-DD/HH-00/{script_tts.txt, guiao_producao.md, boletim.mp3}, state/last_items.json, logs/boletim.log
// Texto:     com NVIDIA_API_KEY ou ANTHROPIC_API_KEY, redigido pela IA com prompts/radio_pt.md (sem inventar factos);
//            sem chave (ou se a IA falhar), um boletim montado com os títulos e resumos.
// Opções:    --local (pastas output/state/logs)  --no-audio  --voz=pt-PT-RaquelNeural  --esta-hora  --forcar
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { NEWS_SECTIONS, isForeign } from '../src/radio/ironwave/news.js';

const ARGS = new Set(process.argv.slice(2));
const LOCAL = ARGS.has('--local');
const VOZ = (process.argv.find((a) => a.startsWith('--voz=')) || '').slice(6) || process.env.BOLETIM_VOZ || 'pt-PT-DuarteNeural';
const SITE = 'https://steeldeck.github.io/SteelDeck/';
const TTS_SERVER = process.env.BOLETIM_TTS_URL || 'https://steeldeck.onrender.com/tts/preview';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const TZ = 'Europe/Lisbon';

// ---------- registo ----------
const logLines = [];
const log = (...a) => { const l = `[${new Date().toISOString()}] ${a.join(' ')}`; logLines.push(l); console.log(l); };
function flushLog() {
  if (!LOCAL) return;
  const d = path.join(ROOT, 'logs'); fs.mkdirSync(d, { recursive: true });
  fs.appendFileSync(path.join(d, 'boletim.log'), logLines.join('\n') + '\n');
}

// ---------- hora de Lisboa ----------
function lisbon(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('pt-PT', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'long', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value]));
  const longDay = new Intl.DateTimeFormat('pt-PT', { timeZone: TZ, day: 'numeric', month: 'long' }).format(d);
  return { ymd: `${p.year}-${p.month}-${p.day}`, hh: p.hour, mm: p.minute, wd: p.weekday, longDay };
}

// ---------- notícias ----------
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const clean = (x) => String(x || '').replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '').replace(/\s+/g, ' ').trim();
const idOf = (n) => n.url || norm(n.title);
async function getJson(url, ms = 20000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(url, { signal: ctl.signal, headers: { 'cache-control': 'no-cache' } }); return r.ok ? await r.json() : null; } catch { return null; } finally { clearTimeout(t); }
}
async function loadNews() {
  const f = path.join(ROOT, 'public/data/noticias.json');
  try { const j = JSON.parse(fs.readFileSync(f, 'utf8')); if (j?.countries?.PT) { log('notícias: ficheiro local'); return j; } } catch { /* sem ficheiro */ }
  const j = await getJson(`${SITE}data/noticias.json?t=${Date.now()}`);
  if (j) log('notícias: site publicado (fallback)');
  return j;
}
async function loadPrevious() {
  if (LOCAL) { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'state/last_items.json'), 'utf8')); } catch { return null; } }
  return getJson(`${SITE}data/boletim.json?t=${Date.now()}`);
}

function pick(news, prev) {
  const pt = news?.countries?.PT || {};
  const before = new Set(prev?.items || []);
  const now = Date.now(); const maxAge = 6 * 3600e3;
  const fresh = (l) => (l || []).filter((n) => n.title && (!n.date || now - n.date < maxAge)).sort((a, b) => (b.date || 0) - (a.date || 0));
  const sections = NEWS_SECTIONS.map((s) => ({ id: s.id, label: s.label, re: s.re, items: [] }));
  const nat = fresh(pt.national);
  for (const n of nat) {
    if (before.has(idOf(n))) continue; // já dada na hora anterior
    if (isForeign(norm(`${n.title} ${n.summary || ''}`))) continue; // boletim é sobre Portugal
    const s = sections.find((q) => q.re.test(norm(`${n.title} ${n.summary || ''}`)));
    if (s.items.length < 2) s.items.push(n);
  }
  const taken = new Set(sections.flatMap((s) => s.items.map(idOf)));
  const braga = fresh(pt.regions?.BRG).filter((n) => !before.has(idOf(n)) && !taken.has(idOf(n))).slice(0, 2);
  // ordem pedida: Nacional/Sociedade, Ciência e Tecnologia, Política, Economia
  const order = ['nacional', 'ciencia', 'politica', 'economia'];
  const out = order.map((id) => sections.find((s) => s.id === id)).filter((s) => s.items.length);
  if (braga.length) out.push({ id: 'braga', label: 'Braga e Minho', items: braga });
  return out;
}

// ---------- texto preparado para TTS ----------
function forTts(t) {
  return String(t)
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
    .replace(/\s*[—–]\s*/g, ', ').replace(/\s*[·•|]\s*/g, ', ')
    .replace(/[«»"“”]/g, '').replace(/[()[\]]/g, '')
    .replace(/(\d)\s?%/g, '$1 por cento').replace(/(\d)\s?€/g, '$1 euros').replace(/€\s?(\d[\d.,]*)/g, '$1 euros')
    .replace(/\b(\d{1,2})h(\d{2})\b/g, '$1 e $2').replace(/\b(\d{1,2})h\b/g, '$1 horas')
    .replace(/\bn\.?º\s?/gi, 'número ').replace(/\bSr\.\s/g, 'Senhor ').replace(/\bDr\.\s/g, 'Doutor ')
    .replace(/[*#_`>]/g, '').replace(/[ \t]+/g, ' ').replace(/ ,/g, ',').trim();
}
const dot = (x) => clean(x).replace(/([^.!?…])$/, '$1.');

// ---------- boletim sem IA ----------
function templateBulletin(sections, L) {
  const tts = [`São ${Number(L.hh)} horas desta ${L.wd}, ${L.longDay}. Este é o boletim de notícias da IronWave.`];
  const gui = [`# Boletim IronWave · ${L.ymd} ${L.hh}:00`, '', '[INDICATIVO] [CAMA MUSICAL BAIXA]', '', `**Locutor:** São ${Number(L.hh)} horas desta ${L.wd}, ${L.longDay}. Este é o boletim de notícias da IronWave.`];
  for (const s of sections) {
    tts.push('', s.label);
    gui.push('', '[SEPARADOR]', `## ${s.label}`);
    s.items.forEach((n, i) => {
      const sum = n.summary && n.summary.length > 15 ? ` ${dot(n.summary)}` : '';
      const line = `${i ? 'E ainda: ' : ''}${dot(n.title)}${sum}`;
      tts.push(line); gui.push(`- ${line} _(${clean(n.source)})_`);
    });
  }
  if (!sections.some((s) => s.id === 'braga')) {
    const ponte = 'Por Braga e pelo Minho, sem novidades de relevo nesta hora.';
    tts.push('', ponte); gui.push('', '[SEPARADOR]', '## Braga e Minho', `- ${ponte}`);
  }
  const fim = 'Voltamos dentro de uma hora com mais notícias. Mantenha-se sintonizado na IronWave.';
  tts.push('', fim); gui.push('', '[FECHO]', `**Locutor:** ${fim}`, '', '[SOBE MÚSICA]');
  return { script: forTts(tts.join('\n')), guiao: gui.join('\n') };
}

// ---------- boletim redigido pela IA ----------
async function aiBulletin(sections, L, prev) {
  const system = fs.readFileSync(path.join(ROOT, 'prompts/radio_pt.md'), 'utf8');
  const fmt = (n) => `- ${clean(n.title)}${n.summary ? ` — ${clean(n.summary)}` : ''} (${clean(n.source)})`;
  const user = [
    `Data e hora (Europe/Lisbon): ${L.wd}, ${L.longDay} de ${L.ymd.slice(0, 4)}, ${L.hh}:${L.mm}. Escreve o boletim das ${Number(L.hh)} horas.`,
    '', 'NOTÍCIAS NOVAS DESTA HORA (por bloco):',
    ...sections.map((s) => `\n## ${s.label}\n${s.items.map(fmt).join('\n')}`),
    !sections.some((s) => s.id === 'braga') ? '\n## Braga e Minho\n(sem notícias novas nesta hora: faz uma ponte curta, sem inventar)' : '',
    '', 'BOLETIM DA HORA ANTERIOR (não repetir; só "Atualização da hora:" se houver novidade):', prev?.script ? prev.script.slice(0, 2500) : '(nenhum)',
  ].join('\n');
  let text = null;
  try {
    if (process.env.NVIDIA_API_KEY) {
      const r = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
        method: 'POST', headers: { Authorization: `Bearer ${process.env.NVIDIA_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-lightning-30b-a3b', temperature: 0.4, max_tokens: 1800, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
      });
      if (!r.ok) throw new Error(`NVIDIA ${r.status}`);
      text = (await r.json()).choices?.[0]?.message?.content;
      log('texto: IA NVIDIA');
    } else if (process.env.ANTHROPIC_API_KEY) {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5', max_tokens: 1800, system, messages: [{ role: 'user', content: user }] }),
      });
      if (!r.ok) throw new Error(`Anthropic ${r.status}`);
      text = (await r.json()).content?.map((c) => c.text || '').join('');
      log('texto: IA Anthropic');
    }
  } catch (e) { log('IA falhou:', e.message); return null; }
  if (!text) return null;
  text = text.replace(/<think>[\s\S]*?<\/think>/g, ''); // modelos que "pensam em voz alta"
  const m = text.match(/#+\s*LOCU[ÇC][ÃA]O LIMPA\s*([\s\S]*?)#+\s*GUI[ÃA]O\s*([\s\S]*)$/i);
  if (!m || m[1].trim().length < 150) { log('IA: formato inesperado, uso o boletim simples'); return null; }
  return { script: forTts(m[1].replace(/```/g, '')), guiao: m[2].replace(/```/g, '').trim() };
}

// ---------- áudio ----------
function hasCmd(cmd, args = ['--help']) { try { execFileSync(cmd, args, { stdio: 'ignore', timeout: 20000 }); return true; } catch { return false; } }
async function makeAudio(text, out) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const raw = out.replace(/\.mp3$/, '.raw.mp3');
  // 1) edge-tts (grátis, vozes neurais pt-PT)
  try {
    const bin = hasCmd('edge-tts') ? ['edge-tts', []] : ['python3', ['-m', 'edge_tts']];
    execFileSync(bin[0], [...bin[1], '--voice', VOZ, '--rate=-4%', '--text', text, '--write-media', raw], { stdio: 'pipe', timeout: 180000 });
    log(`áudio: edge-tts ${VOZ}`);
  } catch (e) {
    log('edge-tts falhou:', String(e.message || e).split('\n')[0], '→ servidor da app');
    // 2) servidor da app (mesma voz Duarte), frase a frase, e junta com ffmpeg
    const parts = text.split(/\n+|(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length > 1);
    const dir = fs.mkdtempSync(path.join(path.dirname(out), 'tts-'));
    const list = [];
    for (let i = 0; i < parts.length; i++) {
      let r = null;
      for (let k = 0; k < 3 && !(r && r.ok); k++) { // 3 tentativas (o servidor gratuito por vezes falha uma)
        if (k) await new Promise((ok) => setTimeout(ok, 2500 * k));
        r = await fetch(TTS_SERVER, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: parts[i], voice: 'duarte', speed: 1 }) }).catch(() => null);
      }
      if (!r || !r.ok) { log('servidor TTS falhou na frase', i + 1); fs.rmSync(dir, { recursive: true, force: true }); return false; }
      const f = path.join(dir, `${String(i).padStart(3, '0')}.mp3`); fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); list.push(f);
    }
    fs.writeFileSync(path.join(dir, 'lista.txt'), list.map((f) => `file '${f}'`).join('\n'));
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'lista.txt'), raw]);
    fs.rmSync(dir, { recursive: true, force: true });
    log('áudio: servidor da app (Duarte), ' + parts.length + ' frases');
  }
  try { // volume igual ao do locutor gravado, mono, leve
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', raw, '-af', 'loudnorm=I=-16:TP=-1.5', '-ac', '1', '-ar', '24000', '-b:a', '48k', out]);
    fs.rmSync(raw, { force: true });
  } catch { fs.renameSync(raw, out); }
  return true;
}

// O site é publicado de novo a cada envio: o boletim desta hora (e o áudio) têm de ir outra vez
async function republish(prev) {
  fs.mkdirSync(path.join(ROOT, 'public/data'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'public/data/boletim.json'), JSON.stringify(prev));
  if (!prev.audio) return;
  try {
    const r = await fetch(`${SITE}${prev.audio}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const out = path.join(ROOT, 'public/audio/boletim/boletim.mp3');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, Buffer.from(await r.arrayBuffer()));
    log('áudio anterior copiado do site');
  } catch (e) { log('áudio anterior indisponível:', e.message); prev.audio = null; fs.writeFileSync(path.join(ROOT, 'public/data/boletim.json'), JSON.stringify(prev)); }
}

// ---------- principal ----------
async function main() {
  // corre aos :17 (cron do GitHub, por vezes atrasado): depois dos :15 prepara o boletim da hora SEGUINTE,
  // que a IronWave toca a seguir ao sinal horário dessa hora
  const nowL = lisbon();
  const L = Number(nowL.mm) >= 15 && !ARGS.has('--esta-hora') ? lisbon(new Date(Date.now() + 3600e3)) : nowL;
  L.mm = '00';
  const slot = `${L.ymd} ${L.hh}:00`;
  log('boletim', slot, LOCAL ? '(local)' : '(site)');
  const news = await loadNews();
  if (!news) { log('sem notícias (todas as fontes falharam): nada a fazer'); return; }
  const prev = await loadPrevious();
  const FORCE = ARGS.has('--forcar') || !!process.env.BOLETIM_FORCAR;
  if (prev?.slot === slot && !FORCE) {
    log('boletim desta hora já existe: volta a publicar o mesmo');
    if (!LOCAL) await republish(prev);
    return;
  }
  const sections = pick(news, prev);
  if (!sections.length) { log('sem notícias novas desde a hora anterior'); }
  const b = (sections.length && await aiBulletin(sections, L, prev)) || templateBulletin(sections, L);
  const byAi = !!(sections.length && (process.env.NVIDIA_API_KEY || process.env.ANTHROPIC_API_KEY) && !b.script.startsWith(`São ${Number(L.hh)} horas desta ${L.wd}, ${L.longDay}. Este é o boletim`));
  const items = [...new Set([...(prev?.slot && prev.slot.slice(0, 10) === L.ymd ? prev.items || [] : []), ...sections.flatMap((s) => s.items.map(idOf))])].slice(-200);
  const data = { slot, generated: new Date().toISOString(), voice: VOZ, byAi, script: b.script, guiao: b.guiao, items, audio: null };

  const outDir = LOCAL ? path.join(ROOT, 'output', L.ymd, `${L.hh}-00`) : null;
  const mp3 = LOCAL ? path.join(outDir, 'boletim.mp3') : path.join(ROOT, 'public/audio/boletim/boletim.mp3');
  if (!ARGS.has('--no-audio')) {
    try { if (await makeAudio(b.script, mp3)) data.audio = LOCAL ? mp3 : `audio/boletim/boletim.mp3?v=${L.ymd}-${L.hh}`; } catch (e) { log('áudio falhou:', e.message); }
  }
  if (LOCAL) {
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'script_tts.txt'), b.script + '\n');
    fs.writeFileSync(path.join(outDir, 'guiao_producao.md'), b.guiao + '\n');
    fs.mkdirSync(path.join(ROOT, 'state'), { recursive: true });
    fs.writeFileSync(path.join(ROOT, 'state/last_items.json'), JSON.stringify(data, null, 1));
    log('guardado em', path.relative(ROOT, outDir));
  } else {
    fs.mkdirSync(path.join(ROOT, 'public/data'), { recursive: true });
    fs.writeFileSync(path.join(ROOT, 'public/data/boletim.json'), JSON.stringify(data));
    log('guardado em public/data/boletim.json', data.audio ? '+ áudio' : '(sem áudio)');
  }
  console.log('\n===== LOCUÇÃO LIMPA =====\n' + b.script + '\n\n===== GUIÃO =====\n' + b.guiao);
}
main().catch((e) => { log('erro:', e.stack || e.message); process.exitCode = 0; }).finally(flushLog);
