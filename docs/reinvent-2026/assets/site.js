// イベント特設サイトの動き。
//   どのページでも: 今日の日付（イベントのタイムゾーン）で「開催中 / これから / 確定」を表示し直す。
//   サマリー: 期間の切り替え、集計（日・分野・種別）、全件の絞り込み。条件は URL に残る。
// HTML は書き出した時点の状態でそのまま読めるので、ここが動かなくても中身は失われない。
(function () {
  'use strict';
  var body = document.body;
  var tz = body.dataset.tz, start = body.dataset.start, end = body.dataset.end;
  var WEEK = '日月火水木金土';
  if (/[?&]og=1/.test(location.search)) document.documentElement.classList.add('og');

  function todayIn(zone) {                       // 'YYYY-MM-DD'（en-CA はこの並びになる）
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })
        .format(new Date());
    } catch (e) { return null; }
  }
  function dayNumber(iso) { var p = iso.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000; }
  function md(iso) { return iso.slice(5, 7) + '.' + iso.slice(8, 10); }
  function weekday(iso) { var p = iso.split('-'); return WEEK[new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay()]; }
  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  // ---------- 開催の状態 ----------
  var today = todayIn(tz);
  if (today && start && end) {
    var label = '', live = false;
    if (today < start) label = '開幕まであと ' + (dayNumber(start) - dayNumber(today)) + ' 日';
    else if (today > end) label = '閉幕しました';
    else { label = 'Day ' + (dayNumber(today) - dayNumber(start) + 1) + ' 開催中'; live = true; }
    document.querySelectorAll('[data-event-state]').forEach(function (node) {
      node.textContent = label;
      node.classList.toggle('is-live', live);
    });
    document.querySelectorAll('.day[data-date]').forEach(function (tile) {
      var date = tile.dataset.date, deck = tile.dataset.deck === '1';
      var state = date > today ? 'upcoming' : date === today ? 'live' : 'done';
      tile.classList.remove('is-upcoming', 'is-live', 'is-done');
      tile.classList.add('is-' + state);
      var tag = tile.querySelector('.day-state > span');
      if (tag) tag.textContent = state === 'upcoming' ? 'これから' : state === 'live' ? (deck ? '更新中' : '準備中')
        : deck ? '確定' : '解説なし';
    });
  }

  // ---------- サマリー ----------
  if (!body.classList.contains('page-summary')) return;
  var rows = Array.prototype.slice.call(document.querySelectorAll('.rows .row'));
  var digests = Array.prototype.slice.call(document.querySelectorAll('.dg'));
  var form = document.querySelector('.filters');
  var scopeButtons = Array.prototype.slice.call(document.querySelectorAll('.scope button'));
  var resetButton = document.querySelector('.reset');
  var stat = {};
  document.querySelectorAll('[data-stat]').forEach(function (node) { stat[node.dataset.stat] = node; });
  var state = { scope: body.dataset.defaultScope || 'event', q: '', day: '', cat: '', kind: '', pick: false };

  var params = new URLSearchParams(location.search);
  if (['event', 'pre', 'all'].indexOf(params.get('scope')) >= 0) state.scope = params.get('scope');
  ['q', 'day', 'cat', 'kind'].forEach(function (key) { if (params.get(key)) state[key] = params.get(key); });
  state.pick = params.get('pick') === '1';
  if (!scopeButtons.some(function (b) { return b.dataset.scope === state.scope; })) state.scope = 'all';

  function inScope(node) { return state.scope === 'all' || node.dataset.scope === state.scope; }

  function count(list, key) {
    var map = new Map();
    list.forEach(function (row) {
      var value = row.dataset[key];
      if (!value) return;
      var entry = map.get(value) || { n: 0, row: row };
      entry.n += 1;
      map.set(value, entry);
    });
    return map;
  }

  function setOptions(select, values, current) {
    while (select.options.length > 1) select.remove(1);
    values.forEach(function (pair) {
      var option = el('option', '', pair[1]);
      option.value = pair[0];
      select.add(option);
    });
    select.value = values.some(function (pair) { return pair[0] === current; }) ? current : '';
    return select.value;
  }

  function bar(label, n, most, onClick, icon, color) {
    var button = el('button', 'bar');
    button.type = 'button';
    button.style.setProperty('--v', (n / most).toFixed(3));
    if (icon) { var img = el('img'); img.src = icon; img.alt = ''; button.appendChild(img); }
    else if (color) { var mark = el('i'); mark.style.background = color; button.appendChild(mark); }
    button.appendChild(label);
    button.appendChild(el('b', '', n));
    button.addEventListener('click', onClick);
    return button;
  }

  function jump() { document.getElementById('all').scrollIntoView(); }

  function renderStats(scoped) {
    stat.total.textContent = scoped.length;
    var picks = scoped.filter(function (row) { return row.dataset.pick === '1'; }).length;
    stat.picks.textContent = picks ? 'うち注目 ' + picks + ' 件' : '';

    var days = Array.from(count(scoped, 'day')).sort(function (a, b) { return a[0] < b[0] ? -1 : 1; });
    var most = Math.max.apply(null, days.map(function (d) { return d[1].n; }).concat([1]));
    stat.days.replaceChildren.apply(stat.days, days.map(function (d) {
      var label = el('span', 'bar-date', md(d[0]));
      label.appendChild(el('small', '', weekday(d[0])));
      return bar(label, d[1].n, most, function () { state.day = d[0]; apply(); jump(); });
    }));

    var cats = Array.from(count(scoped, 'cat')).sort(function (a, b) { return b[1].n - a[1].n; });
    var top = cats.slice(0, 8), rest = cats.slice(8);
    most = Math.max.apply(null, cats.map(function (c) { return c[1].n; }).concat([1]));
    var nodes = top.map(function (c) {
      return bar(el('span', '', c[0]), c[1].n, most, function () { state.cat = c[0]; apply(); jump(); },
        c[1].row.dataset.catIcon, c[1].row.dataset.catColor);
    });
    if (rest.length) {
      var others = el('p', 'bar-rest', 'ほか ' + rest.length + ' 分野 ' +
        rest.reduce(function (sum, c) { return sum + c[1].n; }, 0) + ' 件');
      others.style.cssText = 'font-size:13px;color:var(--muted);padding-top:6px';
      nodes.push(others);
    }
    stat.cats.replaceChildren.apply(stat.cats, nodes);

    var kinds = Array.from(count(scoped, 'kind')).sort(function (a, b) { return b[1].n - a[1].n; });
    stat.kinds.replaceChildren.apply(stat.kinds, kinds.map(function (k) {
      var tag = el('button', 'kind ' + (k[1].row.dataset.kindClass || 'k-line'));
      tag.type = 'button';
      var inner = el('span', '', k[0]);
      inner.appendChild(el('em', '', k[1].n));
      tag.appendChild(inner);
      tag.addEventListener('click', function () { state.kind = k[0]; apply(); jump(); });
      return tag;
    }));
  }

  function apply() {
    scopeButtons.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.scope === state.scope)); });
    var scoped = rows.filter(inScope);

    // 選べる項目は、いまの期間にあるものだけ
    Array.prototype.forEach.call(form.day.options, function (option) {
      option.hidden = option.disabled = !!option.value && state.scope !== 'all' && option.dataset.scope !== state.scope;
    });
    if (form.day.selectedOptions[0] && form.day.selectedOptions[0].disabled) state.day = '';
    var cats = Array.from(count(scoped, 'cat')).sort(function (a, b) { return b[1].n - a[1].n; });
    state.cat = setOptions(form.cat, cats.map(function (c) { return [c[0], c[0] + '（' + c[1].n + '）']; }), state.cat);
    var kinds = Array.from(count(scoped, 'kind')).sort(function (a, b) { return b[1].n - a[1].n; });
    state.kind = setOptions(form.kind, kinds.map(function (k) { return [k[0], k[0] + '（' + k[1].n + '）']; }), state.kind);
    form.q.value = state.q;
    form.day.value = state.day;
    if (form.day.value !== state.day) { state.day = ''; form.day.value = ''; }
    form.pick.checked = state.pick;

    var words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
    var shown = 0;
    rows.forEach(function (row) {
      var ok = inScope(row) &&
        (!state.day || row.dataset.day === state.day) &&
        (!state.cat || row.dataset.cat === state.cat) &&
        (!state.kind || row.dataset.kind === state.kind) &&
        (!state.pick || row.dataset.pick === '1') &&
        words.every(function (word) { return row.dataset.text.indexOf(word) >= 0; });
      row.hidden = !ok;
      if (ok) shown += 1;
    });
    stat.shown.textContent = shown;
    var filtered = !!(state.q || state.day || state.cat || state.kind || state.pick);
    resetButton.hidden = !filtered;
    document.querySelector('[data-empty="rows"]').hidden = shown > 0;

    var visibleDigests = 0;
    digests.forEach(function (node) { node.hidden = !inScope(node); if (!node.hidden) visibleDigests += 1; });
    document.querySelector('[data-empty="daily"]').hidden = visibleDigests > 0;
    renderStats(scoped);

    var next = new URLSearchParams();
    if (state.scope !== (body.dataset.defaultScope || 'event')) next.set('scope', state.scope);
    ['q', 'day', 'cat', 'kind'].forEach(function (key) { if (state[key]) next.set(key, state[key]); });
    if (state.pick) next.set('pick', '1');
    var query = next.toString();
    history.replaceState(null, '', location.pathname + (query ? '?' + query : '') + location.hash);
  }

  scopeButtons.forEach(function (button) {
    button.addEventListener('click', function () { state.scope = button.dataset.scope; apply(); });
  });
  form.addEventListener('input', function () {
    state.q = form.q.value.trim();
    state.day = form.day.value;
    state.cat = form.cat.value;
    state.kind = form.kind.value;
    state.pick = form.pick.checked;
    apply();
  });
  resetButton.addEventListener('click', function () {
    state.q = state.day = state.cat = state.kind = '';
    state.pick = false;
    apply();
  });
  apply();
})();
