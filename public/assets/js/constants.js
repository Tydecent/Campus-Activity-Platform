/* ============================================================
 * 校园活动平台 · 前端常量
 * 类型、角色、活动状态、报名状态的展示标签与枚举值，
 * 与 docs/API.md 第三节数据对象保持一致。
 * ============================================================ */
(function (global) {
  'use strict';

  var TYPES = [
    { value: 'lecture', label: '讲座', icon: '🎤', color: '#5b6ee1' },
    { value: 'sports', label: '文体', icon: '🏅', color: '#f2994a' },
    { value: 'volunteer', label: '志愿', icon: '🤝', color: '#2fb37c' },
    { value: 'club', label: '社团', icon: '🎯', color: '#b06ae0' }
  ];

  var ROLE_LABEL = {
    student: '学生',
    organizer: '组织者',
    admin: '管理员'
  };

  var STATUS_LABEL = {
    draft: '草稿',
    pending: '待审核',
    active: '进行中',
    ended: '已结束',
    offline: '已下架'
  };

  var REG_STATUS_LABEL = {
    confirmed: '正式',
    waitlist: '候补',
    cancelled: '已取消'
  };

  global.CapConstants = {
    TYPES: TYPES,
    ROLE_LABEL: ROLE_LABEL,
    STATUS_LABEL: STATUS_LABEL,
    REG_STATUS_LABEL: REG_STATUS_LABEL
  };
})(window);
