from collections import defaultdict
from datetime import datetime, timezone
import logging
import uuid

import socketio

from app.config.env import settings

logger = logging.getLogger(__name__)

# Lưu tạm tối đa 50 tin nhắn gần nhất mỗi phòng trong RAM để tiện test
MAX_HISTORY_PER_ROOM = 50
_room_messages: dict[str, list[dict[str, object]]] = defaultdict(list)

# Khởi tạo Socket.IO AsyncServer chạy ở chế độ ASGI để gắn chung cổng với FastAPI
cors_origins = "*" if settings.cors_origin == "*" else [
    origin.strip() for origin in settings.cors_origin.split(",") if origin.strip()
]

sio = socketio.AsyncServer(
    async_mode="asgi",
    cors_allowed_origins=cors_origins,
)


def _save_message_to_memory(room_id: str, message: dict[str, object]) -> None:
    """Lưu tin nhắn vào bộ nhớ tạm của phòng (giới hạn 50 tin gần nhất)."""
    history = _room_messages[room_id]
    history.append(message)
    if len(history) > MAX_HISTORY_PER_ROOM:
        history.pop(0)


@sio.event
async def connect(sid: str, environ: dict[str, object]) -> None:
    logger.info("[Socket.IO] Thiết bị kết nối: %s", sid)


@sio.event
async def disconnect(sid: str) -> None:
    logger.info("[Socket.IO] Thiết bị ngắt kết nối: %s", sid)


@sio.on("join_room")
async def handle_join_room(sid: str, payload: object) -> None:
    """Sự kiện vào phòng học nhóm theo roomId."""
    if isinstance(payload, str):
        room_id = payload.strip()
        sender_id = None
        sender_name = None
    elif isinstance(payload, dict):
        raw_room = payload.get("roomId")
        room_id = raw_room.strip() if isinstance(raw_room, str) else ""
        sender_id = payload.get("senderId")
        sender_name = payload.get("senderName")
    else:
        room_id = ""
        sender_id = None
        sender_name = None

    if not room_id:
        await sio.emit(
            "chat_error",
            {"message": "Thiếu roomId khi tham gia phòng học nhóm."},
            to=sid,
        )
        return

    await sio.enter_room(sid, room_id)
    logger.info("[Socket.IO] %s đã vào phòng: %s", sid, room_id)

    # Gửi xác nhận cho chính người vừa vào kèm lịch sử tin nhắn gần đây
    await sio.emit(
        "joined_room",
        {"roomId": room_id, "history": list(_room_messages[room_id])},
        to=sid,
    )

    if sender_id:
        await sio.emit(
            "user_joined",
            {
                "roomId": room_id,
                "senderId": str(sender_id),
                "senderName": sender_name,
                "timestamp": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
            },
            room=room_id,
            skip_sid=sid,
        )


@sio.on("send_message")
async def handle_send_message(sid: str, payload: object) -> None:
    """Nhận tin nhắn từ client rồi phát sự kiện receive_message cho cả phòng."""
    if not isinstance(payload, dict):
        await sio.emit(
            "chat_error",
            {"message": "Dữ liệu tin nhắn không hợp lệ."},
            to=sid,
        )
        return

    raw_room_id = payload.get("roomId")
    sender_id = payload.get("senderId")
    raw_content = payload.get("content")
    raw_file_url = payload.get("fileUrl")
    timestamp = payload.get("timestamp")

    room_id = raw_room_id.strip() if isinstance(raw_room_id, str) else ""
    content = raw_content.strip() if isinstance(raw_content, str) else ""
    file_url = raw_file_url.strip() if isinstance(raw_file_url, str) and raw_file_url.strip() else None

    if not room_id or not sender_id:
        await sio.emit(
            "chat_error",
            {"message": "Tin nhắn cần có đủ roomId và senderId."},
            to=sid,
        )
        return

    if not content and not file_url:
        await sio.emit(
            "chat_error",
            {"message": "Tin nhắn phải có nội dung văn bản (content) hoặc fileUrl."},
            to=sid,
        )
        return

    message_data: dict[str, object] = {
        "messageId": str(uuid.uuid4()),
        "senderId": str(sender_id),
        "roomId": room_id,
        "content": content,
        "fileUrl": file_url,
        "timestamp": (
            timestamp
            if isinstance(timestamp, str) and timestamp.strip()
            else datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        ),
    }

    _save_message_to_memory(room_id, message_data)

    # Phát tin nhắn cho toàn bộ thành viên trong phòng (bao gồm cả người gửi)
    await sio.emit("receive_message", message_data, room=room_id)


@sio.on("typing")
async def handle_typing(sid: str, payload: object) -> None:
    """Phát trạng thái đang gõ cho các thành viên khác trong cùng phòng."""
    if not isinstance(payload, dict):
        return

    raw_room_id = payload.get("roomId")
    sender_id = payload.get("senderId")
    room_id = raw_room_id.strip() if isinstance(raw_room_id, str) else ""

    if not room_id or not sender_id:
        return

    is_typing = payload.get("isTyping")
    await sio.emit(
        "typing",
        {
            "roomId": room_id,
            "senderId": str(sender_id),
            "senderName": payload.get("senderName"),
            "isTyping": True if is_typing is None else bool(is_typing),
        },
        room=room_id,
        skip_sid=sid,
    )


@sio.on("leave_room")
async def handle_leave_room(sid: str, payload: object) -> None:
    """Cho phép người dùng rời phòng học nhóm."""
    if isinstance(payload, str):
        room_id = payload.strip()
    elif isinstance(payload, dict) and isinstance(payload.get("roomId"), str):
        room_id = payload["roomId"].strip()
    else:
        room_id = ""

    if room_id:
        await sio.leave_room(sid, room_id)
