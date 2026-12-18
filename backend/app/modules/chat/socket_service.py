from collections import OrderedDict
from datetime import datetime, timezone
import logging
from urllib.parse import urlparse
import uuid

import socketio

from app.config.env import settings

logger = logging.getLogger(__name__)

# [SRS/FR-CHAT] Giới hạn bộ nhớ tạm trong RAM theo cơ chế LRU để tránh rò rỉ/OOM
MAX_ROOMS_IN_MEMORY = 200
MAX_HISTORY_PER_ROOM = 50
MAX_ROOM_ID_LENGTH = 100
MAX_SENDER_LENGTH = 100
MAX_CONTENT_LENGTH = 2000
MAX_FILE_URL_LENGTH = 2048
MAX_TIMESTAMP_LENGTH = 64

_room_messages: OrderedDict[str, list[dict[str, object]]] = OrderedDict()
_room_user_sids: dict[tuple[str, str], set[str]] = {}
_sid_room_users: dict[str, set[tuple[str, str]]] = {}

_cors_origins = settings.get_cors_origins()
sio = socketio.AsyncServer(
    async_mode="asgi",
    cors_allowed_origins="*" if "*" in _cors_origins else _cors_origins,
    cors_credentials=("*" not in _cors_origins),
)


def _room_key(room_id: str) -> str:
    """
    Thêm tiền tố nội bộ để roomId từ client không bao giờ đụng với sid của socket
    (trong python-socketio mỗi socket tự nằm trong room trùng tên với sid).
    """
    return f"chat:{room_id}"


def _clean_str(value: object, max_len: int) -> str:
    if isinstance(value, str):
        cleaned = value.strip()
        return cleaned if len(cleaned) <= max_len else ""
    return ""


def _clean_sender_id(value: object) -> str:
    if isinstance(value, (str, int)) and not isinstance(value, bool):
        cleaned = str(value).strip()
        if 0 < len(cleaned) <= MAX_SENDER_LENGTH:
            return cleaned
    return ""


def _is_safe_http_url(url: str) -> bool:
    """Chặn các URL nguy hiểm như javascript:alert(1) bằng cách chỉ nhận http/https."""
    if len(url) > MAX_FILE_URL_LENGTH:
        return False
    parsed = urlparse(url)
    return parsed.scheme in {"http", "https"} and bool(parsed.netloc)


def _save_message_to_memory(room_id: str, message: dict[str, object]) -> None:
    """Lưu tin nhắn vào bộ nhớ tạm LRU (giới hạn số phòng và số tin/phòng)."""
    if room_id in _room_messages:
        history = _room_messages[room_id]
        _room_messages.move_to_end(room_id)
    else:
        if len(_room_messages) >= MAX_ROOMS_IN_MEMORY:
            _room_messages.popitem(last=False)
        history = []
        _room_messages[room_id] = history

    history.append(message)
    if len(history) > MAX_HISTORY_PER_ROOM:
        history.pop(0)


