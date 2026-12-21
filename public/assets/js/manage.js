/* ============================================================
 * 校园活动平台 · 组织者后台 / 管理员审核
 * 需求 FR-06 活动发布与管理：表单字段、编辑与下架、校验
 * 需求 FR-07 报名名单：查看列表、导出 CSV、候补转正式
 * 需求 FR-08 活动审核：待审核列表、通过 / 驳回并填写理由
 * ============================================================ */
(function () {
  'use strict';

  var U = window.Utils;
  var Api = window.Api;
  var TYPES = window.CapConstants.TYPES;
  var STATUS_LABEL = window.CapConstants.STATUS_LABEL;
  var REG_LABEL = window.CapConstants.REG_STATUS_LABEL;

  var user = null;
  var tabs = [];               // 当前可用 tab：mine | roster | review
  var activeTab = 'mine';
  var editingId = null;        // 非空表示编辑中的活动 id
  var formOpen = false;        // 发布/编辑表单是否显示
  var myActivities = [];
  var rosterActivityId = '';
  var rosterData = null;

  var el = {
    denied: document.getElementById('manage-denied'),
    workspace: document.getElementById('manage-workspace'),
    tabs: document.getElementById('manage-tabs'),
    title: document.getElementById('manage-title'),
    sub: document.getElementById('manage-sub'),
    mineList: document.getElementById('mine-list'),
    form: document.getElementById('activity-form'),
    formTitle: document.getElementById('form-title'),
    formSubmit: document.getElementById('btn-form-submit'),
    reviewList: document.getElementById('review-list'),
    rosterSelect: document.getElementById('roster-select'),
    rosterBody: document.getElementById('roster-body'),
    rosterTitle: document.getElementById('roster-title'),
    exportBtn: document.getElementById('btn-export-csv')
  };

  /* ---------------- 字段与校验 ---------------- */
  function optionsHtml() {
    return TYPES.map(function (t) {
      return '<option value="' + t.value + '">' + U.escapeHtml(t.icon + ' ' + t.label) + '</option>';
    }).join('');
  }
  document.getElementById('f-type').innerHTML = optionsHtml();

  function setError(id, message) {
    var err = document.querySelector('[data-error="' + id + '"]');
    if (err) err.textContent = message || '';
    var input = document.getElementById(id);
    if (input) input.classList.toggle('is-invalid', !!message);
  }
  function clearErrors() {
    Array.prototype.forEach.call(el.form.querySelectorAll('.form-error'), function (e) { e.textContent = ''; });
    Array.prototype.forEach.call(el.form.querySelectorAll('.is-invalid'), function (e) { e.classList.remove('is-invalid'); });
  }
  function clearForm() {
    editingId = null;
    el.form.reset();
    el.formTitle.textContent = '发布新活动';
    el.formSubmit.textContent = '提交审核';
    document.getElementById('f-capacity').value = '';
    clearErrors();
  }
  function fillForm(a) {
    editingId = a.id;
    el.formTitle.textContent = '编辑活动';
    el.formSubmit.textContent = '保存并重新提交审核';
    document.getElementById('f-title').value = a.title;
    document.getElementById('f-type').value = a.type;
    document.getElementById('f-place').value = a.place;
    document.getElementById('f-start').value = U.toLocalInput(a.startTime);
    document.getElementById('f-end').value = U.toLocalInput(a.endTime);
    document.getElementById('f-deadline').value = U.toLocalInput(a.deadline);
    document.getElementById('f-capacity').value = a.capacity;
    document.getElementById('f-desc').value = a.description;
    clearErrors();
  }

  function readForm() {
    return {
      title: document.getElementById('f-title').value.trim(),
      type: document.getElementById('f-type').value,
      place: document.getElementById('f-place').value.trim(),
      startTime: document.getElementById('f-start').value,
      endTime: document.getElementById('f-end').value,
      deadline: document.getElementById('f-deadline').value,
      capacity: document.getElementById('f-capacity').value,
      description: document.getElementById('f-desc').value.trim()
    };
  }

  function validateForm(p) {
    var ok = true;
    clearErrors();
    if (!p.title) { setError('f-title', '请填写活动标题'); ok = false; }
    else if (p.title.length > 60) { setError('f-title', '标题不能超过 60 个字'); ok = false; }
    if (!p.type) { setError('f-type', '请选择活动类型'); ok = false; }
    if (!p.place) { setError('f-place', '请填写活动地点'); ok = false; }
    if (!p.description) { setError('f-desc', '请填写活动简介'); ok = false; }

    var now = Date.now();
    var start = p.startTime ? new Date(p.startTime).getTime() : NaN;
    var end = p.endTime ? new Date(p.endTime).getTime() : NaN;
    var deadline = p.deadline ? new Date(p.deadline).getTime() : NaN;

    if (!p.startTime || isNaN(start)) { setError('f-start', '请选择开始时间'); ok = false; }
    else if (start <= now) { setError('f-start', '开始时间必须晚于当前时间'); ok = false; }

    if (!p.endTime || isNaN(end)) { setError('f-end', '请选择结束时间'); ok = false; }
    else if (!isNaN(start) && end <= start) { setError('f-end', '结束时间必须晚于开始时间'); ok = false; }

    if (!p.deadline || isNaN(deadline)) { setError('f-deadline', '请选择报名截止时间'); ok = false; }
    else if (!isNaN(start) && deadline >= start) { setError('f-deadline', '报名截止时间必须早于活动开始时间'); ok = false; }

    var cap = Number(p.capacity);
    if (!p.capacity) { setError('f-capacity', '请填写活动名额'); ok = false; }
    else if (!Number.isFinite(cap) || Math.floor(cap) !== cap || cap <= 0) { setError('f-capacity', '名额必须为正整数'); ok = false; }

    return ok;
  }

  /* ---------------- Tabs ---------------- */
  function renderTabs() {
    var items = [{ key: 'mine', label: '我的活动' }, { key: 'roster', label: '报名名单' }];
    if (user.role === 'admin') items.push({ key: 'review', label: '待审核活动' });
    tabs = items.map(function (x) { return x.key; });
    el.tabs.innerHTML = items.map(function (x) {
      return '<button type="button" class="tab-btn' + (x.key === activeTab ? ' active' : '') + '" data-tab="' + x.key + '">' + U.escapeHtml(x.label) + '</button>';
    }).join('');
    Array.prototype.forEach.call(el.tabs.querySelectorAll('.tab-btn'), function (btn) {
      btn.addEventListener('click', function () { switchTab(btn.getAttribute('data-tab')); });
    });
  }

  function switchTab(tab) {
    if (tabs.indexOf(tab) === -1) tab = 'mine';
    activeTab = tab;
    formOpen = false;
    renderTabs();
    document.getElementById('panel-mine').hidden = tab !== 'mine';
    document.getElementById('panel-form').hidden = true;
    document.getElementById('panel-roster').hidden = tab !== 'roster';
    document.getElementById('panel-review').hidden = tab !== 'review';
    if (tab === 'mine') loadMine();
    if (tab === 'roster') loadRoster();
    if (tab === 'review') loadReview();
  }

  function openForm(activity) {
    clearForm();
    if (activity) fillForm(activity);
    formOpen = true;
    activeTab = 'mine';
    renderTabs();
    document.getElementById('panel-mine').hidden = true;
    document.getElementById('panel-form').hidden = false;
    document.getElementById('panel-roster').hidden = true;
    document.getElementById('panel-review').hidden = true;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function closeForm() {
    editingId = null;
    formOpen = false;
    document.getElementById('panel-form').hidden = true;
    document.getElementById('panel-mine').hidden = false;
    clearForm();
    loadMine();
  }

  /* ---------------- 我的活动 ---------------- */
  function statusPillClass(a) {
    if (a.status === 'active') return 'pill-active';
    if (a.status === 'pending') return 'pill-pending';
    if (a.status === 'ended') return 'pill-ended';
    if (a.status === 'offline') return 'pill-rejected';
    return 'pill-draft';
  }

  function mineRowHtml(a) {
    var actions = '';
    if (a.status === 'pending') {
      actions = '<span class="pill pill-pending">待审核</span>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-edit="' + U.escapeHtml(a.id) + '">编辑</button>' +
        '<button type="button" class="btn btn-danger-soft btn-sm" data-offline="' + U.escapeHtml(a.id) + '">下架</button>';
    } else if (a.status === 'active') {
      actions = '<a class="btn btn-soft btn-sm" href="manage.html#' + encodeURIComponent(a.id) + '" data-roster="' + U.escapeHtml(a.id) + '">报名名单</a>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-edit="' + U.escapeHtml(a.id) + '">编辑</button>' +
        '<button type="button" class="btn btn-danger-soft btn-sm" data-offline="' + U.escapeHtml(a.id) + '">下架</button>';
    } else if (a.status === 'ended') {
      actions = '<button type="button" class="btn btn-soft btn-sm" data-roster="' + U.escapeHtml(a.id) + '">报名名单</button>' +
        '<span class="pill pill-ended">已结束</span>';
    } else {
      actions = (a.rejectReason
          ? '<span class="pill pill-rejected" title="' + U.escapeHtml(a.rejectReason) + '">已驳回</span>'
          : '<span class="pill pill-offline">已下架</span>') +
        '<button type="button" class="btn btn-ghost btn-sm" data-edit="' + U.escapeHtml(a.id) + '">编辑重提</button>';
    }

    var rejectLine = '';
    if (a.rejectReason) {
      rejectLine = '<div class="alert alert-danger" style="margin:10px 0 0"><span>❗</span><span>驳回理由：' + U.escapeHtml(a.rejectReason) + '</span></div>';
    }

    return '<div class="row-card" data-activity="' + U.escapeHtml(a.id) + '" style="display:block">' +
      '<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">' +
        '<span class="type-tag type-' + U.escapeHtml(a.type) + '">' + U.escapeHtml(typeLabel(a.type)) + '</span>' +
        '<div class="row-main">' +
          '<div class="row-title"><a href="activity.html?id=' + encodeURIComponent(a.id) + '">' + U.escapeHtml(a.title) + '</a>' +
            '<span class="pill ' + statusPillClass(a) + '">' + U.escapeHtml(STATUS_LABEL[a.status] || a.status) + '</span>' +
          '</div>' +
          '<div class="row-meta">' +
            '<span>🕒 ' + U.escapeHtml(U.fmtRange(a.startTime, a.endTime)) + '</span>' +
            '<span>📍 ' + U.escapeHtml(a.place) + '</span>' +
            '<span>🎫 ' + a.confirmedCount + '/' + a.capacity + ' 人</span>' +
            '<span>候补 ' + a.waitlistCount + ' 人</span>' +
          '</div>' +
        '</div>' +
        '<div class="row-actions">' + actions + '</div>' +
      '</div>' + rejectLine +
    '</div>';
  }

  function typeLabel(v) {
    for (var i = 0; i < TYPES.length; i++) if (TYPES[i].value === v) return TYPES[i].icon + ' ' + TYPES[i].label;
    return v;
  }

  function loadMine() {
    el.mineList.innerHTML = '<div class="loading"><div class="spinner"></div>正在加载…</div>';
    Api.myActivities().then(function (res) {
      myActivities = ((res && (res.items || res)) || []);
      if (!myActivities.length) {
        el.mineList.innerHTML = U.emptyState('📝', '还没有发布过活动', '点击右上角「发布新活动」创建你的第一个活动',
          '<button type="button" class="btn btn-primary btn-sm" onclick="document.getElementById(\'btn-new-activity\').click()">发布新活动</button>');
        return;
      }
      el.mineList.innerHTML = '<div class="list">' + myActivities.map(mineRowHtml).join('') + '</div>';
      bindMineActions();
    }).catch(function (err) {
      el.mineList.innerHTML = U.emptyState('⚠️', '加载失败', err.message || '请稍后重试');
    });
  }

  function bindMineActions() {
    Array.prototype.forEach.call(el.mineList.querySelectorAll('[data-edit]'), function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-edit');
        var a = myActivities.filter(function (x) { return x.id === id; })[0];
        if (a) openForm(a);
      });
    });
    Array.prototype.forEach.call(el.mineList.querySelectorAll('[data-offline]'), function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-offline');
        var a = myActivities.filter(function (x) { return x.id === id; })[0];
        if (!a) return;
        U.confirmDialog({
          title: '确认下架活动？',
          text: '下架后「' + a.title + '」将不再出现在活动列表中，已有报名记录会保留。',
          confirmText: '确认下架',
          cancelText: '取消',
          danger: true
        }).then(function (ok) {
          if (!ok) return;
          Api.offlineActivity(id).then(function () {
            U.toast('活动已下架', 'success');
            loadMine();
          }).catch(function (err) {
            U.toast(err.message || '下架失败', 'error');
          });
        });
      });
    });
    Array.prototype.forEach.call(el.mineList.querySelectorAll('[data-roster]'), function (btn) {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        rosterActivityId = btn.getAttribute('data-roster');
        switchTab('roster');
      });
    });
  }

  /* ---------------- 名单 ---------------- */
  function loadRoster() {
    el.rosterSelect.innerHTML = '<option value="">加载中…</option>';
    el.rosterBody.innerHTML = '<div class="loading"><div class="spinner"></div>正在加载名单…</div>';
    Api.myActivities().then(function (res) {
      myActivities = ((res && (res.items || res)) || []);
      var withRoster = myActivities.filter(function (a) { return a.status === 'active' || a.status === 'ended' || a.status === 'pending'; });
      if (!rosterActivityId || !withRoster.some(function (a) { return a.id === rosterActivityId; })) {
        rosterActivityId = withRoster.length ? withRoster[0].id : '';
      }
      if (!withRoster.length) {
        el.rosterSelect.innerHTML = '<option value="">暂无活动</option>';
        el.rosterBody.innerHTML = U.emptyState('📋', '暂无可查看名单的活动', '发布并审核通过活动后可查看报名名单');
        return;
      }
      el.rosterSelect.innerHTML = withRoster.map(function (a) {
        return '<option value="' + U.escapeHtml(a.id) + '"' + (a.id === rosterActivityId ? ' selected' : '') + '>' +
          U.escapeHtml(a.title) + '（' + U.escapeHtml(STATUS_LABEL[a.status] || a.status) + '）</option>';
      }).join('');
      return fetchRoster(rosterActivityId);
    }).catch(function (err) {
      el.rosterBody.innerHTML = U.emptyState('⚠️', '加载失败', err.message || '请稍后重试');
    });
  }

  function fetchRoster(activityId) {
    rosterActivityId = activityId;
    el.rosterBody.innerHTML = '<div class="loading"><div class="spinner"></div>正在加载名单…</div>';
    return Api.listRegistrations(activityId).then(function (res) {
      rosterData = res;
      renderRoster();
    }).catch(function (err) {
      rosterData = null;
      el.rosterBody.innerHTML = U.emptyState('⚠️', '名单加载失败', err.message || '请稍后重试');
    });
  }

  function renderRoster() {
    if (!rosterData || !rosterData.activity) return;
    var a = rosterData.activity;
    var items = rosterData.items || [];
    var confirmed = items.filter(function (r) { return r.status === 'confirmed'; });
    var waitlist = items.filter(function (r) { return r.status === 'waitlist'; });
    el.rosterTitle.textContent = '报名名单 · ' + a.title;
    el.exportBtn.disabled = items.length === 0;

    var html = '<div class="stats">' +
      '<div class="stat"><div class="s-label">名额</div><div class="s-value">' + a.capacity + '</div></div>' +
      '<div class="stat"><div class="s-label">正式报名</div><div class="s-value">' + confirmed.length + '</div></div>' +
      '<div class="stat"><div class="s-label">候补</div><div class="s-value">' + waitlist.length + '</div></div>' +
      '<div class="stat"><div class="s-label">状态</div><div class="s-value" style="font-size:15px">' + U.escapeHtml(STATUS_LABEL[a.status] || a.status) + '</div></div>' +
    '</div>';

    var ended = a.status === 'ended';
    if (ended) {
      html += '<div class="alert alert-info"><span>🔒</span><span>活动已结束，报名名单转为只读，不可再操作候补递补。</span></div>';
    }

    function table(rows, isWaitlist) {
      if (!rows.length) {
        return '<div style="color:var(--text-3);font-size:13px;padding:8px 0 16px">暂无' + (isWaitlist ? '候补' : '报名') + '记录</div>';
      }
      return '<div class="table-wrap" style="margin-bottom:20px"><table class="table">' +
        '<thead><tr><th>#</th><th>姓名</th><th>学号</th><th>报名时间</th><th>状态</th>' + (isWaitlist ? '<th>操作</th>' : '') + '</tr></thead>' +
        '<tbody>' + rows.map(function (r, i) {
          return '<tr>' +
            '<td class="num">' + (i + 1) + '</td>' +
            '<td>' + U.escapeHtml(r.name) + '</td>' +
            '<td>' + U.escapeHtml(r.studentId || '—') + '</td>' +
            '<td>' + U.escapeHtml(U.fmtDateTime(r.createdAt)) + '</td>' +
            '<td><span class="pill pill-' + (r.status === 'confirmed' ? 'confirmed' : 'waitlist') + '">' + U.escapeHtml(REG_LABEL[r.status] || r.status) + '</span></td>' +
            (isWaitlist
              ? '<td>' + (ended
                  ? '<span style="color:var(--text-3)">只读</span>'
                  : '<button type="button" class="btn btn-success btn-sm" data-promote="' + U.escapeHtml(r.id) + '">转为正式</button>') + '</td>'
              : '') +
          '</tr>';
        }).join('') + '</tbody></table></div>';
    }

    html += '<h3 class="section-title">正式报名（' + confirmed.length + '）</h3>' + table(confirmed, false);
    html += '<h3 class="section-title">候补队列（' + waitlist.length + '）</h3>' + table(waitlist, true);
    el.rosterBody.innerHTML = html;

    Array.prototype.forEach.call(el.rosterBody.querySelectorAll('[data-promote]'), function (btn) {
      btn.addEventListener('click', function () {
        var regId = btn.getAttribute('data-promote');
        U.confirmDialog({
          title: '确认将候补转为正式？',
          text: '将占用一个正式名额，转为正式后同学会出现在正式报名名单中。',
          confirmText: '转为正式',
          cancelText: '取消'
        }).then(function (ok) {
          if (!ok) return;
          Api.promoteRegistration(regId).then(function () {
            U.toast('已转为正式报名', 'success');
            return fetchRoster(rosterActivityId);
          }).catch(function (err) {
            U.toast(err.message || '操作失败', 'error');
          });
        });
      });
    });
  }

  /* ---------------- 导出 CSV ---------------- */
  function csvCell(value) {
    var s = value === null || value === undefined ? '' : String(value);
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function exportCsv() {
    if (!rosterData || !rosterData.activity) return;
    var rows = rosterData.items || [];
    if (!rows.length) {
      U.toast('暂无名单可导出', 'info');
      return;
    }
    var header = ['姓名', '学号', '邮箱', '报名时间', '状态'];
    var lines = [header.join(',')];
    rows.forEach(function (r) {
      lines.push([
        csvCell(r.name),
        csvCell(r.studentId || ''),
        csvCell(r.email || ''),
        csvCell(U.fmtDateTime(r.createdAt)),
        csvCell(REG_LABEL[r.status] || r.status)
      ].join(','));
    });
    // 带 BOM，Excel 打开中文不乱码
    var csv = '\ufeff' + lines.join('\r\n');
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = '报名名单-' + rosterData.activity.title.replace(/[\\/:*?"<>|]/g, '_') + '.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(url);
      if (a.parentNode) a.parentNode.removeChild(a);
    }, 500);
    U.toast('已开始导出 CSV 名单', 'success');
  }

  /* ---------------- 审核 ---------------- */
  function loadReview() {
    el.reviewList.innerHTML = '<div class="loading"><div class="spinner"></div>正在加载待审核活动…</div>';
    Api.pendingActivities().then(function (res) {
      var items = ((res && (res.items || res)) || []);
      if (!items.length) {
        el.reviewList.innerHTML = U.emptyState('✅', '没有待审核的活动', '组织者提交的新活动会出现在这里');
        return;
      }
      el.reviewList.innerHTML = '<div class="list">' + items.map(reviewRowHtml).join('') + '</div>';
      bindReviewActions();
    }).catch(function (err) {
      el.reviewList.innerHTML = U.emptyState('⚠️', '加载失败', err.message || '请稍后重试');
    });
  }

  function reviewRowHtml(a) {
    return '<div class="row-card" style="display:block" data-review="' + U.escapeHtml(a.id) + '">' +
      '<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">' +
        '<span class="type-tag type-' + U.escapeHtml(a.type) + '">' + U.escapeHtml(typeLabel(a.type)) + '</span>' +
        '<div class="row-main">' +
          '<div class="row-title"><a href="activity.html?id=' + encodeURIComponent(a.id) + '" target="_blank" rel="noopener">' + U.escapeHtml(a.title) + '</a>' +
            '<span class="pill pill-pending">待审核</span>' +
          '</div>' +
          '<div class="row-meta">' +
            '<span>👤 ' + U.escapeHtml(a.organizerName || '—') + '</span>' +
            '<span>🕒 ' + U.escapeHtml(U.fmtRange(a.startTime, a.endTime)) + '</span>' +
            '<span>📍 ' + U.escapeHtml(a.place) + '</span>' +
            '<span>🎫 ' + a.capacity + ' 人</span>' +
            '<span>提交于 ' + U.escapeHtml(U.fmtDateTime(a.createdAt)) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="row-actions">' +
          '<button type="button" class="btn btn-success btn-sm" data-approve="' + U.escapeHtml(a.id) + '">通过</button>' +
          '<button type="button" class="btn btn-danger-soft btn-sm" data-reject="' + U.escapeHtml(a.id) + '">驳回</button>' +
        '</div>' +
      '</div>' +
      '<p class="detail-desc" style="margin:10px 0 0">' + U.escapeHtml(U.truncate(a.description, 160)) + '</p>' +
    '</div>';
  }

  function bindReviewActions() {
    Array.prototype.forEach.call(el.reviewList.querySelectorAll('[data-approve]'), function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-approve');
        U.confirmDialog({
          title: '通过该活动？',
          text: '通过后活动将立即出现在活动列表中，学生可以开始报名。',
          confirmText: '通过并上架',
          cancelText: '取消'
        }).then(function (ok) {
          if (!ok) return;
          Api.approveActivity(id).then(function () {
            U.toast('审核通过，活动已上架', 'success');
            loadReview();
          }).catch(function (err) {
            U.toast(err.message || '操作失败', 'error');
          });
        });
      });
    });
    Array.prototype.forEach.call(el.reviewList.querySelectorAll('[data-reject]'), function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-reject');
        showRejectModal(id);
      });
    });
  }

  /** 驳回弹窗：填写理由（非 utils.confirmDialog，需要输入框） */
  function showRejectModal(id) {
    var mask = document.createElement('div');
    mask.className = 'modal-mask';
    mask.innerHTML =
      '<div class="modal" role="dialog" aria-modal="true">' +
        '<div class="modal-title">驳回活动</div>' +
        '<div class="modal-body">请填写驳回理由，理由会回传给组织者。</div>' +
        '<div class="form-group">' +
          '<textarea class="textarea" id="reject-reason" maxlength="200" placeholder="例如：活动时间与地点信息不完整"></textarea>' +
          '<div class="form-error" id="reject-error"></div>' +
        '</div>' +
        '<div class="modal-actions">' +
          '<button type="button" class="btn btn-ghost" data-act="cancel">取消</button>' +
          '<button type="button" class="btn btn-danger" data-act="ok">确认驳回</button>' +
        '</div>' +
      '</div>';
    function close() {
      document.removeEventListener('keydown', onKey);
      if (mask.parentNode) mask.parentNode.removeChild(mask);
    }
    function onKey(e) {
      if (e.key === 'Escape') close();
    }
    document.addEventListener('keydown', onKey);
    mask.addEventListener('click', function (e) { if (e.target === mask) close(); });
    mask.querySelector('[data-act="cancel"]').addEventListener('click', close);
    mask.querySelector('[data-act="ok"]').addEventListener('click', function () {
      var reason = mask.querySelector('#reject-reason').value.trim();
      if (!reason) {
        mask.querySelector('#reject-error').textContent = '请填写驳回理由';
        return;
      }
      Api.rejectActivity(id, reason).then(function () {
        U.toast('已驳回该活动', 'success');
        close();
        loadReview();
      }).catch(function (err) {
        mask.querySelector('#reject-error').textContent = err.message || '操作失败';
      });
    });
    document.body.appendChild(mask);
    requestAnimationFrame(function () {
      mask.classList.add('show');
      var ta = mask.querySelector('#reject-reason');
      if (ta) ta.focus();
    });
  }

  /* ---------------- 表单提交 ---------------- */
  el.form.addEventListener('submit', function (e) {
    e.preventDefault();
    var payload = readForm();
    if (!validateForm(payload)) {
      var firstInvalid = el.form.querySelector('.is-invalid');
      if (firstInvalid) firstInvalid.focus();
      return;
    }
    var isEdit = !!(formOpen && editingId);
    var submit = el.formSubmit;
    submit.disabled = true;
    var failHandler = function (err) {
      submit.disabled = false;
      U.toast(err.message || '提交失败', 'error');
    };
    var doneWith = function (res) {
      submit.disabled = false;
      U.toast(isEdit ? '已保存，活动重新进入待审核' : '已提交，等待管理员审核', 'success');
      editingId = null;
      formOpen = false;
      switchTab('mine');
      return res;
    };
    if (isEdit) {
      Api.updateActivity(editingId, payload).then(doneWith).catch(failHandler);
    } else {
      Api.createActivity(payload).then(doneWith).catch(failHandler);
    }
  });

  document.getElementById('btn-new-activity').addEventListener('click', function () {
    openForm(null);
  });
  document.getElementById('btn-form-cancel').addEventListener('click', function () {
    closeForm();
  });
  document.getElementById('btn-form-reset').addEventListener('click', function () {
    clearForm();
    formOpen = true;
  });

  el.rosterSelect.addEventListener('change', function () {
    if (el.rosterSelect.value) fetchRoster(el.rosterSelect.value);
  });
  el.exportBtn.addEventListener('click', exportCsv);

  /* ---------------- 入口 ---------------- */
  window.UI.initPage().then(function (u) {
    user = u;
    if (!user) {
      el.denied.hidden = false;
      el.denied.innerHTML = U.emptyState('🔒', '请先登录', '活动管理仅对组织者与管理员开放',
        '<a class="btn btn-primary btn-sm" href="auth.html?mode=login&next=manage.html">去登录</a>');
      return;
    }
    if (user.role !== 'organizer' && user.role !== 'admin') {
      el.denied.hidden = false;
      el.denied.innerHTML = U.emptyState('🚫', '没有访问权限', '活动管理仅对组织者与管理员开放，当前身份：学生',
        '<a class="btn btn-soft btn-sm" href="index.html">返回活动列表</a>');
      return;
    }
    el.workspace.hidden = false;
    if (user.role === 'admin') {
      el.title.textContent = '管理后台';
      el.sub.textContent = '审核组织者提交的活动，并查看全部活动与报名名单。';
    } else {
      el.title.textContent = '组织者后台';
      el.sub.textContent = '发布活动、编辑与下架自己的活动，查看报名名单。';
    }
    renderTabs();
    switchTab('mine');

    // 支持 manage.html#<activityId> 直接打开某活动名单
    var hash = decodeURIComponent(location.hash.replace(/^#/, ''));
    if (hash) {
      rosterActivityId = hash;
      switchTab('roster');
    }
  });
})();


