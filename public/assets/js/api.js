/* ============================================================
 * 校园活动平台 · 接口层
 * 只调用真实后端 /api/*（接口约定见 docs/API.md）。
 * 统一返回 Promise<data>，失败抛 Error{code, message}
 * ============================================================ */
(function (global) {
  'use strict';

  function bizError(code, message) {
    var err = new Error(message || '操作失败');
    err.code = code || 500;
    err.isBizError = true;
    return err;
  }

  /** 请求后端：统一返回 {code, message, data} */
  function requestBackend(method, path, payload) {
    var opts = {
      method: method,
      headers: { 'Accept': 'application/json' },
      credentials: 'same-origin'
    };
    if (payload !== undefined && payload !== null) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(payload);
    }
    return fetch(path, opts).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (body) {
        if (!body || typeof body !== 'object') {
          throw bizError(res.status || 500, '服务器返回数据格式错误');
        }
        var code = body.code === undefined ? (res.ok ? 0 : res.status) : body.code;
        if (!res.ok || (code !== 0 && code !== 200)) {
          throw bizError(code, body.message || '请求失败');
        }
        return body.data === undefined ? body : body.data;
      });
    }, function () {
      // 网络层失败（后端未启动、断网等）
      throw bizError(503, '无法连接后端服务，请确认后端已启动后重试');
    });
  }

  function toQuery(params) {
    var sp = new URLSearchParams();
    Object.keys(params || {}).forEach(function (k) {
      if (params[k] !== undefined && params[k] !== null && params[k] !== '') sp.set(k, params[k]);
    });
    var s = sp.toString();
    return s ? '?' + s : '';
  }

  var Api = {
    /* ---- 用户 ---- */
    register: function (payload) {
      return requestBackend('POST', '/api/auth/register', payload);
    },
    login: function (payload) {
      return requestBackend('POST', '/api/auth/login', payload);
    },
    logout: function () {
      return requestBackend('POST', '/api/auth/logout');
    },
    currentUser: function () {
      return requestBackend('GET', '/api/auth/me');
    },

    /* ---- 活动 ---- */
    listActivities: function (params) {
      return requestBackend('GET', '/api/activities' + toQuery(params));
    },
    getActivity: function (id) {
      return requestBackend('GET', '/api/activities/' + encodeURIComponent(id));
    },
    createActivity: function (payload) {
      return requestBackend('POST', '/api/activities', payload);
    },
    updateActivity: function (id, payload) {
      return requestBackend('PUT', '/api/activities/' + encodeURIComponent(id), payload);
    },
    offlineActivity: function (id) {
      return requestBackend('POST', '/api/activities/' + encodeURIComponent(id) + '/offline');
    },
    myActivities: function () {
      return requestBackend('GET', '/api/activities/mine');
    },

    /* ---- 报名 ---- */
    createRegistration: function (activityId) {
      return requestBackend('POST', '/api/activities/' + encodeURIComponent(activityId) + '/registrations');
    },
    cancelRegistration: function (registrationId) {
      return requestBackend('DELETE', '/api/registrations/' + encodeURIComponent(registrationId));
    },
    promoteRegistration: function (registrationId) {
      return requestBackend('POST', '/api/registrations/' + encodeURIComponent(registrationId) + '/promote');
    },
    myRegistrations: function () {
      return requestBackend('GET', '/api/registrations/mine');
    },
    listRegistrations: function (activityId) {
      return requestBackend('GET', '/api/activities/' + encodeURIComponent(activityId) + '/registrations');
    },

    /* ---- 审核 ---- */
    pendingActivities: function () {
      return requestBackend('GET', '/api/admin/activities/pending');
    },
    approveActivity: function (id) {
      return requestBackend('POST', '/api/admin/activities/' + encodeURIComponent(id) + '/approve');
    },
    rejectActivity: function (id, reason) {
      return requestBackend('POST', '/api/admin/activities/' + encodeURIComponent(id) + '/reject', { reason: reason });
    }
  };

  global.Api = Api;
})(window);