def _validate_message_payload(payload: object) -> tuple[dict[str, object] | None, str | None]:
    """Kiểm tra và chuẩn hóa dữ liệu tin nhắn trước khi phát cho phòng."""
    if not isinstance(payload, dict):
        return None, "Dữ liệu tin nhắn không hợp lệ."

    room_id = _clean_str(payload.get("roomId"), MAX_ROOM_ID_LENGTH)
    sender_id = _clean_sender_id(payload.get("senderId"))
    if not room_id or not sender_id:
        return None, "Tin nhắn cần có đủ roomId và senderId hợp lệ."

    raw_content = payload.get("content")
    if raw_content is not None and not isinstance(raw_content, str):
        return None, "Nội dung tin nhắn (content) phải là chuỗi."
    content = raw_content.strip() if isinstance(raw_content, str) else ""
    if len(content) > MAX_CONTENT_LENGTH:
        return None, f"Nội dung tin nhắn tối đa {MAX_CONTENT_LENGTH} ký tự."

    raw_file_url = payload.get("fileUrl")
    file_url: str | None = None
    if raw_file_url is not None:
        if not isinstance(raw_file_url, str):
            return None, "fileUrl phải là đường dẫn http/https hợp lệ."
        cleaned_url = raw_file_url.strip()
        if cleaned_url:
            if not _is_safe_http_url(cleaned_url):
                return None, "fileUrl phải là đường dẫn http/https hợp lệ."
            file_url = cleaned_url

    if not content and not file_url:
        return None, "Tin nhắn phải có nội dung văn bản (content) hoặc fileUrl."

    raw_sender_name = payload.get("senderName")
    sender_name = (
        raw_sender_name.strip()[:MAX_SENDER_LENGTH]
        if isinstance(raw_sender_name, str) and raw_sender_name.strip()
        else None
    )
    raw_ts = payload.get("timestamp")
    if raw_ts is not None and not isinstance(raw_ts, str):
        return None, "Thời gian tin nhắn (timestamp) phải là chuỗi."
    if isinstance(raw_ts, str) and len(raw_ts.strip()) > MAX_TIMESTAMP_LENGTH:
        return None, f"timestamp tối đa {MAX_TIMESTAMP_LENGTH} ký tự."
    timestamp = (
        raw_ts.strip()
        if isinstance(raw_ts, str) and raw_ts.strip()
        else datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    )

    return {
        "messageId": str(uuid.uuid4()),
        "senderId": sender_id,
        "senderName": sender_name,
        "roomId": room_id,
        "content": content,
        "fileUrl": file_url,
        "timestamp": timestamp,
    }, None


def _track_room_member(room_id: str, sender_id: str, sid: str) -> None:
    if not room_id or not sender_id:
        return
    key = (room_id, sender_id)
    _room_user_sids.setdefault(key, set()).add(sid)
    _sid_room_users.setdefault(sid, set()).add(key)


def _untrack_sid_from_room(sid: str, room_id: str) -> None:
    keys = _sid_room_users.get(sid)
    if not keys:
        return
    for key in [item for item in keys if item[0] == room_id]:
        keys.discard(key)
        sids = _room_user_sids.get(key)
        if sids is not None:
            sids.discard(sid)
            if not sids:
                _room_user_sids.pop(key, None)
    if not keys:
        _sid_room_users.pop(sid, None)


def _untrack_sid_all(sid: str) -> None:
    keys = _sid_room_users.pop(sid, None)
    if not keys:
        return
    for key in keys:
        sids = _room_user_sids.get(key)
        if sids is not None:
            sids.discard(sid)
            if not sids:
                _room_user_sids.pop(key, None)


async def evict_user_from_room(room_id: str, user_id: str) -> int:
    """[OPEN-05] Ngắt các socket của người vừa rời nhóm khỏi phòng chat ngay lập tức."""
    cleaned_room_id = _clean_str(room_id, MAX_ROOM_ID_LENGTH)
    cleaned_user_id = _clean_sender_id(user_id)
    if not cleaned_room_id or not cleaned_user_id:
        return 0

    key = (cleaned_room_id, cleaned_user_id)
    sids = list(_room_user_sids.pop(key, set()))
    if not sids:
        return 0

    room_key = _room_key(cleaned_room_id)
    evicted = 0
    for sid in sids:
        keys = _sid_room_users.get(sid)
        if keys is not None:
            keys.discard(key)
            if not keys:
                _sid_room_users.pop(sid, None)
        try:
            await sio.leave_room(sid, room_key)
            await sio.emit(
                "room_access_revoked",
                {
                    "roomId": cleaned_room_id,
                    "userId": cleaned_user_id,
                    "reason": "LEFT_GROUP",
                },
                to=sid,
            )
            evicted += 1
        except Exception:
            logger.exception("Không thể ngắt socket %s khỏi phòng %s", sid, cleaned_room_id)
    return evicted


@sio.event
async def connect(sid: str, environ: dict[str, object]) -> None:
    logger.info("[Socket.IO] Thiết bị kết nối: %s", sid)


@sio.event
async def disconnect(sid: str) -> None:
    _untrack_sid_all(sid)
    logger.info("[Socket.IO] Thiết bị ngắt kết nối: %s", sid)


