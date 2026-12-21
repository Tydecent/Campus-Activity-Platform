/* ============================================================
 * 校园活动平台 · 活动详情页
 * 需求 FR-03 活动详情：全部字段与简介、剩余名额、报名截止倒计时、
 * 底部固定操作区（报名 / 取消报名 / 已满 / 已结束）
 * 需求 FR-04：报名二次确认、不可重复报名、截止前可取消
 * ============================================================ */
(function () {
  'use strict';

  var U = window.Utils;
  var Api = window.Api;
  var TYPES = window.CapConstants.TYPES;
  var STATUS_LABEL = window.CapConstants.STATUS_LABEL;
  var REG_LABEL = window.CapConstants.REG_STATUS_LABEL;

  var activityId = U.query('id');
  var root = document.getElementById('detail-root');
  var currentUser = null;
  var activity = null;
  var countdownTimer = null;

  function typeInfo(v) {
    for (var i = 0; i < TYPES.length; i++) if (TYPES[i].value === v) return TYPES[i];
    return { value: v, label: v, icon: '📌' };
  }

  function deadlinePassed() {
    if (!activity) return false;
    return Date.now() >= new Date(activity.deadline).getTime();
  }

  function isEnded() {
    return activity && activity.status === 'ended';
  }

  /* ---------------- 倒计时 ---------------- */
  function updateCountdown() {
    if (!activity) return;
    var box = document.getElementById('quota-countdown');
    if (!box) return;
    var deadline = new Date(activity.deadline).getTime();
    var diff = deadline - Date.now();
    var label = box.querySelector('.q-label');
    var value = box.querySelector('.q-value');
    var sub = box.querySelector('.q-sub');
    if (diff <= 0) {
      box.classList.add('is-closed');
      label.textContent = '报名截止';
      value.innerHTML = '已截止';
      if (sub) sub.textContent = '截止于 ' + U.fmtDateTime(activity.deadline);
      return;
    }
    box.classList.remove('is-closed');
    label.textContent = '报名截止倒计时';
    value.textContent = U.fmtCountdown(diff);
    if (sub) sub.textContent = '截止 ' + U.fmtDateTime(activity.deadline);
  }

  function startCountdown() {
    stopCountdown();
    updateCountdown();
    countdownTimer = setInterval(function () {
      updateCountdown();
      // 截止瞬间刷新按钮状态
      if (activity && Date.now() >= new Date(activity.deadline).getTime()) {
        stopCountdown();
        render();
      }
    }, 1000);
  }

  function stopCountdown() {
    if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
  }

  /* ---------------- 底部操作区 ---------------- */
  function renderActions() {
    var host = document.getElementById('detail-actions');
    if (!host || !activity) return;
    var reg = activity.myRegistration;
    var ended = isEnded();
    var closed = deadlinePassed();
    var full = activity.remaining <= 0;
    var note = '';
    var html = '';

    if (ended) {
      note = '活动已结束，报名名单已归档';
      html = '<button type="button" class="btn btn-ghost btn-lg" disabled>已结束</button>';
    } else if (reg && reg.status === 'confirmed') {
      note = '你已成功报名';
      html = '<span class="pill pill-confirmed">已报名</span>' +
        (closed
          ? '<button type="button" class="btn btn-ghost btn-lg" disabled title="报名截止后不可取消">取消报名</button>'
          : '<button type="button" class="btn btn-danger-soft btn-lg" data-act="cancel">取消报名</button>');
    } else if (reg && reg.status === 'waitlist') {
      note = '你在候补队列第 ' + (activity.waitlistPosition || '-') + ' 位，有人取消时自动递补';
      html = '<span class="pill pill-waitlist">候补中</span>' +
        (closed
          ? '<button type="button" class="btn btn-ghost btn-lg" disabled title="报名截止后不可取消">取消候补</button>'
          : '<button type="button" class="btn btn-danger-soft btn-lg" data-act="cancel">取消候补</button>');
    } else if (closed) {
      note = '报名已截止，无法继续报名';
      html = '<button type="button" class="btn btn-ghost btn-lg" disabled>报名已截止</button>';
    } else if (full) {
      note = '名额已满，可加入候补队列';
      html = '<button type="button" class="btn btn-primary btn-lg" data-act="register">候补</button>';
    } else {
      note = '剩余 ' + activity.remaining + ' 个名额';
      html = '<button type="button" class="btn btn-primary btn-lg" data-act="register">立即报名</button>';
    }

    host.innerHTML = html + '<span class="action-note">' + U.escapeHtml(note) + '</span>';

    var regBtn = host.querySelector('[data-act="register"]');
    if (regBtn) regBtn.addEventListener('click', onRegisterClick);
    var cancelBtn = host.querySelector('[data-act="cancel"]');
    if (cancelBtn) cancelBtn.addEventListener('click', onCancelClick);
  }

  /* ---------------- 页面渲染 ---------------- */
  function render() {
    if (!activity) return;
    var t = typeInfo(activity.type);
    var reg = activity.myRegistration;
    var statusText = STATUS_LABEL[activity.status] || activity.status;
    document.getElementById('crumb-title').textContent = activity.title;
    document.title = activity.title + ' · 校园活动平台';

    var rejectHtml = '';
    if (activity.status === 'offline' && activity.rejectReason) {
      rejectHtml = '<div class="alert alert-danger"><span>❗</span><span>该活动被驳回：' + U.escapeHtml(activity.rejectReason) + '</span></div>';
    } else if (activity.status === 'pending') {
      rejectHtml = '<div class="alert alert-warning"><span>⏳</span><span>该活动正在等待管理员审核，审核通过后才会出现在活动列表中。</span></div>';
    } else if (activity.status === 'offline') {
      rejectHtml = '<div class="alert alert-warning"><span>⏸</span><span>该活动已下架，暂不可报名。</span></div>';
    }

    var myRegPill = '';
    if (reg) {
      myRegPill = '<span class="pill pill-' + U.escapeHtml(reg.status) + '">我的状态：' + U.escapeHtml(REG_LABEL[reg.status] || reg.status) + '</span>';
    }

    var regBtnDisabled = '';
    root.innerHTML =
      rejectHtml +
      '<div class="detail-card">' +
        '<div class="detail-head">' +
          '<div class="detail-title-row">' +
            '<h1 class="detail-title">' + U.escapeHtml(activity.title) + '</h1>' +
            '<span class="status-pill status-' + U.escapeHtml(activity.status) + '">' + U.escapeHtml(statusText) + '</span>' +
          '</div>' +
          '<div class="detail-sub">' +
            '<span class="type-tag type-' + U.escapeHtml(activity.type) + '">' + U.escapeHtml(t.icon + ' ' + t.label) + '</span>' +
            '<span>主办：' + U.escapeHtml(activity.organizerName || '—') + '</span>' +
            myRegPill +
          '</div>' +
        '</div>' +

        '<div class="detail-body">' +
          '<div class="quota-box">' +
            '<div class="quota-item" id="quota-remaining">' +
              '<div class="q-label">剩余名额</div>' +
              '<div class="q-value">' + activity.remaining + '<small>/ ' + activity.capacity + '</small></div>' +
              '<div class="q-sub">已报 ' + activity.confirmedCount + ' 人 · 候补 ' + activity.waitlistCount + ' 人</div>' +
            '</div>' +
            '<div class="quota-item countdown" id="quota-countdown">' +
              '<div class="q-label">报名截止倒计时</div>' +
              '<div class="q-value">--</div>' +
              '<div class="q-sub"></div>' +
            '</div>' +
            '<div class="quota-item">' +
              '<div class="q-label">报名截止时间</div>' +
              '<div class="q-value" style="font-size:15px;color:var(--text)">' + U.escapeHtml(U.fmtDateTime(activity.deadline)) + '</div>' +
              '<div class="q-sub">' + (deadlinePassed() ? '已截止' : '截止前可取消报名') + '</div>' +
            '</div>' +
          '</div>' +

          '<h2 class="section-title">活动信息</h2>' +
          '<div class="info-grid">' +
            '<div class="info-item"><span class="ii-ico">🕒</span><div><div class="ii-label">活动时间</div><div class="ii-value">' + U.escapeHtml(U.fmtRange(activity.startTime, activity.endTime)) + '</div></div></div>' +
            '<div class="info-item"><span class="ii-ico">📍</span><div><div class="ii-label">活动地点</div><div class="ii-value">' + U.escapeHtml(activity.place) + '</div></div></div>' +
            '<div class="info-item"><span class="ii-ico">🎫</span><div><div class="ii-label">活动名额</div><div class="ii-value">' + activity.capacity + ' 人</div></div></div>' +
            '<div class="info-item"><span class="ii-ico">⏰</span><div><div class="ii-label">报名截止</div><div class="ii-value">' + U.escapeHtml(U.fmtDateTime(activity.deadline)) + '</div></div></div>' +
          '</div>' +

          '<h2 class="section-title">活动简介</h2>' +
          '<p class="detail-desc">' + U.escapeHtml(activity.description || '暂无简介') + '</p>' +
        '</div>' +

        '<div class="detail-actions" id="detail-actions"></div>' +
      '</div>';

    renderActions();
    updateCountdown();
  }

  /* ---------------- 交互 ---------------- */
  function onRegisterClick() {
    if (!currentUser) {
      U.toast('请先登录后再报名', 'info');
      var next = encodeURIComponent('activity.html?id=' + activityId);
      setTimeout(function () { location.href = 'auth.html?mode=login&next=' + next; }, 500);
      return;
    }
    var full = activity.remaining <= 0;
    var title = full ? '确认加入候补？' : '确认报名该活动？';
    var text = full
      ? '「' + activity.title + '」当前名额已满，确认后你将进入候补队列，有人取消时会按提交时间自动递补。'
      : '确认报名「' + activity.title + '」？\n活动时间：' + U.fmtRange(activity.startTime, activity.endTime) + '\n活动地点：' + activity.place;
    if (full) text = '「' + activity.title + '」当前名额已满，确认后你将进入候补队列，有人取消时会按提交时间自动递补。';

    U.confirmDialog({
      title: title,
      text: text,
      confirmText: full ? '加入候补' : '确认报名',
      cancelText: '再想想'
    }).then(function (ok) {
      if (!ok) return;
      Api.createRegistration(activityId).then(function (res) {
        if (res && res.waitlist) {
          U.toast('名额已满，已加入候补队列', 'success');
        } else {
          U.toast('报名成功！', 'success');
        }
        return refresh();
      }).catch(function (err) {
        U.toast(err.message || '报名失败', 'error');
      });
    });
  }

  function onCancelClick() {
    var reg = activity.myRegistration;
    if (!reg) return;
    var isWait = reg.status === 'waitlist';
    U.confirmDialog({
      title: isWait ? '确认取消候补？' : '确认取消报名？',
      text: isWait ? '取消后你将退出「' + activity.title + '」的候补队列。' : '取消后名额将释放给候补队列中的下一位同学。',
      confirmText: '确认取消',
      cancelText: '保留报名',
      danger: true
    }).then(function (ok) {
      if (!ok) return;
      Api.cancelRegistration(reg.id).then(function (res) {
        U.toast('已取消' + (isWait ? '候补' : '报名'), 'success');
        if (res && res.promoted) {
          U.toast('候补同学已自动递补为正式报名', 'info');
        }
        return refresh();
      }).catch(function (err) {
        U.toast(err.message || '取消失败', 'error');
      });
    });
  }

  /* ---------------- 加载 ---------------- */
  function refresh() {
    return Api.getActivity(activityId).then(function (data) {
      activity = data;
      render();
      startCountdown();
      return data;
    });
  }

  function load() {
    if (!activityId) {
      root.innerHTML = U.emptyState('❓', '缺少活动参数', '请从活动列表进入详情页',
        '<a class="btn btn-soft btn-sm" href="index.html">返回活动列表</a>');
      return;
    }
    root.innerHTML = '<div class="loading"><div class="spinner"></div>正在加载活动详情…</div>';
    window.Api.currentUser().then(function (u) {
      currentUser = u;
      window.UI.renderNav(u);
      return refresh();
    }).catch(function (err) {
      stopCountdown();
      root.innerHTML = U.emptyState('⚠️', '活动加载失败', err.message || '活动不存在或已删除',
        '<a class="btn btn-soft btn-sm" href="index.html">返回活动列表</a>');
    });
  }

  window.UI.initPage().then(function (u) {
    currentUser = u;
    load();
  });
})();
