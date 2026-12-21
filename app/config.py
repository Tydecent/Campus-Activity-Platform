"""应用配置。"""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DB_PATH = BASE_DIR / "instance" / "campus.db"


class Config:
    SECRET_KEY = os.environ.get(
        "SECRET_KEY", "campus-activity-platform-dev-secret-key-change-me"
    )

    SQLALCHEMY_DATABASE_URI = os.environ.get(
        "DATABASE_URL", f"sqlite:///{DEFAULT_DB_PATH}"
    )
    SQLALCHEMY_TRACK_MODIFICATIONS = False

    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = "Lax"
    SESSION_COOKIE_PATH = "/"

    @staticmethod
    def ensure_directories() -> None:
        if not os.environ.get("DATABASE_URL"):
            DEFAULT_DB_PATH.parent.mkdir(parents=True, exist_ok=True)
