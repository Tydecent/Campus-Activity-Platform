"""活动蓝图：/api/activities*"""
from flask import Blueprint, request

from .auth import current_user, json_body, require_login
from .errors import ApiError, ok
from .models import (
    TYPE_ENUM,
    Activity,
    Registration,
    activity_view,
    activity_views,
    db,
    effective_status,
    js_parse_int,
    next_id,
    parse_capacity,
    parse_datetime,
    reg_view,
    utcnow,
)

activities_bp = Blueprint("activities", __name__, url_prefix="/api/activities")

MAX_CAPACITY = 100000


def validate_activity_payload(payload: dict) -> dict:
    """与 store.js validateActivityPayload 保持一致的字段校验。"""
    title = str(payload.get("title") or "").strip()
    place = str(payload.get("place") or "").strip()
    description = str(payload.get("description") or "").strip()
    activity_type = str(payload.get("type") or "")
    start = parse_datetime(payload.get("startTime"))
    end = parse_datetime(payload.get("endTime"))
    deadline = parse_datetime(payload.get("deadline"))
    capacity = parse_capacity(payload.get("capacity"))

    if not title:
        raise ApiError(400, "请填写活动标题")
    if len(title) > 60:
        raise ApiError(400, "标题不能超过 60 个字")
    if activity_type not in TYPE_ENUM:
        raise ApiError(400, "请选择活动类型")
    if not place:
        raise ApiError(400, "请填写活动地点")
    if not description:
        raise ApiError(400, "请填写活动简介")
    if start is None or end is None or deadline is None:
        raise ApiError(400, "请完整填写活动时间")

    now = utcnow()
    if start <= now:
        raise ApiError(400, "开始时间必须晚于当前时间")
    if end <= start:
        raise ApiError(400, "结束时间必须晚于开始时间")
    if deadline >= start:
        raise ApiError(400, "报名截止时间必须早于活动开始时间")
    if capacity is None:
        raise ApiError(400, "名额必须为正整数")
    if capacity > MAX_CAPACITY:
        raise ApiError(400, "名额数值过大")

    return {
        "title": title,
        "type": activity_type,
        "place": place,
        "description": description,
        "start_time": start,
        "end_time": end,
        "deadline": deadline,
        "capacity": capacity,
    }


def _confirmed_count(activity_id: str) -> int:
    return (
        db.session.query(Registration.id)
        .filter(
            Registration.activity_id == activity_id,
            Registration.status == "confirmed",
        )
        .count()
    )


@activities_bp.get("")
def list_activities():
    type_filter = request.args.get("type") or ""
    keyword = str(request.args.get("keyword") or "").strip().lower()
    page_val = js_parse_int(request.args.get("page"))
    page = max(1, page_val if page_val else 1)
    size_val = js_parse_int(request.args.get("pageSize"))
    page_size = max(1, min(50, size_val if size_val else 12))
    sort = "desc" if request.args.get("sort") == "desc" else "asc"

    now = utcnow()
    candidates = db.session.query(Activity).all()
    active_activities = [
        a for a in candidates if effective_status(a, now) == "active"
    ]
    if type_filter:
        active_activities = [a for a in active_activities if a.type == type_filter]
    if keyword:
        active_activities = [
            a for a in active_activities if keyword in a.title.lower()
        ]
    active_activities.sort(key=lambda a: a.start_time, reverse=(sort == "desc"))

    total = len(active_activities)
    total_pages = max(1, (total + page_size - 1) // page_size)
    if page > total_pages:
        page = total_pages
    start_idx = (page - 1) * page_size
    page_items = active_activities[start_idx : start_idx + page_size]

    return ok(
        {
            "items": activity_views(page_items),
            "total": total,
            "page": page,
            "pageSize": page_size,
            "totalPages": total_pages,
        }
    )


@activities_bp.get("/mine")
def my_activities():
    me = require_login()
    if me.role not in ("organizer", "admin"):
        raise ApiError(403, "仅组织者可查看")
    items = (
        db.session.query(Activity)
        .filter(Activity.organizer_id == me.id)
        .all()
    )
    items.sort(key=lambda a: a.created_at, reverse=True)
    return ok({"items": activity_views(items)})


@activities_bp.get("/<activity_id>")
def get_activity(activity_id: str):
    activity = db.session.get(Activity, activity_id)
    if not activity:
        raise ApiError(404, "活动不存在或已删除")

    view = activity_view(activity)
    view["myRegistration"] = None
    me = current_user()
    if me:
        reg = (
            db.session.query(Registration)
            .filter(
                Registration.activity_id == activity_id,
                Registration.user_id == me.id,
                Registration.status != "cancelled",
            )
            .order_by(Registration.created_at.asc())
            .first()
        )
        if reg:
            view["myRegistration"] = reg_view(reg, me)

    if view["myRegistration"] and view["myRegistration"]["status"] == "waitlist":
        queue = (
            db.session.query(Registration)
            .filter(
                Registration.activity_id == activity_id,
                Registration.status == "waitlist",
            )
            .order_by(Registration.created_at.asc())
            .all()
        )
        pos = next(
            (i for i, r in enumerate(queue, start=1) if r.id == view["myRegistration"]["id"]),
            None,
        )
        view["waitlistPosition"] = pos
    return ok(view)


@activities_bp.post("")
def create_activity():
    me = require_login()
    if me.role not in ("organizer", "admin"):
        raise ApiError(403, "只有组织者可以发布活动")
    data = validate_activity_payload(json_body())

    activity = Activity(
        id=next_id(Activity, "a"),
        title=data["title"],
        type=data["type"],
        description=data["description"],
        start_time=data["start_time"],
        end_time=data["end_time"],
        place=data["place"],
        capacity=data["capacity"],
        deadline=data["deadline"],
        status="pending",
        organizer_id=me.id,
        reject_reason="",
        created_at=utcnow(),
    )
    db.session.add(activity)
    db.session.commit()
    return ok({"activity": activity_view(activity)})


@activities_bp.put("/<activity_id>")
def update_activity(activity_id: str):
    me = require_login()
    activity = db.session.get(Activity, activity_id)
    if not activity:
        raise ApiError(404, "活动不存在")
    if activity.organizer_id != me.id and me.role != "admin":
        raise ApiError(403, "只能编辑自己发布的活动")
    if effective_status(activity) == "ended":
        raise ApiError(400, "已结束的活动不可编辑")

    data = validate_activity_payload(json_body())
    confirmed = _confirmed_count(activity_id)
    if data["capacity"] < confirmed:
        raise ApiError(400, f"名额不能小于已报名人数（当前 {confirmed} 人）")

    activity.title = data["title"]
    activity.type = data["type"]
    activity.description = data["description"]
    activity.start_time = data["start_time"]
    activity.end_time = data["end_time"]
    activity.place = data["place"]
    activity.capacity = data["capacity"]
    activity.deadline = data["deadline"]
    activity.status = "pending"
    activity.reject_reason = ""
    db.session.commit()
    return ok({"activity": activity_view(activity)})


@activities_bp.post("/<activity_id>/offline")
def offline_activity(activity_id: str):
    me = require_login()
    activity = db.session.get(Activity, activity_id)
    if not activity:
        raise ApiError(404, "活动不存在")
    if activity.organizer_id != me.id and me.role != "admin":
        raise ApiError(403, "只能下架自己发布的活动")
    if effective_status(activity) == "ended":
        raise ApiError(400, "已结束的活动不可下架")

    activity.status = "offline"
    db.session.commit()
    return ok({"activity": activity_view(activity)})
