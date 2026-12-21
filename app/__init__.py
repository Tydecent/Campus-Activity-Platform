"""Flask 应用工厂。"""
from pathlib import Path

from flask import Flask, jsonify, send_from_directory
from sqlalchemy import event

from .config import BASE_DIR, Config
from .errors import ok, register_error_handlers
from .models import db

PUBLIC_DIR = BASE_DIR / "public"


def _configure_sqlite(engine) -> None:
    """SQLite 写事务使用 BEGIN IMMEDIATE，保证并发报名不超员。"""
    if engine.dialect.name != "sqlite":
        return

    @event.listens_for(engine, "connect")
    def _sqlite_on_connect(dbapi_connection, connection_record):
        dbapi_connection.isolation_level = None
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA busy_timeout=15000")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()

    @event.listens_for(engine, "begin")
    def _sqlite_on_begin(conn):
        conn.exec_driver_sql("BEGIN IMMEDIATE")


def create_app(config_object=None) -> Flask:
    app = Flask(
        __name__,
        static_folder=str(PUBLIC_DIR),
        static_url_path="",
    )
    app.config.from_object(Config)
    if config_object is not None:
        if isinstance(config_object, dict):
            app.config.update(config_object)
        else:
            app.config.from_object(config_object)
    app.json.ensure_ascii = False
    Config.ensure_directories()

    db.init_app(app)
    with app.app_context():
        _configure_sqlite(db.engine)

    register_error_handlers(app)

    from .activities import activities_bp
    from .admin import admin_bp
    from .auth import auth_bp
    from .registrations import registrations_bp

    app.register_blueprint(auth_bp)
    app.register_blueprint(activities_bp)
    app.register_blueprint(registrations_bp)
    app.register_blueprint(admin_bp)

    @app.get("/api/health")
    def health():
        return ok({"ok": True})

    @app.get("/")
    def index():
        return send_from_directory(str(PUBLIC_DIR), "index.html")

    with app.app_context():
        db.create_all()
        from .seed import seed_if_empty

        seed_if_empty()

    return app
