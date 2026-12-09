// Testes da lógica (sem navegador). Rode com: node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/scheduler.js');
const Store = require('../js/store.js');

const DAY = 24 * 60 * 60 * 1000;
const T0 = new Date(2026, 0, 15, 10, 0, 0).getTime(); // 15/01/2026 10:00

test('cartão novo respondido com "Errei" volta em 1 minuto', () => {
  const c = S.schedule(S.newCard('a', 'b', T0), S.AGAIN, T0);
  assert.equal(c.state, 'learning');
  assert.equal(c.due, T0 + 60 * 1000);
});

test('"Bom" duas vezes forma o cartão e agenda para amanhã', () => {
  let c = S.newCard('a', 'b', T0);
  c = S.schedule(c, S.GOOD, T0);
  assert.equal(c.state, 'learning');
  assert.equal(c.due, T0 + 10 * 60 * 1000);
  c = S.schedule(c, S.GOOD, T0 + 11 * 60 * 1000);
  assert.equal(c.state, 'review');
  assert.equal(c.interval, 1);
  assert.equal(c.due, S.addDays(T0, 1));
});

test('"Fácil" em cartão novo agenda para 4 dias', () => {
  const c = S.schedule(S.newCard('a', 'b', T0), S.EASY, T0);
  assert.equal(c.state, 'review');
  assert.equal(c.interval, 4);
});

test('o intervalo cresce com "Bom" e a facilidade se mantém', () => {
  let c = S.schedule(S.newCard('a', 'b', T0), S.EASY, T0); // 4 dias
  c = S.schedule(c, S.GOOD, T0 + 4 * DAY);
  assert.equal(c.interval, 10); // 4 * 2.5
  assert.equal(c.ease, 2.5);
});

test('errar um cartão de revisão reduz a facilidade e entra em reaprendizado', () => {
  let c = S.schedule(S.newCard('a', 'b', T0), S.EASY, T0);
  c = S.schedule(c, S.GOOD, T0 + 4 * DAY); // 10 dias
  c = S.schedule(c, S.AGAIN, T0 + 14 * DAY);
  assert.equal(c.state, 'relearning');
  assert.equal(c.lapses, 1);
  assert.ok(Math.abs(c.ease - 2.3) < 1e-9);
  assert.equal(c.interval, 5);
});

test('a facilidade nunca passa de 1,3 para baixo', () => {
  let c = S.schedule(S.newCard('a', 'b', T0), S.EASY, T0);
  for (let i = 0; i < 20; i++) c = S.schedule(S.schedule(c, S.AGAIN, T0 + i * DAY), S.GOOD, T0 + i * DAY);
  assert.ok(c.ease >= 1.3);
});

test('schedule não altera o cartão original', () => {
  const c = S.newCard('a', 'b', T0);
  const copy = JSON.stringify(c);
  S.schedule(c, S.GOOD, T0);
  assert.equal(JSON.stringify(c), copy);
});

test('revisões vencem no dia, mesmo no fim da tarde', () => {
  let c = S.schedule(S.newCard('a', 'b', T0), S.EASY, T0); // vence 19/01 (00:00)
  const manha = new Date(2026, 0, 19, 7, 0).getTime();
  assert.ok(S.isDueReview(c, manha));
  assert.ok(!S.isDueReview(c, new Date(2026, 0, 18, 23, 0).getTime()));
});

test('limite de cartões novos por dia', () => {
  const cards = [];
  for (let i = 0; i < 30; i++) cards.push(S.newCard('f' + i, 'b' + i, T0 + i));
  assert.equal(S.counts(cards, T0, 20).new, 20);
  let first = S.nextCard(cards, T0, 20);
  assert.equal(first.front, 'f0');
  // estudar 20 cartões esgota o limite do dia
  for (let i = 0; i < 20; i++) cards[i] = S.schedule(cards[i], S.EASY, T0);
  assert.equal(S.counts(cards, T0, 20).new, 0);
  assert.equal(S.nextCard(cards, T0, 20), null);
});

