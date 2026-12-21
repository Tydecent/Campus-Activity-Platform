/* ============================================================
 * 校园活动平台 · 活动列表页
 * 需求 FR-02：卡片式列表、按类型筛选、按时间排序、标题关键字搜索、
 * 分页每页 12 条
 * ============================================================ */
(function () {
  'use strict';

  var U = window.Utils;
  var Api = window.Api;
  var TYPES = window.CapConstants.TYPES;

  var state = {
    type: '',
    keyword: '',
    sort: 'asc',
    page: 1,
    pageSize: 12
  };

  var el = {
    list: document.getElementById('activity-list'),
    chips: document.getElementById('type-chips'),
    search: document.getElementById('search-input'),
    sort: document.getElementById('sort-select'),
    pagination: document.getElementById('pagination'),
    info: document.getElementById('result-info')
  };

  /* ---------------- 类型筛选 ---------------- */
  function renderChips() {
    var html = '<button type="button" class="chip' + (state.type === '' ? ' active' : '') + '" data-type="">全部</button>';
    TYPES.forEach(function (t) {
      html += '<button type="button" class="chip' + (state.type === t.value ? ' active' : '') + '" data-type="' + t.value + '">' +
        U.escapeHtml(t.icon + ' ' + t.label) + '</button>';
    });
    el.chips.innerHTML = html;
    Array.prototype.forEach.call(el.chips.querySelectorAll('.chip'), function (btn) {
      btn.addEventListener('click', function () {
        state.type = btn.getAttribute('data-type') || '';
        state.page = 1;
        renderChips();
        load();
      });
    });
  }

  /* ---------------- 类型信息 ---------------- */
  function typeInfo(value) {
    for (var i = 0; i < TYPES.length; i++) {
      if (TYPES[i].value === value) return TYPES[i];
    }
    return { value: value, label: value, icon: '📌' };
  }

  /* ---------------- 卡片 ---------------- */
  function cardHtml(a) {
    var t = typeInfo(a.type);
    var full = a.remaining <= 0;
    var percent = a.capacity > 0 ? Math.min(100, Math.round(a.confirmedCount / a.capacity * 100)) : 0;
    return '<article class="card" data-id="' + U.escapeHtml(a.id) + '" tabindex="0" role="link" aria-label="' + U.escapeHtml(a.title) + '">' +
      '<div class="card-top">' +
        '<span class="type-tag type-' + U.escapeHtml(a.type) + '">' + U.escapeHtml(t.icon + ' ' + t.label) + '</span>' +
        '<span class="card-status' + (full ? ' is-full' : '') + '">' + (full ? '名额已满 · 可候补' : '报名中') + '</span>' +
      '</div>' +
      '<h2 class="card-title">' + U.highlight(a.title, state.keyword) + '</h2>' +
      '<div class="card-meta">' +
        '<div class="meta-row"><span class="ico">🕒</span><span>' + U.escapeHtml(U.fmtRange(a.startTime, a.endTime)) + '</span></div>' +
        '<div class="meta-row"><span class="ico">📍</span><span>' + U.escapeHtml(a.place) + '</span></div>' +
        '<div class="meta-row"><span class="ico">🎫</span><span>报名截止 ' + U.escapeHtml(U.fmtDateTime(a.deadline)) + '</span></div>' +
      '</div>' +
      '<div class="card-foot">' +
        '<div class="hotline"><strong>' + a.confirmedCount + '</strong>/' + a.capacity + ' 人已报名</div>' +
        '<div class="progress' + (full ? ' is-full' : '') + '" title="已报 ' + percent + '%"><i style="width:' + percent + '%"></i></div>' +
        '<span class="card-cta">查看详情 →</span>' +
      '</div>' +
    '</article>';
  }

  function bindCards() {
    Array.prototype.forEach.call(el.list.querySelectorAll('.card'), function (card) {
      function go() {
        location.href = 'activity.html?id=' + encodeURIComponent(card.getAttribute('data-id'));
      }
      card.addEventListener('click', go);
      card.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); }
      });
    });
  }

  /* ---------------- 分页 ---------------- */
  function renderPagination(result) {
    if (result.totalPages <= 1) {
      el.pagination.innerHTML = result.total > 0
        ? '<span class="page-info">共 ' + result.total + ' 个活动</span>'
        : '';
      return;
    }
    var p = result.page;
    var total = result.totalPages;
    var html = '';
    html += '<button type="button" class="page-btn" data-page="' + (p - 1) + '"' + (p <= 1 ? ' disabled' : '') + '>上一页</button>';

    // 页码：首页、当前页附近、末页与省略号
    var pages = [];
    for (var i = 1; i <= total; i++) {
      if (i === 1 || i === total || Math.abs(i - p) <= 1) pages.push(i);
      else if (pages[pages.length - 1] !== '…') pages.push('…');
    }
    pages.forEach(function (pg) {
      if (pg === '…') {
        html += '<span class="page-info" style="margin:0 4px">…</span>';
      } else {
        html += '<button type="button" class="page-btn' + (pg === p ? ' active' : '') + '" data-page="' + pg + '">' + pg + '</button>';
      }
    });
    html += '<button type="button" class="page-btn" data-page="' + (p + 1) + '"' + (p >= total ? ' disabled' : '') + '>下一页</button>';
    html += '<span class="page-info">第 ' + p + ' / ' + total + ' 页</span>';
    el.pagination.innerHTML = html;

    Array.prototype.forEach.call(el.pagination.querySelectorAll('.page-btn[data-page]'), function (btn) {
      btn.addEventListener('click', function () {
        if (btn.disabled) return;
        var next = parseInt(btn.getAttribute('data-page'), 10);
        if (isNaN(next) || next < 1 || next > total || next === state.page) return;
        state.page = next;
        load();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
  }

  /* ---------------- 加载 ---------------- */
  function load() {
    el.list.innerHTML = '<div class="loading"><div class="spinner"></div>正在加载活动…</div>';
    el.pagination.innerHTML = '';
    el.info.textContent = '';

    Api.listActivities(state).then(function (result) {
      if (!result.items.length) {
        el.list.innerHTML = U.emptyState('🔍', '没有找到符合条件的活动',
          state.keyword ? '换个关键词或类型试试吧' : '暂时没有正在报名的活动',
          '<a class="btn btn-soft btn-sm" href="index.html">清除筛选条件</a>');
        renderPagination({ total: 0, totalPages: 0, page: 1 });
        el.info.innerHTML = '共 <strong>0</strong> 个活动';
        return;
      }
      el.list.innerHTML = '<div class="card-grid">' + result.items.map(cardHtml).join('') + '</div>';
      bindCards();
      renderPagination(result);
      el.info.innerHTML = '共 <strong>' + result.total + '</strong> 个活动' +
        (state.type ? '（类型：' + U.escapeHtml(typeInfo(state.type).label) + '）' : '') +
        (state.keyword ? '（关键字：' + U.escapeHtml(state.keyword) + '）' : '');
    }).catch(function (err) {
      el.list.innerHTML = U.emptyState('⚠️', '加载失败', err.message || '请稍后重试',
        '<button type="button" class="btn btn-soft btn-sm" id="retry-btn">重新加载</button>');
      var retry = document.getElementById('retry-btn');
      if (retry) retry.addEventListener('click', load);
    });
  }

  function init() {
    renderChips();

    // 默认值可从 URL 读取（便于分享筛选结果）
    var qType = U.query('type');
    if (qType) {
      for (var i = 0; i < TYPES.length; i++) {
        if (TYPES[i].value === qType) { state.type = qType; break; }
      }
    }
    var qKeyword = U.query('keyword');
    if (qKeyword) { state.keyword = qKeyword; el.search.value = qKeyword; }
    var qPage = parseInt(U.query('page'), 10);
    if (qPage > 0) state.page = qPage;
    if (state.type) renderChips();

    el.sort.addEventListener('change', function () {
      state.sort = el.sort.value;
      state.page = 1;
      load();
    });
    el.sort.value = state.sort;

    var onSearch = U.debounce(function () {
      state.keyword = el.search.value.trim();
      state.page = 1;
      load();
    }, 300);
    el.search.addEventListener('input', onSearch);
    el.search.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { state.keyword = el.search.value.trim(); state.page = 1; load(); }
    });

    window.UI.initPage();
    load();
  }

  init();
})();
