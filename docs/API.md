# 校园活动平台 · 接口文档

> 本文档依据 `public/assets/js/api.js`（前端实际调用的路由与参数）、`public/assets/js/store.js`（本地模拟后端的字段、校验与状态语义）以及 `docs/REQUIREMENTS.md` 第八、九节整理，是后端（Flask）实现与前后端联调的接口契约。
> 覆盖范围：`public/` 页面（index / activity / auth / my / manage）所需的全部后端接口。

## 一、文档信息

| 项目 | 内容 |
| --- | --- |
| 文档名称 | 校园活动平台接口文档 |
| 版本 | v1.0 |
| 编写日期 | 2026-12-16 |
| 依据 | `docs/REQUIREMENTS.md` v0.2.2、`public/assets/js/api.js`、`public/assets/js/store.js` |
| 对应前端 | `public/`（原生 HTML/CSS/JS，无框架） |
| 对应后端 | Python Flask（RESTful，开发阶段 SQLite） |

## 二、通用约定

### 2.1 通信格式

- Base URL：`/api`（与前端同源部署）
- 请求体：`Content-Type: application/json`（除无请求体的 GET/DELETE 外）
- 响应体：`Content-Type: application/json`
- 时间字段：统一使用 ISO 8601 字符串（如 `2026-12-20T06:00:00.000Z`）；前端亦兼容 `YYYY-MM-DDTHH:mm`（`datetime-local` 提交值）

### 2.2 统一返回结构

所有接口统一返回信封 `{code, message, data}`（需求第六节可维护性要求）：

