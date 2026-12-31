// Search for /rules and /guide. It reads the page itself, so new rules and
// answers are found without changing anything here.
(function () {
  var root = document.getElementById('manual-search');
  var input = document.getElementById('ms-input');
  var panel = document.getElementById('ms-panel');
  var clear = document.getElementById('ms-clear');
  var MOST = 12;
  // Words people type, and what the manual calls them.
  var ALSO = {
    download: ['export'], save: ['library'], collab: ['collaborator'], group: ['pack', 'session'],
    price: ['$'], cost: ['$'], upgrade: ['pro'], cancel: ['plan', 'account'], subscription: ['plan', 'pro'],
    camp: ['session'], studio: ['session'], room: ['session'], kit: ['pack'], folder: ['pack'],
    space: ['storage'], gb: ['storage'], size: ['storage', 'mb'], limit: ['cap', 'up to'],
    recover: ['deleted'], restore: ['deleted'], undo: ['deleted'], remove: ['delete'], leak: ['new link'],
    lock: ['private', 'locked'], hide: ['private'], mp4: ['video'], feature: ['invite'], permission: ['role', 'can'],
    master: ['mastering'], mix: ['version', 'mixing'], bounce: ['version'], bpm: ['tempo'], comment: ['feedback']
  };
  var entries = null, marked = [], here = null;

  function text(el) { return el ? el.textContent.replace(/\s+/g, ' ').trim() : ''; }
  function plain(s) { return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019]/g, "'"); }

  function read() {
    entries = [];
    document.querySelectorAll('.rules-section').forEach(function (section) {
      var name = text(section.querySelector('.section-title'));
      var where = text(section.querySelector('.section-num')) + ' ' + name;
      function add(el, title, body) {
        if (!body) return;
        entries.push({ el: el, where: where, title: title, body: body, t: plain(title), b: plain(body), s: plain(name) });
      }
      section.querySelectorAll('.prose p').forEach(function (el) { add(el, name, text(el)); });
      section.querySelectorAll('.rule-card').forEach(function (el) { add(el, text(el.querySelector('h4')), [].slice.call(el.querySelectorAll('p')).map(text).join(' ')); });
      section.querySelectorAll('tbody tr').forEach(function (el) {
        var cells = [].slice.call(el.children), first = cells[0].cloneNode(true);
        var heads = [].slice.call(el.closest('table').querySelectorAll('th')).map(text);
        first.querySelectorAll('.role-badge').forEach(function (b) { b.remove(); });
        add(el, text(first), cells.slice(1).map(function (c, i) {
          return cells.length > 2 ? heads[i + 1] + ': ' + text(c) : text(c);
        }).join('. '));
      });
      section.querySelectorAll('.credit-roles').forEach(function (el) {
        add(el, 'Credits you can give', [].slice.call(el.children).map(text).join(', '));
      });
      section.querySelectorAll('.callout p').forEach(function (el) { add(el.closest('.callout'), name, text(el)); });
    });
  }

  // "exports" finds "export", and "invites" finds "invite".
  function forms(word) {
    var short = word.length > 4 ? word.replace(/(ing|ies|es|ed|e|s)$/, '') : word;
    if (short.length < 3) short = word;
    var also = ALSO[word] || ALSO[word.replace(/s$/, '')] || [];
    return { own: short === word ? [word] : [word, short], also: also };
  }
  function has(where, word) {
    // From the start of a word, so "pro" isn't found in "improving".
    var at = where.indexOf(word);
    while (at >= 0) {
      if (at === 0 || !/[a-z0-9]/.test(where[at - 1])) return at;
      at = where.indexOf(word, at + 1);
    }
    return -1;
  }
  function whole(where, word) { return (' ' + where.replace(/[^a-z0-9$]+/g, ' ') + ' ').indexOf(' ' + word + ' ') >= 0; }
  function find(query) {
    var small = { a: 1, an: 1, the: 1, i: 1, my: 1, to: 1, of: 1, is: 1, 'do': 1, does: 1, can: 1, how: 1, what: 1, who: 1, 'in': 1, on: 1, 'for': 1, and: 1, or: 1, it: 1, someone: 1 };
    var all = plain(query).split(/[^a-z0-9']+/).filter(Boolean);
    var words = all.filter(function (w) { return !small[w]; });
    if (!words.length) words = all;
    var sets = words.map(forms);
    var hits = [];
    entries.forEach(function (e, order) {
      var score = 0;
      var every = sets.every(function (set) {
        var best = 0;
        set.own.forEach(function (w) {
          if (has(e.t, w) >= 0) best = Math.max(best, whole(e.t, w) ? 14 : 10);
          else if (has(e.b, w) >= 0) best = Math.max(best, whole(e.b, w) ? 6 : 4);
          else if (has(e.s, w) >= 0) best = Math.max(best, 2);
        });
        if (!best) set.also.forEach(function (w) {
          if (has(e.t, w) >= 0) best = Math.max(best, 3);
          else if (has(e.b, w) >= 0) best = Math.max(best, 1);
        });
        score += best;
        return best > 0;
      });
      if (every) hits.push({ e: e, score: score, order: order });
    });
    hits.sort(function (a, b) { return b.score - a.score || a.order - b.order; });
    var show = [];
    sets.forEach(function (s) { show = show.concat(s.own, s.also); });
    show = show.filter(function (w) { return w.length > 1 || w === '$'; }).sort(function (a, b) { return b.length - a.length; });
    return { hits: hits, words: show };
  }

  // Puts the words found in <mark>. Always text, never html.
  function paint(el, string, words) {
    var low = plain(string), at = 0;
    // Only when both are the same length do the places line up.
    if (low.length !== string.length) { el.textContent = string; return; }
    while (at < string.length) {
      var next = -1, word = '';
      words.forEach(function (w) {
        var i = has(low.slice(at), w);
        if (i > 0 && /[a-z0-9]/.test(low[at + i - 1])) i = -1;
        if (i === 0 && at > 0 && /[a-z0-9]/.test(low[at - 1])) i = -1;
        if (i >= 0 && (next < 0 || at + i < next)) { next = at + i; word = w; }
      });
      if (next < 0) break;
      // Mark to the end of the word.
      while (next + word.length < string.length && /[a-z0-9]/.test(low[next + word.length])) word += low[next + word.length];
      el.appendChild(document.createTextNode(string.slice(at, next)));
      var mark = document.createElement('mark');
      mark.textContent = string.slice(next, next + word.length);
      el.appendChild(mark);
      at = next + word.length;
    }
    el.appendChild(document.createTextNode(string.slice(at)));
  }
  function part(entry, words) {
    var first = -1;
    words.forEach(function (w) { var i = has(entry.b, w); if (i >= 0 && (first < 0 || i < first)) first = i; });
    if (entry.body.length <= 170) return entry.body;
    var from = first > 90 ? entry.body.indexOf(' ', first - 70) + 1 : 0;
    var to = entry.body.lastIndexOf(' ', from + 165);
    return (from ? '... ' : '') + entry.body.slice(from, to > from ? to : from + 165) + (to < entry.body.length ? ' ...' : '');
  }

  function unmark() {
    marked.forEach(function (m) {
      var parent = m.parentNode;
      if (!parent) return;
      parent.replaceChild(document.createTextNode(m.textContent), m);
      parent.normalize();
    });
    marked = [];
    if (here) here.classList.remove('ms-here');
    here = null;
  }
  function open(entry, words) {
    unmark();
    var walk = document.createTreeWalker(entry.el, NodeFilter.SHOW_TEXT), nodes = [];
    while (walk.nextNode()) nodes.push(walk.currentNode);
    nodes.forEach(function (node) {
      var box = document.createDocumentFragment();
      paint(box, node.nodeValue, words);
      var found = box.querySelectorAll('mark');
      if (!found.length) return;
      marked = marked.concat([].slice.call(found));
      node.parentNode.replaceChild(box, node);
    });
    here = entry.el;
    here.classList.add('ms-here');
    panel.hidden = true;
    input.blur();
    var nav = document.querySelector('.navbar').offsetHeight + root.offsetHeight + 36;
    window.scrollTo({ top: here.getBoundingClientRect().top + window.scrollY - nav });
  }

  function search() {
    var query = input.value.trim();
    clear.hidden = !input.value;
    panel.textContent = '';
    if (plain(query).replace(/[^a-z0-9]/g, '').length < 2) { panel.hidden = true; if (!query) unmark(); return; }
    if (!entries) read();
    var result = find(query), total = result.hits.length;
    panel.hidden = false;
    panel.scrollTop = 0;
    if (!total) {
      var none = document.createElement('p');
      none.className = 'ms-none';
      none.append('Nothing about "' + query + '" in here. Try another word, ');
      // Each page points to the other one, with the same words.
      var other = document.createElement('a');
      other.href = root.dataset.other + '?q=' + encodeURIComponent(query);
      other.textContent = 'look in the ' + root.dataset.otherName;
      none.append(other, ', or email ');
      var mail = document.createElement('a');
      mail.href = 'mailto:support@uforiya.com';
      mail.textContent = 'support@uforiya.com';
      none.append(mail, '.');
      panel.append(none);
      return;
    }
    var count = document.createElement('div');
    count.className = 'ms-count';
    count.textContent = total > MOST ? 'BEST ' + MOST + ' OF ' + total : total + (total === 1 ? ' RESULT' : ' RESULTS');
    panel.append(count);
    result.hits.slice(0, MOST).forEach(function (hit) {
      var link = document.createElement('a'), where = document.createElement('small');
      var title = document.createElement('b'), body = document.createElement('span');
      link.className = 'ms-hit';
      link.href = '#' + hit.e.el.closest('.rules-section').id;
      where.textContent = hit.e.where;
      paint(title, hit.e.title, result.words);
      paint(body, part(hit.e, result.words), result.words);
      link.append(where, title, body);
      link.addEventListener('click', function (event) {
        if (event.metaKey || event.ctrlKey) return;
        event.preventDefault();
        open(hit.e, result.words);
      });
      panel.append(link);
    });
  }

  function move(step) {
    var links = [].slice.call(panel.querySelectorAll('.ms-hit'));
    if (panel.hidden || !links.length) return;
    var at = links.indexOf(document.activeElement) + step;
    if (at < 0) input.focus(); else links[Math.min(at, links.length - 1)].focus();
  }

  root.hidden = false;
  input.addEventListener('input', search);
  input.addEventListener('focus', function () { if (input.value) search(); });
  input.addEventListener('keydown', function (event) {
    if (event.key !== 'Enter') return;
    var first = panel.querySelector('.ms-hit');
    if (first && !panel.hidden) first.click();
  });
  clear.addEventListener('click', function () { input.value = ''; search(); input.focus(); });
  root.addEventListener('keydown', function (event) {
    if (event.key === 'ArrowDown') { event.preventDefault(); move(1); }
    if (event.key === 'ArrowUp') { event.preventDefault(); move(-1); }
    if (event.key === 'Escape') { panel.hidden = true; input.blur(); }
  });
  document.addEventListener('pointerdown', function (event) { if (!root.contains(event.target)) panel.hidden = true; });
  document.addEventListener('keydown', function (event) {
    if (event.key !== '/' || event.metaKey || event.ctrlKey || /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) return;
    event.preventDefault();
    input.focus();
  });
  // /rules/?q=exports opens with that search.
  var asked = new URLSearchParams(location.search).get('q');
  if (asked) { input.value = asked.slice(0, 80); search(); }
})();
