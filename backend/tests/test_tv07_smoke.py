import asyncio
import socket
import threading
import time

from fastapi.testclient import TestClient
import socketio
import uvicorn

from app.main import app, fastapi_app
from app.middlewares.upload_security import has_valid_magic_bytes


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def test_http_endpoints() -> None:
    with TestClient(fastapi_app) as client:
        # 1. Health check
        health_res = client.get("/health")
        assert health_res.status_code == 200
        assert health_res.json() == {"status": "ok"}
        print("✓ GET /health passed")

        # 2. Auth route vẫn tồn tại và báo 503 sạch sẽ khi chưa bật PostgreSQL
        auth_res = client.post(
            "/api/auth/resend-otp",
            json={"email": "test@student.hcmus.edu.vn"},
        )
        assert auth_res.status_code == 503
        assert auth_res.json()["errorCode"] == "DATABASE_UNAVAILABLE"
        print("✓ Auth route preserved (returns 503 without DB)")

        # 3. GET /api/students/profile/1
        get_res = client.get("/api/students/profile/1")
        assert get_res.status_code == 200
        original_student = get_res.json()["data"]
        assert original_student["id"] == "1"
        print("✓ GET /api/students/profile/1 passed")

        # 4. GET unknown student -> 404
        not_found_res = client.get("/api/students/profile/unknown-999")
        assert not_found_res.status_code == 404
        print("✓ GET /api/students/profile/:id (404) passed")

        # 5. PUT validation: empty fullName -> 400
        bad_name_res = client.put(
            "/api/students/profile/1",
            json={"fullName": "   "},
        )
        assert bad_name_res.status_code == 400
        print("✓ PUT profile empty fullName validation passed")

        # 6. PUT validation: invalid avatarUrl -> 400
        bad_url_res = client.put(
            "/api/students/profile/1",
            json={"fullName": "Nguyễn Minh Tuấn", "avatarUrl": "not-a-valid-url"},
        )
        assert bad_url_res.status_code == 400
        print("✓ PUT profile invalid avatarUrl validation passed")

        # 7. PUT valid profile update & restore
        update_res = client.put(
            "/api/students/profile/1",
            json={
                "fullName": "Nguyễn Minh Tuấn (Updated)",
                "studentCode": original_student["studentCode"],
                "major": original_student["major"],
                "academicYear": original_student["academicYear"],
                "bio": "Đang test cập nhật hồ sơ",
                "avatarUrl": "https://example.com/avatar.png",
                "skills": ["Python", "FastAPI", "Socket.IO"],
            },
        )
        assert update_res.status_code == 200
        assert update_res.json()["data"]["fullName"] == "Nguyễn Minh Tuấn (Updated)"
        assert update_res.json()["data"]["skills"] == ["Python", "FastAPI", "Socket.IO"]

        # Restore original data
        client.put("/api/students/profile/1", json=original_student)
        print("✓ PUT /api/students/profile/1 update & restore passed")

        # 8. Upload security middleware checks
        # 8a. Reject .txt
        txt_res = client.post(
            "/api/upload",
            files={"file": ("note.txt", b"hello", "text/plain")},
        )
        assert txt_res.status_code == 400
        print("✓ POST /api/upload rejects .txt passed")

        # 8b. Reject spoofed .jpg
        spoof_res = client.post(
            "/api/upload",
            files={"file": ("fake.jpg", b"#!/bin/sh\nrm -rf", "image/jpeg")},
        )
        assert spoof_res.status_code == 400
        print("✓ POST /api/upload rejects spoofed magic bytes passed")

        # 8c. Reject >5MB file -> 413
        big_data = b"\x89PNG" + b"\x00" * (5 * 1024 * 1024)
        big_res = client.post(
            "/api/upload",
            files={"file": ("big.png", big_data, "image/png")},
        )
        assert big_res.status_code == 413
        print("✓ POST /api/upload rejects >5MB file passed")

        # 8d. Magic bytes checks for all 5 allowed types
        assert has_valid_magic_bytes(b"\xff\xd8\xff\xe0", ".jpg")
        assert has_valid_magic_bytes(b"\x89PNG\r\n\x1a\n", ".png")
        assert has_valid_magic_bytes(b"RIFF1234WEBP", ".webp")
        assert has_valid_magic_bytes(b"%PDF-1.7", ".pdf")
        assert has_valid_magic_bytes(b"PK\x03\x04test", ".docx")
        print("✓ Magic-byte validation for jpg/png/webp/pdf/docx passed")


