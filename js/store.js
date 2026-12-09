/*
 * Dados do app: armazenamento local, importação e exportação.
 * Tudo fica no aparelho (localStorage). Nada é enviado para a internet.
 */
(function (root) {
  'use strict';

  var Sched = root.Scheduler || (typeof require !== 'undefined' ? require('./scheduler.js') : null);
  var KEY = 'flashcards.v1';
  var MAX_TEXT = 2000;
  var MAX_CARDS = 5000;
  var STATES = ['new', 'learning', 'review', 'relearning'];
  var HUES = [232, 168, 28, 330, 270, 95];

  var Store = { state: null, persistent: true, HUES: HUES };

  function defaultState() {
    return { version: 1, decks: [], log: {}, settings: { theme: 'auto', haptics: true, newPerDay: 20 } };
  }

  function uid(prefix) {
    return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function str(v, max) {
    if (typeof v === 'number' && isFinite(v)) v = String(v);
    if (typeof v !== 'string') return '';
    return v.replace(/\r\n?/g, '\n').slice(0, max || MAX_TEXT);
  }

  function num(v, def, min, max) {
    v = Number(v);
    if (!isFinite(v)) return def;
    return Math.min(max, Math.max(min, v));
  }

  function dateKey(ts) {
    var d = new Date(ts == null ? Date.now() : ts);
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }

  // ---------- limpeza de dados vindos de fora ----------
  function cleanCard(raw, keepProgress) {
    if (!raw || typeof raw !== 'object') return null;
    var front = str(raw.front, MAX_TEXT).trim();
    var back = str(raw.back, MAX_TEXT).trim();
    if (!front || !back) return null;
    var c = Sched.newCard(front, back);
    if (keepProgress && STATES.indexOf(raw.state) >= 0) {
      c.id = str(raw.id, 40) || c.id;
      c.state = raw.state;
      c.ease = num(raw.ease, 2.5, 1.3, 5);
      c.interval = num(raw.interval, 0, 0, 36500);
      c.due = num(raw.due, c.due, 0, 8.64e15);
      c.step = num(raw.step, 0, 0, 10);
      c.reps = num(raw.reps, 0, 0, 1e6);
      c.lapses = num(raw.lapses, 0, 0, 1e6);
      c.firstSeen = num(raw.firstSeen, 0, 0, 8.64e15);
      c.created = num(raw.created, c.created, 0, 8.64e15);
    }
    return c;
  }

  function cleanDeck(raw, keepProgress) {
    if (!raw || typeof raw !== 'object') return null;
    var cards = [];
    var src = Array.isArray(raw.cards) ? raw.cards : [];
    for (var i = 0; i < src.length && cards.length < MAX_CARDS; i++) {
      var c = cleanCard(src[i], keepProgress);
      if (c) cards.push(c);
    }
    var lang = str(raw.lang, 12);
    return {
      id: keepProgress ? (str(raw.id, 40) || uid('d')) : uid('d'),
      name: str(raw.name, 60).trim() || 'Baralho importado',
      created: Date.now(),
      newPerDay: num(raw.newPerDay, 20, 0, 500),
      lang: /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})?$/.test(lang) ? lang : '',
      hue: num(raw.hue, HUES[0], 0, 360),
      cards: cards
    };
  }

  function cleanState(raw) {
    var s = defaultState();
    if (!raw || typeof raw !== 'object') return s;
    if (Array.isArray(raw.decks)) {
      raw.decks.slice(0, 200).forEach(function (d) {
        var cd = cleanDeck(d, true);
        if (cd) s.decks.push(cd);
      });
    }
    if (raw.log && typeof raw.log === 'object') {
      Object.keys(raw.log).slice(0, 4000).forEach(function (k) {
        var v = raw.log[k];
        if (/^\d{4}-\d{2}-\d{2}$/.test(k) && Array.isArray(v)) {
          s.log[k] = [num(v[0], 0, 0, 1e6), num(v[1], 0, 0, 1e6)];
        }
      });
    }
    var st = raw.settings || {};
    s.settings.theme = ['auto', 'light', 'dark'].indexOf(st.theme) >= 0 ? st.theme : 'auto';
    s.settings.haptics = st.haptics !== false;
    s.settings.newPerDay = num(st.newPerDay, 20, 0, 500);
    return s;
  }

  // ---------- texto "frente;verso" ----------
  function parseTextCards(text) {
    var lines = String(text || '').replace(/\r\n?/g, '\n').split('\n').filter(function (l) { return l.trim(); });
    if (!lines.length) return [];
    var delim = null;
    ['\t', ';', '|'].forEach(function (d) {
      if (!delim && lines.some(function (l) { return l.indexOf(d) > 0; })) delim = d;
    });
    if (!delim) return [];
    var out = [];
    lines.forEach(function (l) {
      var i = l.indexOf(delim);
      if (i <= 0) return;
      var f = l.slice(0, i).trim(), b = l.slice(i + 1).trim();
      if (f && b) out.push({ front: f.slice(0, MAX_TEXT), back: b.slice(0, MAX_TEXT) });
    });
    return out.slice(0, MAX_CARDS);
  }

  // Lê o conteúdo de um arquivo ou texto colado.
  // Devolve { kind: 'backup'|'decks'|'cards'|'error', ... }
  function parseImport(text) {
    text = String(text || '').replace(/^﻿/, '').trim();
    if (!text) return { kind: 'error', message: 'O arquivo está vazio.' };
    if (text[0] === '{' || text[0] === '[') {
      var data;
      try { data = JSON.parse(text); } catch (e) { return { kind: 'error', message: 'Não consegui ler esse arquivo (JSON inválido).' }; }
      if (data && data.type === 'backup' && data.data) return { kind: 'backup', state: cleanState(data.data) };
      var list = Array.isArray(data) ? [{ name: 'Importado', cards: data }] : (Array.isArray(data.decks) ? data.decks : [data]);
      var decks = [];
      list.forEach(function (d) { var cd = cleanDeck(d, false); if (cd && cd.cards.length) decks.push(cd); });
      if (!decks.length) return { kind: 'error', message: 'Não encontrei cartões nesse arquivo.' };
      return { kind: 'decks', decks: decks };
    }
    var cards = parseTextCards(text);
    if (!cards.length) return { kind: 'error', message: 'Use uma linha por cartão: frente;verso (ou separado por tab).' };
    return { kind: 'cards', cards: cards };
  }

  function exportDeck(deck) {
    return {
      app: 'flashcards', type: 'deck', version: 1,
      name: deck.name, lang: deck.lang || '', hue: deck.hue,
      cards: deck.cards.map(function (c) { return { front: c.front, back: c.back }; })
    };
  }

  function exportBackup() {
    return { app: 'flashcards', type: 'backup', version: 1, exported: new Date().toISOString(), data: Store.state };
  }

  // ---------- persistência ----------
  Store.load = function () {
    var raw = null;
    try { raw = root.localStorage.getItem(KEY); } catch (e) { Store.persistent = false; }
    if (raw) {
      try { Store.state = cleanState(JSON.parse(raw)); return Store.state; } catch (e) { /* cai para o padrão */ }
    }
    Store.state = defaultState();
    Store.seed();
    return Store.state;
  };

  Store.save = function () {
    try { root.localStorage.setItem(KEY, JSON.stringify(Store.state)); Store.persistent = true; }
    catch (e) { Store.persistent = false; }
  };

  Store.replaceState = function (s) { Store.state = s; Store.save(); };

  Store.deck = function (id) {
    for (var i = 0; i < Store.state.decks.length; i++) if (Store.state.decks[i].id === id) return Store.state.decks[i];
    return null;
  };

  Store.addDeck = function (name, opts) {
    opts = opts || {};
    var n = Store.state.decks.length;
    var d = {
      id: uid('d'), name: str(name, 60).trim() || 'Novo baralho', created: Date.now(),
      newPerDay: Store.state.settings.newPerDay, lang: opts.lang || '',
      hue: opts.hue != null ? opts.hue : HUES[n % HUES.length], cards: []
    };
    Store.state.decks.push(d);
    return d;
  };

  Store.addCards = function (deck, pairs) {
    var added = 0;
    pairs.forEach(function (p) {
      var c = cleanCard(p, false);
      if (c && deck.cards.length < MAX_CARDS) { deck.cards.push(c); added++; }
    });
    return added;
  };

  Store.importDecks = function (decks) {
    decks.forEach(function (d, i) {
      d.hue = d.hue != null ? d.hue : HUES[(Store.state.decks.length + i) % HUES.length];
      Store.state.decks.push(d);
    });
  };

  // registro diário: [total respondido, acertos]
  Store.logReview = function (rating, ts) {
    var k = dateKey(ts), e = Store.state.log[k] || [0, 0];
    e[0] += 1;
    if (rating >= 3) e[1] += 1;
    Store.state.log[k] = e;
    return k;
  };

  Store.unlogReview = function (key, rating) {
    var e = Store.state.log[key];
    if (!e) return;
    e[0] = Math.max(0, e[0] - 1);
    if (rating >= 3) e[1] = Math.max(0, e[1] - 1);
    if (!e[0]) delete Store.state.log[key];
  };

  Store.todayCount = function (ts) {
    var e = Store.state.log[dateKey(ts)];
    return e ? e[0] : 0;
  };

  // dias seguidos com estudo (hoje ainda sem estudo não quebra a sequência)
  Store.streak = function (ts) {
    var t = ts == null ? Date.now() : ts;
    var day = Sched.startOfDay(t);
    if (!Store.state.log[dateKey(day)]) day = Sched.addDays(day, -1);
    var n = 0;
    while (Store.state.log[dateKey(day)]) { n++; day = Sched.addDays(day, -1); }
    return n;
  };

  Store.accuracy = function (days, ts) {
    var t = ts == null ? Date.now() : ts, total = 0, ok = 0;
    for (var i = 0; i < days; i++) {
      var e = Store.state.log[dateKey(Sched.addDays(t, -i))];
      if (e) { total += e[0]; ok += e[1]; }
    }
    return total ? Math.round((ok / total) * 100) : null;
  };

  Store.seed = function () {
    var en = Store.addDeck('Inglês básico', { lang: 'en-US', hue: HUES[0] });
    Store.addCards(en, [
      { front: 'to get used to', back: 'acostumar-se a' },
      { front: 'although', back: 'embora' },
      { front: 'to run out of', back: 'ficar sem' },
      { front: 'to look forward to', back: 'aguardar com ansiedade' },
      { front: 'whereas', back: 'enquanto que' },
      { front: 'to figure out', back: 'descobrir, entender' },
      { front: 'to turn down', back: 'recusar' },
      { front: 'on purpose', back: 'de propósito' },
      { front: 'as soon as possible', back: 'o mais rápido possível' },
      { front: 'to take care of', back: 'cuidar de' },
      { front: 'to give up', back: 'desistir' },
      { front: 'to catch up', back: 'pôr em dia' },
      { front: 'sooner or later', back: 'mais cedo ou mais tarde' },
      { front: 'to be about to', back: 'estar prestes a' }
    ]);
    var cap = Store.addDeck('Capitais do mundo', { hue: HUES[1] });
    Store.addCards(cap, [
      { front: 'Austrália', back: 'Camberra' },
      { front: 'Canadá', back: 'Ottawa' },
      { front: 'Turquia', back: 'Ancara' },
      { front: 'Suíça', back: 'Berna' },
      { front: 'Nigéria', back: 'Abuja' },
      { front: 'Japão', back: 'Tóquio' },
      { front: 'Egito', back: 'Cairo' },
      { front: 'Índia', back: 'Nova Délhi' }
    ]);
    Store.save();
  };

  Store.parseTextCards = parseTextCards;
  Store.parseImport = parseImport;
  Store.exportDeck = exportDeck;
  Store.exportBackup = exportBackup;
  Store.cleanState = cleanState;
  Store.dateKey = dateKey;
  Store.defaultState = defaultState;

  if (typeof module !== 'undefined' && module.exports) module.exports = Store;
  else root.Store = Store;
})(typeof self !== 'undefined' ? self : this);
