import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import useGroupChatSocket from "../hooks/useGroupChatSocket";
import {
  deleteGroupMessage,
  fetchGroupMessages,
  getRemainingDeleteSeconds,
  sendGroupMessage,
} from "../services/groupChatApi";

const ROLE_LABELS = { Leader: "Trưởng nhóm", ViceLeader: "Phó nhóm" };
const ACCESS_ERRORS = ["NOT_GROUP_MEMBER", "GROUP_NOT_ACCESSIBLE"];
const STATUS_LABELS = {
  online: "Trực tuyến",
  connecting: "Đang kết nối...",
  offline: "Đang kết nối lại...",
};

const getId = (m) => String(m?.messageId ?? m?.message_id ?? m?.id ?? "");
const getSenderId = (m) => String(m?.senderId ?? m?.sender_id ?? m?.userId ?? "");
const getSenderName = (m) =>
  m?.senderName ?? m?.sender_name ?? m?.fullName ?? "Thành viên";
const getTime = (m) => new Date(m?.createdAt ?? m?.created_at).getTime() || 0;
const isDeleted = (m) =>
  Boolean(m?.isDeleted ?? m?.is_deleted ?? m?.deletedAt ?? m?.deleted_at);
const toList = (data) =>
  Array.isArray(data) ? data : data?.messages ?? data?.items ?? [];

// Gộp theo messageId (chống trùng), tin đã thu hồi không được "sống lại"
function mergeMessages(prev, incoming) {
  const map = new Map(prev.map((m) => [getId(m), m]));
  incoming.forEach((m) => {
    const old = map.get(getId(m));
    const next = { ...old, ...m };
    if (old && isDeleted(old)) {
      Object.assign(next, { isDeleted: true, deletedAt: old.deletedAt, content: null });
    }
    map.set(getId(m), next);
  });
  return [...map.values()].sort((a, b) => getTime(a) - getTime(b));
}

function formatTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
}

function Avatar({ msg }) {
  const [broken, setBroken] = useState(false);
  const src = msg.senderAvatarUrl;
  if (src && !broken) {
    return (
      <img
        src={src}
        alt=""
        onError={() => setBroken(true)}
        className="h-8 w-8 shrink-0 rounded-full object-cover"
      />
    );
  }
  const initials = getSenderName(msg)
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
  return (
    <div
      aria-hidden="true"
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ulc-muted text-xs font-semibold text-ulc-text dark:bg-ulc-dark-muted dark:text-ulc-dark-text"
    >
      {initials}
    </div>
  );
}

// Timer riêng cho từng nút, đếm mỗi giây mà không render lại cả danh sách
function RecallControl({ msg, busy, onRecall, windowMinutes }) {
  const [now, setNow] = useState(() => Date.now());
  const seconds = getRemainingDeleteSeconds(msg, now, windowMinutes);
  const active = seconds > 0;
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!active) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);

  if (!active) return null;
  return (
    <div className="mt-1 flex gap-2 text-[11px] text-ulc-secondary dark:text-ulc-dark-secondary">
      <span className="tabular-nums">
        Còn {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
      </span>
      {confirming && !busy ? (
        <>
          <span>Thu hồi?</span>
          <button
            type="button"
            onClick={() => {
              setConfirming(false);
              onRecall(msg);
            }}
            className="font-medium text-ulc-danger hover:underline dark:text-ulc-dark-danger"
          >
            Xác nhận
          </button>
          <button type="button" onClick={() => setConfirming(false)} className="hover:underline">
            Hủy
          </button>
        </>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => setConfirming(true)}
          className="font-medium text-ulc-danger hover:underline disabled:opacity-50 dark:text-ulc-dark-danger"
        >
          {busy ? "Đang thu hồi..." : "Thu hồi"}
        </button>
      )}
    </div>
  );
}

