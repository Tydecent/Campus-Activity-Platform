"""pytest 公共夹具与测试辅助函数。"""
from datetime import datetime, timedelta, timezone

import pytest

from app import create_app

DEFAULT_PASSWORD = "12345678"


@pytest.fixture()
def app(tmp_path):
    """每个测试使用独立的 SQLite 文件与全新种子数据。"""
    db_path = tmp_path / "campus-test.db"
    application = create_app(
        {
            "TESTING": True,
            "SECRET_KEY": "test-secret-key",
            "SQLALCHEMY_DATABASE_URI": f"sqlite:///{db_path}",
        }
    )
    yield application


@pytest.fixture()
def client(app):
    return app.test_client()


@pytest.fixture()
def login():
    """返回登录辅助函数：login(client, email, password='12345678')。"""

    def _login(client, email, password=DEFAULT_PASSWORD):
        resp = client.post(
            "/api/auth/login", json={"email": email, "password": password}
        )
        assert resp.status_code == 200, resp.get_json()
        return resp.get_json()["data"]["user"]

    return _login


def as_iso(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def activity_payload(**overrides) -> dict:
    """生成一份合法的新活动请求体，可覆盖任意字段。"""
    now = datetime.now(timezone.utc)
    start = now + timedelta(days=2)
    payload = {
        "title": "接口测试活动",
        "type": "lecture",
        "place": "测试地点",
        "description": "测试简介",
        "startTime": as_iso(start),
        "endTime": as_iso(start + timedelta(hours=2)),
        "deadline": as_iso(now + timedelta(days=1)),
        "capacity": 2,
    }
    payload.update(overrides)
    return payload


def register_user(
    client,
    email,
    name="测试同学",
    student_id="2026000001",
    password=DEFAULT_PASSWORD,
):
    return client.post(
        "/api/auth/register",
        json={
            "name": name,
            "studentId": student_id,
            "email": email,
            "password": password,
        },
    )


def create_approved_activity(organizer, admin, **overrides):
    """组织者发布并由管理员审核通过，返回活动数据。"""
    resp = organizer.post("/api/activities", json=activity_payload(**overrides))
    assert resp.status_code == 200, resp.get_json()
    activity = resp.get_json()["data"]["activity"]
    resp = admin.post(f"/api/admin/activities/{activity['id']}/approve")
    assert resp.status_code == 200, resp.get_json()
    return resp.get_json()["data"]["activity"]
