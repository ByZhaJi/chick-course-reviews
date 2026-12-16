(function () {
  'use strict';

  var raw = (window.CHICK_DATA && window.CHICK_DATA.items) || [];
  var PAGE_SIZE = 60;

  function clean(v) { return v == null ? '' : String(v).trim(); }

  var items = raw.map(function (a) {
    var it = {
      source: clean(a[0]),
      teacher: clean(a[1]),
      course: clean(a[2]),
      question: clean(a[3]),
      desc: clean(a[4]),
      rating: typeof a[5] === 'number' ? a[5] : (a[5] === '' ? null : Number(a[5])),
      check: clean(a[6]),
      score: clean(a[7]),
      exam: clean(a[8]),
      campus: clean(a[9]),
      date: clean(a[10]),
      rec: (a[11] === 1 || a[11] === '1') ? 1 : 0
    };
    it.hay = [it.teacher, it.course, it.question, it.desc, it.check, it.score, it.exam, it.campus, it.source]
      .join(' ').toLowerCase();
    return it;
  });

  var state = { q: '', source: 'all', recOnly: false, minRating: 0, sort: 'default', shown: PAGE_SIZE };

  var inputEl = document.getElementById('search');
  var listEl = document.getElementById('list');
  var countEl = document.getElementById('result-count');
  var moreBtn = document.getElementById('more-btn');
  var sourceFilter = document.getElementById('source-filter');
  var ratingFilter = document.getElementById('rating-filter');
  var sortSelect = document.getElementById('sort-select');
  var recToggle = document.getElementById('rec-toggle');
  var statsEls = {
    total: document.getElementById('stat-total'),
    teachers: document.getElementById('stat-teachers'),
    courses: document.getElementById('stat-courses'),
    sources: document.getElementById('stat-sources')
  };

  // ---------- stats ----------
  function countUnique(field) {
    var set = {};
    items.forEach(function (it) { if (it[field]) set[it[field]] = 1; });
    return Object.keys(set).length;
  }
  var statValues = {
    total: items.length,
    teachers: countUnique('teacher'),
    courses: countUnique('course'),
    sources: countUnique('source')
  };
  Object.keys(statsEls).forEach(function (k) {
    if (statsEls[k]) statsEls[k].textContent = statValues[k];
  });
  var heroTotal = document.getElementById('hero-total');
  if (heroTotal) heroTotal.textContent = statValues.total;

  // ---------- helpers ----------
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }

  function cmpText(a, b) {
    if (!a && !b) return 0;
    if (!a) return 1;
    if (!b) return -1;
    return a.localeCompare(b, 'zh-Hans-CN');
  }

  function sortItems(arr) {
    var sort = state.sort;
    return arr.slice().sort(function (a, b) {
      if (sort === 'rating') {
        var ra = a.rating == null ? -1 : a.rating;
        var rb = b.rating == null ? -1 : b.rating;
        if (rb !== ra) return rb - ra;
        return cmpText(b.date, a.date);
      }
      if (sort === 'latest') {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1;
        return cmpText(a.teacher, b.teacher);
      }
      // default & teacher
      var t = cmpText(a.teacher, b.teacher);
      if (t) return t;
      var c = cmpText(a.course, b.course);
      if (c) return c;
      if (a.source !== b.source) return a.source === '广大选课通' ? -1 : 1;
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return 0;
    });
  }

  function getFiltered() {
    var tokens = state.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    var src = state.source;
    var minR = state.minRating;
    var filtered = items.filter(function (it) {
      if (src !== 'all' && it.source !== src) return false;
      if (state.recOnly && !it.rec) return false;
      if (minR > 0 && (it.rating == null || it.rating < minR)) return false;
      for (var i = 0; i < tokens.length; i++) {
        if (it.hay.indexOf(tokens[i]) === -1) return false;
      }
      return true;
    });
    return sortItems(filtered);
  }

  // ---------- card render ----------
  function chip(label, value) {
    if (!value) return '';
    return '<span class="chip"><b>' + esc(label) + '</b>' + esc(value) + '</span>';
  }

  function cardHTML(it) {
    var isWx = it.source === '广大选课通';
    var cls = isWx ? 'src-wx' : 'src-doc';
    var badgeCls = isWx ? 'badge badge-wx' : 'badge badge-doc';
    var teacher = it.teacher || '（未填写老师）';
    var course = it.course || '（未填写课程）';
    var meta = '';
    if (it.rating != null) {
      meta += '<span class="chip rating"><span class="star" aria-hidden="true">★</span> ' + esc(it.rating.toFixed(1)) + '</span>';
    }
    meta += chip('点名', it.check);
    meta += chip('给分', it.score);
    meta += chip('考核', it.exam);
    if (it.campus) meta += '<span class="chip">' + esc(it.campus) + '</span>';
    if (it.date) meta += '<span class="chip date">' + esc(it.date) + '</span>';

    var questionHTML = it.question
      ? '<div class="q-line"><span class="q-tag">问</span>' + esc(it.question) + '</div>'
      : '';
    var descClass = 'desc';
    if (!it.desc) {
      descClass += ' muted';
    } else if (it.desc.indexOf('（暂无') === 0) {
      descClass += ' muted';
    }
    var descHTML = '<p class="' + descClass + '">' + esc(it.desc || '（暂无文字评价）') + '</p>';

    var recBadge = it.rec ? '<span class="badge badge-rec">🐣 水课推荐</span>' : '';

    return '<article class="review-card ' + cls + (it.rec ? ' is-rec' : '') + '">' +
      '<div class="card-head">' +
        '<div class="card-title-wrap">' +
          '<h3 class="teacher"><button type="button" class="linklike js-search" data-q="' + esc(it.teacher) + '">' + esc(teacher) + '</button></h3>' +
          '<p class="course"><button type="button" class="linklike js-search" data-q="' + esc(it.course) + '">' + esc(course) + '</button></p>' +
        '</div>' +
        '<div class="badges">' + recBadge +
          '<span class="' + badgeCls + '">' + esc(it.source) + '</span>' +
        '</div>' +
      '</div>' +
      '<div class="meta">' + meta + '</div>' +
      questionHTML +
      descHTML +
    '</article>';
  }

  // ---------- main render ----------
  function render(reset) {
    var filtered = getFiltered();
    if (reset) {
      state.shown = PAGE_SIZE;
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    var visible = filtered.slice(0, state.shown);

    if (!visible.length) {
      listEl.innerHTML = '<div class="empty"><span class="empty-icon" aria-hidden="true">🐣</span>' +
        '<p>没有找到相关评价<br>换个关键词，或者清空筛选试试</p></div>';
    } else {
      listEl.innerHTML = visible.map(cardHTML).join('');
    }

    var hasFilter = state.q.trim() !== '' || state.source !== 'all' || state.recOnly || state.minRating > 0;
    countEl.textContent = hasFilter
      ? '筛选出 ' + filtered.length + ' 条 / 共 ' + items.length + ' 条'
      : '共 ' + items.length + ' 条';

    if (filtered.length > state.shown) {
      moreBtn.hidden = false;
      moreBtn.disabled = false;
      moreBtn.textContent = '🐣 再啄一口 · 加载更多（剩余 ' + (filtered.length - state.shown) + ' 条）';
    } else {
      moreBtn.hidden = false;
      moreBtn.disabled = true;
      moreBtn.textContent = visible.length ? '🐣 已经啄完啦，共 ' + filtered.length + ' 条' : '🐣 暂时没有更多';
    }
  }

  // ---------- events ----------
  var debounceTimer = null;
  inputEl.addEventListener('input', function () {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(function () {
      state.q = inputEl.value;
      render(true);
    }, 120);
  });

  sourceFilter.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-source]');
    if (!btn) return;
    state.source = btn.getAttribute('data-source');
    Array.prototype.forEach.call(sourceFilter.querySelectorAll('button'), function (b) {
      b.classList.toggle('active', b === btn);
    });
    render(true);
  });

  ratingFilter.addEventListener('change', function () {
    state.minRating = parseFloat(ratingFilter.value) || 0;
    render(true);
  });

  if (recToggle) {
    recToggle.addEventListener('click', function () {
      state.recOnly = !state.recOnly;
      recToggle.classList.toggle('active', state.recOnly);
      recToggle.setAttribute('aria-pressed', String(state.recOnly));
      render(true);
    });
  }

  sortSelect.addEventListener('change', function () {
    state.sort = sortSelect.value;
    render(true);
  });

  moreBtn.addEventListener('click', function () {
    state.shown += PAGE_SIZE;
    render(false);
  });

  listEl.addEventListener('click', function (e) {
    var btn = e.target.closest('.js-search');
    if (!btn) return;
    var q = btn.getAttribute('data-q') || '';
    if (!q) return;
    inputEl.value = q;
    state.q = q;
    render(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    inputEl.focus({ preventScroll: true });
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === '/' && document.activeElement !== inputEl &&
        !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement && document.activeElement.tagName) || '')) {
      e.preventDefault();
      inputEl.focus();
    } else if (e.key === 'Escape' && document.activeElement === inputEl && inputEl.value) {
      inputEl.value = '';
      state.q = '';
      render(true);
    }
  });

  render(false);
})();
