"""活动浏览、发布、编辑、下架与我的发布（FR-02/03/06）。"""
from datetime import timedelta

import pytest

from app.models import Activity, db, utcnow
from tests.conftest import activity_payload, as_iso, create_approved_activity


def test_list_activities_defaults(client):
    resp = client.get("/api/activities")
    assert resp.status_code == 200
    data = resp.get_json()["data"]
    assert data["total"] == 12
    assert data["page"] == 1
    assert data["pageSize"] == 12
    assert data["totalPages"] == 1
    assert len(data["items"]) == 12
    assert all(item["status"] == "active" for item in data["items"])
    starts = [item["startTime"] for item in data["items"]]
    assert starts == sorted(starts)

    first = data["items"][0]
    for field in (
        "id",
        "title",
        "type",
        "description",
        "startTime",
        "endTime",
        "place",
        "capacity",
        "deadline",
        "status",
        "organizerId",
        "organizerName",
        "rejectReason",
        "createdAt",
        "confirmedCount",
        "waitlistCount",
        "remaining",
    ):
        assert field in first
    assert first["remaining"] == max(0, first["capacity"] - first["confirmedCount"])


def test_list_activities_filter_search_sort(client):
    lecture = client.get("/api/activities?type=lecture").get_json()["data"]
    assert lecture["total"] == 3
    assert all(item["type"] == "lecture" for item in lecture["items"])

    keyword = client.get("/api/activities?keyword=%E8%AE%B2%E5%BA%A7").get_json()["data"]
    assert keyword["total"] == 2
    assert all("讲座" in item["title"] for item in keyword["items"])

    case_insensitive = client.get("/api/activities?keyword=python").get_json()["data"]
    assert case_insensitive["total"] == 1
    assert case_insensitive["items"][0]["id"] == "a5"

    desc = client.get("/api/activities?sort=desc").get_json()["data"]
    starts = [item["startTime"] for item in desc["items"]]
    assert starts == sorted(starts, reverse=True)


def test_list_activities_pagination_and_clamping(client):
    page3 = client.get("/api/activities?pageSize=5&page=3").get_json()["data"]
    assert page3["total"] == 12
    assert page3["totalPages"] == 3
    assert page3["page"] == 3
    assert len(page3["items"]) == 2

    beyond = client.get("/api/activities?pageSize=5&page=99").get_json()["data"]
    assert beyond["page"] == 3

    clamped = client.get("/api/activities?pageSize=100&page=0").get_json()["data"]
    assert clamped["pageSize"] == 50
    assert clamped["page"] == 1


def test_activity_detail_and_not_found(client, login):
    resp = client.get("/api/activities/a1")
    assert resp.status_code == 200
    data = resp.get_json()["data"]
    assert data["id"] == "a1"
    assert data["confirmedCount"] == 2
    assert data["waitlistCount"] == 0
    assert data["remaining"] == 118
    assert data["myRegistration"] is None
    assert "waitlistPosition" not in data

    ended = client.get("/api/activities/a9").get_json()["data"]
    assert ended["status"] == "ended"

    missing = client.get("/api/activities/nope")
    assert missing.status_code == 404
    assert missing.get_json()["message"] == "活动不存在或已删除"

    student = client
    login(student, "student@campus.edu")
    detail = student.get("/api/activities/a1").get_json()["data"]
    assert detail["myRegistration"]["id"] == "r1"
    assert detail["myRegistration"]["status"] == "confirmed"


def test_activity_detail_waitlist_position(client, login):
    chen = client
    login(chen, "chen@campus.edu")
    data = chen.get("/api/activities/a4").get_json()["data"]
    assert data["confirmedCount"] == 12
    assert data["waitlistCount"] == 2
    assert data["remaining"] == 0
    assert data["myRegistration"]["status"] == "waitlist"
    assert data["waitlistPosition"] == 1


