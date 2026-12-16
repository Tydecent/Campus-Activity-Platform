"""数据模型、时间工具与视图序列化。"""
import math
import re
from datetime import datetime, timezone

from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import Index, func

db = SQLAlchemy()

TYPE_ENUM = ("lecture", "sports", "volunteer", "club")
ROLE_STUDENT = "student"
ROLE_ORGANIZER = "organizer"
ROLE_ADMIN = "admin"


def utcnow() -> datetime:
    """当前 UTC 时间（naive，统一入库格式）。"""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def to_iso(dt) -> str | None:
    """datetime 序列化为 ISO 8601（UTC，毫秒，Z 结尾）。"""
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    else:
        dt = dt.astimezone(timezone.utc)
    return dt.strftime("%Y-%m-%dT%H:%M:%S.") + f"{dt.microsecond // 1000:03d}Z"


def parse_datetime(value) -> datetime | None:
    """解析 ISO 8601 / datetime-local 字符串，返回 naive UTC；非法返回 None。"""
    if not isinstance(value, str):
        return None
    s = value.strip()
    if not s:
        return None
    if s.endswith("Z") or s.endswith("z"):
        s = s[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(s)
    except ValueError:
        return None
    if dt.tzinfo is None:
        # 不带时区的 datetime-local 输入按服务器本地时间解释（与浏览器行为一致）
        dt = dt.astimezone()
    return dt.astimezone(timezone.utc).replace(tzinfo=None)


def parse_capacity(value):
    """按 JS Number() 语义解析名额：成功返回 int，失败返回 None。"""
    if isinstance(value, bool):
        num = float(value)
    elif isinstance(value, (int, float)):
        num = float(value)
    elif value is None:
        num = 0.0
    elif isinstance(value, str):
        s = value.strip()
        if s == "":
            num = 0.0
        else:
            try:
                num = float(s)
            except ValueError:
                return None
    else:
        return None
    if not math.isfinite(num) or math.floor(num) != num or num <= 0:
        return None
    return int(num)


def js_parse_int(value):
    """模拟 JS parseInt；无法解析返回 None。"""
    if value is None:
        return None
    m = re.match(r"\s*([+-]?\d+)", str(value))
    return int(m.group(1)) if m else None


def next_id(model, prefix: str) -> str:
    """与 store.js nextId 一致：取现有 id 末尾最大数字 + 1。"""
    max_n = 0
    for (item_id,) in db.session.query(model.id).all():
        m = re.search(r"(\d+)$", item_id or "")
        if m:
            max_n = max(max_n, int(m.group(1)))
    return f"{prefix}{max_n + 1}"


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.String(32), primary_key=True)
    name = db.Column(db.String(64), nullable=False)
    student_id = db.Column(db.String(64), nullable=False)
    email = db.Column(db.String(255), nullable=False, unique=True, index=True)
    password_hash = db.Column(db.String(255), nullable=False)
    role = db.Column(db.String(20), nullable=False, default=ROLE_STUDENT)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)


class Activity(db.Model):
    __tablename__ = "activities"

    id = db.Column(db.String(32), primary_key=True)
    title = db.Column(db.String(128), nullable=False)
    type = db.Column(db.String(20), nullable=False)
    description = db.Column(db.Text, nullable=False)
    start_time = db.Column(db.DateTime, nullable=False)
    end_time = db.Column(db.DateTime, nullable=False)
    place = db.Column(db.String(255), nullable=False)
    capacity = db.Column(db.Integer, nullable=False)
    deadline = db.Column(db.DateTime, nullable=False)
    status = db.Column(db.String(20), nullable=False, default="pending")
    organizer_id = db.Column(
        db.String(32), db.ForeignKey("users.id"), nullable=False, index=True
    )
    reject_reason = db.Column(db.String(255), nullable=False, default="")
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)


class Registration(db.Model):
    __tablename__ = "registrations"

    id = db.Column(db.String(32), primary_key=True)
    activity_id = db.Column(
        db.String(32), db.ForeignKey("activities.id"), nullable=False
    )
    user_id = db.Column(db.String(32), db.ForeignKey("users.id"), nullable=False)
    status = db.Column(db.String(20), nullable=False, default="confirmed")
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)
    cancelled_at = db.Column(db.DateTime, nullable=True)
    promoted_at = db.Column(db.DateTime, nullable=True)

    __table_args__ = (
        Index("ix_registrations_activity_status", "activity_id", "status"),
        Index("ix_registrations_user", "user_id"),
    )


# ------------------------- 状态与视图 -------------------------