test('cartão em aprendizado aparece antes dos demais quando vence', () => {
  let a = S.schedule(S.newCard('a', 'b', T0), S.AGAIN, T0);
  const n = S.newCard('n', 'm', T0 + 1);
  assert.equal(S.nextCard([n, a], T0 + 2 * 60 * 1000, 20).front, 'a');
});

test('formato dos intervalos nos botões', () => {
  assert.equal(S.formatInterval(60 * 1000), '1 min');
  assert.equal(S.formatInterval(10 * 60 * 1000), '10 min');
  assert.equal(S.formatInterval(DAY), '1 dia');
  assert.equal(S.formatInterval(4 * DAY), '4 dias');
  assert.equal(S.formatInterval(14 * DAY), '2 sem');
  assert.equal(S.formatInterval(90 * DAY), '3 meses');
});

test('importação de texto: ponto e vírgula, tab e barra vertical', () => {
  assert.deepEqual(Store.parseTextCards('casa;house\ncarro;car'), [
    { front: 'casa', back: 'house' }, { front: 'carro', back: 'car' }
  ]);
  assert.equal(Store.parseTextCards('a\tb\nc\td').length, 2);
  assert.equal(Store.parseTextCards('a|b').length, 1);
  assert.equal(Store.parseTextCards('sem separador').length, 0);
});

test('importação de baralho em JSON e limpeza de dados', () => {
  const json = JSON.stringify({ type: 'deck', name: '<img src=x onerror=alert(1)>', cards: [
    { front: 'oi', back: 'hi' }, { front: '', back: 'vazio' }, { front: 'x' }, 'lixo', null
  ] });
  const r = Store.parseImport(json);
  assert.equal(r.kind, 'decks');
  assert.equal(r.decks[0].cards.length, 1);
  assert.equal(r.decks[0].name, '<img src=x onerror=alert(1)>'); // texto puro; a tela usa textContent
  assert.equal(r.decks[0].cards[0].state, 'new');
});

test('importação rejeita arquivos inválidos com mensagem', () => {
  assert.equal(Store.parseImport('').kind, 'error');
  assert.equal(Store.parseImport('{quebrado').kind, 'error');
  assert.equal(Store.parseImport('texto qualquer').kind, 'error');
});

test('backup guarda o progresso e valida números', () => {
  Store.state = Store.defaultState();
  const d = Store.addDeck('Teste');
  Store.addCards(d, [{ front: 'a', back: 'b' }]);
  d.cards[0] = S.schedule(d.cards[0], S.EASY, T0);
  const r = Store.parseImport(JSON.stringify(Store.exportBackup()));
  assert.equal(r.kind, 'backup');
  assert.equal(r.state.decks[0].cards[0].state, 'review');
  assert.equal(r.state.decks[0].cards[0].interval, 4);
  const bad = Store.cleanState({ decks: [{ name: 'x', cards: [{ front: 'a', back: 'b', state: 'review', ease: 'abc', interval: -5 }] }] });
  assert.equal(bad.decks[0].cards[0].ease, 2.5);
  assert.equal(bad.decks[0].cards[0].interval, 0);
});

test('sequência de dias e acertos', () => {
  Store.state = Store.defaultState();
  Store.logReview(3, T0);
  Store.logReview(1, T0);
  Store.logReview(4, T0 - DAY);
  Store.logReview(3, T0 - 2 * DAY);
  assert.equal(Store.streak(T0), 3);
  assert.equal(Store.todayCount(T0), 2);
  assert.equal(Store.accuracy(7, T0), 75);
  // sem estudo hoje, a sequência de ontem continua valendo
  assert.equal(Store.streak(T0 + DAY), 3);
  // pular um dia quebra
  assert.equal(Store.streak(T0 + 3 * DAY), 0);
});

test('desfazer um registro diminui os contadores', () => {
  Store.state = Store.defaultState();
  const k = Store.logReview(3, T0);
  Store.unlogReview(k, 3);
  assert.equal(Store.todayCount(T0), 0);
});
