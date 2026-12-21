"""并发报名不超员（FR-04 验收标准）。"""
import threading

from tests.conftest import create_approved_activity, register_user


def test_concurrent_registrations_never_oversell(app):
    organizer = app.test_client()
    assert organizer.post(
        "/api/auth/login",
        json={"email": "organizer@campus.edu", "password": "12345678"},
    ).status_code == 200
    admin = app.test_client()
    assert admin.post(
        "/api/auth/login",
        json={"email": "admin@campus.edu", "password": "12345678"},
    ).status_code == 200

    # 名额 2，4 个用户同时抢
    activity = create_approved_activity(organizer, admin, capacity=2)
    aid = activity["id"]

    clients = []
    for i in range(4):
        c = app.test_client()
        resp = register_user(
            c,
            f"concurrent{i}@campus.edu",
            name=f"并发同学{i + 1}",
            student_id=f"20260002{i}",
        )
        assert resp.status_code == 200, resp.get_json()
        clients.append(c)

    barrier = threading.Barrier(len(clients))
    results = [None] * len(clients)

    def worker(index):
        barrier.wait()
        results[index] = clients[index].post(f"/api/activities/{aid}/registrations")

    threads = [
        threading.Thread(target=worker, args=(i,)) for i in range(len(clients))
    ]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    assert all(resp.status_code == 200 for resp in results), [
        (resp.status_code, resp.get_json()) for resp in results
    ]
    statuses = sorted(
        resp.get_json()["data"]["registration"]["status"] for resp in results
    )
    assert statuses == ["confirmed", "confirmed", "waitlist", "waitlist"]

    detail = app.test_client().get(f"/api/activities/{aid}").get_json()["data"]
    assert detail["confirmedCount"] == 2
    assert detail["waitlistCount"] == 2
    assert detail["remaining"] == 0
