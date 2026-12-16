"""报名蓝图：/api/activities/<id>/registrations 与 /api/registrations/*"""
from flask import Blueprint

from .auth import require_login
from .errors import ApiError, ok
from .models import (
    Activity,
    Registration,
    activity_view,
    activity_views,
    db,
    effective_status,
    next_id,
    reg_view,
    reg_views,
    to_iso,
    utcnow,
)

registrations_bp = Blueprint("registrations", __name__, url_prefix="/api")


def _count_status(activity_id: str, status: str) -> int:
    return (
        db.session.query(Registration.id)
        .filter(
            Registration.activity_id == activity_id,
            Registration.status == status,
        )
        .count()
    )


@registrations_bp.post("/activities/<activity_id>/registrations")
def create_registration(activity_id: str):
    me = require_login()
    activity = db.session.get(Activity, activity_id)
    if not activity:
        raise ApiError(404, "活动不存在")

    now = utcnow()
    if effective_status(activity, now) != "active":
        raise ApiError(400, "活动当前不可报名")
    if now >= activity.deadline:
        raise ApiError(400, "报名已截止")

    existing = (
        db.session.query(Registration)
        .filter(
            Registration.activity_id == activity_id,
            Registration.user_id == me.id,
            Registration.status != "cancelled",
        )
        .first()
    )
    if existing:
        if existing.status == "confirmed":
            raise ApiError(409, "你已报名该活动")
        if existing.status == "waitlist":
            raise ApiError(409, "你已在候补队列中")

    # 事务内判定名额：SQLite 连接使用 BEGIN IMMEDIATE，并发写请求串行化，
    # 因此这里的计数与写入在同一临界区内，保证不会超员。
    confirmed = _count_status(activity_id, "confirmed")
    reg_status = "confirmed" if confirmed < activity.capacity else "waitlist"
    reg = Registration(
        id=next_id(Registration, "r"),
        activity_id=activity_id,
        user_id=me.id,
        status=reg_status,
        created_at=now,
    )
    db.session.add(reg)
    db.session.commit()

    return ok(
        {
            "registration": reg_view(reg, me),
            "waitlist": reg_status == "waitlist",
            "activity": activity_view(activity),
        }
    )


@registrations_bp.delete("/registrations/<registration_id>")
def cancel_registration(registration_id: str):
    me = require_login()
    reg = db.session.get(Registration, registration_id)
    if not reg:
        raise ApiError(404, "报名记录不存在")
    if reg.user_id != me.id and me.role != "admin":
        raise ApiError(403, "只能取消自己的报名")
    if reg.status not in ("confirmed", "waitlist"):
        raise ApiError(400, "该报名已取消")

    activity = db.session.get(Activity, reg.activity_id)
    if not activity:
        raise ApiError(404, "活动不存在")

    now = utcnow()
    if now >= activity.deadline:
        raise ApiError(400, "报名截止后不可取消")

    was_confirmed = reg.status == "confirmed"
    reg.status = "cancelled"
    reg.cancelled_at = now

    promoted = None
    if was_confirmed:
        confirmed = _count_status(activity.id, "confirmed")
        if confirmed < activity.capacity:
            queue = (
                db.session.query(Registration)
                .filter(
                    Registration.activity_id == activity.id,
                    Registration.status == "waitlist",
                )
                .order_by(Registration.created_at.asc())
                .all()
            )
            if queue:
                promoted = queue[0]
                promoted.status = "confirmed"
                promoted.promoted_at = now

    db.session.commit()
    return ok(
        {
            "ok": True,
            "promoted": reg_view(promoted) if promoted else None,
            "activity": activity_view(activity),
        }
    )


@registrations_bp.post("/registrations/<registration_id>/promote")
def promote_registration(registration_id: str):
    me = require_login()
    reg = db.session.get(Registration, registration_id)
    if not reg:
        raise ApiError(404, "报名记录不存在")
    activity = db.session.get(Activity, reg.activity_id)
    if not activity:
        raise ApiError(404, "活动不存在")
    if activity.organizer_id != me.id and me.role != "admin":
        raise ApiError(403, "只能操作自己发布的活动")
    if effective_status(activity) == "ended":
        raise ApiError(400, "活动已结束，名单只读")
    if reg.status != "waitlist":
        raise ApiError(400, "该记录不是候补状态")
    if _count_status(activity.id, "confirmed") >= activity.capacity:
        raise ApiError(400, "名额已满，无法转为正式")

    reg.status = "confirmed"
    reg.promoted_at = utcnow()
    db.session.commit()
    return ok({"ok": True, "registration": reg_view(reg)})


@registrations_bp.get("/registrations/mine")
def my_registrations():
    me = require_login()
    regs = (
        db.session.query(Registration)
        .filter(Registration.user_id == me.id)
        .order_by(Registration.created_at.desc())
        .all()
    )
    activity_ids = {r.activity_id for r in regs}
    activities = {}
    if activity_ids:
        rows = db.session.query(Activity).filter(Activity.id.in_(activity_ids)).all()
        views = activity_views(rows)
        activities = {v["id"]: v for v in views}

    items = []
    for reg in regs:
        act_view = activities.get(reg.activity_id)
        if not act_view:
            continue
        items.append(
            {
                "id": reg.id,
                "status": reg.status,
                "createdAt": to_iso(reg.created_at),
                "cancelledAt": to_iso(reg.cancelled_at) if reg.cancelled_at else None,
                "activity": act_view,
            }
        )
    return ok({"items": items})


@registrations_bp.get("/activities/<activity_id>/registrations")
def list_registrations(activity_id: str):
    me = require_login()
    activity = db.session.get(Activity, activity_id)
    if not activity:
        raise ApiError(404, "活动不存在")
    if activity.organizer_id != me.id and me.role != "admin":
        raise ApiError(403, "只能查看自己发布活动的报名名单")

    regs = (
        db.session.query(Registration)
        .filter(
            Registration.activity_id == activity_id,
            Registration.status != "cancelled",
        )
        .order_by(Registration.created_at.asc())
        .all()
    )
    return ok({"items": reg_views(regs), "activity": activity_view(activity)})
