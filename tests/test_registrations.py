"""报名、取消、候补递补与名单接口（FR-04/05/07）。"""
from datetime import timedelta

from app.models import Activity, db, utcnow
from tests.conftest import (
    activity_payload,
    as_iso,
    create_approved_activity,
    register_user,
)


def _clients_after_login(app, login):
    organizer = app.test_client()
    login(organizer, "organizer@campus.edu")
    admin = app.test_client()
    login(admin, "admin@campus.edu")
    student = app.test_client()
    login(student, "student@campus.edu")
    return organizer, admin, student


def test_create_registration_auth_and_state_errors(app, client, login):
    assert client.post("/api/activities/a1/registrations").status_code == 401

    organizer, admin, student = _clients_after_login(app, login)
    missing = student.post("/api/activities/nope/registrations")
    assert missing.status_code == 404
    assert missing.get_json()["message"] == "活动不存在"

    pending = student.post("/api/activities/a11/registrations")
    assert pending.status_code == 400
    assert pending.get_json()["message"] == "活动当前不可报名"

    ended = student.post("/api/activities/a9/registrations")
    assert ended.status_code == 400
    assert ended.get_json()["message"] == "活动当前不可报名"

    past_deadline = activity_payload(
        title="已截止活动",
        deadline=as_iso(utcnow() - timedelta(hours=1)),
    )
    aid = create_approved_activity(organizer, admin, **past_deadline)["id"]
    closed = student.post(f"/api/activities/{aid}/registrations")
    assert closed.status_code == 400
    assert closed.get_json()["message"] == "报名已截止"


def test_duplicate_registration_conflicts(client, login):
    login(client, "student@campus.edu")
    confirmed = client.post("/api/activities/a1/registrations")
    assert confirmed.status_code == 409
    assert confirmed.get_json()["message"] == "你已报名该活动"

    chen = client.application.test_client()
    login(chen, "chen@campus.edu")
    waitlist = chen.post("/api/activities/a4/registrations")
    assert waitlist.status_code == 409
    assert waitlist.get_json()["message"] == "你已在候补队列中"


def test_register_confirmed_waitlist_and_positions(app, login):
    _, _, student = _clients_after_login(app, login)
    resp = student.post("/api/activities/a3/registrations")
    assert resp.status_code == 200
    data = resp.get_json()["data"]
    assert data["waitlist"] is False
    assert data["registration"]["status"] == "confirmed"
    assert data["registration"]["name"] == "林小溪"
    assert data["registration"]["studentId"] == "2023010101"
    assert data["registration"]["email"] == "student@campus.edu"
    assert data["activity"]["confirmedCount"] == 4

    newcomer = app.test_client()
    register_user(newcomer, "t1@campus.edu")
    full = newcomer.post("/api/activities/a4/registrations")
    assert full.status_code == 200
    data = full.get_json()["data"]
    assert data["waitlist"] is True
    assert data["registration"]["status"] == "waitlist"
    assert data["activity"]["waitlistCount"] == 3
    waitlist_reg_id = data["registration"]["id"]

    detail = newcomer.get("/api/activities/a4").get_json()["data"]
    assert detail["myRegistration"]["status"] == "waitlist"
    assert detail["waitlistPosition"] == 3

    cancel = newcomer.delete(f"/api/registrations/{waitlist_reg_id}")
    assert cancel.status_code == 200
    cancel_data = cancel.get_json()["data"]
    assert cancel_data["ok"] is True
    assert cancel_data["promoted"] is None
    assert cancel_data["activity"]["waitlistCount"] == 2


