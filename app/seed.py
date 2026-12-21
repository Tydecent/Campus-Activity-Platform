"""演示种子数据：与 public/assets/js/store.js 的 seed() 保持一致。"""
from datetime import timedelta

from werkzeug.security import generate_password_hash

from .models import Activity, Registration, User, db, utcnow


def seed_if_empty() -> None:
    """数据库为空时写入演示数据。"""
    if db.session.query(User.id).first() is not None:
        return

    now = utcnow()
    H = timedelta(hours=1)
    D = timedelta(days=1)

    def at(offset: timedelta):
        return now + offset

    password_hash = generate_password_hash("12345678")

    users = [
        User(
            id="u1",
            name="林小溪",
            student_id="2023010101",
            email="student@campus.edu",
            password_hash=password_hash,
            role="student",
            created_at=at(-20 * D),
        ),
        User(
            id="u2",
            name="周组织",
            student_id="2022010202",
            email="organizer@campus.edu",
            password_hash=password_hash,
            role="organizer",
            created_at=at(-20 * D),
        ),
        User(
            id="u3",
            name="平台管理员",
            student_id="A0001",
            email="admin@campus.edu",
            password_hash=password_hash,
            role="admin",
            created_at=at(-20 * D),
        ),
        User(
            id="u4",
            name="陈同学",
            student_id="2023010303",
            email="chen@campus.edu",
            password_hash=password_hash,
            role="student",
            created_at=at(-10 * D),
        ),
        User(
            id="u5",
            name="李同学",
            student_id="2023010404",
            email="li@campus.edu",
            password_hash=password_hash,
            role="student",
            created_at=at(-10 * D),
        ),
    ]

    def activity(
        aid,
        title,
        atype,
        description,
        start,
        end,
        place,
        capacity,
        deadline,
        status,
        created,
    ):
        return Activity(
            id=aid,
            title=title,
            type=atype,
            description=description,
            start_time=start,
            end_time=end,
            place=place,
            capacity=capacity,
            deadline=deadline,
            status=status,
            organizer_id="u2",
            reject_reason="",
            created_at=created,
        )

    activities = [
        activity(
            "a1",
            "人工智能与就业趋势讲座",
            "lecture",
            "邀请行业专家分享 AI 技术发展现状与未来就业方向，涵盖大模型应用、智能体工程等热点话题，适合各年级同学参加，现场设有互动问答环节。",
            at(3 * D),
            at(3 * D + 2 * H),
            "图书馆报告厅",
            120,
            at(2 * D),
            "active",
            at(-5 * D),
        ),
        activity(
            "a2",
            "秋季校园篮球赛",
            "sports",
            "院系篮球对抗赛，采用小组循环加淘汰赛制，欢迎各院系组队报名，也欢迎同学到场加油。",
            at(6 * D),
            at(6 * D + 4 * H),
            "东区篮球场",
            30,
            at(4 * D),
            "active",
            at(-4 * D),
        ),
        activity(
            "a3",
            "社区图书馆志愿服务",
            "volunteer",
            "协助社区图书馆整理图书、引导读者、维护阅览秩序，服务时长可计入志愿时长。",
            at(2 * D),
            at(2 * D + 3 * H),
            "江北社区图书馆",
            15,
            at(1 * D),
            "active",
            at(-3 * D),
        ),
        activity(
            "a4",
            "摄影社外拍活动",
            "club",
            "摄影社组织校园秋色外拍，新手也可参加，现场有器材使用讲解与构图分享。",
            at(8 * D),
            at(8 * D + 3 * H),
            "校园银杏大道",
            12,
            at(6 * D),
            "active",
            at(-3 * D),
        ),
        activity(
            "a5",
            "Python 入门工作坊",
            "lecture",
            "面向零基础同学的两小时工作坊，带你完成第一个 Python 小项目，需自带笔记本电脑。",
            at(10 * D),
            at(10 * D + 2 * H),
            "计算机楼 302",
            40,
            at(7 * D),
            "active",
            at(-2 * D),
        ),
        activity(
            "a6",
            "校园歌手大赛初赛",
            "sports",
            "一年一度的校园歌手大赛，初赛现场打分，晋级选手将参加决赛展演。",
            at(12 * D),
            at(12 * D + 3 * H),
            "大学生活动中心",
            60,
            at(10 * D),
            "active",
            at(-2 * D),
        ),
        activity(
            "a7",
            "环保主题志愿清扫",
            "volunteer",
            "组织志愿者清理校园及周边河道垃圾，倡导绿色出行，提供手套与垃圾袋。",
            at(5 * D),
            at(5 * D + 2 * H),
            "校园北门集合",
            25,
            at(3 * D),
            "active",
            at(-1 * D),
        ),
        activity(
            "a8",
            "辩论社招新宣讲",
            "club",
            "辩论社年度招新宣讲会，介绍社团活动、训练安排与选拔流程。",
            at(7 * D),
            at(7 * D + timedelta(hours=1, minutes=30)),
            "文科楼 105",
            50,
            at(5 * D),
            "active",
            at(-1 * D),
        ),
        activity(
            "a13",
            "高校心理健康讲座",
            "lecture",
            "心理咨询中心邀请专家带来压力管理与情绪调节主题讲座，欢迎同学们参加。",
            at(4 * D),
            at(4 * D + 2 * H),
            "教学楼 A101",
            100,
            at(3 * D),
            "active",
            at(-3 * D),
        ),
        activity(
            "a14",
            "羽毛球友谊赛",
            "sports",
            "院系羽毛球混合双打友谊赛，提供场地与羽毛球，请自备球拍。",
            at(9 * D),
            at(9 * D + 3 * H),
            "体育馆 2 号场",
            24,
            at(7 * D),
            "active",
            at(-2 * D),
        ),
        activity(
            "a15",
            "博物馆志愿讲解员培训",
            "volunteer",
            "面向志愿者的讲解员培训课程，内容包括讲解技巧与展品知识。",
            at(11 * D),
            at(11 * D + 3 * H),
            "城市博物馆",
            20,
            at(9 * D),
            "active",
            at(-2 * D),
        ),
        activity(
            "a16",
            "动漫社作品分享会",
            "club",
            "动漫社成员作品展示与交流，欢迎对插画、动画感兴趣的同学参加。",
            at(13 * D),
            at(13 * D + 2 * H),
            "艺术楼 201",
            45,
            at(11 * D),
            "active",
            at(-1 * D),
        ),
        activity(
            "a9",
            "已结束的书法展",
            "club",
            "书画社年度书法作品展，展出社员优秀作品。",
            at(-3 * D),
            at(-3 * D + 4 * H),
            "艺术楼展厅",
            80,
            at(-5 * D),
            "ended",
            at(-10 * D),
        ),
        activity(
            "a10",
            "待审核：编程马拉松",
            "lecture",
            "24 小时编程马拉松，组队完成创意项目并现场答辩。",
            at(15 * D),
            at(15 * D + 24 * H),
            "创新创业中心",
            60,
            at(13 * D),
            "pending",
            at(-1 * D),
        ),
        activity(
            "a11",
            "待审核：冬日读书会",
            "club",
            "读书会分享近期阅读书目，参与者可自由交流阅读心得。",
            at(9 * D),
            at(9 * D + 2 * H),
            "图书馆三楼研讨室",
            20,
            at(7 * D),
            "pending",
            at(-1 * D),
        ),
        activity(
            "a12",
            "已下架：旧活动示例",
            "sports",
            "这是一个被组织者下架的活动示例。",
            at(2 * D),
            at(2 * D + 2 * H),
            "体育场",
            40,
            at(1 * D),
            "offline",
            at(-8 * D),
        ),
    ]

    def reg(rid, aid, uid, status, created):
        return Registration(
            id=rid,
            activity_id=aid,
            user_id=uid,
            status=status,
            created_at=created,
            cancelled_at=None,
            promoted_at=None,
        )

    registrations = [
        # a1：已报 2 人
        reg("r1", "a1", "u1", "confirmed", at(-2 * D)),
        reg("r2", "a1", "u4", "confirmed", at(timedelta(days=-1, hours=-19, minutes=-12))),
        # a4 名额 12：填满 12 人 + 2 名候补
        reg("r10", "a4", "u1", "confirmed", at(-2.5 * D)),
    ]
    guest_idx = 0
    while sum(1 for r in registrations if r.activity_id == "a4" and r.status == "confirmed") < 12:
        guest_idx += 1
        registrations.append(
            reg(
                f"r4c{guest_idx}",
                "a4",
                f"u_guest_{guest_idx}",
                "confirmed",
                at(-2 * D + timedelta(minutes=guest_idx)),
            )
        )
    registrations.append(reg("r4w1", "a4", "u4", "waitlist", at(-1.5 * D)))
    registrations.append(reg("r4w2", "a4", "u5", "waitlist", at(-1.2 * D)))
    # a3 已有 3 人
    registrations.append(reg("r31", "a3", "u4", "confirmed", at(-2 * D)))
    registrations.append(reg("r32", "a3", "u5", "confirmed", at(-1.6 * D)))
    registrations.append(reg("r33", "a3", "u_guest_31", "confirmed", at(-1.1 * D)))

    db.session.add_all(users)
    db.session.add_all(activities)
    db.session.add_all(registrations)
    db.session.commit()
