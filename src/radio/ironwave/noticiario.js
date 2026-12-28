// IronWave — alinhamento e guião do noticiário. Só regras, sem rede nem áudio (testes: scripts/testar-noticiario.mjs).
// Ordem: destaques → última hora da cidade (se houver) → última hora de Portugal → temas. Cada fala é uma notícia
// inteira e as vozes alternam: senhora, homem, senhora…

export const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const MIN = 60000;
export const ULTIMA_HORA = 90 * MIN; // o que conta como "última hora"
const VALIDADE = 12 * 60 * MIN; // notícias mais antigas não entram
const HORA_RECENTE = 10 * MIN; // hora já dita há menos disto: não se repete
const MIN_NOTICIAS = 2; // com menos do que isto não há edição

// tom: ritmo da voz (sóbrio, neutro, vivo)
const SOBRIO = 0.95; const NEUTRO = 0.98; const VIVO = 1.04;
export const TEMAS = [
  { id: 'politica', ritmo: SOBRIO, entradas: ['Na atualidade política.', 'Passamos à política.'],
    re: /\b(governo|ministr\w*|parlament\w*|assembleia da republica|deputad\w*|partid\w*|psd|ps|chega|iniciativa liberal|livre|bloco de esquerda|pcp|cds|pan|autarqu\w*|autarquic\w*|camara municipal|presidente da camara|vereador\w*|presidente da republica|presidenciais|eleic\w*|orcamento do estado|primeiro-ministro|ministerio|veto|promulg\w*)\b/ },
  { id: 'sociedade', ritmo: SOBRIO, entradas: ['Em sociedade.', 'Na atualidade do país.'], re: /./ }, // o que não couber noutro tema
  { id: 'economia', ritmo: NEUTRO, entradas: ['Na economia.', 'Vamos à economia e aos negócios.'],
    re: /\b(econom\w*|financ\w*|empresa\w*|mercado\w*|bolsa|psi|emprego|desemprego|salari\w*|inflac\w*|bce|banco\w*|banca|impost\w*|irs|iva|pib|exporta\w*|investiment\w*|euribor|credito|habitac\w*|rendas?|combustive\w*|precos?|gasoleo|gasolina|negocio\w*|custo de vida|divida)\b/ },
  { id: 'internacional', ritmo: SOBRIO, entradas: ['Lá fora.', 'No plano internacional.'],
    re: /\b(mocambi\w*|brasil\w*|angol\w*|eua|estados unidos|trump|ucrani\w*|russ\w*|putin|israel\w*|gaza|palestin\w*|irao|china|chines\w*|espanh\w*|franc[ae]s\w*|franca|alemanha|alema\w*|italia\w*|reino unido|britanic\w*|venezuel\w*|cuba\w*|servia\w*|cabo verde|guine|nato|onu|uniao europeia|macau|siria|libano|japao|india)\b/ },
  { id: 'cultura', ritmo: VIVO, entradas: ['Na cultura.', 'Agora, cultura e artes.'],
    re: /\b(cinema|filmes?|realizador\w*|music\w*|concerto\w*|festiva\w*|album|cantor\w*|banda|livros?|literat\w*|escritor\w*|teatro|exposic\w*|museu\w*|patrimonio|pintor\w*|artista\w*|cultura\w*)\b/ },
  { id: 'desporto', ritmo: VIVO, entradas: ['No desporto.', 'Vamos ao desporto.'],
    re: /\b(futebol|liga|benfica|sporting|fc porto|sc braga|vitoria sc|selecao|campeonato|campeao|campea|treinador\w*|jogador\w*|golos?|taca|andebol|futsal|basquetebol|hoquei|voleibol|ciclis\w*|atletismo|tenis|mundial de|olimpic\w*|gverreir\w*|formula 1|motogp)\b/ },
  { id: 'ciencia', ritmo: NEUTRO, entradas: ['Na ciência e na tecnologia.', 'Em ciência e tecnologia.'],
    re: /\b(cienc\w*|cientist\w*|investigador\w*|tecnolog\w*|digital|inteligencia artificial|ia|espacia\w*|aeroespacial|satelite\w*|nasa|esa|startup\w*|internet|software|robot\w*|descoberta|inovac\w*|telemove\w*|computador\w*|transicao energetica|energias? renovave\w*)\b/ },
];
const tema = (id) => TEMAS.find((t) => t.id === id);
const PT = /\b(portug\w*|lisboa|governo portugues)\b/;

