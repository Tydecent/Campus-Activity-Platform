/* ============================================================
 * 校园活动平台 · 接口层
 * 优先请求后端 /api/*（需求文档第九节接口约定），不可用时自动降级到
 * CapStore 本地模拟后端，保证纯静态页面也能完整演示。
 * 统一返回 Promise<data>，失败抛 Error{code, message}
 * ============================================================ */
(function (global) {
  'use strict';

  var MODE = { backend: 'backend', local: 'local' };
  var backendState = 'unknown'; // unknown | up | down
  var backendProbe = null;

  /** 探测后端是否可用（只探测一次） */
  function probeBackend() {
    if (backendState === 'up') return Promise.resolve(true);
    if (backendState === 'down') return Promise.resolve(false);
    if (backendProbe) return backendProbe;
    if (location.protocol === 'file:') {
      backendState = 'down';
      return Promise.resolve(false);
    }
    backendProbe = fetch('/api/health', { method: 'GET', headers: { 'Accept': 'application/json' } })
      .then(function (res) {
        if (!res.ok) return false;
        return res.json().then(function (body) {
          var ok = body && (body.code === 0 || body.code === 200 || body.ok === true);
          backendState = ok ? 'up' : 'down';
          return ok;
        }).catch(function () {
          backendState = 'down';
          return false;
        });
      })
      .catch(function () {
        backendState = 'down';
        return false;
      })
      .then(function (ok) {
        backendProbe = null;
        return ok;
      });
    return backendProbe;
  }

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
    });
  }

  /** 调用本地模拟后端 */
  function callLocal(action, args) {
    try {
      var fn = global.CapStore.actions[action];
      if (!fn) throw bizError(500, '未知操作：' + action);
      var data = fn.apply(null, args || []);
      return Promise.resolve(data);
    } catch (e) {
      return Promise.reject(e);
    }
  }

  /**
   * 统一调用入口：先探测后端；后端可用走 HTTP，否则走本地模拟。
   * localAction 为本地动作名（与 CapStore.actions 对应），
   * 后端路径与参数由 remote 提供。
   */
  function call(remote, localAction) {
    var args = Array.prototype.slice.call(arguments, 2);
    return probeBackend().then(function (up) {
      if (!up) return callLocal(localAction, args);
      return remote();
    }).catch(function (err) {
      // 后端请求失败但并非业务错误（如网络中断）时回退本地
      if (err && err.isBizError) throw err;
      if (backendState === 'up') {
        return callLocal(localAction, args);
      }
      throw err;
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
    MODE: MODE,
    probeBackend: probeBackend,

    /* ---- 用户 ---- */
    register: function (payload) {
      return call(function () { return requestBackend('POST', '/api/auth/register', payload); }, 'register', payload);
    },
    login: function (payload) {
      return call(function () { return requestBackend('POST', '/api/auth/login', payload); }, 'login', payload);
    },
    logout: function () {
      return call(function () { return requestBackend('POST', '/api/auth/logout'); }, 'logout');
    },
    currentUser: function () {
      return call(function () { return requestBackend('GET', '/api/auth/me'); }, 'currentUser');
    },

    /* ---- 活动 ---- */
    listActivities: function (params) {
      return call(function () {
        return requestBackend('GET', '/api/activities' + toQuery(params));
      }, 'listActivities', params);
    },
    getActivity: function (id) {
      return call(function () {
        return requestBackend('GET', '/api/activities/' + encodeURIComponent(id));
      }, 'getActivity', id);
    },
    createActivity: function (payload) {
      return call(function () { return requestBackend('POST', '/api/activities', payload); }, 'createActivity', payload);
    },
    updateActivity: function (id, payload) {
      return call(function () {
        return requestBackend('PUT', '/api/activities/' + encodeURIComponent(id), payload);
      }, 'updateActivity', id, payload);
    },
    offlineActivity: function (id) {
      return call(function () {
        return requestBackend('POST', '/api/activities/' + encodeURIComponent(id) + '/offline');
      }, 'offlineActivity', id);
    },
    myActivities: function () {
      return call(function () { return requestBackend('GET', '/api/activities/mine'); }, 'myActivities');
    },

    /* ---- 报名 ---- */
    createRegistration: function (activityId) {
      return call(function () {
        return requestBackend('POST', '/api/activities/' + encodeURIComponent(activityId) + '/registrations');
      }, 'createRegistration', activityId);
    },
    cancelRegistration: function (registrationId) {
      return call(function () {
        return requestBackend('DELETE', '/api/registrations/' + encodeURIComponent(registrationId));
      }, 'cancelRegistration', registrationId);
    },
    promoteRegistration: function (registrationId) {
      return call(function () {
        return requestBackend('POST', '/api/registrations/' + encodeURIComponent(registrationId) + '/promote');
      }, 'promoteRegistration', registrationId);
    },
    myRegistrations: function () {
      return call(function () { return requestBackend('GET', '/api/registrations/mine'); }, 'myRegistrations');
    },
    listRegistrations: function (activityId) {
      return call(function () {
        return requestBackend('GET', '/api/activities/' + encodeURIComponent(activityId) + '/registrations');
      }, 'listRegistrations', activityId);
    },

    /* ---- 审核 ---- */
    pendingActivities: function () {
      return call(function () { return requestBackend('GET', '/api/admin/activities/pending'); }, 'pendingActivities');
    },
    approveActivity: function (id) {
      return call(function () {
        return requestBackend('POST', '/api/admin/activities/' + encodeURIComponent(id) + '/approve');
      }, 'approveActivity', id);
    },
    rejectActivity: function (id, reason) {
      return call(function () {
        return requestBackend('POST', '/api/admin/activities/' + encodeURIComponent(id) + '/reject', { reason: reason });
      }, 'rejectActivity', id, reason);
    }
  };

  global.Api = Api;
})(window);
