"""健康探测、静态托管与统一错误信封。"""
import pytest

from app import PUBLIC_DIR

requires_public = pytest.mark.skipif(
    not PUBLIC_DIR.exists(),
    reason="当前分支未包含 public/ 前端目录（由前端分支提供）",
)


def test_health_envelope_without_auth(client):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.get_json() == {
        "code": 0,
        "message": "ok",
        "data": {"ok": True},
    }


@requires_public
@pytest.mark.parametrize(
    "path",
    [
        "/",
        "/index.html",
        "/activity.html",
        "/auth.html",
        "/my.html",
        "/manage.html",
        "/assets/js/api.js",
        "/assets/js/constants.js",
        "/assets/css/style.css",
    ],
)
def test_public_static_resources_are_served(client, path):
    resp = client.get(path)
    assert resp.status_code == 200


@requires_public
def test_root_serves_index_page(client):
    resp = client.get("/")
    assert resp.status_code == 200
    text = resp.get_data(as_text=True)
    assert "校园活动平台" in text
    assert "assets/js/api.js" in text


def test_unknown_api_returns_json_404_envelope(client):
    resp = client.get("/api/not-exist")
    assert resp.status_code == 404
    body = resp.get_json()
    assert body["code"] == 404
    assert body["data"] is None
    assert body["message"]
    assert "Traceback" not in resp.get_data(as_text=True)


def test_wrong_method_on_api_returns_json_405_envelope(client):
    resp = client.post("/api/health")
    assert resp.status_code == 405
    body = resp.get_json()
    assert body["code"] == 405
    assert body["data"] is None
    assert body["message"] == "请求方法不允许"
