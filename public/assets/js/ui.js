/* ============================================================
 * 校园活动平台 · 公共 UI（导航栏、页脚、会话状态）
 * 依赖 utils.js / api.js
 * ============================================================ */
(function (global) {
  'use strict';

  var U = global.Utils;

  var NAV_ITEMS = [
    { href: 'index.html', label: '活动列表', key: 'index' },
    { href: 'my.html', label: '我的报名', key: 'my', auth: true },
    { href: 'manage.html', label: '活动管理', key: 'manage', auth: true, roles: ['organizer', 'admin'] }
  ];

  function currentPage() {
    var file = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    if (file === '' || file === 'index.html') return 'index';
    if (file.indexOf('activity') === 0) return 'index';
    if (file.indexOf('auth') === 0) return 'auth';
    if (file.indexOf('my') === 0) return 'my';
    if (file.indexOf('manage') === 0) return 'manage';
    return '';
  }

  function roleBadge(user) {
    var label = global.CapConstants && global.CapConstants.ROLE_LABEL ? global.CapConstants.ROLE_LABEL[user.role] : user.role;
    return '<span class="role-badge role-' + U.escapeHtml(user.role) + '">' + U.escapeHtml(label) + '</span>';
  }

  /** 渲染顶部导航 */
  function renderNav(user) {
    var host = document.getElementById('site-nav');
    if (!host) return;
    var page = currentPage();
    var links = NAV_ITEMS.map(function (item) {
      var visible = true;
      if (item.auth && !user) visible = false;
      if (item.roles && (!user || item.roles.indexOf(user.role) === -1)) visible = false;
      if (!visible) return '';
      var cls = 'nav-link' + (item.key === page ? ' active' : '');
      return '<a class="' + cls + '" href="' + item.href + '">' + U.escapeHtml(item.label) + '</a>';
    }).join('');

    var right;
    if (user) {
      right =
        '<div class="nav-user">' +
          '<a class="nav-user-info" href="manage.html" title="进入我的活动">' +
            '<span class="avatar">' + U.escapeHtml(user.name.slice(0, 1)) + '</span>' +
            '<span class="nav-user-name">' + U.escapeHtml(user.name) + '</span>' +
            roleBadge(user) +
          '</a>' +
          '<button type="button" class="btn btn-ghost btn-sm" id="nav-logout">退出</button>' +
        '</div>';
    } else {
      right = '<div class="nav-auth">' +
        '<a class="btn btn-ghost btn-sm" href="auth.html?mode=login">登录</a>' +
        '<a class="btn btn-primary btn-sm" href="auth.html?mode=register">注册</a>' +
      '</div>';
    }

    host.innerHTML =
      '<header class="topbar">' +
        '<div class="container topbar-inner">' +
          '<a class="brand" href="index.html">' +
            '<span class="brand-mark" aria-hidden="true">校</span>' +
            '<span class="brand-text">校园活动平台</span>' +
          '</a>' +
          '<nav class="nav-links" aria-label="主导航">' + links + '</nav>' +
          right +
        '</div>' +
      '</header>';

    var logoutBtn = document.getElementById('nav-logout');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', function () {
        global.Api.logout().then(function () {
          U.toast('已退出登录', 'success');
          setTimeout(function () { location.href = 'index.html'; }, 350);
        }).catch(function (err) {
          U.toast(err.message || '退出失败', 'error');
        });
      });
    }
  }

  /** 渲染页脚 */
  function renderFooter() {
    var host = document.getElementById('site-footer');
    if (!host) return;
    host.innerHTML =
      '<footer class="footer">' +
        '<div class="container footer-inner">' +
          '<span>© 2026 校园活动平台 · 课程设计作品</span>' +
          '<span class="footer-links">' +
            '<a href="index.html">活动列表</a>' +
            '<a href="docs/REQUIREMENTS.md" target="_blank" rel="noopener">需求文档</a>' +
          '</span>' +
        '</div>' +
      '</footer>';
  }

  /** 页面启动：读取当前用户并渲染导航，返回 Promise<user|null> */
  function initPage() {
    return global.Api.currentUser().then(function (user) {
      renderNav(user);
      renderFooter();
      return user;
    }).catch(function () {
      renderNav(null);
      renderFooter();
      return null;
    });
  }

  /** 需要登录：未登录则跳转登录页（带 next） */
  function requireLogin(user) {
    if (user) return true;
    var next = encodeURIComponent(location.pathname.split('/').pop() + location.search);
    U.toast('请先登录后再继续', 'info');
    setTimeout(function () { location.href = 'auth.html?mode=login&next=' + next; }, 500);
    return false;
  }

  global.UI = {
    initPage: initPage,
    renderNav: renderNav,
    renderFooter: renderFooter,
    requireLogin: requireLogin,
    currentPage: currentPage,
    roleBadge: roleBadge
  };
})(window);
