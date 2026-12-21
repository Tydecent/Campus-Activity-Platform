/* ============================================================
 * 校园活动平台 · 我的报名
 * 需求 FR-05：区分即将开始、已结束、已取消；支持一键取消
 * ============================================================ */
(function () {
  'use strict';

  var U = window.Utils;
  var Api = window.Api;
  var REG_LABEL = window.CapConstants.REG_STATUS_LABEL;

  var listHost = document.getElementById('my-list');
  var statsHost = document.getElementById('my-stats');
  var tabs = document.querySelectorAll('#my-tabs .tab-btn');
  var activeTab = 'upcoming';
  var allItems = [];
  var user = null;

  /** 归类：已取消 / 已结束 / 即将开始 */
  function bucketOf(item) {
    if (item.status === 'cancelled') return 'cancelled';
    var act = item.activity;
    if (!act) return 'ended';
    if (act.status === 'ended') return 'ended';
    var end = new Date(act.endTime).getTime();
    if (!isNaN(end) && Date.now() >= end) return 'ended';
    return 'upcoming';
  }

  function renderStats() {
    var upcoming = 0, ended = 0, cancelled = 0;
    allItems.forEach(function (it) {
      var b = bucketOf(it);
      if (b === 'upcoming') upcoming++;
      else if (b === 'ended') ended++;
      else cancelled++;
    });
    statsHost.innerHTML =
      '<div class="stat"><div class="s-label">即将开始</div><div class="s-value">' + upcoming + '</div></div>' +
      '<div class="stat"><div class="s-label">已结束</div><div class="s-value">' + ended + '</div></div>' +
      '<div class="stat"><div class="s-label">已取消</div><div class="s-value">' + cancelled + '</div></div>' +
      '<div class="stat"><div class="s-label">我的报名总数</div><div class="s-value">' + allItems.length + '</div></div>';
  }

  function rowHtml(item) {
    var act = item.activity;
    if (!act) return '';
    var bucket = bucketOf(item);
    var canCancel = bucket === 'upcoming' && item.status !== 'cancelled' &&
      Date.now() < new Date(act.deadline).getTime();
    var regLabel = REG_LABEL[item.status] || item.status;
    var regPillClass = item.status === 'confirmed' ? 'pill-confirmed' : (item.status === 'waitlist' ? 'pill-waitlist' : 'pill-cancelled');

    var actions = '';
    if (bucket === 'cancelled') {
      actions = '<span class="pill pill-cancelled">已取消</span>';
    } else if (bucket === 'ended') {
      actions = '<span class="pill pill-ended">已结束</span>';
    } else if (canCancel) {
      actions = '<button type="button" class="btn btn-danger-soft btn-sm" data-cancel="' + U.escapeHtml(item.id) + '">' +
        (item.status === 'waitlist' ? '取消候补' : '取消报名') + '</button>';
    } else {
      actions = '<button type="button" class="btn btn-ghost btn-sm" disabled title="报名截止后不可取消">已截止</button>';
    }

    return '<div class="row-card" data-reg="' + U.escapeHtml(item.id) + '">' +
      '<span class="type-tag type-' + U.escapeHtml(act.type) + '">' + U.escapeHtml(typeLabel(act.type)) + '</span>' +
      '<div class="row-main">' +
        '<div class="row-title">' +
          '<a href="activity.html?id=' + encodeURIComponent(act.id) + '">' + U.escapeHtml(act.title) + '</a>' +
          '<span class="pill ' + regPillClass + '">' + U.escapeHtml(regLabel) + '</span>' +
        '</div>' +
        '<div class="row-meta">' +
          '<span>🕒 ' + U.escapeHtml(U.fmtRange(act.startTime, act.endTime)) + '</span>' +
          '<span>📍 ' + U.escapeHtml(act.place) + '</span>' +
          '<span>🎫 ' + act.confirmedCount + '/' + act.capacity + '</span>' +
          '<span>报名于 ' + U.escapeHtml(U.fmtDateTime(item.createdAt)) + '</span>' +
        '</div>' +
      '</div>' +
      '<div class="row-actions">' + actions + '</div>' +
    '</div>';
  }

  function typeLabel(v) {
    var types = window.CapConstants.TYPES;
    for (var i = 0; i < types.length; i++) if (types[i].value === v) return types[i].icon + ' ' + types[i].label;
    return v;
  }

  function render() {
    renderStats();
    var items = allItems.filter(function (it) { return bucketOf(it) === activeTab; });
    if (!items.length) {
      var meta = {
        upcoming: { icon: '📅', title: '暂无即将开始的活动', desc: '去活动列表看看有哪些感兴趣的活动吧' },
        ended: { icon: '🏁', title: '暂无已结束的活动', desc: '' },
        cancelled: { icon: '🗂', title: '暂无已取消的报名', desc: '' }
      }[activeTab];
      listHost.innerHTML = U.emptyState(meta.icon, meta.title, meta.desc,
        activeTab === 'upcoming' ? '<a class="btn btn-primary btn-sm" href="index.html">去活动列表</a>' : '');
      return;
    }
    listHost.innerHTML = '<div class="list">' + items.map(rowHtml).join('') + '</div>';
    Array.prototype.forEach.call(listHost.querySelectorAll('[data-cancel]'), function (btn) {
      btn.addEventListener('click', function () {
        var regId = btn.getAttribute('data-cancel');
        onCancelClick(regId);
      });
    });
  }

  function onCancelClick(regId) {
    var item = allItems.filter(function (x) { return x.id === regId; })[0];
    if (!item) return;
    var isWait = item.status === 'waitlist';
    U.confirmDialog({
      title: isWait ? '确认取消候补？' : '确认取消报名？',
      text: isWait ? '取消后你将退出「' + item.activity.title + '」的候补队列。' : '取消后名额将释放给候补队列中的下一位同学。',
      confirmText: '确认取消',
      cancelText: '再想想',
      danger: true
    }).then(function (ok) {
      if (!ok) return;
      Api.cancelRegistration(regId).then(function (res) {
        U.toast('已取消' + (isWait ? '候补' : '报名'), 'success');
        if (res && res.promoted) U.toast('候补同学已自动递补为正式报名', 'info');
        return load(false);
      }).catch(function (err) {
        U.toast(err.message || '取消失败', 'error');
      });
    });
  }

  function load(showLoading) {
    if (showLoading) listHost.innerHTML = '<div class="loading"><div class="spinner"></div>正在加载我的报名…</div>';
    return Api.myRegistrations().then(function (res) {
      allItems = (res && res.items) || [];
      render();
    }).catch(function (err) {
      if (err.code === 401) {
        listHost.innerHTML = U.emptyState('🔒', '请先登录', '登录后可查看我的报名',
          '<a class="btn btn-primary btn-sm" href="auth.html?mode=login&next=my.html">去登录</a>');
        statsHost.innerHTML = '';
        return;
      }
      listHost.innerHTML = U.emptyState('⚠️', '加载失败', err.message || '请稍后重试',
        '<button type="button" class="btn btn-soft btn-sm" id="retry-btn">重新加载</button>');
      var retry = document.getElementById('retry-btn');
      if (retry) retry.addEventListener('click', function () { load(true); });
    });
  }

  Array.prototype.forEach.call(tabs, function (t) {
    t.addEventListener('click', function () {
      activeTab = t.getAttribute('data-tab');
      Array.prototype.forEach.call(tabs, function (x) { x.classList.toggle('active', x === t); });
      render();
    });
  });

  window.UI.initPage().then(function (u) {
    user = u;
    if (!user) {
      statsHost.innerHTML = '';
      listHost.innerHTML = U.emptyState('🔒', '请先登录', '登录后可查看我的报名',
        '<a class="btn btn-primary btn-sm" href="auth.html?mode=login&next=my.html">去登录</a>');
      return;
    }
    load(true);
  });
})();
