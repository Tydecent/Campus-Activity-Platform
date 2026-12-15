/* ============================================================
 * 校园活动平台 · 注册 / 登录页
 * 需求 FR-01：邮箱加密码注册（密码 ≥ 8 位）、登录、退出、会话保持
 * ============================================================ */
(function () {
  'use strict';

  var U = window.Utils;
  var Api = window.Api;

  var loginForm = document.getElementById('login-form');
  var registerForm = document.getElementById('register-form');
  var tabs = document.querySelectorAll('.tab-btn');
  var nextUrl = U.query('next') || '';

  /* ---------------- Tab 切换 ---------------- */
  function setTab(mode) {
    mode = mode === 'register' ? 'register' : 'login';
    Array.prototype.forEach.call(tabs, function (t) {
      t.classList.toggle('active', t.getAttribute('data-tab') === mode);
    });
    loginForm.hidden = mode !== 'login';
    registerForm.hidden = mode !== 'register';
    document.title = '校园活动平台 · ' + (mode === 'login' ? '登录' : '注册');
  }
  Array.prototype.forEach.call(tabs, function (t) {
    t.addEventListener('click', function () { setTab(t.getAttribute('data-tab')); });
  });
  setTab(U.query('mode') === 'register' ? 'register' : 'login');

  /* ---------------- 错误提示 ---------------- */
  function setError(name, message) {
    var el = document.querySelector('[data-error="' + name + '"]');
    if (el) el.textContent = message || '';
    var input = document.getElementById(name);
    if (input) input.classList.toggle('is-invalid', !!message);
  }
  function clearErrors(form) {
    Array.prototype.forEach.call(form.querySelectorAll('.form-error'), function (e) { e.textContent = ''; });
    Array.prototype.forEach.call(form.querySelectorAll('.is-invalid'), function (e) { e.classList.remove('is-invalid'); });
  }

  function goNext() {
    var target = nextUrl && /^[\w.-]+\.html(\?[\w=&%.%-]*)?$/.test(nextUrl) ? nextUrl : 'index.html';
    location.href = target;
  }

  /* ---------------- 登录 ---------------- */
  loginForm.addEventListener('submit', function (e) {
    e.preventDefault();
    clearErrors(loginForm);
    var email = document.getElementById('login-email').value.trim();
    var password = document.getElementById('login-password').value;
    var hasError = false;
    if (!email) { setError('login-email', '请输入邮箱'); hasError = true; }
    else if (!U.isEmail(email)) { setError('login-email', '邮箱格式不正确'); hasError = true; }
    if (!password) { setError('login-password', '请输入密码'); hasError = true; }
    if (hasError) return;

    var submit = document.getElementById('login-submit');
    submit.disabled = true;
    submit.textContent = '登录中…';
    Api.login({ email: email, password: password }).then(function (res) {
      U.toast('登录成功，欢迎回来，' + (res.user ? res.user.name : '') + '！', 'success');
      setTimeout(goNext, 400);
    }).catch(function (err) {
      submit.disabled = false;
      submit.textContent = '登录';
      if (err.code === 401 || /密码|邮箱/.test(err.message || '')) {
        setError('login-password', err.message || '邮箱或密码不正确');
      } else {
        U.toast(err.message || '登录失败', 'error');
      }
    });
  });

  /* ---------------- 注册 ---------------- */
  registerForm.addEventListener('submit', function (e) {
    e.preventDefault();
    clearErrors(registerForm);
    var name = document.getElementById('reg-name').value.trim();
    var studentId = document.getElementById('reg-studentid').value.trim();
    var email = document.getElementById('reg-email').value.trim();
    var password = document.getElementById('reg-password').value;
    var password2 = document.getElementById('reg-password2').value;
    var hasError = false;

    if (!name) { setError('reg-name', '请输入姓名'); hasError = true; }
    if (!studentId) { setError('reg-studentid', '请输入学号'); hasError = true; }
    if (!email) { setError('reg-email', '请输入邮箱'); hasError = true; }
    else if (!U.isEmail(email)) { setError('reg-email', '邮箱格式不正确'); hasError = true; }
    if (!password) { setError('reg-password', '请输入密码'); hasError = true; }
    else if (password.length < 8) { setError('reg-password', '密码不能少于 8 位'); hasError = true; }
    else if (password !== password2) { setError('reg-password', '两次输入的密码不一致'); hasError = true; }
    if (hasError) return;

    var submit = document.getElementById('reg-submit');
    submit.disabled = true;
    submit.textContent = '注册中…';
    Api.register({ name: name, studentId: studentId, email: email, password: password }).then(function (res) {
      U.toast('注册成功，已自动登录！', 'success');
      setTimeout(goNext, 400);
    }).catch(function (err) {
      submit.disabled = false;
      submit.textContent = '注册并登录';
      if (err.code === 409) {
        setError('reg-email', err.message || '该邮箱已注册');
      } else {
        U.toast(err.message || '注册失败', 'error');
      }
    });
  });

  /* ---------------- 已登录提示 ---------------- */
  window.UI.initPage().then(function (user) {
    if (user) {
      var tip = document.createElement('div');
      tip.className = 'alert alert-info';
      tip.innerHTML = '<span>👋</span><span>你已登录为「' + U.escapeHtml(user.name) + '」，可<a href="index.html" style="color:inherit;text-decoration:underline">直接浏览活动</a>，或在导航栏退出后切换账号。</span>';
      var card = document.querySelector('.auth-card');
      card.insertBefore(tip, card.firstChild);
    }
  });

  // 点击输入框时清除该字段的错误
  Array.prototype.forEach.call(document.querySelectorAll('.input'), function (input) {
    input.addEventListener('input', function () { input.classList.remove('is-invalid'); });
  });
})();
