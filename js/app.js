/*
 * Interface do app. Sem bibliotecas: DOM puro.
 * Todo texto de cartão entra na tela com textContent (nunca como HTML),
 * porque baralhos importados de outras pessoas não são confiáveis.
 */
(function () {
  'use strict';

  var S = window.Scheduler;
  var Store = window.Store;
  var doc = document;
  var $app = doc.getElementById('app');
  var $bar = doc.getElementById('bar');
  var $view = doc.getElementById('view');
  var $nav = doc.getElementById('nav');
  var $fab = doc.getElementById('fabslot');
  var $layer = doc.getElementById('layer');

  // ---------- utilidades de DOM ----------
  function h(tag, props) {
    var el = doc.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (k) {
        var v = props[k];
        if (v == null || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'style') {
          Object.keys(v).forEach(function (s) {
            if (s.indexOf('--') === 0) el.style.setProperty(s, v[s]);
            else el.style[s] = v[s];
          });
        } else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : v);
      });
    }
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(function (x) { add(el, x); });
    else if (c.nodeType) el.appendChild(c);
    else el.appendChild(doc.createTextNode(String(c)));
  }

  var ICONS = {
    back: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    more: '<circle cx="12" cy="5" r="1.7" fill="currentColor"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/><circle cx="12" cy="19" r="1.7" fill="currentColor"/>',
    home: '<path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10"/>',
    chart: '<path d="M5 20V10M12 20V4M19 20v-7"/>',
    sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    volume: '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
    download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
    upload: '<path d="M12 16V5M7 9l5-5 5 5M5 20h14"/>',
    undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>',
    flame: '<path d="M12 3c1 4 5 5 5 10a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z"/>',
    cards: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>',
    check: '<path d="M5 12l5 5 9-10"/>'
  };
  function icon(name, size) {
    var s = size || 24;
    var el = h('span', { class: 'ic', 'aria-hidden': 'true' });
    // ICONS é fixo no código; nunca recebe texto de usuário
    el.innerHTML = '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + ICONS[name] + '</svg>';
    return el;
  }
  function iconBtn(name, label, onClick) {
    return h('button', { class: 'iconbtn ripple', 'aria-label': label, title: label, onclick: onClick }, icon(name));
  }
  function minusBtn(onClick) {
    var b = iconBtn('close', 'Menos 5', onClick);
    b.textContent = '';
    b.appendChild(h('span', { text: '\u2212', style: { fontSize: '24px' } }));
    return b;
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  // ---------- efeitos: ripple, vibração, aviso ----------
  doc.addEventListener('pointerdown', function (e) {
    var t = e.target.closest ? e.target.closest('.ripple') : null;
    if (!t) return;
    var r = t.getBoundingClientRect();
    var size = Math.max(r.width, r.height) * 2;
    var w = h('span', { class: 'wave' });
    w.style.width = w.style.height = size + 'px';
    w.style.left = e.clientX - r.left - size / 2 + 'px';
    w.style.top = e.clientY - r.top - size / 2 + 'px';
    t.appendChild(w);
    setTimeout(function () { w.remove(); }, 600);
  });

  function buzz(ms) {
    if (Store.state.settings.haptics && navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) { /* ignora */ } }
  }

  var snackTimer = null;
  function toast(msg, label, fn) {
    var old = $layer.querySelector('.snack');
    if (old) old.remove();
    clearTimeout(snackTimer);
    var s = h('div', { class: 'snack', role: 'status' }, h('span', { text: msg }));
    if (label) {
      s.appendChild(h('button', { class: 'ripple', text: label, onclick: function () { s.remove(); fn(); } }));
    }
    $layer.appendChild(s);
    snackTimer = setTimeout(function () { s.remove(); }, label ? 6000 : 3200);
  }

  // ---------- janela inferior e menu ----------
  var current = null; // { close }
  function closeOverlays() {
    if (current) current.close(true);
    current = null;
  }

  function sheet(title, body, buttons) {
    closeOverlays();
    var scrim = h('div', { class: 'scrim' });
    var box = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'grab' }), h('h2', { text: title }), body);
    var ctl = {
      close: function (instant) {
        if (current === ctl) current = null;
        scrim.classList.remove('open'); box.classList.remove('open');
        setTimeout(function () { scrim.remove(); box.remove(); }, instant ? 0 : 260);
      }
    };
    var row = h('div', { class: 'actions' });
    buttons.forEach(function (b) {
      row.appendChild(h('button', {
        class: 'btn ripple ' + (b.kind || 'text'), text: b.label,
        onclick: function () { if (b.onClick(ctl) !== false) ctl.close(); }
      }));
    });
    box.appendChild(row);
    scrim.addEventListener('click', function () { ctl.close(); });
    $layer.append(scrim, box);
    requestAnimationFrame(function () { scrim.classList.add('open'); box.classList.add('open'); });
    setTimeout(function () { var i = box.querySelector('input,textarea'); if (i) i.focus(); }, 300);
    current = ctl;
    return ctl;
  }

  function menu(items) {
    closeOverlays();
    var scrim = h('div', { class: 'scrim open', style: { background: 'transparent' } });
    var m = h('div', { class: 'menu', role: 'menu' });
    var ctl = { close: function () { scrim.remove(); m.remove(); if (current === ctl) current = null; } };
    items.forEach(function (it) {
      m.appendChild(h('button', {
        class: 'ripple' + (it.danger ? ' dng' : ''), role: 'menuitem', text: it.label,
        onclick: function () { ctl.close(); it.onClick(); }
      }));
    });
    scrim.addEventListener('click', ctl.close);
    $layer.append(scrim, m);
    current = ctl;
  }

  function confirmSheet(title, text, label, onYes) {
    sheet(title, h('p', { text: text }), [
      { label: 'Cancelar', kind: 'text', onClick: function () {} },
      { label: label, kind: 'danger', onClick: function () { onYes(); } }
    ]);
  }

  function field(label, o) {
    o = o || {};
    var input = o.multiline
      ? h('textarea', { rows: 3, maxlength: 2000, placeholder: o.placeholder || '' })
      : h('input', { type: 'text', maxlength: o.maxlength || 60, placeholder: o.placeholder || '', autocomplete: 'off' });
    input.value = o.value || '';
    return { el: h('label', { class: 'field' }, h('span', { text: label }), input), input: input };
  }

  function pickFile(accept, cb) {
    var inp = h('input', { type: 'file', accept: accept });
    inp.style.display = 'none';
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0];
      if (!f) return;
      if (f.size > 8 * 1024 * 1024) { toast('Arquivo grande demais (máximo 8 MB).'); return; }
      f.text().then(function (t) { cb(t, f.name); }, function () { toast('Não consegui abrir o arquivo.'); });
    });
    doc.body.appendChild(inp);
    inp.click();
    setTimeout(function () { inp.remove(); }, 60000);
  }

  function download(name, obj) {
    var blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = h('a', { href: url, download: name });
    doc.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  function safeName(s) {
    return (String(s).replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '-') || 'baralho').slice(0, 40);
  }

  function speak(text, lang) {
    if (!('speechSynthesis' in window)) { toast('Este aparelho não tem voz disponível.'); return; }
    try {
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      if (lang) u.lang = lang;
      speechSynthesis.speak(u);
    } catch (e) { toast('Não consegui falar agora.'); }
  }

  // ---------- tema e instalação ----------
  function applyTheme() {
    var t = Store.state.settings.theme, root = doc.documentElement;
    if (t === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', t);
    var dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    var m = doc.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', dark ? '#121318' : '#fbf8ff');
  }
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

  var installEvt = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installEvt = e; refresh(); });
  window.addEventListener('appinstalled', function () { installEvt = null; toast('App instalado'); refresh(); });
  function isStandalone() {
    return matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  }
  function doInstall() {
    if (!installEvt) return;
    installEvt.prompt();
    installEvt.userChoice.then(function () { installEvt = null; refresh(); });
  }

  // ---------- roteamento ----------
  var DEPTH = { home: 0, stats: 0, settings: 0, deck: 1, study: 2 };
  var cleanup = null;
  var lastDepth = 0;
  var routes = {};

  function parseRoute() {
    var p = location.hash.replace(/^#\/?/, '').split('/');
    var name = routes[p[0]] ? p[0] : 'home';
    return { name: name, id: p[1] ? decodeURIComponent(p[1]) : null };
  }

  function go(path, replace) {
    var n = (history.state && history.state.n) || 0;
    if (replace) history.replaceState({ n: n }, '', '#/' + path);
    else history.pushState({ n: n + 1 }, '', '#/' + path);
    render();
  }

  function back(parent) {
    if (history.state && history.state.n > 0) history.back();
    else go(parent || '', true);
  }

  window.addEventListener('popstate', function () { render(); });

  function refresh() { render(true); }

  function render(keepScroll) {
    closeOverlays();
    if (cleanup) { cleanup(); cleanup = null; }
    if (keepScroll !== true) { var sn = $layer.querySelector('.snack'); if (sn) sn.remove(); }
    var r = parseRoute();
    var scr = routes[r.name](r.id) || {};
    var depth = DEPTH[r.name];
    var scroll = keepScroll === true ? $view.scrollTop : 0;

    // barra superior
    $bar.textContent = '';
    if (scr.bar) add($bar, scr.bar);
    else {
      if (scr.back) add($bar, iconBtn('back', 'Voltar', function () { back(scr.back === true ? '' : scr.back); }));
      add($bar, h('div', { class: 'title' + (depth === 0 ? ' big' : ''), text: scr.title || '' }));
      add($bar, scr.actions);
    }

    // conteúdo
    $view.className = '';
    $view.textContent = '';
    add($view, scr.content);
    if (scr.fab) $view.classList.add('has-fab');
    if (keepScroll !== true) {
      $view.classList.add(depth > lastDepth ? 'enter-forward' : depth < lastDepth ? 'enter-back' : 'enter-fade');
    }
    $view.scrollTop = scroll;
    lastDepth = depth;

    // navegação inferior e botão flutuante
    var showNav = depth === 0;
    $nav.hidden = !showNav;
    $nav.textContent = '';
    if (showNav) {
      [['home', 'Início', 'home'], ['stats', 'Progresso', 'chart'], ['settings', 'Ajustes', 'sliders']].forEach(function (it) {
        $nav.appendChild(h('button', {
          class: 'navitem', 'aria-current': r.name === it[0] ? 'page' : null, onclick: function () { if (r.name !== it[0]) go(it[0] === 'home' ? '' : it[0], true); }
        }, h('span', { class: 'pill ripple' }, icon(it[2])), h('span', { text: it[1] })));
      });
    }
    var bottom = showNav ? 'calc(var(--nav-h) + env(safe-area-inset-bottom) + 16px)' : 'calc(env(safe-area-inset-bottom) + 16px)';
    $app.style.setProperty('--fab-bottom', bottom);
    $app.style.setProperty('--snack-bottom', bottom);
    $fab.textContent = '';
    if (scr.fab) add($fab, scr.fab);
    cleanup = scr.cleanup || null;
  }

  function missing() {
    return {
      title: 'Não encontrado', back: true,
      content: h('div', { class: 'empty' }, icon('cards', 56), h('h2', { text: 'Baralho não encontrado' }),
        h('p', { text: 'Ele pode ter sido excluído.' }),
        h('button', { class: 'btn tonal ripple', text: 'Ir para o início', onclick: function () { go('', true); } }))
    };
  }

  // ---------- cálculo de contagens ----------
  function deckCounts(deck) { return S.counts(deck.cards, Date.now(), deck.newPerDay); }
  function chips(c) {
    return h('div', { class: 'chips' },
      h('span', { class: 'chip n' }, h('b', { text: String(c.new) }), 'novos'),
      h('span', { class: 'chip l' }, h('b', { text: String(c.learning) }), 'aprendendo'),
      h('span', { class: 'chip r' }, h('b', { text: String(c.review) }), 'revisar'));
  }

  // ======================================================
  // Início
  // ======================================================
  routes.home = function () {
    var s = Store.state, tot = 0, withDue = 0;
    s.decks.forEach(function (d) {
      var c = deckCounts(d), n = c.new + c.learning + c.review;
      tot += n; if (n) withDue++;
    });
    var streak = Store.streak();
    var content = h('div');

    content.appendChild(h('div', { class: 'hero' },
      h('div', { class: 'grow' },
        h('div', { class: 'lbl', text: 'Para estudar hoje' }),
        h('div', { class: 'num', text: String(tot) }),
        h('div', { class: 'lbl', text: tot ? 'em ' + plural(withDue, 'baralho', 'baralhos') : 'Tudo em dia' })),
      h('div', { class: 'streak', title: 'Dias seguidos estudando' }, icon('flame', 32), h('span', { text: plural(streak, 'dia', 'dias') }))));

    if (installEvt && !isStandalone()) {
      content.appendChild(h('div', { class: 'banner' },
        h('div', { class: 'grow', text: 'Instale o app para abrir em tela cheia e estudar offline.' }),
        h('button', { class: 'btn tonal small ripple', text: 'Instalar', onclick: doInstall })));
    }

    if (!s.decks.length) {
      content.appendChild(h('div', { class: 'empty' }, icon('cards', 64), h('h2', { text: 'Crie seu primeiro baralho' }),
        h('p', { text: 'Monte cartões de pergunta e resposta e o app avisa quando revisar.' })));
    }

    s.decks.forEach(function (d, i) {
      var c = deckCounts(d), due = c.new + c.learning + c.review;
      var go1 = due
        ? h('button', { class: 'btn go small ripple', text: 'Estudar', onclick: function (e) { e.stopPropagation(); go('study/' + d.id); } })
        : h('span', { class: 'sub' }, icon('check', 18), ' Em dia');
      var card = h('div', {
        class: 'deck ripple', role: 'button', tabindex: '0', 'aria-label': 'Abrir baralho ' + d.name,
        style: { '--h': String(d.hue), animationDelay: i * 50 + 'ms' },
        onclick: function () { go('deck/' + d.id); },
        onkeydown: function (e) { if (e.key === 'Enter') go('deck/' + d.id); }
      },
        h('div', { class: 'row' }, h('div', { class: 'name', text: d.name }), go1),
        h('div', { class: 'sub', text: plural(d.cards.length, 'cartão', 'cartões') }),
        chips(c));
      content.appendChild(card);
    });

    return {
      title: 'Flashcards', content: content, fab: newDeckFab(),
      actions: [iconBtn('upload', 'Importar baralho ou backup', function () { importFlow(null); })]
    };
  };

  function newDeckFab() {
    return h('button', { class: 'fab ripple', 'aria-label': 'Novo baralho', onclick: newDeckSheet }, icon('plus'), 'Baralho');
  }

  function newDeckSheet() {
    var f = field('Nome do baralho', { placeholder: 'Ex.: Vocabulário de espanhol' });
    var err = h('p', { class: 'err', style: { color: 'var(--error)' } });
    sheet('Novo baralho', [f.el, err], [
      { label: 'Cancelar', kind: 'text', onClick: function () {} },
      {
        label: 'Criar', kind: 'filled', onClick: function () {
          var name = f.input.value.trim();
          if (!name) { err.textContent = 'Digite um nome.'; return false; }
          var d = Store.addDeck(name); Store.save(); buzz(10); go('deck/' + d.id);
        }
      }
    ]);
    f.input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); $layer.querySelector('.actions .filled').click(); } });
  }

  // ======================================================
  // Baralho
  // ======================================================
  var LANGS = [['', 'Sem voz'], ['en-US', 'Inglês'], ['es-ES', 'Espanhol'], ['fr-FR', 'Francês'], ['de-DE', 'Alemão'], ['it-IT', 'Italiano'], ['ja-JP', 'Japonês'], ['pt-BR', 'Português']];

  function cardStatus(c) {
    var now = Date.now();
    if (c.state === 'new') return ['Novo', 'n'];
    if (c.state === 'learning' || c.state === 'relearning') return ['Aprendendo', 'l'];
    if (c.due < S.addDays(now, 1)) return ['Hoje', 'r'];
    return ['em ' + S.formatInterval(c.due - now), 'r'];
  }

  routes.deck = function (id) {
    var deck = Store.deck(id);
    if (!deck) return missing();
    var content = h('div');
    var c = deckCounts(deck), due = c.new + c.learning + c.review;

    content.appendChild(h('div', { class: 'deck', style: { '--h': String(deck.hue) } },
      h('div', { class: 'row' },
        h('div', { class: 'sub', text: plural(deck.cards.length, 'cartão', 'cartões') + (deck.lang ? ' · voz ligada' : '') }),
        due ? h('button', { class: 'btn go ripple', text: 'Estudar agora', style: { marginLeft: 'auto' }, onclick: function () { go('study/' + deck.id); } }) : null),
      chips(c)));

    var list = h('div');
    var q = h('input', { type: 'search', placeholder: 'Buscar cartão', 'aria-label': 'Buscar cartão', autocomplete: 'off' });
    content.appendChild(h('div', { class: 'search' }, icon('search'), q));
    content.appendChild(list);

    function drawList() {
      list.textContent = '';
      var term = q.value.trim().toLowerCase();
      var rows = deck.cards.filter(function (k) {
        return !term || k.front.toLowerCase().indexOf(term) >= 0 || k.back.toLowerCase().indexOf(term) >= 0;
      });
      if (!deck.cards.length) {
        list.appendChild(h('div', { class: 'empty' }, icon('cards', 56), h('h2', { text: 'Nenhum cartão ainda' }),
          h('p', { text: 'Toque em Cartão para criar o primeiro, ou importe uma lista.' })));
        return;
      }
      if (!rows.length) { list.appendChild(h('p', { class: 'tips', text: 'Nada encontrado.' })); return; }
      rows.slice(0, 300).forEach(function (k) {
        var st = cardStatus(k);
        list.appendChild(h('button', { class: 'rowitem ripple', onclick: function () { editCardSheet(deck, k); } },
          h('div', { class: 'grow' }, h('div', { class: 't', text: k.front }), h('div', { class: 's', text: k.back })),
          h('span', { class: 'st ' + st[1], text: st[0] })));
      });
      if (rows.length > 300) list.appendChild(h('p', { class: 'tips', text: 'Mostrando 300 de ' + rows.length + '. Use a busca para filtrar.' }));
    }
    q.addEventListener('input', drawList);
    drawList();

    return {
      title: deck.name, back: true, content: content,
      fab: h('button', { class: 'fab ripple', 'aria-label': 'Novo cartão', onclick: function () { editCardSheet(deck, null); } }, icon('plus'), 'Cartão'),
      actions: [iconBtn('more', 'Mais opções', function () { deckMenu(deck); })]
    };
  };

  function deckMenu(deck) {
    menu([
      { label: 'Adicionar vários cartões', onClick: function () { bulkSheet(deck); } },
      { label: 'Importar cartões de arquivo', onClick: function () { importFlow(deck); } },
      { label: 'Exportar baralho', onClick: function () { download(safeName(deck.name) + '.json', Store.exportDeck(deck)); toast('Arquivo salvo em Downloads'); } },
      { label: 'Opções do baralho', onClick: function () { deckOptionsSheet(deck); } },
      { label: 'Zerar progresso', onClick: function () {
        confirmSheet('Zerar progresso?', 'Todos os cartões voltam a ser novos. Os textos continuam iguais.', 'Zerar', function () {
          deck.cards = deck.cards.map(function (k) {
            var n = S.newCard(k.front, k.back); n.id = k.id; n.created = k.created; return n;
          });
          Store.save(); refresh(); toast('Progresso zerado');
        });
      } },
      { label: 'Excluir baralho', danger: true, onClick: function () {
        confirmSheet('Excluir "' + deck.name + '"?', 'Os ' + plural(deck.cards.length, 'cartão', 'cartões') + ' serão removidos.', 'Excluir', function () {
          var idx = Store.state.decks.indexOf(deck);
          Store.state.decks.splice(idx, 1); Store.save();
          go('', true);
          toast('Baralho excluído', 'Desfazer', function () { Store.state.decks.splice(idx, 0, deck); Store.save(); refresh(); });
        });
      } }
    ]);
  }

  function editCardSheet(deck, card) {
    var f1 = field('Frente (pergunta)', { value: card ? card.front : '', multiline: true, placeholder: 'to get used to' });
    var f2 = field('Verso (resposta)', { value: card ? card.back : '', multiline: true, placeholder: 'acostumar-se a' });
    var err = h('p', { style: { color: 'var(--error)', margin: '0 0 8px' } });
    function validate() {
      var a = f1.input.value.trim(), b = f2.input.value.trim();
      if (!a || !b) { err.textContent = 'Preencha a frente e o verso.'; return null; }
      return [a, b];
    }
    var buttons = [{ label: 'Cancelar', kind: 'text', onClick: function () {} }];
    if (card) {
      buttons.push({ label: 'Excluir', kind: 'danger', onClick: function () {
        var idx = deck.cards.indexOf(card);
        deck.cards.splice(idx, 1); Store.save(); refresh();
        toast('Cartão excluído', 'Desfazer', function () { deck.cards.splice(idx, 0, card); Store.save(); refresh(); });
      } });
    } else {
      buttons.push({ label: 'Salvar e novo', kind: 'tonal', onClick: function (ctl) {
        var v = validate(); if (!v) return false;
        Store.addCards(deck, [{ front: v[0], back: v[1] }]); Store.save(); refresh(); buzz(10);
        ctl.close(true); editCardSheet(deck, null); return false;
      } });
    }
    buttons.push({ label: 'Salvar', kind: 'filled', onClick: function () {
      var v = validate(); if (!v) return false;
      if (card) { card.front = v[0].slice(0, 2000); card.back = v[1].slice(0, 2000); }
      else Store.addCards(deck, [{ front: v[0], back: v[1] }]);
      Store.save(); refresh(); buzz(10);
    } });
    sheet(card ? 'Editar cartão' : 'Novo cartão', [f1.el, f2.el, err], buttons);
  }

  function bulkSheet(deck) {
    var f = field('Um cartão por linha', { multiline: true, placeholder: 'although;embora\nwhereas;enquanto que' });
    f.input.rows = 7;
    var err = h('p', { style: { color: 'var(--error)', margin: '0 0 8px' } });
    sheet('Adicionar vários', [h('p', { text: 'Separe a frente e o verso com ponto e vírgula, barra vertical ou tab.' }), f.el, err], [
      { label: 'Cancelar', kind: 'text', onClick: function () {} },
      { label: 'Adicionar', kind: 'filled', onClick: function () {
        var pairs = Store.parseTextCards(f.input.value);
        if (!pairs.length) { err.textContent = 'Não encontrei nenhum par. Exemplo: casa;house'; return false; }
        var n = Store.addCards(deck, pairs); Store.save(); refresh(); toast(plural(n, 'cartão adicionado', 'cartões adicionados'));
      } }
    ]);
  }

  function deckOptionsSheet(deck) {
    var f = field('Nome', { value: deck.name });
    var npd = deck.newPerDay;
    var out = h('b', { text: String(npd) });
    var step = function (d) { return function () { npd = Math.max(0, Math.min(200, npd + d)); out.textContent = String(npd); }; };
    var lang = h('select', null, LANGS.map(function (l) { return h('option', { value: l[0], text: l[1], selected: l[0] === deck.lang ? true : null }); }));
    var hue = deck.hue;
    var sw = h('div', { class: 'swatches' }, Store.HUES.map(function (x) {
      var b = h('button', { class: 'swatch', 'aria-label': 'Cor', 'aria-pressed': String(x === hue), style: { '--h': String(x) },
        onclick: function () { hue = x; sw.querySelectorAll('.swatch').forEach(function (e) { e.setAttribute('aria-pressed', 'false'); }); b.setAttribute('aria-pressed', 'true'); } });
      return b;
    }));
    sheet('Opções do baralho', [
      f.el,
      h('div', { class: 'setting' }, h('div', { class: 'grow' }, h('div', { text: 'Cartões novos por dia' })),
        h('div', { class: 'stepper' }, minusBtn(step(-5)), out, iconBtn('plus', 'Mais 5', step(5)))),
      h('label', { class: 'field' }, h('span', { text: 'Voz do cartão (idioma da frente)' }), lang),
      h('div', { class: 'sec', text: 'Cor' }), sw
    ], [
      { label: 'Cancelar', kind: 'text', onClick: function () {} },
      { label: 'Salvar', kind: 'filled', onClick: function () {
        deck.name = f.input.value.trim().slice(0, 60) || deck.name; deck.newPerDay = npd; deck.lang = lang.value; deck.hue = hue;
        Store.save(); refresh();
      } }
    ]);
  }

  // ======================================================
  // Importação
  // ======================================================
  function importFlow(targetDeck) {
    pickFile('.json,.txt,.csv,.tsv,text/plain,application/json,text/csv', function (text, fname) {
      var r = Store.parseImport(text);
      if (r.kind === 'error') { toast(r.message); return; }
      if (r.kind === 'backup') {
        confirmSheet('Restaurar backup?', 'Isso substitui todos os baralhos e o progresso atuais.', 'Restaurar', function () {
          Store.replaceState(r.state); applyTheme(); go('', true); toast('Backup restaurado');
        });
        return;
      }
      if (r.kind === 'decks') {
        Store.importDecks(r.decks); Store.save(); go('', true);
        toast(plural(r.decks.length, 'baralho importado', 'baralhos importados'));
        return;
      }
      if (targetDeck) {
        var n = Store.addCards(targetDeck, r.cards); Store.save(); refresh();
        toast(plural(n, 'cartão importado', 'cartões importados'));
      } else {
        var d = Store.addDeck(String(fname || 'Importado').replace(/\.[^.]+$/, '').slice(0, 60));
        Store.addCards(d, r.cards); Store.save(); go('deck/' + d.id);
        toast(plural(d.cards.length, 'cartão importado', 'cartões importados'));
      }
    });
  }

  // ======================================================
  // Estudo
  // ======================================================
  var RATE_NAMES = ['', 'Errei', 'Difícil', 'Bom', 'Fácil'];

  routes.study = function (id) {
    var deck = Store.deck(id);
    if (!deck) return missing();
    var st = { cur: null, revealed: false, done: 0, ok: 0, last: null, busy: false, t0: Date.now(), scene: null, flip: null };
    var counts = h('div', { class: 'counts', 'aria-live': 'polite' });
    var undoBtn = iconBtn('undo', 'Desfazer última resposta', function () { undo(); });
    undoBtn.style.visibility = 'hidden';
    var stage = h('div', { class: 'stage' });
    var controls = h('div', { class: 'controls' });
    var wrap = h('div', { class: 'study', style: { '--h': String(deck.hue) } }, stage, controls);

    function drawCounts() {
      var c = deckCounts(deck), t = st.cur ? (st.cur.state === 'new' ? 'new' : st.cur.state === 'review' ? 'review' : 'learning') : '';
      counts.textContent = '';
      [['n', 'new', c.new, 'novos'], ['l', 'learning', c.learning, 'aprendendo'], ['r', 'review', c.review, 'revisar']].forEach(function (x) {
        counts.appendChild(h('span', { class: x[0] + (t === x[1] ? ' cur' : ''), title: x[3], 'aria-label': x[2] + ' ' + x[3], text: String(x[2]) }));
      });
    }

    function face(cls, tag, text, lang) {
      var f = h('div', { class: 'face ' + cls }, h('span', { class: 'tag', text: tag }));
      if (lang) {
        f.appendChild(h('button', { class: 'iconbtn spk ripple', 'aria-label': 'Ouvir', onclick: function (e) { e.stopPropagation(); speak(text, lang); } }, icon('volume')));
      }
      f.appendChild(h('div', { class: 'q' + (text.length > 80 ? ' long' : ''), text: text }));
      return f;
    }

    function drawStage() {
      stage.textContent = '';
      var c = st.cur;
      var front = face('front', deck.name, c.front, deck.lang);
      if (!st.revealed) front.appendChild(h('span', { class: 'hint-tap', text: 'Toque para ver a resposta' }));
      var flip = h('div', { class: 'flipcard' + (st.revealed ? ' flipped' : '') }, front, face('back', 'Resposta', c.back, deck.lang ? 'pt-BR' : ''));
      var scene = h('div', { class: 'scene' }, flip,
        h('div', { class: 'stamp l', text: 'Errei' }), h('div', { class: 'stamp r', text: 'Bom' }), h('div', { class: 'stamp u', text: 'Fácil' }));
      stage.appendChild(scene);
      st.scene = scene; st.flip = flip;
      bindSwipe(scene);
    }

    function drawControls() {
      controls.textContent = '';
      if (!st.revealed) {
        controls.append(
          h('button', { class: 'btn filled block ripple', text: 'Mostrar resposta', onclick: reveal }),
          h('p', { class: 'tips', text: 'Toque no cartão ou aperte a barra de espaço' }));
      } else {
        var lab = S.previewLabels(st.cur, Date.now());
        controls.append(
          h('div', { class: 'rate' }, [1, 2, 3, 4].map(function (r) {
            return h('button', { class: 'r' + r + ' ripple', 'aria-label': RATE_NAMES[r] + ', volta em ' + lab[r], onclick: function () { rate(r); } },
              RATE_NAMES[r], h('small', { text: lab[r] }));
          })),
          h('p', { class: 'tips', text: 'Ou arraste o cartão: ← errei · → bom · ↑ fácil' }));
      }
    }

    function next() {
      st.cur = S.nextCard(deck.cards, Date.now(), deck.newPerDay);
      st.revealed = false;
      drawCounts();
      if (!st.cur) { finish(); return; }
      drawStage(); drawControls();
    }

    function reveal() {
      if (st.revealed || st.busy || !st.cur) return;
      st.revealed = true;
      st.flip.classList.add('flipped');
      var hint = st.scene.querySelector('.hint-tap'); if (hint) hint.remove();
      buzz(8); drawControls();
    }

    function fly(dir, done) {
      var t = { right: 'translate(120%,0) rotate(18deg)', left: 'translate(-120%,0) rotate(-18deg)', up: 'translate(0,-120%)', down: 'translate(0,30%) scale(.88)' };
      st.scene.style.transition = '';
      st.scene.style.transform = t[dir];
      st.scene.style.opacity = '0';
      setTimeout(done, 190);
    }

    function rate(r, dir) {
      if (st.busy || !st.revealed || !st.cur) return;
      st.busy = true;
      var old = Object.assign({}, st.cur);
      var upd = S.schedule(st.cur, r, Date.now());
      deck.cards[deck.cards.indexOf(st.cur)] = upd;
      var key = Store.logReview(r);
      st.last = { old: old, rating: r, key: key };
      st.done++; if (r >= 3) st.ok++;
      Store.save();
      undoBtn.style.visibility = 'visible';
      buzz(r === 1 ? 24 : 10);
      fly(dir || ({ 1: 'left', 2: 'down', 3: 'right', 4: 'up' })[r], function () { st.busy = false; next(); });
    }

    function undo() {
      if (!st.last || st.busy) return;
      var l = st.last, i = -1;
      deck.cards.forEach(function (k, n) { if (k.id === l.old.id) i = n; });
      if (i < 0) return;
      deck.cards[i] = l.old;
      Store.unlogReview(l.key, l.rating);
      st.done--; if (l.rating >= 3) st.ok--;
      st.last = null; undoBtn.style.visibility = 'hidden';
      Store.save();
      if (!st.cur) { wrap.textContent = ''; wrap.append(stage, controls); }
      st.cur = deck.cards[i]; st.revealed = true;
      drawCounts(); drawStage(); drawControls();
      buzz(8);
    }

    function bindSwipe(scene) {
      var sx = 0, sy = 0, dx = 0, dy = 0, drag = false, moved = false;
      var stamps = { l: scene.querySelector('.stamp.l'), r: scene.querySelector('.stamp.r'), u: scene.querySelector('.stamp.u') };
      function reset() {
        scene.style.transition = ''; scene.style.transform = '';
        Object.keys(stamps).forEach(function (k) { stamps[k].style.opacity = '0'; });
      }
      scene.addEventListener('pointerdown', function (e) {
        if (st.busy || e.target.closest('.spk')) return;
        drag = true; moved = false; sx = e.clientX; sy = e.clientY; dx = dy = 0;
        try { scene.setPointerCapture(e.pointerId); } catch (x) { /* ignora */ }
        scene.style.transition = 'none';
      });
      scene.addEventListener('pointermove', function (e) {
        if (!drag) return;
        dx = e.clientX - sx; dy = e.clientY - sy;
        if (Math.abs(dx) + Math.abs(dy) > 8) moved = true;
        var k = st.revealed ? 1 : 0.18;
        scene.style.transform = 'translate(' + dx * k + 'px,' + dy * k + 'px) rotate(' + (dx * k) / 22 + 'deg)';
        if (st.revealed) {
          var a = Math.min(1, Math.max(Math.abs(dx), -dy) / 110);
          var horiz = Math.abs(dx) >= Math.abs(dy) * 0.8;
          stamps.l.style.opacity = horiz && dx < 0 ? a : 0;
          stamps.r.style.opacity = horiz && dx > 0 ? a : 0;
          stamps.u.style.opacity = !horiz && dy < 0 ? a : 0;
        }
      });
      function end(e) {
        if (!drag) return;
        drag = false;
        if (e.type === 'pointercancel') { reset(); return; }
        if (!moved) { reset(); if (!st.revealed) reveal(); return; }
        if (st.revealed) {
          var horiz = Math.abs(dx) >= Math.abs(dy) * 0.8;
          if (horiz && dx > 110) { rate(3, 'right'); return; }
          if (horiz && dx < -110) { rate(1, 'left'); return; }
          if (!horiz && dy < -110) { rate(4, 'up'); return; }
        }
        reset();
      }
      scene.addEventListener('pointerup', end);
      scene.addEventListener('pointercancel', end);
    }

    function nextDueLabel() {
      var now = Date.now(), best = null;
      deck.cards.forEach(function (k) {
        if (k.state !== 'new' && (best === null || k.due < best)) best = k.due;
      });
      if (best === null) return '';
      if (best <= now) return 'Há cartões esperando.';
      return 'Próximo cartão em ' + S.formatInterval(best - now) + '.';
    }

    function finish() {
      var pct = st.done ? Math.round((st.ok / st.done) * 100) : 0;
      var mins = Math.max(1, Math.round((Date.now() - st.t0) / 60000));
      var R = 62, C = 2 * Math.PI * R;
      var ring = h('div', { class: 'ring' });
      ring.innerHTML = '<svg width="150" height="150" viewBox="0 0 150 150" aria-hidden="true"><circle class="bgc" cx="75" cy="75" r="' + R + '"/><circle class="fg" cx="75" cy="75" r="' + R + '"/></svg>';
      ring.appendChild(h('div', { class: 'in' }, st.done ? pct + '%' : icon('check', 48), h('small', { text: st.done ? 'de acertos' : '' })));
      wrap.textContent = '';
      wrap.appendChild(h('div', { class: 'done' },
        ring,
        h('h2', { text: st.done ? 'Sessão concluída' : 'Tudo em dia' }),
        h('p', { text: st.done ? plural(st.done, 'cartão estudado', 'cartões estudados') + ' em ' + plural(mins, 'minuto', 'minutos') + '.' : 'Não há cartões para estudar agora.' }),
        h('p', { text: nextDueLabel() }),
        h('button', { class: 'btn filled block ripple', text: 'Voltar ao baralho', onclick: function () { back('deck/' + deck.id); } })));
      counts.textContent = '';
      undoBtn.style.visibility = st.last ? 'visible' : 'hidden';
      if (st.done) { buzz([30, 40, 30]); confetti(); }
      requestAnimationFrame(function () { requestAnimationFrame(function () {
        ring.querySelector('.fg').style.strokeDasharray = (pct / 100) * C + ' 999';
      }); });
    }

    function onKey(e) {
      if (e.target.matches && e.target.matches('input,textarea,select')) return;
      if (current) return;
      if (e.code === 'Space' || e.key === 'Enter') { if (!st.revealed && st.cur) { e.preventDefault(); reveal(); } }
      else if (st.revealed && e.key >= '1' && e.key <= '4') rate(+e.key);
      else if (e.key === 'z' || e.key === 'Backspace') undo();
    }
    doc.addEventListener('keydown', onKey);

    next();

    return {
      bar: [
        iconBtn('close', 'Encerrar sessão', function () { back('deck/' + deck.id); }),
        counts, undoBtn
      ],
      content: wrap,
      cleanup: function () { doc.removeEventListener('keydown', onKey); if ('speechSynthesis' in window) speechSynthesis.cancel(); }
    };
  };

  function confetti() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var colors = ['#4355b9', '#f2a900', '#2fa36b', '#e5484d', '#9b59d0'];
    for (var i = 0; i < 46; i++) {
      var p = h('i', { class: 'confetti' });
      p.style.left = Math.random() * 100 + 'vw';
      p.style.background = colors[i % colors.length];
      p.style.animationDuration = 1.8 + Math.random() * 1.8 + 's';
      p.style.animationDelay = Math.random() * 0.5 + 's';
      doc.body.appendChild(p);
      (function (n) { setTimeout(function () { n.remove(); }, 4500); })(p);
    }
  }

  // ======================================================
  // Progresso
  // ======================================================
  routes.stats = function () {
    var s = Store.state, now = Date.now(), content = h('div');
    var total = 0, mature = 0;
    s.decks.forEach(function (d) { total += d.cards.length; d.cards.forEach(function (k) { if (k.state === 'review' && k.interval >= 21) mature++; }); });
    var acc = Store.accuracy(30);

    content.appendChild(h('div', { class: 'tiles' },
      tile(String(Store.todayCount()), 'Respostas hoje'),
      tile(String(Store.streak()), 'Dias seguidos'),
      tile(acc === null ? '—' : acc + '%', 'Acertos (30 dias)'),
      tile(String(mature), 'Cartões maduros'),
      tile(String(total), 'Cartões no total'),
      tile(String(s.decks.length), 'Baralhos')));

    // últimos 7 dias
    var days = [], max = 1;
    for (var i = 6; i >= 0; i--) {
      var t = S.addDays(now, -i), e = s.log[Store.dateKey(t)];
      var n = e ? e[0] : 0; max = Math.max(max, n);
      days.push({ n: n, l: 'DSTQQSS'[new Date(t).getDay()] });
    }
    var bars = h('div', { class: 'bars', role: 'img', 'aria-label': 'Respostas por dia nos últimos 7 dias' });
    days.forEach(function (d, i2) {
      var bar = h('i', { title: d.n + ' respostas' });
      bar.style.height = Math.max(4, (d.n / max) * 84) + 'px';
      bar.style.animationDelay = i2 * 40 + 'ms';
      bars.appendChild(h('div', null, h('span', { text: d.n ? String(d.n) : '' }), bar, h('span', { text: d.l })));
    });
    content.appendChild(h('div', { class: 'sec', text: 'Últimos 7 dias' }));
    content.appendChild(h('div', { class: 'surface' }, bars));

    // mapa de calor de 15 semanas
    var heat = h('div', { class: 'heat', role: 'img', 'aria-label': 'Mapa dos últimos 3 meses de estudo' });
    var dow = (new Date(now).getDay() + 6) % 7;
    var start = S.addDays(now, -(14 * 7 + dow));
    for (var k = 0; k < 15 * 7; k++) {
      var day = S.addDays(start, k), cell = h('i');
      if (day > now) cell.style.visibility = 'hidden';
      else {
        var en = s.log[Store.dateKey(day)], c = en ? en[0] : 0;
        cell.setAttribute('data-l', c === 0 ? '0' : c < 5 ? '1' : c < 15 ? '2' : c < 30 ? '3' : '4');
        cell.title = new Date(day).toLocaleDateString('pt-BR') + ': ' + c;
      }
      heat.appendChild(cell);
    }
    content.appendChild(h('div', { class: 'sec', text: 'Últimos 3 meses' }));
    content.appendChild(h('div', { class: 'surface' }, heat));
    return { title: 'Progresso', content: content };
  };
  function tile(v, k) { return h('div', { class: 'tile' }, h('div', { class: 'v', text: v }), h('div', { class: 'k', text: k })); }

  // ======================================================
  // Ajustes
  // ======================================================
  routes.settings = function () {
    var set = Store.state.settings, content = h('div');

    content.appendChild(h('div', { class: 'sec', text: 'Aparência' }));
    var seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Tema' });
    [['auto', 'Auto'], ['light', 'Claro'], ['dark', 'Escuro']].forEach(function (t) {
      seg.appendChild(h('button', { text: t[1], 'aria-pressed': String(set.theme === t[0]), onclick: function () { set.theme = t[0]; Store.save(); applyTheme(); refresh(); } }));
    });
    content.appendChild(h('div', { class: 'setting' }, h('div', { class: 'grow', text: 'Tema' }), seg));

    var sw = h('button', { class: 'switch', role: 'switch', 'aria-checked': String(set.haptics), 'aria-label': 'Vibração', onclick: function () {
      set.haptics = !set.haptics; Store.save(); sw.setAttribute('aria-checked', String(set.haptics)); if (set.haptics) buzz(15);
    } });
    content.appendChild(h('div', { class: 'setting' }, h('div', { class: 'grow' }, h('div', { text: 'Vibração' }), h('div', { class: 's', text: 'Um toque leve ao responder' })), sw));

    var npd = set.newPerDay, out = h('b', { text: String(npd) });
    function step(d) { return function () { npd = Math.max(0, Math.min(200, npd + d)); out.textContent = String(npd); set.newPerDay = npd; Store.save(); }; }
    content.appendChild(h('div', { class: 'setting' }, h('div', { class: 'grow' }, h('div', { text: 'Novos por dia' }), h('div', { class: 's', text: 'Valor padrão para baralhos novos' })),
      h('div', { class: 'stepper' }, minusBtn(step(-5)), out, iconBtn('plus', 'Mais 5', step(5)))));

    content.appendChild(h('div', { class: 'sec', text: 'Aplicativo' }));
    if (!isStandalone()) {
      if (installEvt) {
        content.appendChild(h('button', { class: 'setting ripple', onclick: doInstall }, h('div', { class: 'grow' }, h('div', { text: 'Instalar app' }), h('div', { class: 's', text: 'Adiciona o ícone na tela inicial' }))));
      } else {
        var ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
        content.appendChild(h('div', { class: 'setting' }, h('div', { class: 'grow' }, h('div', { text: 'Instalar app' }),
          h('div', { class: 's', text: ios ? 'Toque em Compartilhar e depois em Adicionar à Tela de Início.' : 'No menu do navegador, escolha Instalar app ou Adicionar à tela inicial.' }))));
      }
    }

    content.appendChild(h('div', { class: 'sec', text: 'Dados' }));
    content.appendChild(row('Exportar backup', 'Salva baralhos e progresso em um arquivo', function () {
      download('flashcards-backup-' + Store.dateKey() + '.json', Store.exportBackup()); toast('Arquivo salvo em Downloads');
    }));
    content.appendChild(row('Importar arquivo', 'Baralho, lista de cartões ou backup', function () { importFlow(null); }));
    content.appendChild(row('Adicionar baralhos de exemplo', 'Inglês básico e Capitais do mundo', function () {
      var before = Store.state.decks.length; Store.seed(); go('', true); toast(plural(Store.state.decks.length - before, 'baralho adicionado', 'baralhos adicionados'));
    }));
    content.appendChild(h('button', { class: 'setting ripple', style: { color: 'var(--error)' }, onclick: function () {
      confirmSheet('Apagar tudo?', 'Todos os baralhos, cartões e o progresso serão removidos deste aparelho.', 'Apagar tudo', function () {
        Store.replaceState(Store.defaultState()); applyTheme(); go('', true); toast('Dados apagados');
      });
    } }, h('div', { class: 'grow', text: 'Apagar todos os dados' })));

    content.appendChild(h('p', { class: 'tips', style: { margin: '24px 0 0' }, text: 'Seus dados ficam só neste aparelho. Versão 1.0.0' }));
    if (!Store.persistent) content.appendChild(h('p', { class: 'tips', style: { color: 'var(--error)' }, text: 'Atenção: o navegador não está guardando os dados. Faça um backup.' }));
    return { title: 'Ajustes', content: content };
  };
  function row(t, s, fn) {
    return h('button', { class: 'setting ripple', onclick: fn }, h('div', { class: 'grow' }, h('div', { text: t }), h('div', { class: 's', text: s })));
  }

  // ---------- início ----------
  doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' && current) current.close(); });

  Store.load();
  applyTheme();
  history.replaceState({ n: 0 }, '', location.hash || '#/');
  render();

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    var hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('./sw.js').catch(function () { /* sem offline, tudo bem */ });
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (hadController) toast('Nova versão pronta', 'Atualizar', function () { location.reload(); });
    });
  }
})();
