"""端到端验收流程：注册登录 → 发布 → 审核驳回 → 重提 → 通过 → 报名/取消 → 名单。"""
from tests.conftest import activity_payload, register_user


def test_full_student_organizer_admin_workflow(app):
    # 1. 学生注册并保持会话（FR-01）
    student = app.test_client()
    reg = register_user(student, "newstudent@campus.edu", name="新同学", student_id="2026000150")
    assert reg.status_code == 200
    assert reg.get_json()["data"]["user"]["role"] == "student"
    assert student.get("/api/auth/me").get_json()["data"]["email"] == "newstudent@campus.edu"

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

    # 2. 组织者发布活动 → pending，列表不可见（FR-06）
    created = organizer.post(
        "/api/activities",
        json=activity_payload(title="端到端测试活动", capacity=1),
    )
    assert created.status_code == 200
    aid = created.get_json()["data"]["activity"]["id"]
    assert created.get_json()["data"]["activity"]["status"] == "pending"
    public_list = app.test_client().get("/api/activities").get_json()["data"]
    assert aid not in [item["id"] for item in public_list["items"]]

    # 3. 管理员驳回并填写理由，组织者可见（FR-08）
    rejected = admin.post(
        f"/api/admin/activities/{aid}/reject",
        json={"reason": "活动时间与已有讲座冲突，请调整后重新提交"},
    )
    assert rejected.status_code == 200
    assert rejected.get_json()["data"]["activity"]["status"] == "offline"
    mine = organizer.get("/api/activities/mine").get_json()["data"]["items"]
    target = [item for item in mine if item["id"] == aid][0]
    assert target["rejectReason"] == "活动时间与已有讲座冲突，请调整后重新提交"

    # 4. 组织者编辑重提 → pending → 管理员通过 → 列表可见
    edited = organizer.put(
        f"/api/activities/{aid}",
        json=activity_payload(title="端到端测试活动（修订）", capacity=1),
    )
    assert edited.status_code == 200
    assert edited.get_json()["data"]["activity"]["status"] == "pending"
    assert edited.get_json()["data"]["activity"]["rejectReason"] == ""

    approved = admin.post(f"/api/admin/activities/{aid}/approve")
    assert approved.status_code == 200
    assert approved.get_json()["data"]["activity"]["status"] == "active"
    public_list = app.test_client().get("/api/activities").get_json()["data"]
    assert aid in [item["id"] for item in public_list["items"]]

    # 5. 学生报名（正式 + 候补）与详情状态（FR-04）
    first = student.post(f"/api/activities/{aid}/registrations")
    assert first.status_code == 200
    assert first.get_json()["data"]["registration"]["status"] == "confirmed"
    reg_id = first.get_json()["data"]["registration"]["id"]

    second_student = app.test_client()
    register_user(second_student, "newstudent2@campus.edu", name="候补同学", student_id="2026000151")
    second_wait = second_student.post(f"/api/activities/{aid}/registrations")
    assert second_wait.status_code == 200
    assert second_wait.get_json()["data"]["waitlist"] is True
    second_wait_id = second_wait.get_json()["data"]["registration"]["id"]

    third_student = app.test_client()
    register_user(third_student, "newstudent3@campus.edu", name="候补二号", student_id="2026000152")
    wait = third_student.post(f"/api/activities/{aid}/registrations")
    assert wait.status_code == 200
    assert wait.get_json()["data"]["waitlist"] is True
    wait_id = wait.get_json()["data"]["registration"]["id"]

    detail = third_student.get(f"/api/activities/{aid}").get_json()["data"]
    assert detail["myRegistration"]["status"] == "waitlist"
    assert detail["waitlistPosition"] == 2
    assert detail["confirmedCount"] == 1
    assert detail["waitlistCount"] == 2
    assert detail["remaining"] == 0

    # 6. 我的报名分组数据（FR-05）
    my = student.get("/api/registrations/mine").get_json()["data"]["items"]
    target_reg = [item for item in my if item["id"] == reg_id][0]
    assert target_reg["status"] == "confirmed"
    assert target_reg["activity"]["id"] == aid

    # 7. 组织者查看名单（FR-07），字段齐全可导出 CSV
    roster = organizer.get(f"/api/activities/{aid}/registrations")
    assert roster.status_code == 200
    roster_data = roster.get_json()["data"]
    assert roster_data["activity"]["title"] == "端到端测试活动（修订）"
    by_id = {item["id"]: item for item in roster_data["items"]}
    assert by_id[reg_id]["name"] == "新同学"
    assert by_id[reg_id]["studentId"] == "2026000150"
    assert by_id[reg_id]["email"] == "newstudent@campus.edu"
    assert by_id[reg_id]["status"] == "confirmed"
    assert by_id[second_wait_id]["status"] == "waitlist"
    assert by_id[wait_id]["status"] == "waitlist"

    # 8. 学生取消正式报名 → 最早候补自动递补
    cancelled = student.delete(f"/api/registrations/{reg_id}")
    assert cancelled.status_code == 200
    promoted = cancelled.get_json()["data"]["promoted"]
    assert promoted is not None
    assert promoted["id"] == second_wait_id
    assert promoted["userId"] == second_student.get("/api/auth/me").get_json()["data"]["id"]
    assert promoted["status"] == "confirmed"

    # 9. 取消后我的报名包含已取消记录
    my = student.get("/api/registrations/mine").get_json()["data"]["items"]
    target_reg = [item for item in my if item["id"] == reg_id][0]
    assert target_reg["status"] == "cancelled"
    assert target_reg["cancelledAt"] is not None