```json
{
  "code": 0,
  "message": "ok",
  "data": { }
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| code | int | `0` 或 `200` 表示成功；其余为业务/HTTP 错误码 |
| message | string | 中文提示语；成功时可为 `"ok"`，失败时直接面向用户（不暴露堆栈） |
| data | any | 业务数据；失败时为 `null`。**成功时必须携带该字段**（前端以 `body.data` 取数） |

前端判定成功条件：HTTP 状态码为 2xx **且** `code` 为 `0` 或 `200`（见 `api.js` 的 `requestBackend`）。建议 HTTP 状态码与 `code` 保持一致。

### 2.3 错误码

| code | 语义 | 典型场景 |
| --- | --- | --- |
| 0 / 200 | 成功 | — |
| 400 | 参数错误 / 状态不允许 | 校验失败、报名已截止、活动已结束不可编辑 |
| 401 | 未登录或会话失效 | 未登录调用报名等写接口 |
| 403 | 无权限 | 学生发布活动、编辑他人活动 |
| 404 | 资源不存在 | 活动 / 报名记录不存在 |
| 409 | 冲突 | 重复报名、邮箱已注册 |
| 500 | 服务器内部错误 | 兜底 |

错误响应示例：

```json
{ "code": 409, "message": "你已报名该活动", "data": null }
```

### 2.4 认证与会话

- 采用 **Cookie Session** 保持登录态。前端所有请求携带 `credentials: 'same-origin'`，后端通过会话 Cookie 识别用户。
- 登录 / 注册成功后建立会话；`POST /api/auth/logout` 销毁会话。
- 需登录接口在会话无效时返回 `401`，`message` 为 `"请先登录"`。
- 权限三角色：`student`（学生）、`organizer`（组织者）、`admin`（管理员），见需求第三节。

### 2.5 后端探测（前端行为说明）

前端首次发起业务请求前会 `GET /api/health` 探测后端：可用则走真实接口；不可用（非 2xx、`code` 非 0/200、或响应不含 `ok: true`）则自动降级到 `localStorage` 本地模拟（`CapStore`），纯静态也能演示。后端实现时应保证该接口稳定可用：

```json
{ "code": 0, "message": "ok", "data": { "ok": true } }
```

## 三、数据对象

### 3.1 枚举值

**活动类型 `type`**（对应需求 FR-02）：

| 值 | 含义 |
| --- | --- |
| `lecture` | 讲座 |
| `sports` | 文体 |
| `volunteer` | 志愿 |
| `club` | 社团 |

**活动状态 `status`**（需求第八节；到达结束时间后由服务端自动归档为 `ended`）：

| 值 | 含义 | 说明 |
| --- | --- | --- |
| `draft` | 草稿 | 本期前端未使用，保留 |
| `pending` | 待审核 | 创建 / 编辑后进入此状态，列表页不展示 |
| `active` | 进行中 | 审核通过且未到结束时间，列表页仅展示此状态 |
| `ended` | 已结束 | 当前时间 ≥ `endTime` 自动归档；名单只读，不可报名 |
| `offline` | 已下架 | 组织者下架或管理员驳回 |

**报名状态 `registration.status`**：

| 值 | 含义 |
| --- | --- |
| `confirmed` | 正式 |
| `waitlist` | 候补 |
| `cancelled` | 已取消 |

**用户角色 `role`**：`student` | `organizer` | `admin`

### 3.2 User（用户）

```json
{
  "id": "u1",
  "name": "林小溪",
  "studentId": "2023010101",
  "email": "student@campus.edu",
  "role": "student",
  "createdAt": "2026-11-26T08:00:00.000Z"
}
```

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| id | string | 主键 |
| name | string | 姓名，必填，≤ 20 字 |
| studentId | string | 学号，必填，≤ 30 字符 |
| email | string | 邮箱，必填，唯一，格式合法 |
| role | string | 枚举，默认注册为 `student` |
| createdAt | string | ISO 8601 |

> 密码以加盐哈希存储（需求第六节安全要求），**任何接口不得返回** `passwordHash`。

### 3.3 Activity（活动视图）

活动接口统一返回以下视图对象：

```json
{
  "id": "a1",
  "title": "人工智能与就业趋势讲座",
  "type": "lecture",
  "description": "邀请行业专家分享……",
  "startTime": "2026-12-19T08:00:00.000Z",
  "endTime": "2026-12-19T10:00:00.000Z",
  "place": "图书馆报告厅",
  "capacity": 120,
  "deadline": "2026-12-18T08:00:00.000Z",
  "status": "active",
  "organizerId": "u2",
  "organizerName": "周组织",
  "rejectReason": "",
  "createdAt": "2026-12-11T08:00:00.000Z",
  "confirmedCount": 2,
  "waitlistCount": 0,
  "remaining": 118
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | string | 主键 |
| title | string | 标题，必填，≤ 60 字 |
| type | string | 活动类型枚举 |
| description | string | 简介，必填 |
| startTime / endTime | string | 活动起止时间，ISO 8601 |
| place | string | 地点，必填 |
| capacity | int | 总名额，正整数，≤ 100000 |
| deadline | string | 报名截止时间，须早于 `startTime` |
| status | string | **生效状态**：服务端按当前时间计算（过期自动 `ended`），不是库中原始值 |
| organizerId / organizerName | string | 创建者 id 与姓名 |
| rejectReason | string | 驳回理由（审核驳回时写入），无则 `""` |
| createdAt | string | 发布（提交）时间 |
| confirmedCount | int | 正式报名人数 |
| waitlistCount | int | 候补人数 |
| remaining | int | 剩余名额 = `max(0, capacity - confirmedCount)` |

**活动详情**（`GET /api/activities/{id}`）额外返回：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| myRegistration | object \| null | 当前登录用户在该活动的有效报名记录（Registration 报名视图）；未登录或无记录为 `null` |
| waitlistPosition | int \| null | 仅当 `myRegistration.status == "waitlist"` 时返回候补队列位次（从 1 开始，按报名时间排序） |

### 3.4 Registration（报名记录）

**报名视图**（名单、报名/取消响应中使用）：

```json
{
  "id": "r1",
  "activityId": "a1",
  "userId": "u1",
  "status": "confirmed",
  "createdAt": "2026-12-14T08:00:00.000Z",
  "name": "林小溪",
  "studentId": "2023010101",
  "email": "student@campus.edu"
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | string | 主键 |
| activityId | string | 活动 id |
| userId | string | 报名用户 id |
| status | string | `confirmed` / `waitlist` / `cancelled` |
| createdAt | string | 报名时间 |
| name / studentId / email | string | 报名者信息（组织者名单、CSV 导出用） |

**我的报名条目**（`GET /api/registrations/mine`）：

```json
{
  "id": "r1",
  "status": "confirmed",
  "createdAt": "2026-12-14T08:00:00.000Z",
  "cancelledAt": null,
  "activity": { "…Activity 视图…": "…" }
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | string | 报名记录 id |
| status | string | 报名状态 |
| createdAt | string | 报名时间 |
| cancelledAt | string \| null | 取消时间 |
| activity | object | 所属活动的 Activity 视图（前端按「即将开始 / 已结束 / 已取消」分组展示） |

## 四、接口一览

| 方法 | 路径 | 说明 | 权限 |
| --- | --- | --- | --- |
| GET | /api/health | 后端健康探测 | 公开 |
| POST | /api/auth/register | 注册（即登录） | 公开 |
| POST | /api/auth/login | 登录 | 公开 |
| POST | /api/auth/logout | 退出登录 | 登录 |
| GET | /api/auth/me | 获取当前登录用户 | 公开（未登录返回 null） |
| GET | /api/activities | 活动列表（筛选/搜索/分页） | 公开 |
| GET | /api/activities/{id} | 活动详情 | 公开 |
| POST | /api/activities | 发布活动 | 组织者 / 管理员 |
| PUT | /api/activities/{id} | 编辑活动 | 创建者 / 管理员 |
| POST | /api/activities/{id}/offline | 下架活动 | 创建者 / 管理员 |
| GET | /api/activities/mine | 我发布的活动 | 组织者 / 管理员 |
| POST | /api/activities/{id}/registrations | 报名（含候补） | 登录 |
| DELETE | /api/registrations/{id} | 取消报名 | 本人 / 管理员 |
| POST | /api/registrations/{id}/promote | 候补转正式 | 活动创建者 / 管理员 |
| GET | /api/registrations/mine | 我的报名 | 登录 |
| GET | /api/activities/{id}/registrations | 报名名单 | 活动创建者 / 管理员 |
| GET | /api/admin/activities/pending | 待审核活动列表 | 管理员 |
| POST | /api/admin/activities/{id}/approve | 审核通过 | 管理员 |
| POST | /api/admin/activities/{id}/reject | 审核驳回（附理由） | 管理员 |

## 五、接口详情

### 5.1 健康探测

#### `GET /api/health`

前端用于探测后端是否可用。**无鉴权**。

**响应 `data`**：

```json
{ "ok": true }
```

> 判定可用条件：HTTP 2xx 且 `code` 为 `0`/`200`，或响应中含 `ok: true`。

---

### 5.2 认证

#### `POST /api/auth/register` — 注册

注册成功即建立会话（免登录跳转）。新用户 `role` 固定为 `student`。

**请求体**：

| 字段 | 类型 | 必填 | 约束 |
| --- | --- | --- | --- |
| name | string | 是 | ≤ 20 字 |
| studentId | string | 是 | ≤ 30 字符 |
| email | string | 是 | 合法邮箱格式，唯一（大小写不敏感） |
| password | string | 是 | 8 ~ 64 位 |

**响应 `data`**：

```json
{ "user": { "id": "u6", "name": "新同学", "studentId": "2023010505", "email": "new@campus.edu", "role": "student", "createdAt": "2026-12-16T09:00:00.000Z" } }
```

**错误**：`400` 校验失败（姓名/学号/邮箱/密码不合规）；`409` 该邮箱已注册。

---

#### `POST /api/auth/login` — 登录

**请求体**：

| 字段 | 类型 | 必填 |
| --- | --- | --- |
| email | string | 是 |
| password | string | 是 |

**响应 `data`**：

```json
{ "user": { "id": "u1", "name": "林小溪", "role": "student", "…": "…同 User 对象" } }
```

**错误**：`400` 未填邮箱或密码；`401` 邮箱或密码不正确。

---

#### `POST /api/auth/logout` — 退出登录

**请求体**：无

**响应 `data`**：

```json
{ "ok": true }
```

---

#### `GET /api/auth/me` — 当前登录用户

**未登录时返回 `data: null`（HTTP 200）**；前端对 401 亦按未登录处理，但推荐前者。

**响应 `data`**：

```json
{ "id": "u1", "name": "林小溪", "studentId": "2023010101", "email": "student@campus.edu", "role": "student", "createdAt": "2026-11-26T08:00:00.000Z" }
```

未登录：

```json
{ "code": 0, "message": "ok", "data": null }
```

---

### 5.3 活动

#### `GET /api/activities` — 活动列表

仅返回 `status == "active"` 的活动（进行中且未结束，需求 FR-02）。**公开**。

**查询参数**：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| type | string | 否 | 类型筛选：`lecture` / `sports` / `volunteer` / `club`，空为全部 |
| keyword | string | 否 | 标题关键字（模糊匹配，大小写不敏感） |
| page | int | 否 | 页码，≥ 1，默认 1；超出总页数时收敛到最后一页 |
| pageSize | int | 否 | 每页条数，1 ~ 50，默认 12（前端当前固定传 12，见 §六备注） |
| sort | string | 否 | 按开始时间排序：`asc`（默认）/ `desc` |

**响应 `data`**：

```json
{
  "items": [ { "…Activity 视图…": "…" } ],
  "total": 23,
  "page": 1,
  "pageSize": 12,
  "totalPages": 2
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| items | Activity[] | 当前页活动，按 `startTime` 排序 |
| total | int | 筛选后总条数 |
| page / pageSize | int | 回显实际生效值 |
| totalPages | int | 总页数，至少为 1 |

---

#### `GET /api/activities/{id}` — 活动详情

**公开**（未登录时 `myRegistration` 为 `null`）。返回任意状态的活动（便于组织者/管理员查看非进行中活动），`status` 为生效状态。

**响应 `data`**：Activity 视图 + `myRegistration` +（候补时）`waitlistPosition`，见 §3.3。

```json
{
  "id": "a4",
  "title": "摄影社外拍活动",
  "…": "…Activity 视图字段",
  "myRegistration": {
    "id": "r10",
    "activityId": "a4",
    "userId": "u1",
    "status": "waitlist",
    "createdAt": "2026-12-14T08:00:00.000Z",
    "name": "林小溪",
    "studentId": "2023010101",
    "email": "student@campus.edu"
  },
  "waitlistPosition": 1
}
```

**错误**：`404` 活动不存在或已删除。

---

#### `POST /api/activities` — 发布活动

**权限**：`organizer` / `admin`，否则 `403`（"只有组织者可以发布活动"）。

**请求体**：

| 字段 | 类型 | 必填 | 约束 |
| --- | --- | --- | --- |
| title | string | 是 | ≤ 60 字 |
| type | string | 是 | 类型枚举四选一 |
| place | string | 是 | 非空 |
| description | string | 是 | 非空 |
| startTime | string | 是 | ISO 8601，须晚于当前时间 |
| endTime | string | 是 | 须晚于 `startTime` |
| deadline | string | 是 | 须早于 `startTime` |
| capacity | int | 是 | 正整数，≤ 100000 |

**校验规则**（对应 FR-06，与 `store.js` 的 `validateActivityPayload` 一致）：必填项完整、开始时间晚于当前时间、结束时间晚于开始时间、报名截止早于活动开始、名额为正整数。

**响应 `data`**：

```json
{ "activity": { "…Activity 视图…": "…", "status": "pending" } }
```

创建后 `status` 为 `pending`（待审核），审核通过后才出现在列表页（需求 4.1）。同时写入 `organizerId` 为当前用户。

**错误**：`400` 校验失败；`401` 未登录；`403` 非组织者/管理员。

---

#### `PUT /api/activities/{id}` — 编辑活动

**权限**：活动创建者或 `admin`，否则 `403`（"只能编辑自己发布的活动"）。

**请求体**：同发布活动（全量字段）。

**业务规则**：

- `status == "ended"` 时不可编辑（`400`，"已结束的活动不可编辑"）；
- `capacity` 不得小于当前正式报名人数（`400`，"名额不能小于已报名人数（当前 N 人）"）；
- 编辑后 `status` 重置为 `pending`（重新进入审核），`rejectReason` 清空。

**响应 `data`**：

```json
{ "activity": { "…Activity 视图…": "…" } }
```

**错误**：`400` 校验失败/状态不允许；`401` 未登录；`403` 非本人/管理员；`404` 活动不存在。

---

#### `POST /api/activities/{id}/offline` — 下架活动

**权限**：创建者或 `admin`。**请求体**：无。

**业务规则**：`status == "ended"` 时不可下架（`400`）；下架后 `status` 置为 `offline`，列表页不再展示。

**响应 `data`**：

```json
{ "activity": { "…Activity 视图…": "…", "status": "offline" } }
```

**错误**：`400` 已结束不可下架；`401` / `403` / `404`。

---

#### `GET /api/activities/mine` — 我发布的活动

**权限**：`organizer` / `admin`（`403`，"仅组织者可查看"）。**查询参数**：无。

返回当前用户创建的全部活动（含各状态），按 `createdAt` 降序。前端兼容 `data` 为数组或 `{items: [...]}` 两种形态，**推荐返回 `{items: [...]}`** 保持一致。

**响应 `data`**：

```json
{ "items": [ { "…Activity 视图…": "…" } ] }
```

---

### 5.4 报名

#### `POST /api/activities/{id}/registrations` — 报名

**权限**：登录用户（`401`）。**请求体**：无（活动 id 在路径中）。

**业务规则**（需求 FR-04、4.3）：

1. 活动不存在 → `404`；
2. 活动生效状态非 `active` → `400`（"活动当前不可报名"）；
3. 当前时间 ≥ `deadline` → `400`（"报名已截止"）；
4. 已有有效报名（非 `cancelled`）→ `409`（"你已报名该活动" / "你已在候补队列中"）；
5. **名额校验必须在服务端完成**：正式人数 < `capacity` 时记为 `confirmed`，否则记为 `waitlist`（按提交时间排队）。并发提交不得超员（需求 FR-04 验收标准，建议事务/原子计数）。

**响应 `data`**：

```json
{
  "registration": {
    "id": "r20",
    "activityId": "a4",
    "userId": "u5",
    "status": "waitlist",
    "createdAt": "2026-12-16T09:30:00.000Z",
    "name": "李同学",
    "studentId": "2023010404",
    "email": "li@campus.edu"
  },
  "waitlist": true,
  "activity": { "…Activity 视图（含最新计数）…": "…" }
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| registration | object | 新建的报名记录（报名视图） |
| waitlist | boolean | 是否进入候补（`status == "waitlist"`） |
| activity | object | 活动视图（含更新后的 `confirmedCount` / `waitlistCount` / `remaining`） |

**错误**：`400` 不可报名/已截止；`401` 未登录；`404` 活动不存在；`409` 重复报名。

---

#### `DELETE /api/registrations/{id}` — 取消报名

**权限**：报名本人或 `admin`（`403`，"只能取消自己的报名"）。**请求体**：无。

**业务规则**（需求 FR-04）：

- 记录状态已是 `cancelled` → `400`（"该报名已取消"）；
- 当前时间 ≥ 所属活动 `deadline` → `400`（"报名截止后不可取消"）；
- 取消**正式**报名时，自动把最早候补（按 `createdAt` 升序）递补为 `confirmed`；取消候补不影响他人。

**响应 `data`**：

```json
{
  "ok": true,
  "promoted": {
    "id": "r4w1",
    "activityId": "a4",
    "userId": "u4",
    "status": "confirmed",
    "createdAt": "2026-12-14T20:00:00.000Z",
    "name": "陈同学",
    "studentId": "2023010303",
    "email": "chen@campus.edu"
  },
  "activity": { "…Activity 视图…": "…" }
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| ok | boolean | 固定 `true` |
| promoted | object \| null | 被自动递补的候补记录；无递补时为 `null` |
| activity | object | 活动视图（最新计数） |

**错误**：`400` 已取消/已截止；`401` / `403` / `404`。

---

#### `POST /api/registrations/{id}/promote` — 候补转正式

**权限**：该活动的创建者或 `admin`（`403`，"只能操作自己发布的活动"）。**请求体**：无。

**业务规则**（需求 FR-07）：记录须为 `waitlist`（`400`，"该记录不是候补状态"）；正式人数已达 `capacity` 时不可转（`400`，"名额已满，无法转为正式"）；转为 `confirmed` 并记录 `promotedAt` 时间。活动已结束（`ended`）时前端置名单为只读，不会调用本接口。

**响应 `data`**：

```json
{ "ok": true, "registration": { "…报名视图…": "…", "status": "confirmed" } }
```

**错误**：`400`；`401` / `403` / `404`。

---

#### `GET /api/registrations/mine` — 我的报名

**权限**：登录（`401`，前端跳转登录页）。**查询参数**：无。

返回当前用户**全部**报名记录（含 `cancelled`，由前端分组为「即将开始 / 已结束 / 已取消」），按 `createdAt` 降序。

**响应 `data`**（必须为对象包裹 `items`）：

```json
{
  "items": [
    {
      "id": "r1",
      "status": "confirmed",
      "createdAt": "2026-12-14T08:00:00.000Z",
      "cancelledAt": null,
      "activity": { "…Activity 视图…": "…" }
    }
  ]
}
```

**错误**：`401` 未登录。

---

#### `GET /api/activities/{id}/registrations` — 报名名单

**权限**：活动创建者或 `admin`（`403`，"只能查看自己发布活动的报名名单"）。

返回该活动**非 `cancelled`** 的报名记录（正式 + 候补），按 `createdAt` 升序。**CSV 导出为前端基于本接口数据生成**（FR-07），无独立导出接口。

**响应 `data`**：

```json
{
  "items": [ { "…报名视图…": "…" } ],
  "activity": { "…Activity 视图…": "…" }
}
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| items | Registration[] | 名单（含 `name` / `studentId` / `email` / `createdAt` / `status`） |
| activity | object | 活动视图（前端展示统计与导出文件名） |

**错误**：`401` / `403` / `404`。

---

### 5.5 活动审核（管理员）

#### `GET /api/admin/activities/pending` — 待审核列表

**权限**：`admin`（`403`，"仅管理员可审核"）。

返回 `status == "pending"` 的活动，按 `createdAt` 降序。前端兼容 `data` 为数组或 `{items: [...]}`，**推荐 `{items: [...]}`**。

**响应 `data`**：

```json
{ "items": [ { "…Activity 视图…": "…" } ] }
```

---

#### `POST /api/admin/activities/{id}/approve` — 审核通过

**权限**：`admin`。**请求体**：无。

**业务规则**：活动须为 `pending` 状态（`400`，"该活动不在待审核状态"）；通过后 `status` 置为 `active`，`rejectReason` 清空 → 活动出现在列表页。

**响应 `data`**：

```json
{ "activity": { "…Activity 视图…": "…", "status": "active" } }
```

**错误**：`400`；`401` / `403` / `404`。

---

#### `POST /api/admin/activities/{id}/reject` — 审核驳回

**权限**：`admin`。

**请求体**：

| 字段 | 类型 | 必填 | 约束 |
| --- | --- | --- | --- |
| reason | string | 是 | 驳回理由，非空，≤ 200 字 |

**业务规则**：活动须为 `pending`（`400`）；驳回后 `status` 置为 `offline`，`rejectReason` 写入理由并回传组织者（需求 FR-08；组织者在「我的发布」中可见理由）。

**响应 `data`**：

```json
{
  "activity": {
    "…Activity 视图…": "…",
    "status": "offline",
    "rejectReason": "活动时间与已有讲座冲突，请调整后重新提交"
  }
}
```

**错误**：`400` 未填理由/状态不允许；`401` / `403` / `404`。

## 六、备注

1. **分页默认值**：需求 FR-02 写明「每页 10 条」，但前端当前以 `pageSize=12` 请求（`index.js` 的 `state.pageSize`）。后端以参数为准实现（1~50），如需对齐需求可将前端默认值改为 10。
2. **返回形态兼容性**：`GET /api/activities/mine`、`GET /api/admin/activities/pending` 前端同时兼容 `data` 为数组或 `{items: []}`；`GET /api/registrations/mine` **必须**返回 `{items: []}` 形态。本文档统一按 `{items: []}` 约定。
3. **状态自动归档**：`ended` 由服务端按 `endTime` 计算（需求 4.4），无需定时任务；但库中状态建议在读取时规范化，避免各接口口径不一。
4. **候补递补时机**：取消正式报名时自动递补（`DELETE /api/registrations/{id}` 的 `promoted` 字段）；组织者可手动递补（`promote`）。本期无站内通知（需求第十一节），递补结果仅通过接口返回告知。
5. **CSV 导出**：前端从报名名单数据本地生成（带 BOM 的 UTF-8 CSV），后端无需提供导出接口。
6. **安全要求**（需求第六节）：密码加盐哈希；写操作校验登录态与归属；所有输入服务端二次校验；错误信息为中文且不暴露堆栈。
7. **本地模拟后端**：`public/assets/js/store.js`（`CapStore`）实现了与本文档一致的语义，联调时可作为期望行为参照；`CapStore.reset()` 可重置演示数据。
