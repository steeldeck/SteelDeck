// Testes das regras do noticiário da IronWave: node scripts/testar-noticiario.mjs [ficheiro com a resposta de /radio/noticias]
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { alinhamento, guiao, dizHoras, horaFalada, prepara, temaDe, aceitaIA, TEMAS } from '../src/radio/ironwave/noticiario.js';

const agora = Date.parse('2026-12-28T15:00:00Z'); const ha = (min) => agora - min * 60000;
let k = 0;
const n = (title, o = {}) => ({ title, summary: '', url: `https://jornal.pt/pais/${++k}`, date: ha(300), source: 'RTP', tema: '', local: false, ...o });
const base = () => [
  n('Governo aprova novo regime para professores contratados', { tema: 'politica' }),
  n('Hospital de Santa Maria abre nova urgência pediátrica'),
  n('Preços dos combustíveis voltam a subir na próxima semana', { tema: 'economia' }),
  n('Rei de Espanha inicia consultas para formar executivo', { tema: 'internacional' }),
  n('Museu do Azulejo reabre com exposição dedicada a Querubim Lapa', { tema: 'cultura' }),
  n('Iúri Leitão quer repetir medalhas nos próximos Jogos', { tema: 'desporto' }),
  n('Cientistas de Coimbra criam sensor para detetar incêndios', { tema: 'ciencia' }),
  n('Incêndio obriga a evacuar prédio em Setúbal', { date: ha(20) }),
];
const LOCAL = () => n('Despiste corta avenida principal de Braga', { local: true, date: ha(15), source: 'Correio do Minho' });
const ids = (itens, o = {}) => alinhamento({ itens, cidade: 'Braga', agora, ...o }).blocos.map((b) => b.id);

