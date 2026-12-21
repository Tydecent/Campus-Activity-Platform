"""管理员审核接口（FR-08）。"""
from tests.conftest import activity_payload


def test_pending_activities_permissions_and_order(app, client, login):
    assert client.get("/api/admin/activities/pending").status_code == 401

    login(client, "student@campus.edu")
    forbidden = client.get("/api/admin/activities/pending")
    assert forbidden.status_code == 403
    assert forbidden.get_json()["message"] == "仅管理员可审核"

    organizer = app.test_client()
    login(organizer, "organizer@campus.edu")
    assert organizer.get("/api/admin/activities/pending").status_code == 403

    admin = app.test_client()
    login(admin, "admin@campus.edu")
    resp = admin.get("/api/admin/activities/pending")
    assert resp.status_code == 200
    data = resp.get_json()["data"]
    assert isinstance(data, dict) and isinstance(data["items"], list)
    ids = [item["id"] for item in data["items"]]
    assert {"a10", "a11"}.issubset(ids)
    assert all(item["status"] == "pending" for item in data["items"])
    created = [item["createdAt"] for item in data["items"]]
    assert created == sorted(created, reverse=True)


def test_approve_activity_rules(app, login):
    organizer = app.test_client()
    login(organizer, "organizer@campus.edu")
    admin = app.test_client()
    login(admin, "admin@campus.edu")
    student = app.test_client()
    login(student, "student@campus.edu")

    aid = organizer.post("/api/activities", json=activity_payload()).get_json()["data"]["activity"]["id"]

    forbidden = student.post(f"/api/admin/activities/{aid}/approve")
    assert forbidden.status_code == 403

    missing = admin.post("/api/admin/activities/nope/approve")
    assert missing.status_code == 404
    assert missing.get_json()["message"] == "活动不存在"

    ok = admin.post(f"/api/admin/activities/{aid}/approve")
    assert ok.status_code == 200
    activity = ok.get_json()["data"]["activity"]
    assert activity["status"] == "active"
    assert activity["rejectReason"] == ""

    again = admin.post(f"/api/admin/activities/{aid}/approve")
    assert again.status_code == 400
    assert again.get_json()["message"] == "该活动不在待审核状态"

    listed = student.get("/api/activities").get_json()["data"]
    assert aid in [item["id"] for item in listed["items"]]


def test_reject_activity_rules_and_reason_visible_to_organizer(app, login):
    organizer = app.test_client()
    login(organizer, "organizer@campus.edu")
    admin = app.test_client()
    login(admin, "admin@campus.edu")
    student = app.test_client()
    login(student, "student@campus.edu")

    aid = organizer.post("/api/activities", json=activity_payload()).get_json()["data"]["activity"]["id"]

    forbidden = student.post(f"/api/admin/activities/{aid}/reject", json={"reason": "x"})
    assert forbidden.status_code == 403

    missing = admin.post("/api/admin/activities/nope/reject", json={"reason": "x"})
    assert missing.status_code == 404

    empty = admin.post(f"/api/admin/activities/{aid}/reject", json={})
    assert empty.status_code == 400
    assert empty.get_json()["message"] == "请填写驳回理由"

    too_long = admin.post(
        f"/api/admin/activities/{aid}/reject", json={"reason": "理" * 201}
    )
    assert too_long.status_code == 400
    assert too_long.get_json()["message"] == "驳回理由不能超过 200 字"

    ok = admin.post(
        f"/api/admin/activities/{aid}/reject",
        json={"reason": "活动时间与已有讲座冲突，请调整后重新提交"},
    )
    assert ok.status_code == 200
    activity = ok.get_json()["data"]["activity"]
    assert activity["status"] == "offline"
    assert activity["rejectReason"] == "活动时间与已有讲座冲突，请调整后重新提交"

    # 驳回理由在组织者「我的发布」中可见
    mine = organizer.get("/api/activities/mine").get_json()["data"]["items"]
    target = [item for item in mine if item["id"] == aid][0]
    assert target["status"] == "offline"
    assert target["rejectReason"] == "活动时间与已有讲座冲突，请调整后重新提交"

    again = admin.post(f"/api/admin/activities/{aid}/reject", json={"reason": "again"})
    assert again.status_code == 400
    assert again.get_json()["message"] == "该活动不在待审核状态"


def test_rejected_activity_can_be_edited_and_resubmitted(app, login):
    organizer = app.test_client()
    login(organizer, "organizer@campus.edu")
    admin = app.test_client()
    login(admin, "admin@campus.edu")

    # a10 种子数据为待审核，直接驳回后由组织者编辑重提
    assert admin.post(
        "/api/admin/activities/a10/reject", json={"reason": "时间安排不合理"}
    ).status_code == 200

    updated = organizer.put(
        "/api/activities/a10",
        json=activity_payload(title="待审核：编程马拉松（修订）", capacity=60),
    )
    assert updated.status_code == 200
    activity = updated.get_json()["data"]["activity"]
    assert activity["status"] == "pending"
    assert activity["rejectReason"] == ""

    pending_ids = [
        item["id"]
        for item in admin.get("/api/admin/activities/pending").get_json()["data"]["items"]
    ]
    assert "a10" in pending_ids

    approved = admin.post("/api/admin/activities/a10/approve")
    assert approved.status_code == 200
    assert approved.get_json()["data"]["activity"]["status"] == "active"
