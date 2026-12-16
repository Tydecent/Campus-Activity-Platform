/* ============================================================
 * 校园活动平台 · 通用工具
 * 原生 JS，无依赖。挂载到 window.Utils
 * ============================================================ */
(function (global) {
  'use strict';

  var ESCAPE_MAP = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  };

  /** HTML 转义：所有动态文本拼入 innerHTML 前必须经过它（需求：防 XSS） */
  function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value).replace(/[&<>"']/g, function (ch) {
      return ESCAPE_MAP[ch];
    });
  }

  /** 仅允许 http/https 的链接，避免 javascript: 伪协议 */
  function safeUrl(url) {
    if (!url) return '';
    var s = String(url).trim();
    if (/^https?:\/\//i.test(s)) return s;
    return '';
  }

  /** 补零 */
  function pad2(n) {
    n = Number(n) || 0;
    return n < 10 ? '0' + n : '' + n;
  }

  /** 解析为 Date；空值返回 null；无法解析返回 null */
  function toDate(input) {
    if (!input) return null;
    if (input instanceof Date) return isNaN(input.getTime()) ? null : input;
    var d = new Date(input);
    return isNaN(d.getTime()) ? null : d;
  }

  /** 2026-12-20 14:00 */
  function fmtDateTime(input) {
    var d = toDate(input);
    if (!d) return '—';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
      ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  /** 12月20日 14:00 */
  function fmtShort(input) {
    var d = toDate(input);
    if (!d) return '—';
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  /** 时间区间 */
  function fmtRange(start, end) {
    var s = toDate(start), e = toDate(end);
    if (!s) return '—';
    if (!e) return fmtShort(s);
    if (sameDay(s, e)) {
      return fmtShort(s) + ' - ' + pad2(e.getHours()) + ':' + pad2(e.getMinutes());
    }
    return fmtShort(s) + ' - ' + fmtShort(e);
  }

  function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  /** 毫秒 -> {days, hours, minutes, seconds}，负数归零 */
  function breakdown(ms) {
    if (ms < 0) ms = 0;
    var total = Math.floor(ms / 1000);
    var days = Math.floor(total / 86400);
    var hours = Math.floor((total % 86400) / 3600);
    var minutes = Math.floor((total % 3600) / 60);
    var seconds = total % 60;
    return { days: days, hours: hours, minutes: minutes, seconds: seconds };
  }

  /** 倒计时文本：3 天 04:12:09 / 04:12:09 */
  function fmtCountdown(ms) {
    var b = breakdown(ms);
    var hms = pad2(b.hours) + ':' + pad2(b.minutes) + ':' + pad2(b.seconds);
    return b.days > 0 ? b.days + ' 天 ' + hms : hms;
  }

  /** 相对时间：刚刚 / 5 分钟前 / 3 小时前 / 昨天 / 2026-12-01 */
  function fmtRelative(input) {
    var d = toDate(input);
    if (!d) return '—';
    var diff = Date.now() - d.getTime();
    if (diff < 60000) return '刚刚';
    if (diff < 3600000) return Math.floor(diff / 60000) + ' 分钟前';
    if (diff < 86400000) return Math.floor(diff / 3600000) + ' 小时前';
    if (diff < 172800000) return '昨天';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  /** datetime-local 输入值 */
  function toLocalInput(input) {
    var d = toDate(input);
    if (!d) return '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
      'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  /** 文本截断 */
  function truncate(text, len) {
    var s = String(text === null || text === undefined ? '' : text);
    if (s.length <= len) return s;
    return s.slice(0, len) + '…';
  }

  /** 防抖 */
  function debounce(fn, wait) {
    var timer = null;
    return function () {
      var self = this, args = arguments;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(self, args); }, wait || 200);
    };
  }

  /** 转义正则特殊字符 */
  function escapeRegExp(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /** 高亮关键字（先转义再高亮，安全） */
  function highlight(text, keyword) {
    var escaped = escapeHtml(text);
    var kw = String(keyword || '').trim();
    if (!kw) return escaped;
    var re = new RegExp('(' + escapeRegExp(escapeHtml(kw)) + ')', 'gi');
    return escaped.replace(re, '<mark>$1</mark>');
  }

  /** 读取 URL 查询参数 */
  function query(name) {
    try {
      return new URLSearchParams(global.location.search).get(name);
    } catch (e) {
      return null;
    }
  }

  /** 生成唯一 id */
  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  /** 校验邮箱 */
  function isEmail(v) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim());
  }

  /* ------------------------- Toast ------------------------- */
  function toast(message, type, duration) {
    var wrap = document.getElementById('toast-wrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'toast-wrap';
      wrap.className = 'toast-wrap';
      document.body.appendChild(wrap);
    }
    var el = document.createElement('div');
    el.className = 'toast toast-' + (type || 'info');
    var icon = type === 'success' ? '✓' : (type === 'error' ? '!' : 'i');
    el.innerHTML = '<span class="toast-icon">' + icon + '</span><span class="toast-text"></span>';
    el.querySelector('.toast-text').textContent = message;
    wrap.appendChild(el);
    // 入场动画
    requestAnimationFrame(function () { el.classList.add('show'); });
    setTimeout(function () {
      el.classList.remove('show');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 300);
    }, duration || 2600);
  }

  /* ------------------------- Modal ------------------------- */
  /**
   * confirmDialog({title, text, confirmText, cancelText, danger}) -> Promise<boolean>
   */
  function confirmDialog(options) {
    options = options || {};
    return new Promise(function (resolve) {
      var mask = document.createElement('div');
      mask.className = 'modal-mask';
      mask.innerHTML =
        '<div class="modal" role="dialog" aria-modal="true">' +
          '<div class="modal-title"></div>' +
          '<div class="modal-body"></div>' +
          '<div class="modal-actions">' +
            '<button type="button" class="btn btn-ghost" data-act="cancel"></button>' +
            '<button type="button" class="btn ' + (options.danger ? 'btn-danger' : 'btn-primary') + '" data-act="ok"></button>' +
          '</div>' +
        '</div>';
      mask.querySelector('.modal-title').textContent = options.title || '请确认';
      var body = mask.querySelector('.modal-body');
      if (options.rich) {
        body.innerHTML = options.text || '';
      } else {
        body.textContent = options.text || '';
      }
      mask.querySelector('[data-act="cancel"]').textContent = options.cancelText || '取消';
      mask.querySelector('[data-act="ok"]').textContent = options.confirmText || '确定';

      function close(result) {
        document.removeEventListener('keydown', onKey);
        if (mask.parentNode) mask.parentNode.removeChild(mask);
        resolve(result);
      }
      function onKey(e) {
        if (e.key === 'Escape') close(false);
      }
      mask.querySelector('[data-act="cancel"]').addEventListener('click', function () { close(false); });
      mask.querySelector('[data-act="ok"]').addEventListener('click', function () { close(true); });
      mask.addEventListener('click', function (e) { if (e.target === mask) close(false); });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(mask);
      requestAnimationFrame(function () { mask.classList.add('show'); });
      var okBtn = mask.querySelector('[data-act="ok"]');
      if (okBtn) okBtn.focus();
    });
  }

  /** 空状态 HTML */
  function emptyState(icon, title, desc, actionHtml) {
    return '<div class="empty">' +
      '<div class="empty-icon">' + escapeHtml(icon || '○') + '</div>' +
      '<div class="empty-title">' + escapeHtml(title || '暂无数据') + '</div>' +
      (desc ? '<div class="empty-desc">' + escapeHtml(desc) + '</div>' : '') +
      (actionHtml || '') +
      '</div>';
  }

  global.Utils = {
    escapeHtml: escapeHtml,
    safeUrl: safeUrl,
    pad2: pad2,
    toDate: toDate,
    fmtDateTime: fmtDateTime,
    fmtShort: fmtShort,
    fmtRange: fmtRange,
    sameDay: sameDay,
    breakdown: breakdown,
    fmtCountdown: fmtCountdown,
    fmtRelative: fmtRelative,
    toLocalInput: toLocalInput,
    truncate: truncate,
    debounce: debounce,
    escapeRegExp: escapeRegExp,
    highlight: highlight,
    query: query,
    uid: uid,
    isEmail: isEmail,
    toast: toast,
    confirmDialog: confirmDialog,
    emptyState: emptyState
  };
})(window);