def test_cancel_registration_permissions_and_errors(app, client, login):
    organizer, admin, student = _clients_after_login(app, login)
    assert client.delete("/api/registrations/r1").status_code == 401

    forbidden = student.delete("/api/registrations/r4w1")
    assert forbidden.status_code == 403
    assert forbidden.get_json()["message"] == "只能取消自己的报名"

    missing = student.delete("/api/registrations/nope")
    assert missing.status_code == 404
    assert missing.get_json()["message"] == "报名记录不存在"

    # student 取消自己在 a3 的报名后再次取消
    reg = student.post("/api/activities/a3/registrations").get_json()["data"]["registration"]
    assert student.delete(f"/api/registrations/{reg['id']}").status_code == 200
    again = student.delete(f"/api/registrations/{reg['id']}")
    assert again.status_code == 400
    assert again.get_json()["message"] == "该报名已取消"

    # 管理员可以取消他人报名
    admin_cancel = admin.delete("/api/registrations/r2")
    assert admin_cancel.status_code == 200


def test_cancel_after_deadline_blocked(app, login):
    organizer = app.test_client()
    login(organizer, "organizer@campus.edu")
    admin = app.test_client()
    login(admin, "admin@campus.edu")
    student = app.test_client()
    login(student, "student@campus.edu")

    aid = create_approved_activity(organizer, admin)["id"]
    reg = student.post(f"/api/activities/{aid}/registrations").get_json()["data"]["registration"]

    with app.app_context():
        activity = db.session.get(Activity, aid)
        activity.deadline = utcnow() - timedelta(minutes=1)
        db.session.commit()

    resp = student.delete(f"/api/registrations/{reg['id']}")
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "报名截止后不可取消"


def test_cancel_confirmed_auto_promotes_earliest_waitlist(app, login):
    student = app.test_client()
    login(student, "student@campus.edu")
    # a4：r10 为 u1 的正式报名；r4w1（u4）早于 r4w2（u5）排队
    resp = student.delete("/api/registrations/r10")
    assert resp.status_code == 200
    data = resp.get_json()["data"]
    assert data["ok"] is True
    assert data["promoted"]["id"] == "r4w1"
    assert data["promoted"]["userId"] == "u4"
    assert data["promoted"]["status"] == "confirmed"
    assert data["activity"]["confirmedCount"] == 12
    assert data["activity"]["waitlistCount"] == 1

    chen = app.test_client()
    login(chen, "chen@campus.edu")
    detail = chen.get("/api/activities/a4").get_json()["data"]
    assert detail["myRegistration"]["id"] == "r4w1"
    assert detail["myRegistration"]["status"] == "confirmed"


def test_promote_registration_rules_and_success(app, login):
    organizer = app.test_client()
    login(organizer, "organizer@campus.edu")
    admin = app.test_client()
    login(admin, "admin@campus.edu")
    student = app.test_client()
    login(student, "student@campus.edu")

    aid = create_approved_activity(organizer, admin, capacity=1)["id"]
    first = app.test_client()
    login(first, "student@campus.edu")
    assert first.post(f"/api/activities/{aid}/registrations").status_code == 200

    second = app.test_client()
    register_user(second, "t2@campus.edu", name="候补同学", student_id="2026000002")
    wait = second.post(f"/api/activities/{aid}/registrations")
    wait_reg = wait.get_json()["data"]["registration"]
    assert wait_reg["status"] == "waitlist"

    forbidden = first.post(f"/api/registrations/{wait_reg['id']}/promote")
    assert forbidden.status_code == 403
    assert forbidden.get_json()["message"] == "只能操作自己发布的活动"

    missing = organizer.post("/api/registrations/nope/promote")
    assert missing.status_code == 404

    non_wait = organizer.post("/api/registrations/r1/promote")
    assert non_wait.status_code == 400
    assert non_wait.get_json()["message"] == "该记录不是候补状态"

    full = organizer.post(f"/api/registrations/{wait_reg['id']}/promote")
    assert full.status_code == 400
    assert full.get_json()["message"] == "名额已满，无法转为正式"

    # 扩容后重新审核，再手动递补
    assert organizer.put(
        f"/api/activities/{aid}", json=activity_payload(capacity=2)
    ).status_code == 200
    assert admin.post(f"/api/admin/activities/{aid}/approve").status_code == 200

    ok = organizer.post(f"/api/registrations/{wait_reg['id']}/promote")
    assert ok.status_code == 200
    data = ok.get_json()["data"]
    assert data["ok"] is True
    assert data["registration"]["status"] == "confirmed"


