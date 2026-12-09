/*
 * Agendador de repetição espaçada (variação do SM-2, parecido com o Anki).
 *
 * Funções puras: não mexem no cartão recebido, devolvem uma cópia nova.
 * Assim dá para testar tudo em Node, sem navegador (veja tests/).
 *
 * Estados de um cartão:
 *   new        nunca estudado
 *   learning   passos curtos (minutos) antes de "formar" o cartão
 *   review     já aprendido; volta depois de N dias
 *   relearning errou um cartão de revisão; passo curto e volta para review
 */
(function (root) {
  'use strict';

  var MIN = 60 * 1000;
  var DAY = 24 * 60 * MIN;

  var LEARN_STEPS = [1 * MIN, 10 * MIN]; // passos de aprendizado
  var RELEARN_STEPS = [10 * MIN]; // passo depois de um erro
  var GRADUATE_DAYS = 1; // "Bom" no último passo
  var EASY_DAYS = 4; // "Fácil" em um cartão novo
  var START_EASE = 2.5;
  var MIN_EASE = 1.3;
  var LEARN_AHEAD = 20 * MIN; // mostra cartões que vencem logo, se não houver outros

  var AGAIN = 1, HARD = 2, GOOD = 3, EASY = 4;

  function startOfDay(ts) {
    var d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  function addDays(ts, days) {
    var d = new Date(startOfDay(ts));
    d.setDate(d.getDate() + days); // seguro com horário de verão
    return d.getTime();
  }

  function newCard(front, back, now) {
    now = now == null ? Date.now() : now;
    return {
      id: 'c' + now.toString(36) + Math.random().toString(36).slice(2, 8),
      front: String(front),
      back: String(back),
      created: now,
      state: 'new',
      ease: START_EASE,
      interval: 0, // dias
      due: now,
      step: 0,
      reps: 0,
      lapses: 0,
      firstSeen: 0
    };
  }

  function clone(c) {
    return Object.assign({}, c);
  }

  // Devolve o cartão depois de responder com `rating` (1..4) em `now`.
  function schedule(card, rating, now) {
    now = now == null ? Date.now() : now;
    var c = clone(card);
    if (!c.firstSeen) c.firstSeen = now;
    c.reps += 1;

    if (c.state === 'new') {
      c.state = 'learning';
      c.step = 0;
    }

    if (c.state === 'learning') {
      if (rating === AGAIN) {
        c.step = 0;
        c.due = now + LEARN_STEPS[0];
      } else if (rating === HARD) {
        c.due = now + LEARN_STEPS[Math.min(c.step, LEARN_STEPS.length - 1)];
      } else if (rating === GOOD) {
        if (c.step + 1 < LEARN_STEPS.length) {
          c.step += 1;
          c.due = now + LEARN_STEPS[c.step];
        } else {
          graduate(c, now, GRADUATE_DAYS);
        }
      } else {
        graduate(c, now, EASY_DAYS);
      }
      return c;
    }

    if (c.state === 'relearning') {
      if (rating === AGAIN) {
        c.step = 0;
        c.due = now + RELEARN_STEPS[0];
      } else if (rating === HARD) {
        c.due = now + RELEARN_STEPS[0];
      } else {
        // volta para revisão com o intervalo reduzido que já estava guardado
        var days = Math.max(1, c.interval) + (rating === EASY ? 1 : 0);
        graduate(c, now, days);
      }
      return c;
    }

    // state === 'review'
    if (rating === AGAIN) {
      c.lapses += 1;
      c.ease = Math.max(MIN_EASE, c.ease - 0.2);
      c.interval = Math.max(1, Math.round(c.interval * 0.5));
      c.state = 'relearning';
      c.step = 0;
      c.due = now + RELEARN_STEPS[0];
    } else if (rating === HARD) {
      c.ease = Math.max(MIN_EASE, c.ease - 0.15);
      c.interval = Math.max(c.interval + 1, Math.round(c.interval * 1.2));
      c.due = addDays(now, c.interval);
    } else if (rating === GOOD) {
      c.interval = Math.max(c.interval + 1, Math.round(c.interval * c.ease));
      c.due = addDays(now, c.interval);
    } else {
      c.ease = c.ease + 0.15;
      c.interval = Math.max(c.interval + 1, Math.round(c.interval * c.ease * 1.3));
      c.due = addDays(now, c.interval);
    }
    return c;
  }

  function graduate(c, now, days) {
    c.state = 'review';
    c.step = 0;
    c.interval = days;
    c.due = addDays(now, days);
  }

  // Cartão pronto para estudar agora (considerando a janela "learn ahead")?
  function isLearning(c) {
    return c.state === 'learning' || c.state === 'relearning';
  }

  function isDueReview(c, now) {
    // revisões vencem no dia, não na hora
    return c.state === 'review' && c.due < addDays(now, 1);
  }

  function isDueLearning(c, now, ahead) {
    return isLearning(c) && c.due <= now + (ahead ? LEARN_AHEAD : 0);
  }

  // Contagem para a tela inicial.
  function counts(cards, now, newPerDay) {
    now = now == null ? Date.now() : now;
    var today = startOfDay(now);
    var seenNewToday = 0, avail = 0, learn = 0, review = 0;
    cards.forEach(function (c) {
      if (c.firstSeen >= today) seenNewToday++;
      if (c.state === 'new') avail++;
      else if (isDueLearning(c, now, false)) learn++;
      else if (isDueReview(c, now)) review++;
    });
    var left = Math.max(0, (newPerDay == null ? 20 : newPerDay) - seenNewToday);
    return { new: Math.min(avail, left), learning: learn, review: review };
  }

  // Escolhe o próximo cartão da sessão (ou null). Ordem: aprendizado vencido,
  // revisões do dia, cartões novos (dentro do limite), aprendizado que vence logo.
  function nextCard(cards, now, newPerDay) {
    now = now == null ? Date.now() : now;
    var today = startOfDay(now);
    var best = null;

    cards.forEach(function (c) {
      if (isDueLearning(c, now, false) && (!best || c.due < best.due)) best = c;
    });
    if (best) return best;

    var reviews = cards.filter(function (c) { return isDueReview(c, now); });
    if (reviews.length) {
      reviews.sort(function (a, b) { return a.due - b.due; });
      return reviews[0];
    }

    var seenNewToday = cards.filter(function (c) { return c.firstSeen >= today; }).length;
    var limit = newPerDay == null ? 20 : newPerDay;
    if (seenNewToday < limit) {
      var fresh = cards.filter(function (c) { return c.state === 'new'; });
      if (fresh.length) {
        fresh.sort(function (a, b) { return a.created - b.created; });
        return fresh[0];
      }
    }

    cards.forEach(function (c) {
      if (isDueLearning(c, now, true) && (!best || c.due < best.due)) best = c;
    });
    return best;
  }

  // Texto curto para o botão: "10 min", "1 d", "3 sem", "2 m"...
  function formatInterval(ms) {
    var min = Math.round(ms / MIN);
    if (min < 1) return '< 1 min';
    if (min < 60) return min + ' min';
    var h = Math.round(min / 60);
    if (h < 24) return h + ' h';
    var d = Math.round(ms / DAY);
    if (d < 7) return d + (d === 1 ? ' dia' : ' dias');
    if (d < 30) return Math.round(d / 7) + ' sem';
    if (d < 365) { var m = Math.round(d / 30); return m + (m === 1 ? ' mês' : ' meses'); }
    var y = Math.round((d / 365) * 10) / 10;
    return String(y).replace('.', ',') + ' anos';
  }

  // Quanto tempo falta até o cartão voltar, para mostrar nos botões.
  function previewLabels(card, now) {
    now = now == null ? Date.now() : now;
    var out = {};
    [AGAIN, HARD, GOOD, EASY].forEach(function (r) {
      var next = schedule(card, r, now);
      var delta = next.state === 'review' ? addDays(now, next.interval) - startOfDay(now) : next.due - now;
      out[r] = formatInterval(delta);
    });
    return out;
  }

  var api = {
    AGAIN: AGAIN, HARD: HARD, GOOD: GOOD, EASY: EASY,
    LEARN_STEPS: LEARN_STEPS, RELEARN_STEPS: RELEARN_STEPS,
    startOfDay: startOfDay, addDays: addDays,
    newCard: newCard, schedule: schedule, counts: counts, nextCard: nextCard,
    isDueReview: isDueReview, isDueLearning: isDueLearning,
    formatInterval: formatInterval, previewLabels: previewLabels
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Scheduler = api;
})(typeof self !== 'undefined' ? self : this);