function GroupChat({ groupId, currentUserId, onOpenVideoCall, pollIntervalMs = 5000 }) {
  const [viewState, setViewState] = useState(groupId ? "loading" : "ready");
  const [messages, setMessages] = useState([]);
  const [page, setPage] = useState({ hasMore: false, cursor: null });
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [banner, setBanner] = useState(null);
  const [revoked, setRevoked] = useState(false);
  const [typers, setTypers] = useState({});
  const [reloadKey, setReloadKey] = useState(0);

  const listRef = useRef(null);
  const nearBottomRef = useRef(true);
  const prependHeightRef = useRef(null);
  const lastTypingRef = useRef(0);
  const typingTimersRef = useRef({});

  const showError = useCallback(
    (message) => setBanner({ type: "error", message: message || "Đã có lỗi xảy ra." }),
    []
  );
  const add = useCallback(
    (items) => setMessages((prev) => mergeMessages(prev, items)),
    []
  );
  const block = useCallback(() => {
    setRevoked(true);
    setMessages([]);
  }, []);
  const markDeleted = useCallback((data) => {
    const id = getId(data);
    const deletedAt = data?.deletedAt ?? new Date().toISOString();
    setMessages((prev) =>
      prev.map((m) =>
        getId(m) === id ? { ...m, isDeleted: true, content: null, deletedAt } : m
      )
    );
  }, []);

  // Tải lại trang mới nhất: nhận tin mới và đồng bộ trạng thái thu hồi
  const sync = useCallback(async () => {
    try {
      add(toList(await fetchGroupMessages(groupId)));
    } catch (err) {
      if (err?.status === 403 && ACCESS_ERRORS.includes(err.errorCode)) block();
      else showError(err.message);
    }
  }, [groupId, add, block, showError]);

  useEffect(() => {
    if (!groupId) return undefined;
    const controller = new AbortController();
    fetchGroupMessages(groupId, { signal: controller.signal })
      .then((data) => {
        add(toList(data));
        setPage({
          hasMore: Boolean(data?.hasMore),
          cursor: data?.nextBeforeCursor,
          windowMinutes: data?.deleteWindowMinutes,
        });
        setViewState("ready");
      })
      .catch((err) => {
        if (err?.name === "AbortError") return;
        if (ACCESS_ERRORS.includes(err?.errorCode)) block();
        else {
          showError(err.message);
          setViewState("error");
        }
      });
    return () => controller.abort();
  }, [groupId, reloadKey, add, block, showError]);

  const { status, emitTyping } = useGroupChatSocket(revoked ? null : groupId, {
    // joined_room trả lịch sử mới nhất: bù tin mới và tin bị thu hồi lúc mất kết nối
    onJoined: (history) => add(history),
    onMessage: (msg) => {
      add([msg]);
      clearTyper(getSenderId(msg));
    },
    onDeleted: markDeleted,
    onRevoked: block,
    onError: (data) => {
      if (ACCESS_ERRORS.includes(data?.errorCode)) block();
      else showError(data?.message);
    },
    onTyping: (data) => {
      const id = String(data?.senderId ?? "");
      if (!id || id === String(currentUserId)) return;
      clearTyper(id);
      const name = data.senderName ?? "Một thành viên";
      setTypers((prev) => ({ ...prev, [id]: name }));
      typingTimersRef.current[id] = window.setTimeout(() => clearTyper(id), 3000);
    },
  });

  function clearTyper(id) {
    window.clearTimeout(typingTimersRef.current[id]);
    setTypers((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }

  useEffect(() => {
    const timers = typingTimersRef.current;
    return () => Object.values(timers).forEach(window.clearTimeout);
  }, []);

  // Fallback polling: chỉ chạy khi socket chưa online
  useEffect(() => {
    if (status === "online" || revoked || viewState !== "ready" || !pollIntervalMs) {
      return undefined;
    }
    const timer = window.setInterval(() => void sync(), pollIntervalMs);
    return () => window.clearInterval(timer);
  }, [status, revoked, viewState, pollIntervalMs, sync]);

  // Giữ vị trí khi chèn tin cũ; chỉ cuộn xuống đáy nếu đang ở gần đáy
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (prependHeightRef.current !== null) {
      el.scrollTop += el.scrollHeight - prependHeightRef.current;
      prependHeightRef.current = null;
    } else if (nearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages]);

  const loadOlder = async () => {
    setLoadingOlder(true);
    try {
      const data = await fetchGroupMessages(groupId, { before: page.cursor });
      prependHeightRef.current = listRef.current?.scrollHeight ?? null;
      add(toList(data));
      setPage((prev) => ({
        ...prev,
        hasMore: Boolean(data?.hasMore),
        cursor: data?.nextBeforeCursor,
      }));
    } catch (err) {
      showError(err.message);
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();
    const content = draft.trim();
    if (!content || sending || !groupId) return;
    setSending(true);
    setBanner(null);
    try {
      const created = await sendGroupMessage(groupId, content);
      setDraft("");
      nearBottomRef.current = true;
      if (getId(created)) add([created]);
      else await sync();
    } catch (err) {
      showError(err.message);
    } finally {
      setSending(false);
    }
  };

  const handleRecall = async (msg) => {
    if (deletingId) return;
    setDeletingId(getId(msg));
    setBanner(null);
    try {
      await deleteGroupMessage(groupId, getId(msg));
      markDeleted({ messageId: getId(msg) });
    } catch (err) {
      showError(err.message);
    } finally {
      setDeletingId("");
    }
  };

  const openVideoCall = () => {
    if (onOpenVideoCall) onOpenVideoCall(groupId);
    else setBanner({ type: "info", message: "Video call của nhóm chưa sẵn sàng." });
  };

  if (revoked) {
    return (
      <div className="ulc-card rounded-xl border border-ulc-border dark:border-ulc-dark-border p-6 text-center text-sm">
        Bạn không còn quyền truy cập cuộc trò chuyện của nhóm này.
      </div>
    );
  }

  const typingNames = Object.values(typers);

  return (
    <div className="ulc-card flex flex-col gap-3 rounded-xl border border-ulc-border dark:border-ulc-dark-border p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ulc-border dark:border-ulc-dark-border pb-3">
        <div>
          <h2 className="text-base font-semibold">Chat nhóm</h2>
          <p role="status" className="text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
            {STATUS_LABELS[status]}
          </p>
        </div>
        <button
          type="button"
          onClick={openVideoCall}
          className="rounded-md bg-ulc-primary px-3.5 py-1.5 text-xs font-medium text-white hover:opacity-90"
        >
          Video call
        </button>
      </div>

      {banner && (
        <div role="alert" className="flex justify-between gap-3 rounded-md border border-ulc-border dark:border-ulc-dark-border px-3 py-2 text-sm">
          <span className={banner.type === "error" ? "text-ulc-danger dark:text-ulc-dark-danger" : ""}>
            {banner.message}
          </span>
          <button type="button" onClick={() => setBanner(null)}>Đóng</button>
        </div>
      )}

      <div
        ref={listRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="max-h-[460px] min-h-[260px] space-y-3 overflow-y-auto pr-1"
      >
        {viewState === "loading" && (
          <p className="py-10 text-center text-sm text-ulc-secondary dark:text-ulc-dark-secondary">Đang tải tin nhắn...</p>
        )}
        {viewState === "error" && (
          <button
            type="button"
            onClick={() => {
              setBanner(null);
              setViewState("loading");
              setReloadKey((k) => k + 1);
            }}
            className="mx-auto block rounded-md bg-ulc-primary px-3 py-1.5 text-xs text-white"
          >
            Thử lại
          </button>
        )}
        {page.hasMore && (
          <button
            type="button"
            disabled={loadingOlder}
            onClick={() => void loadOlder()}
            className="mx-auto block text-xs font-medium hover:underline disabled:opacity-50"
          >
            {loadingOlder ? "Đang tải..." : "Tải tin nhắn cũ hơn"}
          </button>
        )}
        {viewState === "ready" && messages.length === 0 && (
          <p className="py-10 text-center text-sm text-ulc-secondary dark:text-ulc-dark-secondary">
            Chưa có tin nhắn nào. Hãy bắt đầu cuộc trò chuyện.
          </p>
        )}

        {messages.map((msg) => {
          const mine = currentUserId != null && getSenderId(msg) === String(currentUserId);
          const deleted = isDeleted(msg);
          const role = ROLE_LABELS[msg.senderGroupRole];
          return (
            <div key={getId(msg)} className={`flex gap-2 ${mine ? "flex-row-reverse" : ""}`}>
              <Avatar msg={msg} />
              <div className={`flex max-w-[78%] flex-col ${mine ? "items-end" : "items-start"}`}>
                <div className="mb-1 flex items-center gap-2 text-[11px] text-ulc-secondary dark:text-ulc-dark-secondary">
                  <span className="font-medium">{getSenderName(msg)}</span>
                  {role && (
                    <span className="rounded border border-ulc-border dark:border-ulc-dark-border px-1.5">{role}</span>
                  )}
                  <span>{formatTime(msg.createdAt ?? msg.created_at)}</span>
                </div>
                <div
                  className={`whitespace-pre-wrap break-words rounded-xl px-3.5 py-2 text-sm [overflow-wrap:anywhere] ${
                    deleted
                      ? "border border-dashed border-ulc-border dark:border-ulc-dark-border italic text-ulc-secondary dark:text-ulc-dark-secondary"
                      : mine
                        ? "bg-ulc-primary text-white"
                        : "bg-ulc-muted dark:bg-ulc-dark-muted"
                  }`}
                >
                  {deleted ? "Tin nhắn đã được thu hồi" : msg.content}
                </div>
                {mine && !deleted && (
                  <RecallControl windowMinutes={page.windowMinutes} msg={msg} busy={deletingId === getId(msg)} onRecall={handleRecall} />
                )}
              </div>
            </div>
          );
        })}
      </div>

      <p className="h-4 text-xs italic text-ulc-secondary dark:text-ulc-dark-secondary">
        {typingNames.length > 0 && `${typingNames.join(", ")} đang nhập...`}
      </p>

      <form onSubmit={handleSend} className="flex gap-2 border-t border-ulc-border dark:border-ulc-dark-border pt-3">
        <textarea
          rows={1}
          aria-label="Tin nhắn"
          onKeyDown={(e) => {
            // isComposing: không gửi khi bộ gõ đang ghép chữ
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.form.requestSubmit();
            }
          }}
          value={draft}
          maxLength={2000}
          onChange={(e) => {
            setDraft(e.target.value);
            if (Date.now() - lastTypingRef.current > 2000) {
              lastTypingRef.current = Date.now();
              emitTyping();
            }
          }}
          placeholder="Nhập tin nhắn gửi nhóm..."
          className="ulc-input min-w-0 flex-1 resize-none"
        />
        <button
          type="submit"
          disabled={sending || !draft.trim() || !groupId}
          className="rounded-md bg-ulc-primary px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
        >
          {sending ? "Đang gửi..." : "Gửi"}
        </button>
      </form>
    </div>
  );
}

// key theo groupId: đổi phòng là reset toàn bộ state
export default function GroupChatTab(props) {
  return <GroupChat key={props.groupId} {...props} />;
}