async def test_socketio_realtime() -> None:
    port = _find_free_port()
    config = uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning")
    server = uvicorn.Server(config)

    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()

    # Wait until server is ready
    for _ in range(50):
        if server.started:
            break
        await asyncio.sleep(0.1)

    assert server.started, "Uvicorn server did not start in time"
    base_url = f"http://127.0.0.1:{port}"

    client_a = socketio.AsyncClient()
    client_b = socketio.AsyncClient()

    joined_a = asyncio.Event()
    joined_b = asyncio.Event()
    typing_received: dict[str, object] = {}
    typing_event = asyncio.Event()
    msg_a_data: dict[str, object] = {}
    msg_b_data: dict[str, object] = {}
    msg_a_event = asyncio.Event()
    msg_b_event = asyncio.Event()

    @client_a.on("joined_room")
    async def on_joined_a(_data: object) -> None:
        joined_a.set()

    @client_b.on("joined_room")
    async def on_joined_b(_data: object) -> None:
        joined_b.set()

    @client_b.on("typing")
    async def on_typing_b(data: dict[str, object]) -> None:
        typing_received.update(data)
        typing_event.set()

    @client_a.on("receive_message")
    async def on_msg_a(data: dict[str, object]) -> None:
        msg_a_data.update(data)
        msg_a_event.set()

    @client_b.on("receive_message")
    async def on_msg_b(data: dict[str, object]) -> None:
        msg_b_data.update(data)
        msg_b_event.set()

    try:
        await client_a.connect(base_url, transports=["websocket"])
        await client_b.connect(base_url, transports=["websocket"])

        await client_a.emit("join_room", {"roomId": "room-math-101", "senderId": "sv1"})
        await client_b.emit("join_room", {"roomId": "room-math-101", "senderId": "sv2"})
        await asyncio.wait_for(asyncio.gather(joined_a.wait(), joined_b.wait()), timeout=5)

        await client_a.emit(
            "typing",
            {
                "roomId": "room-math-101",
                "senderId": "sv1",
                "senderName": "Minh Tuấn",
                "isTyping": True,
            },
        )
        await asyncio.wait_for(typing_event.wait(), timeout=5)
        assert typing_received["senderId"] == "sv1"
        assert typing_received["isTyping"] is True

        await client_a.emit(
            "send_message",
            {
                "senderId": "sv1",
                "roomId": "room-math-101",
                "content": "Chào mọi người, mình gửi tài liệu ôn tập!",
                "fileUrl": "https://res.cloudinary.com/demo/raw/upload/test.pdf",
                "timestamp": "2026-12-10T10:30:00.000Z",
            },
        )
        await asyncio.wait_for(asyncio.gather(msg_a_event.wait(), msg_b_event.wait()), timeout=5)
        assert msg_a_data["content"] == "Chào mọi người, mình gửi tài liệu ôn tập!"
        assert msg_b_data["fileUrl"] == "https://res.cloudinary.com/demo/raw/upload/test.pdf"
        assert msg_b_data["roomId"] == "room-math-101"
        print("✓ Socket.IO join_room, typing, send_message, receive_message passed")
    finally:
        await client_a.disconnect()
        await client_b.disconnect()
        server.should_exit = True
        thread.join(timeout=5)


if __name__ == "__main__":
    test_http_endpoints()
    asyncio.run(test_socketio_realtime())
    print("\nALL PYTHON FASTAPI + SOCKET.IO SMOKE TESTS PASSED!")