test('com notícias locais: cidade, Portugal e temas pela ordem pedida', () => {
  assert.deepEqual(ids([...base(), LOCAL()]), ['local', 'nacional', 'politica', 'sociedade', 'economia', 'internacional', 'cultura', 'desporto', 'ciencia']);
});
test('sem última hora na cidade: salta logo para Portugal, sem a mencionar', () => {
  const p = alinhamento({ itens: base(), cidade: 'Braga', agora }); assert.equal(p.blocos[0].id, 'nacional');
  assert.ok(!guiao(p, { hh: 15 }).some((f) => /Braga/.test(f.text)));
  const velha = { ...LOCAL(), date: ha(200) }; assert.equal(ids([...base(), velha])[0], 'nacional', 'notícia local antiga não é última hora');
});
test('O Minho: notícia do mundo não passa por notícia da região', () => {
  const p = alinhamento({ itens: [...base(), n('Estados Unidos bombardeiam instalações militares em Cuba', { local: true, source: 'O Minho' }), n('Carro entra em escola de Barcelos', { local: true, source: 'O Minho' })], cidade: 'Braga', agora });
  const l = p.blocos.flatMap((b) => b.itens).filter((x) => x.local); assert.equal(l.length, 1); assert.match(l[0].titulo, /Barcelos/);
});
test('sem cidade conhecida: nenhuma notícia local', () => {
  const p = alinhamento({ itens: [...base(), LOCAL(), n('Carro entra em escola de Barcelos', { local: true, source: 'O Minho' })], cidade: '', agora });
  assert.ok(!p.blocos.flatMap((b) => b.itens).some((x) => x.local));
});
test('horas: a IA cala-se se o sinal horário acabou de as dizer', () => {
  assert.equal(dizHoras(agora - 5000, agora), false); assert.equal(dizHoras(null, agora), true); assert.equal(dizHoras(ha(25), agora), true);
  assert.ok(!guiao(alinhamento({ itens: base(), cidade: 'Braga', agora }), { hh: 15 }).some((f) => /\b(são|é) \S+( e \S+)* horas?\b|meio-dia|meia-noite/i.test(f.text)));
  assert.equal(horaFalada('15', '00'), 'São quinze horas.'); assert.equal(horaFalada('01', '00'), 'É uma hora.'); assert.equal(horaFalada('00', '05'), 'É meia-noite e 5.'); assert.equal(horaFalada('22', '10'), 'São vinte e duas e 10.');
});
test('vozes sempre alternadas, abertura com destaques e fecho', () => {
  const f = guiao(alinhamento({ itens: [...base(), LOCAL()], cidade: 'Braga', agora }), { hh: 15 });
  f.forEach((x, i) => assert.equal(x.voz, i % 2 ? 'duarte' : 'raquel'));
  assert.match(f[0].text, /^Boa tarde/); assert.match(f[1].text, /^Em destaque/); assert.equal(f[0].noticia, null); assert.match(f.at(-1).text, /fechamos/);
  const r = (id) => TEMAS.find((t) => t.id === id).ritmo; assert.ok(r('politica') < r('desporto') && r('internacional') < r('cultura'));
});
test('sem notícias (ou só uma) não há edição', () => {
  assert.equal(guiao(alinhamento({ itens: [], cidade: 'Braga', agora }), { hh: 3 }), null);
  assert.equal(guiao(alinhamento({ itens: base().slice(0, 1), cidade: 'Braga', agora }), { hh: 3 }), null);
});
test('não repete notícias lidas nem a mesma notícia de outro jornal', () => {
  const b = base(); assert.ok(!ids(b, { lidas: { [b[7].url]: 1 } }).includes('nacional'));
  const p = alinhamento({ itens: [...b, n('Incêndio obriga a evacuar prédio de cinco andares em Setúbal', { date: ha(10) })], cidade: 'Braga', agora });
  assert.equal(p.blocos.flatMap((x) => x.itens).filter((x) => /Setúbal/.test(x.titulo)).length, 1);
});
test('deita fora o que não é notícia', () => {
  for (const t of ['As notícias da 1h', 'Jogos de hoje na TV: horários', 'M1lhão saiu em Lisboa', 'Saiba como resolver o problema dos AirPods', 'Quanto custa viver em Lisboa agora?']) assert.equal(prepara(n(t)), null, t);
  assert.equal(prepara(n('Seguro tem razão nesta matéria', { url: 'https://observador.pt/opiniao/x/' })), null);
});
test('texto pronto para ler em voz alta', () => {
  assert.equal(prepara(n('AO MINUTO: Preços sobem 5,2% às 18h30 (com vídeo)')).titulo, 'Preços sobem 5,2 por cento às 18 e 30.');
  assert.equal(prepara(n('Porto vence Nacional por 2-1 no Dragão')).titulo, 'Porto vence Nacional por 2 a 1 no Dragão.');
  assert.ok(!prepara(n('Câmara de Braga aprova novo orçamento', { summary: 'O executivo aprovou o documento. A oposição criticou a falta de' })).texto.includes('criticou'), 'frase cortada não se lê');
  assert.equal(temaDe(n('Quinze pessoas morreram nas estradas', { tema: 'economia' })), 'sociedade');
});
test('texto da IA: recusa números inventados e horas', () => {
  const o = 'Quinze pessoas morreram nas estradas, mais 3 do que no ano passado.';
  assert.ok(aceitaIA('Morreram quinze pessoas nas estradas portuguesas, mais 3 do que há um ano.', o));
  assert.equal(aceitaIA('Morreram 27 pessoas nas estradas portuguesas neste período de festas.', o), null);
  assert.equal(aceitaIA('São quinze horas e temos notícias das estradas portuguesas hoje.', o), null);
});
if (process.argv[2]) {
  const d = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  for (const f of guiao(alinhamento({ itens: d.itens, cidade: 'Braga', agora: d.generated }), { hh: 15 }) || []) console.log(`${f.voz} ${f.ritmo} | ${f.text}`);
}