def effective_status(activity: Activity, now: datetime | None = None) -> str:
    """按当前时间计算生效状态（与 store.js effectiveStatus 一致）。"""
    st = activity.status
    if st in ("draft", "pending", "offline"):
        return st
    now = now or utcnow()
    if activity.end_time is not None and now >= activity.end_time:
        return "ended"
    return "active"


def user_view(user: User | None):
    if user is None:
        return None
    return {
        "id": user.id,
        "name": user.name,
        "studentId": user.student_id,
        "email": user.email,
        "role": user.role,
        "createdAt": to_iso(user.created_at),
    }


def _counts_for(activity_id: str) -> dict:
    rows = (
        db.session.query(Registration.status, func.count(Registration.id))
        .filter(
            Registration.activity_id == activity_id,
            Registration.status.in_(("confirmed", "waitlist")),
        )
        .group_by(Registration.status)
        .all()
    )
    counts = {"confirmed": 0, "waitlist": 0}
    for status, cnt in rows:
        if status in counts:
            counts[status] = cnt
    return counts


def _bulk_counts(activity_ids) -> dict:
    result = {aid: {"confirmed": 0, "waitlist": 0} for aid in activity_ids}
    if not activity_ids:
        return result
    rows = (
        db.session.query(
            Registration.activity_id, Registration.status, func.count(Registration.id)
        )
        .filter(
            Registration.activity_id.in_(activity_ids),
            Registration.status.in_(("confirmed", "waitlist")),
        )
        .group_by(Registration.activity_id, Registration.status)
        .all()
    )
    for aid, status, cnt in rows:
        if aid in result and status in result[aid]:
            result[aid][status] = cnt
    return result


def _bulk_organizer_names(organizer_ids) -> dict:
    ids = {oid for oid in organizer_ids if oid}
    if not ids:
        return {}
    rows = db.session.query(User.id, User.name).filter(User.id.in_(ids)).all()
    return {uid: name for uid, name in rows}


def activity_view(
    activity: Activity,
    now: datetime | None = None,
    counts: dict | None = None,
    organizer_name: str | None = None,
) -> dict:
    """统一 Activity 视图（camelCase，SQLite 列名 snake_case）。"""
    now = now or utcnow()
    if counts is None:
        counts = _counts_for(activity.id)
    if organizer_name is None:
        organizer = db.session.get(User, activity.organizer_id)
        organizer_name = organizer.name if organizer else ""
    confirmed = counts.get("confirmed", 0)
    waitlist = counts.get("waitlist", 0)
    return {
        "id": activity.id,
        "title": activity.title,
        "type": activity.type,
        "description": activity.description,
        "startTime": to_iso(activity.start_time),
        "endTime": to_iso(activity.end_time),
        "place": activity.place,
        "capacity": activity.capacity,
        "deadline": to_iso(activity.deadline),
        "status": effective_status(activity, now),
        "organizerId": activity.organizer_id,
        "organizerName": organizer_name,
        "rejectReason": activity.reject_reason or "",
        "createdAt": to_iso(activity.created_at),
        "confirmedCount": confirmed,
        "waitlistCount": waitlist,
        "remaining": max(0, activity.capacity - confirmed),
    }


def activity_views(activities) -> list[dict]:
    """批量序列化活动视图，避免 N+1 查询。"""
    now = utcnow()
    ids = [a.id for a in activities]
    counts_map = _bulk_counts(ids)
    org_map = _bulk_organizer_names(a.organizer_id for a in activities)
    return [
        activity_view(
            a,
            now=now,
            counts=counts_map.get(a.id),
            organizer_name=org_map.get(a.organizer_id, ""),
        )
        for a in activities
    ]


def reg_view(reg: Registration, user: User | None = None) -> dict:
    """统一 Registration 报名视图。"""
    if user is None:
        user = db.session.get(User, reg.user_id)
    return {
        "id": reg.id,
        "activityId": reg.activity_id,
        "userId": reg.user_id,
        "status": reg.status,
        "createdAt": to_iso(reg.created_at),
        "name": user.name if user else "用户",
        "studentId": user.student_id if user else "",
        "email": user.email if user else "",
    }


def reg_views(registrations) -> list[dict]:
    """批量序列化报名视图。"""
    user_ids = {r.user_id for r in registrations}
    users = {}
    if user_ids:
        rows = db.session.query(User).filter(User.id.in_(user_ids)).all()
        users = {u.id: u for u in rows}
    return [reg_view(r, users.get(r.user_id)) for r in registrations]
