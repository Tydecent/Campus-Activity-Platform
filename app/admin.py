"""管理员蓝图：/api/admin/*"""
from flask import Blueprint

from .auth import json_body, require_login
from .errors import ApiError, ok
from .models import Activity, activity_view, activity_views, db

admin_bp = Blueprint("admin", __name__, url_prefix="/api/admin")


def require_admin():
    me = require_login()
    if me.role != "admin":
        raise ApiError(403, "仅管理员可审核")
    return me


@admin_bp.get("/activities/pending")
def pending_activities():
    require_admin()
    items = (
        db.session.query(Activity)
        .filter(Activity.status == "pending")
        .all()
    )
    items.sort(key=lambda a: a.created_at, reverse=True)
    return ok({"items": activity_views(items)})


@admin_bp.post("/activities/<activity_id>/approve")
def approve_activity(activity_id: str):
    require_admin()
    activity = db.session.get(Activity, activity_id)
    if not activity:
        raise ApiError(404, "活动不存在")
    if activity.status != "pending":
        raise ApiError(400, "该活动不在待审核状态")

    activity.status = "active"
    activity.reject_reason = ""
    db.session.commit()
    return ok({"activity": activity_view(activity)})


@admin_bp.post("/activities/<activity_id>/reject")
def reject_activity(activity_id: str):
    require_admin()
    activity = db.session.get(Activity, activity_id)
    if not activity:
        raise ApiError(404, "活动不存在")
    if activity.status != "pending":
        raise ApiError(400, "该活动不在待审核状态")

    reason = str(json_body().get("reason") or "").strip()
    if not reason:
        raise ApiError(400, "请填写驳回理由")
    if len(reason) > 200:
        raise ApiError(400, "驳回理由不能超过 200 字")

    activity.status = "offline"
    activity.reject_reason = reason
    db.session.commit()
    return ok({"activity": activity_view(activity)})
