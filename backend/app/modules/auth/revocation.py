from collections import OrderedDict
import hashlib
import threading
import time

# Bộ nhớ thu hồi JWT sau khi gọi POST /api/auth/logout (thread-safe, tự dọn token hết hạn)
_MAX_REVOKED_TOKENS = 10_000
_revocation_lock = threading.Lock()
_revoked_tokens: OrderedDict[str, float] = OrderedDict()


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _prune_expired_locked(now_ts: float) -> None:
    expired_keys = [key for key, exp in _revoked_tokens.items() if exp <= now_ts]
    for key in expired_keys:
        _revoked_tokens.pop(key, None)


def revoke_token(token: str, exp_timestamp: float) -> None:
    """Đánh dấu một JWT đã bị thu hồi cho đến khi quá hạn exp."""
    cleaned = token.strip()
    if not cleaned:
        return
    now_ts = time.time()
    if exp_timestamp <= now_ts:
        return
    token_hash = _hash_token(cleaned)
    with _revocation_lock:
        _prune_expired_locked(now_ts)
        _revoked_tokens[token_hash] = float(exp_timestamp)
        _revoked_tokens.move_to_end(token_hash)
        while len(_revoked_tokens) > _MAX_REVOKED_TOKENS:
            _revoked_tokens.popitem(last=False)


def is_token_revoked(token: str) -> bool:
    """Kiểm tra JWT đã bị thu hồi qua /api/auth/logout hay chưa."""
    cleaned = token.strip()
    if not cleaned:
        return False
    token_hash = _hash_token(cleaned)
    now_ts = time.time()
    with _revocation_lock:
        exp = _revoked_tokens.get(token_hash)
        if exp is None:
            return False
        if exp <= now_ts:
            _revoked_tokens.pop(token_hash, None)
            return False
        return True


def clear_revoked_tokens() -> None:
    """Dùng cho test dọn trạng thái."""
    with _revocation_lock:
        _revoked_tokens.clear()