def test_promote_blocked_when_activity_ended(app, login):
    organizer = app.test_client()
    login(organizer, "organizer@campus.edu")
    admin = app.test_client()
    login(admin, "admin@campus.edu")
    first = app.test_client()
    login(first, "student@campus.edu")

    aid = create_approved_activity(organizer, admin, capacity=1)["id"]
    assert first.post(f"/api/activities/{aid}/registrations").status_code == 200
    second = app.test_client()
    register_user(second, "t2@campus.edu", name="候补同学", student_id="2026000002")
    wait_reg = second.post(f"/api/activities/{aid}/registrations").get_json()["data"]["registration"]

    with app.app_context():
        activity = db.session.get(Activity, aid)
        activity.end_time = utcnow() - timedelta(minutes=1)
        db.session.commit()

    resp = organizer.post(f"/api/registrations/{wait_reg['id']}/promote")
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "活动已结束，名单只读"


def test_my_registrations_shape_and_sorting(app, login):
    student = app.test_client()
    assert student.get("/api/registrations/mine").status_code == 401
    login(student, "student@campus.edu")

    # 制造一条已取消记录
    reg = student.post("/api/activities/a3/registrations").get_json()["data"]["registration"]
    assert student.delete(f"/api/registrations/{reg['id']}").status_code == 200

    resp = student.get("/api/registrations/mine")
    assert resp.status_code == 200
    data = resp.get_json()["data"]
    assert isinstance(data, dict) and isinstance(data["items"], list)
    items = data["items"]
    assert len(items) >= 3
    for item in items:
        for field in ("id", "status", "createdAt", "cancelledAt", "activity"):
            assert field in item
        assert isinstance(item["activity"], dict)
        assert "title" in item["activity"]
        assert "startTime" in item["activity"]

    created = [item["createdAt"] for item in items]
    assert created == sorted(created, reverse=True)
    cancelled = [item for item in items if item["status"] == "cancelled"]
    assert len(cancelled) == 1
    assert cancelled[0]["cancelledAt"] is not None
    confirmed = [item for item in items if item["status"] == "confirmed"]
    assert confirmed and all(item["cancelledAt"] is None for item in confirmed)


def test_roster_fields_counts_order_and_permissions(app, login):
    organizer = app.test_client()
    login(organizer, "organizer@campus.edu")
    admin = app.test_client()
    login(admin, "admin@campus.edu")
    student = app.test_client()
    login(student, "student@campus.edu")

    assert student.get("/api/activities/a4/registrations").status_code == 403
    assert organizer.get("/api/activities/nope/registrations").status_code == 404

    resp = organizer.get("/api/activities/a4/registrations")
    assert resp.status_code == 200
    data = resp.get_json()["data"]
    assert data["activity"]["id"] == "a4"
    items = data["items"]
    assert len(items) == 14  # 12 confirmed + 2 waitlist
    assert len([r for r in items if r["status"] == "confirmed"]) == 12
    assert len([r for r in items if r["status"] == "waitlist"]) == 2
    for item in items:
        for field in (
            "id",
            "activityId",
            "userId",
            "status",
            "createdAt",
            "name",
            "studentId",
            "email",
        ):
            assert field in item
    created = [item["createdAt"] for item in items]
    assert created == sorted(created)

    assert admin.get("/api/activities/a4/registrations").status_code == 200


def test_roster_and_cancel_require_login(client):
    assert client.get("/api/activities/a4/registrations").status_code == 401
    assert client.delete("/api/registrations/r1").status_code == 401
