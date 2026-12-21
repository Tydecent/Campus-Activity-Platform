"""认证蓝图：/api/auth/*"""
import re

from flask import Blueprint, request, session
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from werkzeug.security import check_password_hash, generate_password_hash

from .errors import ApiError, ok
from .models import User, db, next_id, user_view, utcnow

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")

EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def json_body() -> dict:
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def current_user():
    uid = session.get("user_id")
    if not uid:
        return None
    return db.session.get(User, uid)


def require_login() -> User:
    user = current_user()
    if not user:
        raise ApiError(401, "请先登录")
    return user


@auth_bp.post("/register")
def register():
    payload = json_body()
    name = str(payload.get("name") or "").strip()
    student_id = str(payload.get("studentId") or "").strip()
    email = str(payload.get("email") or "").strip().lower()
    password = str(payload.get("password") or "")

    if not name:
        raise ApiError(400, "请填写姓名")
    if len(name) > 20:
        raise ApiError(400, "姓名不能超过 20 个字")
    if not student_id:
        raise ApiError(400, "请填写学号")
    if len(student_id) > 30:
        raise ApiError(400, "学号格式不正确")
    if not EMAIL_RE.match(email):
        raise ApiError(400, "邮箱格式不正确")
    if len(password) < 8:
        raise ApiError(400, "密码不能少于 8 位")
    if len(password) > 64:
        raise ApiError(400, "密码过长")

    existing = (
        db.session.query(User)
        .filter(func.lower(User.email) == email)
        .first()
    )
    if existing:
        raise ApiError(409, "该邮箱已注册，请直接登录")

    user = User(
        id=next_id(User, "u"),
        name=name,
        student_id=student_id,
        email=email,
        password_hash=generate_password_hash(password),
        role="student",
        created_at=utcnow(),
    )
    db.session.add(user)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        raise ApiError(409, "该邮箱已注册，请直接登录")

    session.clear()
    session["user_id"] = user.id
    return ok({"user": user_view(user)})


@auth_bp.post("/login")
def login():
    payload = json_body()
    email = str(payload.get("email") or "").strip().lower()
    password = str(payload.get("password") or "")
    if not email or not password:
        raise ApiError(400, "请输入邮箱和密码")

    user = (
        db.session.query(User)
        .filter(func.lower(User.email) == email)
        .first()
    )
    if not user or not check_password_hash(user.password_hash, password):
        raise ApiError(401, "邮箱或密码不正确")

    session.clear()
    session["user_id"] = user.id
    return ok({"user": user_view(user)})


@auth_bp.post("/logout")
def logout():
    require_login()
    session.clear()
    return ok({"ok": True})


@auth_bp.get("/me")
def me():
    user = current_user()
    return ok(user_view(user))