def test_create_activity_permissions_and_validation(app, client, login):
    assert client.post("/api/activities", json={}).status_code == 401

    login(client, "student@campus.edu")
    forbidden = client.post("/api/activities", json=activity_payload())
    assert forbidden.status_code == 403
    assert forbidden.get_json()["message"] == "只有组织者可以发布活动"

    organizer = app.test_client()
    login(organizer, "organizer@campus.edu")

    now = utcnow()
    validation_cases = [
        ({"title": ""}, "请填写活动标题"),
        ({"title": "标" * 61}, "标题不能超过 60 个字"),
        ({"type": "unknown"}, "请选择活动类型"),
        ({"place": ""}, "请填写活动地点"),
        ({"description": ""}, "请填写活动简介"),
        ({"startTime": ""}, "请完整填写活动时间"),
        ({"startTime": as_iso(now - timedelta(hours=1))}, "开始时间必须晚于当前时间"),
        ({"endTime": as_iso(now + timedelta(days=1))}, "结束时间必须晚于开始时间"),
        ({"deadline": as_iso(now + timedelta(days=2, hours=1))}, "报名截止时间必须早于活动开始时间"),
        ({"capacity": 0}, "名额必须为正整数"),
        ({"capacity": 1.5}, "名额必须为正整数"),
        ({"capacity": 100001}, "名额数值过大"),
    ]
    for overrides, message in validation_cases:
        resp = organizer.post("/api/activities", json=activity_payload(**overrides))
        assert resp.status_code == 400, (overrides, resp.get_json())
        assert resp.get_json()["message"] == message


def test_create_activity_success_and_datetime_local(app, client, login):
    organizer = app.test_client()
    login(organizer, "organizer@campus.edu")

    resp = organizer.post("/api/activities", json=activity_payload(capacity="2"))
    assert resp.status_code == 200
    activity = resp.get_json()["data"]["activity"]
    assert activity["id"] == "a17"
    assert activity["status"] == "pending"
    assert activity["organizerId"] == "u2"
    assert activity["capacity"] == 2
    assert activity["confirmedCount"] == 0
    assert activity["remaining"] == 2

    public_detail = client.get("/api/activities/a17")
    assert public_detail.status_code == 200
    assert public_detail.get_json()["data"]["status"] == "pending"

    local_payload = activity_payload(
        title="本地时间活动",
        startTime=(utcnow() + timedelta(days=3)).strftime("%Y-%m-%dT%H:%M"),
        endTime=(utcnow() + timedelta(days=3, hours=2)).strftime("%Y-%m-%dT%H:%M"),
        deadline=(utcnow() + timedelta(days=2)).strftime("%Y-%m-%dT%H:%M"),
    )
    local_resp = organizer.post("/api/activities", json=local_payload)
    assert local_resp.status_code == 200
    assert local_resp.get_json()["data"]["activity"]["status"] == "pending"

    listed = client.get("/api/activities").get_json()["data"]
    ids = [item["id"] for item in listed["items"]]
    assert "a17" not in ids


def test_update_activity_rules(app, client, login):
    organizer = app.test_client()
    login(organizer, "organizer@campus.edu")
    admin = app.test_client()
    login(admin, "admin@campus.edu")
    student = app.test_client()
    login(student, "student@campus.edu")

    created = organizer.post("/api/activities", json=activity_payload()).get_json()["data"]["activity"]
    aid = created["id"]

    forbidden = student.put(f"/api/activities/{aid}", json=activity_payload())
    assert forbidden.status_code == 403
    assert forbidden.get_json()["message"] == "只能编辑自己发布的活动"

    ended = organizer.put("/api/activities/a9", json=activity_payload())
    assert ended.status_code == 400
    assert ended.get_json()["message"] == "已结束的活动不可编辑"

    missing = organizer.put("/api/activities/nope", json=activity_payload())
    assert missing.status_code == 404
    assert missing.get_json()["message"] == "活动不存在"

    # 先审核通过，再编辑应重置为 pending 且清空驳回理由
    admin.post(f"/api/admin/activities/{aid}/approve")
    updated_payload = activity_payload(title="已修改活动", capacity=3)
    updated = organizer.put(f"/api/activities/{aid}", json=updated_payload)
    assert updated.status_code == 200
    data = updated.get_json()["data"]["activity"]
    assert data["title"] == "已修改活动"
    assert data["capacity"] == 3
    assert data["status"] == "pending"
    assert data["rejectReason"] == ""