const MINHO = /\b(minho|braga|bracarense\w*|guimaraes|vimaranense\w*|famalicao|barcelos|fafe|esposende|vizela|vila verde|amares|povoa de lanhoso|vieira do minho|terras de bouro|cabeceiras de basto|celorico de basto|viana do castelo|ponte de lima|ponte da barca|arcos de valdevez|moncao|melgaco|caminha|cerveira|paredes de coura|geres)\b/;

/** Tema de uma notícia: desporto, cultura e internacional vêm certos do jornal; nos outros manda o texto. */
export function temaDe(n) {
  if (['desporto', 'cultura', 'internacional', 'ciencia'].includes(n.tema)) return n.tema;
  const x = norm(`${n.title} ${n.summary || ''}`); const t = norm(n.title);
  if (tema('internacional').re.test(t) && !PT.test(x)) return 'internacional';
  if (n.tema && tema(n.tema)?.re.test(x)) return n.tema;
  for (const id of ['desporto', 'politica', 'economia', 'cultura', 'ciencia']) if (tema(id).re.test(t)) return id;
  if (tema('internacional').re.test(x) && !PT.test(x)) return 'internacional';
  return 'sociedade';
}

// não são notícias para ler na rádio: opinião, programas, diretos, truques, sorteios, apostas, guias de TV
const LIXO_URL = /\/(opiniao|programas?|podcasts?|videos?|fotogalerias?|horoscopo|passatempos|publireportagem|conteudo-patrocinado|branded|colunistas?|cronicas?)\//i;
const LIXO = /(^as noticias d|noticiario|ouca aqui|podcast|horoscopo|euromilhoes|milhao saiu|m1lhao|totoloto|truques|saiba (como|quais|o que)|como (evitar|resolver|poupar)|onze provavel|onde (assistir|ver)|horarios? e onde|jogos de hoje|palpite|prognostico|resumos? ::|na tv\b|revista de imprensa|capas? dos jornais|receita d|fact.?check|promoc(ao|oes) |\bsaldos\b|black friday|estado do tempo|\d ?ºc|opiniao|revista do ano|edicao especial|magazine|em revista|^portugal em 20)/;

const pontua = (x) => x.replace(/[\s,;:–—-]+$/, '').replace(/([^.!?…])$/, '$1.').replace(/…$/, '.');
const frases = (t) => String(t).match(/[^.!?…]+(?:[.!?…](?!\s|$)[^.!?…]*)*[.!?…]*/g)?.map((x) => x.trim()).filter(Boolean) || [];
/** Texto de jornal → texto para dizer em voz alta. */
export function paraLer(t) {
  return String(t || '')
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
    .replace(/^\s*(última hora|ao minuto|em atualização|em direto|vídeo|exclusivo|oficial|atualização)\s*[:|–—-]\s*/i, '')
    .replace(/\s*[([][^)\]]*[)\]]/g, '') // (com vídeo), (ANSR), [em atualização]
    .replace(/[.!]?\s*(siga aqui|veja aqui|veja o vídeo|veja as imagens|acompanhe aqui|acompanhamos aqui[^.]*|saiba mais)\.?\s*$/i, '.')
    .replace(/[«»"“”*#_`>]/g, '').replace(/\s[‘']|[’'](?=[\s,.;:]|$)/g, ' ')
    .replace(/\s*[—–|·•]\s*|\s-\s/g, ', ')
    .replace(/(\d)\s?ME\b/g, '$1 milhões de euros')
    .replace(/(\d)\s?%/g, '$1 por cento').replace(/(\d)\s?€/g, '$1 euros').replace(/€\s?(\d[\d.,]*)/g, '$1 euros')
    .replace(/(\d)\s?º\s?C\b|(\d)\s?°\s?C\b/g, '$1$2 graus').replace(/\bkm\/h\b/g, 'quilómetros por hora').replace(/(\d)\s?km\b/g, '$1 quilómetros')
    .replace(/\b(\d{1,2})[h:](\d{2})\b/g, '$1 e $2').replace(/\b(\d{1,2})h\b/g, '$1 horas')
    .replace(/\b(\d{1,2})-(\d{1,2})\b/g, '$1 a $2')
    .replace(/\bn\.?º\s?/gi, 'número ').replace(/\bSr\.\s/g, 'Senhor ').replace(/\bDr\.\s/g, 'Doutor ')
    .replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').replace(/([,.;:])[,.;:]+/g, '$1').trim();
}

const PARADA = new Set('para pelo pela pelos pelas com sem sobre entre mais menos esta este isto nesta neste hoje ontem anos dois tres quando como onde apos ate foram serao esta-se diz disse vai novo nova portugal'.split(' '));
const palavras = (t) => new Set(norm(t).split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !PARADA.has(w)));
const parecidas = (a, b) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n / Math.max(1, Math.min(a.size, b.size)); };
const nomes = (t) => [...new Set((String(t).match(/(?<!^)(?<![.!?:]\s)\b\p{Lu}[\p{L}]{3,}/gu) || []).map(norm))].filter((w) => !PARADA.has(w));
export const chave = (n) => n.url || norm(n.title);

