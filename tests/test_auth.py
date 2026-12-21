"""认证接口：注册、登录、退出、当前用户与会话保持（FR-01）。"""
import pytest
from werkzeug.security import check_password_hash

from app.models import User, db
from tests.conftest import DEFAULT_PASSWORD, register_user


def test_me_returns_null_when_logged_out(client):
    resp = client.get("/api/auth/me")
    assert resp.status_code == 200
    assert resp.get_json() == {"code": 0, "message": "ok", "data": None}


@pytest.mark.parametrize(
    "payload,message",
    [
        ({"studentId": "1", "email": "a@b.c", "password": DEFAULT_PASSWORD}, "请填写姓名"),
        ({"name": "名" * 21, "studentId": "1", "email": "a@b.c", "password": DEFAULT_PASSWORD}, "姓名不能超过 20 个字"),
        ({"name": "新同学", "email": "a@b.c", "password": DEFAULT_PASSWORD}, "请填写学号"),
        ({"name": "新同学", "studentId": "1" * 31, "email": "a@b.c", "password": DEFAULT_PASSWORD}, "学号格式不正确"),
        ({"name": "新同学", "studentId": "1", "email": "not-an-email", "password": DEFAULT_PASSWORD}, "邮箱格式不正确"),
        ({"name": "新同学", "studentId": "1", "email": "a@b.c", "password": "1234567"}, "密码不能少于 8 位"),
        ({"name": "新同学", "studentId": "1", "email": "a@b.c", "password": "x" * 65}, "密码过长"),
    ],
)
def test_register_validation(client, payload, message):
    resp = client.post("/api/auth/register", json=payload)
    assert resp.status_code == 400
    body = resp.get_json()
    assert body == {"code": 400, "message": message, "data": None}


def test_register_auto_login_and_password_is_hashed(app, client):
    resp = register_user(client, "t1@campus.edu")
    assert resp.status_code == 200
    data = resp.get_json()["data"]
    user = data["user"]
    assert user["id"] == "u6"
    assert user["role"] == "student"
    assert user["email"] == "t1@campus.edu"
    assert "passwordHash" not in user

    me = client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.get_json()["data"]["id"] == "u6"

    with app.app_context():
        stored = db.session.get(User, "u6")
        assert stored.email == "t1@campus.edu"
        assert stored.password_hash != DEFAULT_PASSWORD
        assert stored.password_hash != "cap::" + DEFAULT_PASSWORD
        assert check_password_hash(stored.password_hash, DEFAULT_PASSWORD)


def test_register_duplicate_email_case_insensitive(client):
    assert register_user(client, "dup@campus.edu").status_code == 200
    resp = register_user(client, "DUP@CAMPUS.EDU", student_id="2026000002")
    assert resp.status_code == 409
    assert resp.get_json() == {
        "code": 409,
        "message": "该邮箱已注册，请直接登录",
        "data": None,
    }


def test_default_account_login_case_insensitive(client):
    resp = client.post(
        "/api/auth/login",
        json={"email": "STUDENT@CAMPUS.EDU", "password": DEFAULT_PASSWORD},
    )
    assert resp.status_code == 200
    user = resp.get_json()["data"]["user"]
    assert user["id"] == "u1"
    assert user["role"] == "student"
    assert "passwordHash" not in user


def test_login_validation_and_wrong_password(client):
    empty = client.post("/api/auth/login", json={"email": "", "password": ""})
    assert empty.status_code == 400
    assert empty.get_json()["message"] == "请输入邮箱和密码"

    wrong = client.post(
        "/api/auth/login",
        json={"email": "student@campus.edu", "password": "wrong-password"},
    )
    assert wrong.status_code == 401
    assert wrong.get_json()["message"] == "邮箱或密码不正确"

    missing = client.post(
        "/api/auth/login",
        json={"email": "no-such@campus.edu", "password": DEFAULT_PASSWORD},
    )
    assert missing.status_code == 401


def test_logout_destroys_session(client):
    assert client.post(
        "/api/auth/login",
        json={"email": "student@campus.edu", "password": DEFAULT_PASSWORD},
    ).status_code == 200
    assert client.get("/api/auth/me").get_json()["data"]["id"] == "u1"

    resp = client.post("/api/auth/logout")
    assert resp.status_code == 200
    assert resp.get_json() == {"code": 0, "message": "ok", "data": {"ok": True}}
    assert client.get("/api/auth/me").get_json()["data"] is None

    again = client.post("/api/auth/logout")
    assert again.status_code == 401
    assert again.get_json()["message"] == "请先登录"
