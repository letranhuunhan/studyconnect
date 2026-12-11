from datetime import datetime, timezone
import json
from pathlib import Path
from threading import Lock

from app.exceptions import AppError
from app.modules.students.schemas import StudentProfileUpdateRequest

DATA_FILE_PATH = Path(__file__).resolve().parents[2] / "data" / "students.json"

# Bộ nhớ tạm trong RAM đồng bộ với file JSON để test chạy ngay chưa cần DB thật
_student_store: dict[str, dict[str, object]] = {}
_store_lock = Lock()


def load_students_from_file() -> None:
    """Đọc dữ liệu hồ sơ sinh viên từ file JSON vào RAM khi server khởi động."""
    with _store_lock:
        if not DATA_FILE_PATH.exists():
            DATA_FILE_PATH.parent.mkdir(parents=True, exist_ok=True)
            DATA_FILE_PATH.write_text("[]", encoding="utf-8")
            _student_store.clear()
            return

        raw = DATA_FILE_PATH.read_text(encoding="utf-8")
        data = json.loads(raw)
        if isinstance(data, list):
            _student_store.clear()
            for item in data:
                if isinstance(item, dict) and item.get("id"):
                    _student_store[str(item["id"])] = item


def _save_students_to_file() -> None:
    """Ghi toàn bộ hồ sơ từ RAM xuống file JSON để giữ dữ liệu sau khi restart."""
    DATA_FILE_PATH.parent.mkdir(parents=True, exist_ok=True)
    DATA_FILE_PATH.write_text(
        json.dumps(list(_student_store.values()), ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


# Nạp dữ liệu mẫu ngay khi module được import
load_students_from_file()


def get_profile_by_id(student_id: str) -> dict[str, object]:
    """Lấy thông tin hồ sơ sinh viên theo ID, báo lỗi 404 nếu chưa có."""
    with _store_lock:
        profile = _student_store.get(str(student_id))

    if profile is None:
        raise AppError(
            404,
            "STUDENT_NOT_FOUND",
            f"Không tìm thấy hồ sơ sinh viên với ID: {student_id}",
        )
    return profile


def update_profile_by_id(
    student_id: str,
    payload: StudentProfileUpdateRequest,
) -> dict[str, object]:
    """
    Cập nhật thông tin hồ sơ sinh viên theo ID
    (nếu ID chưa tồn tại sẽ tự tạo mới để tiện test).
    """
    key = str(student_id)
    with _store_lock:
        existing = _student_store.get(key, {"id": key})
        updated: dict[str, object] = {
            "id": key,
            "fullName": payload.fullName,
            "studentCode": (
                payload.studentCode
                if payload.studentCode is not None
                else existing.get("studentCode", "")
            ),
            "major": (
                payload.major
                if payload.major is not None
                else existing.get("major", "")
            ),
            "academicYear": (
                payload.academicYear
                if payload.academicYear is not None
                else existing.get("academicYear", "")
            ),
            "bio": (
                payload.bio
                if payload.bio is not None
                else existing.get("bio", "")
            ),
            "avatarUrl": (
                payload.avatarUrl
                if payload.avatarUrl is not None
                else existing.get("avatarUrl", "")
            ),
            "skills": (
                payload.skills
                if payload.skills is not None
                else existing.get("skills", [])
            ),
            "updatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        }
        _student_store[key] = updated
        _save_students_to_file()
        return updated