@sio.on("join_room")
async def handle_join_room(sid: str, payload: object) -> None:
    """[SRS/FR-CHAT] Sự kiện vào phòng học nhóm theo roomId."""
    if isinstance(payload, str):
        room_id = _clean_str(payload, MAX_ROOM_ID_LENGTH)
        sender_id = ""
        sender_name = None
    elif isinstance(payload, dict):
        room_id = _clean_str(payload.get("roomId"), MAX_ROOM_ID_LENGTH)
        sender_id = _clean_sender_id(payload.get("senderId"))
        raw_name = payload.get("senderName")
        sender_name = (
            raw_name.strip()[:MAX_SENDER_LENGTH]
            if isinstance(raw_name, str) and raw_name.strip()
            else None
        )
    else:
        room_id = ""
        sender_id = ""
        sender_name = None

    if not room_id:
        await sio.emit(
            "chat_error",
            {"message": f"roomId không hợp lệ hoặc vượt quá {MAX_ROOM_ID_LENGTH} ký tự."},
            to=sid,
        )
        return

    room_key = _room_key(room_id)
    await sio.enter_room(sid, room_key)
    _track_room_member(room_id, sender_id, sid)
    logger.info("[Socket.IO] %s đã vào phòng: %s", sid, room_id)

    # Dùng .get() để không cấp phát key rỗng trong bộ nhớ khi chỉ mới join_room
    await sio.emit(
        "joined_room",
        {"roomId": room_id, "history": list(_room_messages.get(room_id, []))},
        to=sid,
    )

    if sender_id:
        await sio.emit(
            "user_joined",
            {
                "roomId": room_id,
                "senderId": sender_id,
                "senderName": sender_name,
                "timestamp": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
            },
            room=room_key,
            skip_sid=sid,
        )


@sio.on("send_message")
async def handle_send_message(sid: str, payload: object) -> None:
    """[SRS/FR-CHAT] Kiểm tra tư cách trong phòng rồi phát receive_message."""
    message_data, error_message = _validate_message_payload(payload)
    if error_message or message_data is None:
        await sio.emit("chat_error", {"message": error_message}, to=sid)
        return

    room_id = str(message_data["roomId"])
    room_key = _room_key(room_id)

    # Bắt buộc socket phải join_room trước mới được gửi tin nhắn vào phòng
    if room_key not in sio.rooms(sid):
        await sio.emit(
            "chat_error",
            {"message": "Bạn chưa tham gia phòng học này."},
            to=sid,
        )
        return

    _save_message_to_memory(room_id, message_data)
    await sio.emit("receive_message", message_data, room=room_key)


@sio.on("typing")
async def handle_typing(sid: str, payload: object) -> None:
    """Phát trạng thái đang gõ cho các thành viên khác đã vào cùng phòng."""
    if not isinstance(payload, dict):
        return

    room_id = _clean_str(payload.get("roomId"), MAX_ROOM_ID_LENGTH)
    sender_id = _clean_sender_id(payload.get("senderId"))
    if not room_id or not sender_id:
        return

    room_key = _room_key(room_id)
    if room_key not in sio.rooms(sid):
        return

    is_typing = payload.get("isTyping")
    if is_typing is None:
        typing_state = True
    elif isinstance(is_typing, bool):
        typing_state = is_typing
    else:
        return

    raw_name = payload.get("senderName")
    sender_name = (
        raw_name.strip()[:MAX_SENDER_LENGTH]
        if isinstance(raw_name, str) and raw_name.strip()
        else None
    )

    await sio.emit(
        "typing",
        {
            "roomId": room_id,
            "senderId": sender_id,
            "senderName": sender_name,
            "isTyping": typing_state,
        },
        room=room_key,
        skip_sid=sid,
    )


@sio.on("leave_room")
async def handle_leave_room(sid: str, payload: object) -> None:
    """Cho phép người dùng rời phòng học nhóm mà không ảnh hưởng room sid nội bộ."""
    if isinstance(payload, str):
        room_id = _clean_str(payload, MAX_ROOM_ID_LENGTH)
    elif isinstance(payload, dict):
        room_id = _clean_str(payload.get("roomId"), MAX_ROOM_ID_LENGTH)
    else:
        room_id = ""

    if room_id:
        _untrack_sid_from_room(sid, room_id)
        await sio.leave_room(sid, _room_key(room_id))
