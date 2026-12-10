import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.exceptions import AppError

logger = logging.getLogger(__name__)


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def handle_app_error(_request: Request, error: AppError) -> JSONResponse:
        return JSONResponse(
            status_code=error.status_code,
            content={
                "success": False,
                "errorCode": error.error_code,
                "message": error.message,
            },
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        _request: Request,
        error: RequestValidationError,
    ) -> JSONResponse:
        details = [
            {
                "field": ".".join(str(part) for part in item["loc"]),
                "message": item["msg"],
                "type": item["type"],
            }
            for item in error.errors(include_url=False)
        ]
        return JSONResponse(
            status_code=400,
            content={
                "success": False,
                "errorCode": "INVALID_REQUEST",
                "message": "Dữ liệu gửi lên không hợp lệ.",
                "details": details,
            },
        )

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_error(
        _request: Request,
        error: StarletteHTTPException,
    ) -> JSONResponse:
        if error.status_code == 404:
            error_code = "ROUTE_NOT_FOUND"
            message = "Không tìm thấy API."
        else:
            error_code = "HTTP_ERROR"
            message = "Không thể xử lý yêu cầu."

        return JSONResponse(
            status_code=error.status_code,
            content={"success": False, "errorCode": error_code, "message": message},
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(_request: Request, error: Exception) -> JSONResponse:
        logger.error(
            "Unhandled API error",
            exc_info=(type(error), error, error.__traceback__),
        )
        return JSONResponse(
            status_code=500,
            content={
                "success": False,
                "errorCode": "INTERNAL_SERVER_ERROR",
                "message": "Đã xảy ra lỗi hệ thống.",
            },
        )
