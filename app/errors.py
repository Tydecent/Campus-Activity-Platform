"""统一响应封装与错误处理。"""
from flask import current_app, jsonify, request
from werkzeug.exceptions import HTTPException


class ApiError(Exception):
    """业务错误，携带 HTTP 状态码/业务 code 与中文提示语。"""

    def __init__(self, code: int, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


def ok(data=None, message: str = "ok"):
    """成功响应：HTTP 200，code=0，data 始终携带。"""
    return jsonify({"code": 0, "message": message, "data": data}), 200


def fail(code: int, message: str):
    """失败响应：HTTP 状态码与 code 一致，data 为 null。"""
    return jsonify({"code": code, "message": message, "data": None}), code


def register_error_handlers(app) -> None:
    @app.errorhandler(ApiError)
    def handle_api_error(err: ApiError):
        return fail(err.code, err.message)

    @app.errorhandler(HTTPException)
    def handle_http_exception(err: HTTPException):
        if request.path == "/api" or request.path.startswith("/api/"):
            code = err.code or 500
            messages = {
                400: "请求参数错误",
                401: "请先登录",
                403: "无权限访问",
                404: "接口不存在",
                405: "请求方法不允许",
            }
            return fail(code, messages.get(code, "请求失败"))
        return err

    @app.errorhandler(Exception)
    def handle_unexpected_exception(err: Exception):
        current_app.logger.exception("Unhandled server error: %s", err)
        return fail(500, "服务器内部错误")
