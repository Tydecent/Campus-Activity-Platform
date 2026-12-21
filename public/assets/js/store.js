/* ============================================================
 * 校园活动平台 · 本地模拟后端（无后端演示用）
 * 使用 localStorage 持久化，接口语义对齐 docs/REQUIREMENTS.md
 * 第九节接口约定与第八节数据对象
 * ============================================================ */
(function (global) {
  'use strict';

  var LS_KEY = 'cap_store_v1';
  var SESSION_KEY = 'cap_session_v1';

  /* ------------------------- 常量 ------------------------- */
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

  /* ------------------------- 数据读写 ------------------------- */
  function readStore() {
    try {
      var raw = global.localStorage.getItem(LS_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function writeStore(db) {
    try {
      global.localStorage.setItem(LS_KEY, JSON.stringify(db));
    } catch (e) {
      // 存储不可用时忽略（仍允许浏览）
    }
  }

  function persist() {
    writeStore(db);
  }

  /* ------------------------- 工具 ------------------------- */
  function nowIso() {
    return new Date().toISOString();
  }

  /** 简单的非明文密码摘要（仅用于本地演示；真实后端应为加盐哈希） */
  function hashPassword(pwd) {
    var h = 5381;
    var s = 'cap::' + String(pwd || '');
    for (var i = 0; i < s.length; i++) {
      h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    }
    return 'h' + h.toString(16);
  }

  function nextId(list, prefix) {
    var max = 0;
    list.forEach(function (item) {
      var m = String(item.id || '').match(/(\d+)$/);
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    return prefix + (max + 1);
  }

  function fail(code, message) {
    var err = new Error(message);
    err.code = code;
    err.isBizError = true;
    throw err;
  }

  /* ------------------------- 活动状态计算 ------------------------- */
  /**
   * 根据时间自动归档：
   * - ended：当前时间 >= 结束时间 → 已结束
   * 其余状态（草稿/待审核/已下架）保持数据库中的值
   * 进行中 = 审核通过且未下架且未结束
   */
  function effectiveStatus(activity) {
    var st = activity.status;
    if (st === 'draft' || st === 'pending' || st === 'offline') return st;
    // active（已审核通过）按时间判断
    var end = new Date(activity.endTime).getTime();
    if (!isNaN(end) && Date.now() >= end) return 'ended';
    return 'active';
  }

  /** 规范化存储中的状态：把过期活动归档为 ended */
  function normalizeStatuses() {
    var changed = false;
    db.activities.forEach(function (a) {
      var eff = effectiveStatus(a);
      if (eff !== a.status) {
        a.status = eff;
        changed = true;
      }
    });
    if (changed) persist();
  }

  /* ------------------------- 初始化种子数据 ------------------------- */
  function seed(db) {
    var now = Date.now();
    var H = 3600 * 1000;
    var D = 24 * H;
    function iso(offset) { return new Date(now + offset).toISOString(); }

    var users = [
      { id: 'u1', name: '林小溪', studentId: '2023010101', email: 'student@campus.edu', passwordHash: hashPassword('12345678'), role: 'student', createdAt: iso(-20 * D) },
      { id: 'u2', name: '周组织', studentId: '2022010202', email: 'organizer@campus.edu', passwordHash: hashPassword('12345678'), role: 'organizer', createdAt: iso(-20 * D) },
      { id: 'u3', name: '平台管理员', studentId: 'A0001', email: 'admin@campus.edu', passwordHash: hashPassword('12345678'), role: 'admin', createdAt: iso(-20 * D) },
      { id: 'u4', name: '陈同学', studentId: '2023010303', email: 'chen@campus.edu', passwordHash: hashPassword('12345678'), role: 'student', createdAt: iso(-10 * D) },
      { id: 'u5', name: '李同学', studentId: '2023010404', email: 'li@campus.edu', passwordHash: hashPassword('12345678'), role: 'student', createdAt: iso(-10 * D) }
    ];

    var activities = [
      {
        id: 'a1', title: '人工智能与就业趋势讲座', type: 'lecture',
        description: '邀请行业专家分享 AI 技术发展现状与未来就业方向，涵盖大模型应用、智能体工程等热点话题，适合各年级同学参加，现场设有互动问答环节。',
        startTime: iso(3 * D), endTime: iso(3 * D + 2 * H), place: '图书馆报告厅',
        capacity: 120, deadline: iso(2 * D),
        status: 'active', organizerId: 'u2', rejectReason: '', createdAt: iso(-5 * D)
      },
      {
        id: 'a2', title: '秋季校园篮球赛', type: 'sports',
        description: '院系篮球对抗赛，采用小组循环加淘汰赛制，欢迎各院系组队报名，也欢迎同学到场加油。',
        startTime: iso(6 * D), endTime: iso(6 * D + 4 * H), place: '东区篮球场',
        capacity: 30, deadline: iso(4 * D),
        status: 'active', organizerId: 'u2', rejectReason: '', createdAt: iso(-4 * D)
      },
      {
        id: 'a3', title: '社区图书馆志愿服务', type: 'volunteer',
        description: '协助社区图书馆整理图书、引导读者、维护阅览秩序，服务时长可计入志愿时长。',
        startTime: iso(2 * D), endTime: iso(2 * D + 3 * H), place: '江北社区图书馆',
        capacity: 15, deadline: iso(1 * D),
        status: 'active', organizerId: 'u2', rejectReason: '', createdAt: iso(-3 * D)
      },
      {
        id: 'a4', title: '摄影社外拍活动', type: 'club',
        description: '摄影社组织校园秋色外拍，新手也可参加，现场有器材使用讲解与构图分享。',
        startTime: iso(8 * D), endTime: iso(8 * D + 3 * H), place: '校园银杏大道',
        capacity: 12, deadline: iso(6 * D),
        status: 'active', organizerId: 'u2', rejectReason: '', createdAt: iso(-3 * D)
      },
      {
        id: 'a5', title: 'Python 入门工作坊', type: 'lecture',
        description: '面向零基础同学的两小时工作坊，带你完成第一个 Python 小项目，需自带笔记本电脑。',
        startTime: iso(10 * D), endTime: iso(10 * D + 2 * H), place: '计算机楼 302',
        capacity: 40, deadline: iso(7 * D),
        status: 'active', organizerId: 'u2', rejectReason: '', createdAt: iso(-2 * D)
      },
      {
        id: 'a6', title: '校园歌手大赛初赛', type: 'sports',
        description: '一年一度的校园歌手大赛，初赛现场打分，晋级选手将参加决赛展演。',
        startTime: iso(12 * D), endTime: iso(12 * D + 3 * H), place: '大学生活动中心',
        capacity: 60, deadline: iso(10 * D),
        status: 'active', organizerId: 'u2', rejectReason: '', createdAt: iso(-2 * D)
      },
      {
        id: 'a7', title: '环保主题志愿清扫', type: 'volunteer',
        description: '组织志愿者清理校园及周边河道垃圾，倡导绿色出行，提供手套与垃圾袋。',
        startTime: iso(5 * D), endTime: iso(5 * D + 2 * H), place: '校园北门集合',
        capacity: 25, deadline: iso(3 * D),
        status: 'active', organizerId: 'u2', rejectReason: '', createdAt: iso(-1 * D)
      },
      {
        id: 'a8', title: '辩论社招新宣讲', type: 'club',
        description: '辩论社年度招新宣讲会，介绍社团活动、训练安排与选拔流程。',
        startTime: iso(7 * D), endTime: iso(7 * D + 1.5 * H), place: '文科楼 105',
        capacity: 50, deadline: iso(5 * D),
        status: 'active', organizerId: 'u2', rejectReason: '', createdAt: iso(-1 * D)
      },
      {
        id: 'a13', title: '高校心理健康讲座', type: 'lecture',
        description: '心理咨询中心邀请专家带来压力管理与情绪调节主题讲座，欢迎同学们参加。',
        startTime: iso(4 * D), endTime: iso(4 * D + 2 * H), place: '教学楼 A101',
        capacity: 100, deadline: iso(3 * D),
        status: 'active', organizerId: 'u2', rejectReason: '', createdAt: iso(-3 * D)
      },
      {
        id: 'a14', title: '羽毛球友谊赛', type: 'sports',
        description: '院系羽毛球混合双打友谊赛，提供场地与羽毛球，请自备球拍。',
        startTime: iso(9 * D), endTime: iso(9 * D + 3 * H), place: '体育馆 2 号场',
        capacity: 24, deadline: iso(7 * D),
        status: 'active', organizerId: 'u2', rejectReason: '', createdAt: iso(-2 * D)
      },
      {
        id: 'a15', title: '博物馆志愿讲解员培训', type: 'volunteer',
        description: '面向志愿者的讲解员培训课程，内容包括讲解技巧与展品知识。',
        startTime: iso(11 * D), endTime: iso(11 * D + 3 * H), place: '城市博物馆',
        capacity: 20, deadline: iso(9 * D),
        status: 'active', organizerId: 'u2', rejectReason: '', createdAt: iso(-2 * D)
      },
      {
        id: 'a16', title: '动漫社作品分享会', type: 'club',
        description: '动漫社成员作品展示与交流，欢迎对插画、动画感兴趣的同学参加。',
        startTime: iso(13 * D), endTime: iso(13 * D + 2 * H), place: '艺术楼 201',
        capacity: 45, deadline: iso(11 * D),
        status: 'active', organizerId: 'u2', rejectReason: '', createdAt: iso(-1 * D)
      },
      {
        id: 'a9', title: '已结束的书法展', type: 'club',
        description: '书画社年度书法作品展，展出社员优秀作品。',
        startTime: iso(-3 * D), endTime: iso(-3 * D + 4 * H), place: '艺术楼展厅',
        capacity: 80, deadline: iso(-5 * D),
        status: 'ended', organizerId: 'u2', rejectReason: '', createdAt: iso(-10 * D)
      },
      {
        id: 'a10', title: '待审核：编程马拉松', type: 'lecture',
        description: '24 小时编程马拉松，组队完成创意项目并现场答辩。',
        startTime: iso(15 * D), endTime: iso(15 * D + 24 * H), place: '创新创业中心',
        capacity: 60, deadline: iso(13 * D),
        status: 'pending', organizerId: 'u2', rejectReason: '', createdAt: iso(-1 * D)
      },
      {
        id: 'a11', title: '待审核：冬日读书会', type: 'club',
        description: '读书会分享近期阅读书目，参与者可自由交流阅读心得。',
        startTime: iso(9 * D), endTime: iso(9 * D + 2 * H), place: '图书馆三楼研讨室',
        capacity: 20, deadline: iso(7 * D),
        status: 'pending', organizerId: 'u2', rejectReason: '', createdAt: iso(-1 * D)
      },
      {
        id: 'a12', title: '已下架：旧活动示例', type: 'sports',
        description: '这是一个被组织者下架的活动示例。',
        startTime: iso(2 * D), endTime: iso(2 * D + 2 * H), place: '体育场',
        capacity: 40, deadline: iso(1 * D),
        status: 'offline', organizerId: 'u2', rejectReason: '', createdAt: iso(-8 * D)
      }
    ];

    // 生成一些报名记录：让 a4 的名额接近/达到上限以演示候补
    var registrations = [
      // a1：已报 2 人
      { id: 'r1', activityId: 'a1', userId: 'u1', status: 'confirmed', createdAt: iso(-2 * D) },
      { id: 'r2', activityId: 'a1', userId: 'u4', status: 'confirmed', createdAt: iso(-1.8 * D) },
      // a4 名额 12：填满 12 人 + 2 名候补，共 14 条
      { id: 'r10', activityId: 'a4', userId: 'u1', status: 'confirmed', createdAt: iso(-2.5 * D) }
    ];
    // 为 a4 补充到 12 个正式 + 2 个候补，使用不存在的 userId 也可以（名单只展示有账号者）
    var idx = 0;
    while (registrations.filter(function (r) { return r.activityId === 'a4' && r.status === 'confirmed'; }).length < 12) {
      idx++;
      registrations.push({
        id: 'r4c' + idx, activityId: 'a4', userId: 'u_guest_' + idx, status: 'confirmed',
        createdAt: iso(-2 * D + idx * 60000)
      });
    }
    registrations.push({ id: 'r4w1', activityId: 'a4', userId: 'u4', status: 'waitlist', createdAt: iso(-1.5 * D) });
    registrations.push({ id: 'r4w2', activityId: 'a4', userId: 'u5', status: 'waitlist', createdAt: iso(-1.2 * D) });
    // a3 已有 3 人
    registrations.push({ id: 'r31', activityId: 'a3', userId: 'u4', status: 'confirmed', createdAt: iso(-2 * D) });
    registrations.push({ id: 'r32', activityId: 'a3', userId: 'u5', status: 'confirmed', createdAt: iso(-1.6 * D) });
    registrations.push({ id: 'r33', activityId: 'a3', userId: 'u_guest_31', status: 'confirmed', createdAt: iso(-1.1 * D) });

    return { users: users, activities: activities, registrations: registrations };
  }

  /* ------------------------- 初始化 ------------------------- */
  var db = readStore();
  if (!db || !Array.isArray(db.users) || !db.activities || !db.registrations) {
    db = seed();
    writeStore(db);
  }
  normalizeStatuses();

  /* ------------------------- 会话 ------------------------- */
  function getSessionUid() {
    try {
      return global.localStorage.getItem(SESSION_KEY);
    } catch (e) {
      return null;
    }
  }

  function setSessionUid(uid) {
    try {
      if (uid) global.localStorage.setItem(SESSION_KEY, uid);
      else global.localStorage.removeItem(SESSION_KEY);
    } catch (e) { /* ignore */ }
  }

  function publicUser(u) {
    if (!u) return null;
    return { id: u.id, name: u.name, studentId: u.studentId, email: u.email, role: u.role, createdAt: u.createdAt };
  }

  function currentUser() {
    var uid = getSessionUid();
    if (!uid) return null;
    var u = db.users.filter(function (x) { return x.id === uid; })[0];
    return u ? publicUser(u) : null;
  }

  function requireUser() {
    var u = currentUser();
    if (!u) fail(401, '请先登录');
    return u;
  }

  /* ------------------------- 报名统计 ------------------------- */
  function confirmedCount(activityId) {
    return db.registrations.filter(function (r) {
      return r.activityId === activityId && r.status === 'confirmed';
    }).length;
  }

  function waitlistCount(activityId) {
    return db.registrations.filter(function (r) {
      return r.activityId === activityId && r.status === 'waitlist';
    }).length;
  }

  /** 活动对外视图：附带报名人数、剩余名额、生效状态 */
  function activityView(a) {
    var confirmed = confirmedCount(a.id);
    var waitlist = waitlistCount(a.id);
    var st = effectiveStatus(a);
    var organizer = db.users.filter(function (u) { return u.id === a.organizerId; })[0];
    return {
      id: a.id,
      title: a.title,
      type: a.type,
      description: a.description,
      startTime: a.startTime,
      endTime: a.endTime,
      place: a.place,
      capacity: a.capacity,
      deadline: a.deadline,
      status: st,
      organizerId: a.organizerId,
      organizerName: organizer ? organizer.name : '',
      rejectReason: a.rejectReason || '',
      createdAt: a.createdAt,
      confirmedCount: confirmed,
      waitlistCount: waitlist,
      remaining: Math.max(0, a.capacity - confirmed)
    };
  }

  /** 报名视图 */
  function regView(r) {
    var u = db.users.filter(function (x) { return x.id === r.userId; })[0];
    return {
      id: r.id,
      activityId: r.activityId,
      userId: r.userId,
      status: r.status,
      createdAt: r.createdAt,
      name: u ? u.name : '用户',
      studentId: u ? u.studentId : '',
      email: u ? u.email : ''
    };
  }

  /* ------------------------- 校验 ------------------------- */
  function validateActivityPayload(payload) {
    var title = String(payload.title || '').trim();
    var place = String(payload.place || '').trim();
    var description = String(payload.description || '').trim();
    var type = String(payload.type || '');
    var start = new Date(payload.startTime).getTime();
    var end = new Date(payload.endTime).getTime();
    var deadline = new Date(payload.deadline).getTime();
    var capacity = Number(payload.capacity);

    if (!title) fail(400, '请填写活动标题');
    if (title.length > 60) fail(400, '标题不能超过 60 个字');
    if (!TYPES.some(function (t) { return t.value === type; })) fail(400, '请选择活动类型');
    if (!place) fail(400, '请填写活动地点');
    if (!description) fail(400, '请填写活动简介');
    if (isNaN(start) || isNaN(end) || isNaN(deadline)) fail(400, '请完整填写活动时间');
    if (start <= Date.now()) fail(400, '开始时间必须晚于当前时间');
    if (end <= start) fail(400, '结束时间必须晚于开始时间');
    if (deadline >= start) fail(400, '报名截止时间必须早于活动开始时间');
    if (!Number.isFinite(capacity) || Math.floor(capacity) !== capacity || capacity <= 0) fail(400, '名额必须为正整数');
    if (capacity > 100000) fail(400, '名额数值过大');

    return {
      title: title,
      type: type,
      place: place,
      description: description,
      startTime: new Date(start).toISOString(),
      endTime: new Date(end).toISOString(),
      deadline: new Date(deadline).toISOString(),
      capacity: capacity
    };
  }

  /* ------------------------- 动作：用户 ------------------------- */
  function register(payload) {
    payload = payload || {};
    var name = String(payload.name || '').trim();
    var studentId = String(payload.studentId || '').trim();
    var email = String(payload.email || '').trim().toLowerCase();
    var password = String(payload.password || '');

    if (!name) fail(400, '请填写姓名');
    if (name.length > 20) fail(400, '姓名不能超过 20 个字');
    if (!studentId) fail(400, '请填写学号');
    if (studentId.length > 30) fail(400, '学号格式不正确');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, '邮箱格式不正确');
    if (password.length < 8) fail(400, '密码不能少于 8 位');
    if (password.length > 64) fail(400, '密码过长');
    if (db.users.some(function (u) { return u.email.toLowerCase() === email; })) fail(409, '该邮箱已注册，请直接登录');

    var user = {
      id: nextId(db.users, 'u'),
      name: name,
      studentId: studentId,
      email: email,
      passwordHash: hashPassword(password),
      role: 'student',
      createdAt: nowIso()
    };
    db.users.push(user);
    persist();
    setSessionUid(user.id);
    return { user: publicUser(user) };
  }

  function login(payload) {
    payload = payload || {};
    var email = String(payload.email || '').trim().toLowerCase();
    var password = String(payload.password || '');
    if (!email || !password) fail(400, '请输入邮箱和密码');
    var user = db.users.filter(function (u) { return u.email.toLowerCase() === email; })[0];
    if (!user || user.passwordHash !== hashPassword(password)) fail(401, '邮箱或密码不正确');
    setSessionUid(user.id);
    return { user: publicUser(user) };
  }

  function logout() {
    setSessionUid(null);
    return { ok: true };
  }

  /* ------------------------- 动作：活动列表 ------------------------- */
  function listActivities(params) {
    params = params || {};
    var type = params.type || '';
    var keyword = String(params.keyword || '').trim().toLowerCase();
    var page = Math.max(1, parseInt(params.page, 10) || 1);
    var pageSize = Math.max(1, Math.min(50, parseInt(params.pageSize, 10) || 12));
    var sort = params.sort === 'desc' ? 'desc' : 'asc';

    // 对外仅暴露进行中（审核通过且未结束）的活动
    var list = db.activities
      .map(activityView)
      .filter(function (a) { return a.status === 'active'; });

    if (type) list = list.filter(function (a) { return a.type === type; });
    if (keyword) {
      list = list.filter(function (a) { return a.title.toLowerCase().indexOf(keyword) !== -1; });
    }
    list.sort(function (a, b) {
      var d = new Date(a.startTime).getTime() - new Date(b.startTime).getTime();
      return sort === 'desc' ? -d : d;
    });

    var total = list.length;
    var totalPages = Math.max(1, Math.ceil(total / pageSize));
    if (page > totalPages) page = totalPages;
    var items = list.slice((page - 1) * pageSize, page * pageSize);
    return { items: items, total: total, page: page, pageSize: pageSize, totalPages: totalPages };
  }

  function getActivity(id) {
    var a = db.activities.filter(function (x) { return x.id === id; })[0];
    if (!a) fail(404, '活动不存在或已删除');
    var view = activityView(a);
    var me = currentUser();
    view.myRegistration = null;
    if (me) {
      var reg = db.registrations.filter(function (r) {
        return r.activityId === id && r.userId === me.id && r.status !== 'cancelled';
      })[0];
      if (reg) view.myRegistration = regView(reg);
    }
    // 候补队列位置
    if (view.myRegistration && view.myRegistration.status === 'waitlist') {
      var queue = db.registrations
        .filter(function (r) { return r.activityId === id && r.status === 'waitlist'; })
        .sort(function (a2, b2) { return new Date(a2.createdAt) - new Date(b2.createdAt); });
      var pos = queue.findIndex(function (r) { return r.id === view.myRegistration.id; });
      view.waitlistPosition = pos >= 0 ? pos + 1 : null;
    }
    return view;
  }

  /* ------------------------- 动作：发布 / 编辑 / 下架 ------------------------- */
  function createActivity(payload) {
    var me = requireUser();
    if (me.role !== 'organizer' && me.role !== 'admin') fail(403, '只有组织者可以发布活动');
    var data = validateActivityPayload(payload || {});
    var a = {
      id: nextId(db.activities, 'a'),
      title: data.title,
      type: data.type,
      description: data.description,
      startTime: data.startTime,
      endTime: data.endTime,
      place: data.place,
      capacity: data.capacity,
      deadline: data.deadline,
      status: 'pending', // 提交后进入待审核
      organizerId: me.id,
      rejectReason: '',
      createdAt: nowIso()
    };
    db.activities.push(a);
    persist();
    return { activity: activityView(a) };
  }

  function updateActivity(id, payload) {
    var me = requireUser();
    var a = db.activities.filter(function (x) { return x.id === id; })[0];
    if (!a) fail(404, '活动不存在');
    if (a.organizerId !== me.id && me.role !== 'admin') fail(403, '只能编辑自己发布的活动');
    if (a.status === 'ended') fail(400, '已结束的活动不可编辑');
    var data = validateActivityPayload(payload || {});
    // 名额不能小于已报名人数
    var confirmed = confirmedCount(id);
    if (data.capacity < confirmed) fail(400, '名额不能小于已报名人数（当前 ' + confirmed + ' 人）');
    a.title = data.title;
    a.type = data.type;
    a.description = data.description;
    a.startTime = data.startTime;
    a.endTime = data.endTime;
    a.place = data.place;
    a.capacity = data.capacity;
    a.deadline = data.deadline;
    // 修改后重新进入待审核
    a.status = 'pending';
    a.rejectReason = '';
    persist();
    return { activity: activityView(a) };
  }

  function offlineActivity(id) {
    var me = requireUser();
    var a = db.activities.filter(function (x) { return x.id === id; })[0];
    if (!a) fail(404, '活动不存在');
    if (a.organizerId !== me.id && me.role !== 'admin') fail(403, '只能下架自己发布的活动');
    if (a.status === 'ended') fail(400, '已结束的活动不可下架');
    a.status = 'offline';
    persist();
    return { activity: activityView(a) };
  }

  /** 我的发布列表（组织者） */
  function myActivities() {
    var me = requireUser();
    if (me.role !== 'organizer' && me.role !== 'admin') fail(403, '仅组织者可查看');
    return db.activities
      .filter(function (a) { return a.organizerId === me.id; })
      .map(activityView)
      .sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
  }

  /* ------------------------- 动作：报名 / 取消 ------------------------- */
  function createRegistration(activityId) {
    var me = requireUser();
    var a = db.activities.filter(function (x) { return x.id === activityId; })[0];
    if (!a) fail(404, '活动不存在');
    var view = activityView(a);
    if (view.status !== 'active') fail(400, '活动当前不可报名');

    // 截止时间校验
    if (Date.now() >= new Date(a.deadline).getTime()) fail(400, '报名已截止');

    // 不可重复报名
    var existing = db.registrations.filter(function (r) {
      return r.activityId === activityId && r.userId === me.id && r.status !== 'cancelled';
    })[0];
    if (existing) {
      if (existing.status === 'confirmed') fail(409, '你已报名该活动');
      if (existing.status === 'waitlist') fail(409, '你已在候补队列中');
    }

    // 名额校验（服务端逻辑在此模拟）：已满则进入候补
    var confirmed = confirmedCount(activityId);
    var status = confirmed < a.capacity ? 'confirmed' : 'waitlist';
    var reg = {
      id: nextId(db.registrations, 'r'),
      activityId: activityId,
      userId: me.id,
      status: status,
      createdAt: nowIso()
    };
    db.registrations.push(reg);
    persist();
    return { registration: regView(reg), waitlist: status === 'waitlist', activity: activityView(a) };
  }

  function cancelRegistration(registrationId) {
    var me = requireUser();
    var reg = db.registrations.filter(function (r) { return r.id === registrationId; })[0];
    if (!reg) fail(404, '报名记录不存在');
    if (reg.userId !== me.id && me.role !== 'admin') fail(403, '只能取消自己的报名');
    if (reg.status !== 'confirmed' && reg.status !== 'waitlist') fail(400, '该报名已取消');
    var a = db.activities.filter(function (x) { return x.id === reg.activityId; })[0];
    if (!a) fail(404, '活动不存在');
    if (Date.now() >= new Date(a.deadline).getTime()) fail(400, '报名截止后不可取消');

    var wasConfirmed = reg.status === 'confirmed';
    reg.status = 'cancelled';
    reg.cancelledAt = nowIso();
    persist();

    // 候补自动递补：最早候补转为正式
    var promoted = null;
    if (wasConfirmed) {
      promoted = promoteNextWaitlist(a.id);
    }
    return { ok: true, promoted: promoted ? regView(promoted) : null, activity: activityView(a) };
  }

  /** 把最早候补转为正式，返回被递补的记录 */
  function promoteNextWaitlist(activityId) {
    var a = db.activities.filter(function (x) { return x.id === activityId; })[0];
    if (!a) return null;
    if (confirmedCount(activityId) >= a.capacity) return null;
    var queue = db.registrations
      .filter(function (r) { return r.activityId === activityId && r.status === 'waitlist'; })
      .sort(function (p, q) { return new Date(p.createdAt) - new Date(q.createdAt); });
    if (!queue.length) return null;
    var next = queue[0];
    next.status = 'confirmed';
    next.promotedAt = nowIso();
    persist();
    return next;
  }

  /** 组织者手动把候补转为正式 */
  function promoteRegistration(registrationId) {
    var me = requireUser();
    var reg = db.registrations.filter(function (r) { return r.id === registrationId; })[0];
    if (!reg) fail(404, '报名记录不存在');
    var a = db.activities.filter(function (x) { return x.id === reg.activityId; })[0];
    if (!a) fail(404, '活动不存在');
    if (a.organizerId !== me.id && me.role !== 'admin') fail(403, '只能操作自己发布的活动');
    if (reg.status !== 'waitlist') fail(400, '该记录不是候补状态');
    if (confirmedCount(a.id) >= a.capacity) fail(400, '名额已满，无法转为正式');
    reg.status = 'confirmed';
    reg.promotedAt = nowIso();
    persist();
    return { ok: true, registration: regView(reg) };
  }

  /** 我的报名 */
  function myRegistrations() {
    var me = requireUser();
    var list = db.registrations
      .filter(function (r) { return r.userId === me.id; })
      .map(function (r) {
        var a = db.activities.filter(function (x) { return x.id === r.activityId; })[0];
        var view = a ? activityView(a) : null;
        return {
          id: r.id,
          status: r.status,
          createdAt: r.createdAt,
          cancelledAt: r.cancelledAt || null,
          activity: view
        };
      })
      // 已取消的也要显示，但不显示不存在活动的记录
      .filter(function (x) { return x.activity; })
      .sort(function (p, q) { return new Date(q.createdAt) - new Date(p.createdAt); });
    return { items: list };
  }

  /* ------------------------- 动作：报名名单 ------------------------- */
  function listRegistrations(activityId) {
    var me = requireUser();
    var a = db.activities.filter(function (x) { return x.id === activityId; })[0];
    if (!a) fail(404, '活动不存在');
    if (a.organizerId !== me.id && me.role !== 'admin') fail(403, '只能查看自己发布活动的报名名单');
    var list = db.registrations
      .filter(function (r) { return r.activityId === activityId && r.status !== 'cancelled'; })
      .map(regView)
      .sort(function (p, q) { return new Date(p.createdAt) - new Date(q.createdAt); });
    return { items: list, activity: activityView(a) };
  }

  /* ------------------------- 动作：审核 ------------------------- */
  function pendingActivities() {
    var me = requireUser();
    if (me.role !== 'admin') fail(403, '仅管理员可审核');
    return {
      items: db.activities
        .filter(function (a) { return a.status === 'pending'; })
        .map(activityView)
        .sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); })
    };
  }

  function approveActivity(id) {
    var me = requireUser();
    if (me.role !== 'admin') fail(403, '仅管理员可审核');
    var a = db.activities.filter(function (x) { return x.id === id; })[0];
    if (!a) fail(404, '活动不存在');
    if (a.status !== 'pending') fail(400, '该活动不在待审核状态');
    a.status = 'active';
    a.rejectReason = '';
    persist();
    return { activity: activityView(a) };
  }

  function rejectActivity(id, reason) {
    var me = requireUser();
    if (me.role !== 'admin') fail(403, '仅管理员可审核');
    var a = db.activities.filter(function (x) { return x.id === id; })[0];
    if (!a) fail(404, '活动不存在');
    if (a.status !== 'pending') fail(400, '该活动不在待审核状态');
    var r = String(reason || '').trim();
    if (!r) fail(400, '请填写驳回理由');
    if (r.length > 200) fail(400, '驳回理由不能超过 200 字');
    a.status = 'offline';
    a.rejectReason = r;
    a.rejectedAt = nowIso();
    persist();
    return { activity: activityView(a) };
  }

  /* ------------------------- 给 API 层暴露的动作表 ------------------------- */
  global.CapStore = {
    TYPES: TYPES,
    ROLE_LABEL: ROLE_LABEL,
    STATUS_LABEL: STATUS_LABEL,
    REG_STATUS_LABEL: REG_STATUS_LABEL,
    actions: {
      register: register,
      login: login,
      logout: logout,
      currentUser: currentUser,
      listActivities: listActivities,
      getActivity: getActivity,
      createActivity: createActivity,
      updateActivity: updateActivity,
      offlineActivity: offlineActivity,
      myActivities: myActivities,
      createRegistration: createRegistration,
      cancelRegistration: cancelRegistration,
      promoteRegistration: promoteRegistration,
      myRegistrations: myRegistrations,
      listRegistrations: listRegistrations,
      pendingActivities: pendingActivities,
      approveActivity: approveActivity,
      rejectActivity: rejectActivity
    },
    /** 仅用于演示/调试：重置本地数据 */
    reset: function () {
      db = seed();
      writeStore(db);
    }
  };
})(window);
