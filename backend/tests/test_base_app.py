from fastapi.testclient import TestClient
from pydantic import ValidationError
import pytest

from app.config.env import Settings
from app.main import fastapi_app


def test_settings_requires_jwt_secret_key(monkeypatch: pytest.MonkeyPatch) -> None:
    """Bắt buộc phải cấu hình JWT_SECRET_KEY hợp lệ ở mọi môi trường."""
    monkeypatch.delenv("JWT_SECRET_KEY", raising=False)
    monkeypatch.delenv("JWT_SECRET", raising=False)
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            app_env="development",
            database_url="postgresql://user:pass@localhost:5432/db",
        )

    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            app_env="development",
            database_url="postgresql://user:pass@localhost:5432/db",
            jwt_secret_key="replace-with-64-char-hex-secret-from-openssl-rand-hex-32",
        )


def test_health_endpoint() -> None:
    with TestClient(fastapi_app) as client:
        res = client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


def test_request_validation_error_returns_400_details() -> None:
    """Kiểm tra error_handler xử lý RequestValidationError không lỗi include_url."""
    with TestClient(fastapi_app) as client:
        res = client.post(
            "/api/auth/register",
            json={"email": "not-an-email", "full_name": "", "password": "123"},
        )
    assert res.status_code == 400
    body = res.json()
    assert body["success"] is False
    assert body["errorCode"] == "INVALID_REQUEST"
    assert isinstance(body["details"], list)
    assert len(body["details"]) >= 1
    assert {"field", "message", "type"} <= set(body["details"][0].keys())


def test_storage_upload_route_is_mounted_without_empty_path_error() -> None:
    """Kiểm tra POST /api/upload chặn 401 khi chưa đăng nhập và từ chối file sai định dạng khi đã auth."""
    from app.modules.auth.dependencies import get_current_user

    with TestClient(fastapi_app) as client:
        unauth_res = client.post(
            "/api/upload",
            files={"file": ("note.txt", b"hello", "text/plain")},
        )
    assert unauth_res.status_code == 401

    fastapi_app.dependency_overrides[get_current_user] = lambda: {
        "id": "00000000-0000-0000-0000-000000000001",
        "role": "Student",
        "status": "Active",
    }
    try:
        with TestClient(fastapi_app) as client:
            res = client.post(
                "/api/upload",
                files={"file": ("note.txt", b"hello", "text/plain")},
            )
    finally:
        fastapi_app.dependency_overrides.pop(get_current_user, None)
    assert res.status_code == 400
    assert res.json()["success"] is False