def test_update_capacity_cannot_be_below_confirmed(app, client, login):
    organizer = app.test_client()
    login(organizer, "organizer@campus.edu")
    admin = app.test_client()
    login(admin, "admin@campus.edu")
    student = app.test_client()
    login(student, "student@campus.edu")

    aid = create_approved_activity(organizer, admin, capacity=3)["id"]
    assert student.post(f"/api/activities/{aid}/registrations").status_code == 200
    assert student.post(f"/api/activities/{aid}/registrations").status_code == 409

    # 另一个用户报名，使已确认人数达到 2
    other = app.test_client()
    login(other, "chen@campus.edu")
    assert other.post(f"/api/activities/{aid}/registrations").status_code == 200

    resp = organizer.put(
        f"/api/activities/{aid}", json=activity_payload(capacity=1)
    )
    assert resp.status_code == 400
    assert resp.get_json()["message"] == "名额不能小于已报名人数（当前 2 人）"


def test_offline_activity_rules(app, client, login):
    organizer = app.test_client()
    login(organizer, "organizer@campus.edu")
    student = app.test_client()
    login(student, "student@campus.edu")

    created = organizer.post("/api/activities", json=activity_payload()).get_json()["data"]["activity"]
    aid = created["id"]

    forbidden = student.post(f"/api/activities/{aid}/offline")
    assert forbidden.status_code == 403
    assert forbidden.get_json()["message"] == "只能下架自己发布的活动"

    ended = organizer.post("/api/activities/a9/offline")
    assert ended.status_code == 400
    assert ended.get_json()["message"] == "已结束的活动不可下架"

    ok = organizer.post(f"/api/activities/{aid}/offline")
    assert ok.status_code == 200
    assert ok.get_json()["data"]["activity"]["status"] == "offline"
    assert client.get(f"/api/activities/{aid}").get_json()["data"]["status"] == "offline"


def test_my_activities_list_and_permissions(app, client, login):
    assert client.get("/api/activities/mine").status_code == 401

    login(client, "student@campus.edu")
    forbidden = client.get("/api/activities/mine")
    assert forbidden.status_code == 403
    assert forbidden.get_json()["message"] == "仅组织者可查看"

    organizer = app.test_client()
    login(organizer, "organizer@campus.edu")
    organizer.post("/api/activities", json=activity_payload())
    resp = organizer.get("/api/activities/mine")
    assert resp.status_code == 200
    data = resp.get_json()["data"]
    assert isinstance(data, dict) and isinstance(data["items"], list)
    statuses = {item["status"] for item in data["items"]}
    assert {"pending", "active", "ended", "offline"}.issubset(statuses)
    created = [item["createdAt"] for item in data["items"]]
    assert created == sorted(created, reverse=True)


def test_expired_active_activity_becomes_ended_effectively(app, client, login):
    with app.app_context():
        activity = db.session.get(Activity, "a1")
        activity.end_time = utcnow() - timedelta(minutes=1)
        db.session.commit()

    listed = client.get("/api/activities").get_json()["data"]
    assert "a1" not in [item["id"] for item in listed["items"]]
    detail = client.get("/api/activities/a1").get_json()["data"]
    assert detail["status"] == "ended"

    organizer = app.test_client()
    login(organizer, "organizer@campus.edu")
    assert organizer.put("/api/activities/a1", json=activity_payload()).status_code == 400
    assert organizer.post("/api/activities/a1/offline").status_code == 400