/** Notícia pronta a ler ({ titulo, texto }) ou null se não servir para rádio. */
export function prepara(n) {
  const x = norm(n.title);
  if (!n.title || LIXO.test(x) || LIXO_URL.test(n.url || '')) return null;
  const partes = frases(paraLer(n.title));
  let titulo = pontua(partes.join(' '));
  let resumo = '';
  for (const f of frases(paraLer(n.summary))) { // só frases completas
    if (!/[.!?]$/.test(f) || resumo.length + f.length > 330) break;
    resumo = `${resumo} ${f}`.trim();
  }
  if (/^\s*["“«'‘]/.test(n.title) || partes.some((f) => f.endsWith('?'))) { // citação ou pergunta não informam: vale o resumo
    if (resumo.length < 80) return null;
    titulo = frases(resumo)[0]; return { titulo, texto: resumo };
  }
  if (titulo.length < 18) return null;
  const repete = resumo && parecidas(palavras(titulo), palavras(resumo)) >= 0.7; // o resumo já diz o título
  return { titulo, texto: repete && resumo.length > titulo.length ? resumo : `${titulo} ${resumo}`.trim() };
}

/**
 * Escolhe e ordena as notícias.
 * @param {{ itens: object[], cidade: string, lidas?: object, agora?: number }} o  lidas: chaves já dadas em antena
 * @returns {{ cidade: string, blocos: { id: string, itens: object[] }[] }}
 */
export function alinhamento({ itens, cidade, lidas = {}, agora = Date.now() }) {
  const cid = norm(cidade); const vistas = []; const vezes = {};
  // O Minho também dá notícias do país e do mundo: só conta como local o que fala da região
  const minho = (n) => n.source === 'O Minho' && MINHO.test(norm(`${n.title} ${n.summary || ''}`));
  const boas = itens.map((n) => (n.source === 'O Minho' ? { ...n, minho: minho(n), local: minho(n) } : n)).filter((n) => n.title && !lidas[chave(n)] && agora - n.date < VALIDADE)
    .map((n) => ({ ...n, ...prepara(n), id: chave(n), assunto: temaDe(n), idade: agora - n.date }))
    .filter((n) => n.texto && (!n.local || (cid && (n.minho || norm(n.title).includes(cid)))))
    .map((n) => ({ ...n, daCidade: !!(n.local && cid && norm(n.title).includes(cid)), pal: palavras(`${n.titulo}`), gente: nomes(n.titulo) }))
    // com resumo vale mais do que só com título; entre iguais, a mais recente
    .sort((a, b) => (b.texto.length > b.titulo.length + 30) - (a.texto.length > a.titulo.length + 30) || a.idade - b.idade);
  const tira = (max, serve) => {
    const out = [];
    for (const n of boas) {
      if (out.length >= max) break;
      if (n.usada || !serve(n)) continue;
      if (vistas.some((v) => parecidas(v.pal, n.pal) >= 0.5)) { n.usada = true; continue; } // a mesma notícia noutro jornal
      if (n.gente.some((g) => g !== cid && (vezes[g] || 0) >= 2)) continue; // não encher a edição com o mesmo assunto
      n.gente.forEach((g) => { vezes[g] = (vezes[g] || 0) + 1; });
      n.usada = true; vistas.push(n); out.push(n);
    }
    return out;
  };
  const urgente = (n) => n.idade < ULTIMA_HORA && ['politica', 'sociedade', 'economia'].includes(n.assunto);
  const blocos = [
    { id: 'local', itens: tira(2, (n) => n.daCidade && urgente(n)) }, // vazio = salta logo para Portugal
    { id: 'nacional', itens: tira(2, (n) => !n.local && urgente(n)) },
    ...TEMAS.map((t) => ({ id: t.id, itens: [...tira(1, (n) => !n.local && n.assunto === t.id), ...tira(1, (n) => n.local && n.assunto === t.id)] })),
  ].filter((b) => b.itens.length);
  return { cidade, blocos };
}

const N = ['', 'uma', 'duas', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'catorze', 'quinze', 'dezasseis', 'dezassete', 'dezoito', 'dezanove', 'vinte', 'vinte e uma', 'vinte e duas', 'vinte e três'];
/** "São quinze horas." / "É uma e vinte e cinco." */
export function horaFalada(hh, mm) {
  const h = Number(hh); const m = Number(mm);
  const base = h === 0 ? 'É meia-noite' : h === 12 ? 'É meio-dia' : h === 1 ? 'É uma' : `São ${N[h]}`;
  if (m) return `${base} e ${m}.`;
  return h === 0 || h === 12 ? `${base}.` : `${base} ${h === 1 ? 'hora' : 'horas'}.`;
}
/** A IA só diz as horas se ninguém as disse há pouco (o sinal horário gravado marca `ditaEm`). */
export const dizHoras = (ditaEm, agora = Date.now()) => !ditaEm || agora - ditaEm > HORA_RECENTE;

const saudacao = (hh) => (hh < 6 || hh >= 20 ? 'Boa noite' : hh < 12 ? 'Bom dia' : 'Boa tarde');
const PERTO = ['Mais perto de si, na região de', 'E na região de', 'Também por'];
const VOZES = ['raquel', 'duarte'];

/**
 * Alinhamento → falas por ordem, com a voz alternada. null se não houver notícias que cheguem.
 * Falas: { text, voz, ritmo, pausa (ms depois), noticia? }
 */
export function guiao(plano, { hh }) {
  const todas = plano.blocos.flatMap((b) => b.itens);
  if (todas.length < MIN_NOTICIAS) return null;
  let v = 0; let perto = 0; const falas = [];
  const fala = (text, ritmo, pausa, noticia = null) => falas.push({ text, voz: VOZES[v++ % 2], ritmo, pausa, noticia });
  fala(`${saudacao(Number(hh))}. Esta é a edição de notícias da IronWave.`, NEUTRO, 350);
  // destaques: a 1.ª notícia de cada bloco, com o que é urgente à cabeça
  const topo = plano.blocos.map((b) => b.itens[0]).filter((n) => n.titulo.length <= 120).slice(0, 3).map((n) => frases(n.titulo)[0]);
  if (topo.length) fala(`Em destaque. ${topo.length > 1 ? `${topo.slice(0, -1).join(' ')} E ainda. ${topo[topo.length - 1]}` : topo[0]}`, NEUTRO, 900);
  plano.blocos.forEach((b) => {
    const t = tema(b.id);
    const abre = b.id === 'local' ? `Última hora em ${plano.cidade}.` : b.id === 'nacional' ? 'Última hora em Portugal.' : t.entradas[Number(hh) % t.entradas.length];
    b.itens.forEach((n, i) => {
      const liga = i === 0 ? `${abre} ` : n.local && b.id !== 'local' ? `${PERTO[perto++ % PERTO.length]} ${plano.cidade}. ` : '';
      fala(`${liga}${n.texto}`, (t || tema(n.assunto)).ritmo, i === b.itens.length - 1 ? 800 : 500, n);
    });
  });
  fala('E é assim que fechamos esta edição. A música continua, na IronWave.', NEUTRO, 0);
  return falas;
}

/** O texto reescrito pela IA só serve se não trouxer números novos, horas nem conversa a mais. */
export function aceitaIA(texto, original) {
  const t = paraLer(texto);
  if (t.length < 40 || t.length > 420 || !/[.!?]$/.test(t) || /\b(são|é) \S+( e \S+)* horas?\b|noticiário|ouvintes?/i.test(t)) return null;
  const nums = (x) => new Set(x.match(/\d+(?:[.,]\d+)*/g) || []);
  const tem = nums(original); for (const k of nums(t)) if (!tem.has(k)) return null;
  return t;
}
