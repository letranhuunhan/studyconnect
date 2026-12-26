import { useCallback, useEffect, useRef, useState } from "react";
import {
  canDeleteWithin15Minutes,
  deleteGroupMessage,
  fetchGroupMessages,
  getRemainingDeleteSeconds,
  sendGroupMessage,
} from "../services/groupChatApi";

function getMessageId(msg) {
  return msg?.messageId ?? msg?.message_id ?? msg?.id ?? "";
}

function getSenderId(msg) {
  return msg?.senderId ?? msg?.sender_id ?? msg?.userId ?? "";
}

function getSenderName(msg) {
  return (
    msg?.senderName ??
    msg?.sender_name ??
    msg?.fullName ??
    msg?.full_name ??
    "Thành viên"
  );
}

function isMessageDeleted(msg) {
  return Boolean(
    msg?.isDeleted ?? msg?.is_deleted ?? msg?.deletedAt ?? msg?.deleted_at
  );
}

function formatTime(isoString) {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatRemainingWindow(seconds) {
  if (seconds <= 0) return "";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return mins > 0 ? `${mins}p${secs > 0 ? ` ${secs}s` : ""}` : `${secs}s`;
}

function normalizeMessages(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.messages)) return payload.messages;
  if (Array.isArray(payload?.items)) return payload.items;
  return [];
}

function getErrorText(err, fallback) {
  if (err?.message && err.message !== "Failed to fetch") {
    return err.message;
  }
  return fallback;
}

export default function GroupChatTab({
  groupId,
  currentUserId,
  onOpenVideoCall,
  pollIntervalMs = 0,
}) {
  const [viewState, setViewState] = useState("loading"); // loading | ready | empty | error
  const [errorMessage, setErrorMessage] = useState("");
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [banner, setBanner] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const controllerRef = useRef(null);
  const bottomRef = useRef(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15000);
    return () => window.clearInterval(timer);
  }, []);

  const loadMessages = useCallback(
    async ({ silent = false } = {}) => {
      if (!groupId) {
        setMessages([]);
        setViewState("empty");
        return;
      }

      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;

      if (!silent) {
        setViewState("loading");
        setErrorMessage("");
      }

      try {
        const data = await fetchGroupMessages(groupId, controller.signal);
        if (controller.signal.aborted) return;

        const list = normalizeMessages(data);
        setMessages(list);
        setViewState(list.length === 0 ? "empty" : "ready");
      } catch (err) {
        if (err?.name === "AbortError") return;
        const msg = getErrorText(err, "Không thể tải tin nhắn nhóm.");
        if (!silent) {
          setErrorMessage(msg);
          setViewState("error");
        } else {
          setBanner({ type: "error", message: msg });
        }
      }
    },
    [groupId]
  );

  useEffect(() => {
    const controller = new AbortController();
    controllerRef.current = controller;

    Promise.resolve()
      .then(() => {
        if (controller.signal.aborted) return null;
        if (!groupId) return [];
        return fetchGroupMessages(groupId, controller.signal);
      })
      .then((data) => {
        if (data === null || controller.signal.aborted) return;
        const list = normalizeMessages(data);
        setMessages(list);
        setViewState(list.length === 0 ? "empty" : "ready");
      })
      .catch((err) => {
        if (err?.name === "AbortError") return;
        setErrorMessage(getErrorText(err, "Không thể tải tin nhắn nhóm."));
        setViewState("error");
      });

    return () => controller.abort();
  }, [groupId]);

  useEffect(() => {
    if (!pollIntervalMs || pollIntervalMs <= 0 || !groupId) return undefined;
    const timer = window.setInterval(() => {
      void loadMessages({ silent: true });
    }, pollIntervalMs);
    return () => window.clearInterval(timer);
  }, [groupId, loadMessages, pollIntervalMs]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const handleSend = async (e) => {
    e.preventDefault();
    const content = draft.trim();
    if (!content || sending || !groupId) return;

    setSending(true);
    setBanner(null);

    try {
      const created = await sendGroupMessage(groupId, content);
      setDraft("");
      setNowMs(Date.now());
      if (created && getMessageId(created)) {
        setMessages((prev) => [...prev, created]);
        setViewState("ready");
      } else {
        await loadMessages({ silent: true });
      }
    } catch (err) {
      setBanner({
        type: "error",
        message: getErrorText(err, "Gửi tin nhắn thất bại."),
      });
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (msg) => {
    const messageId = getMessageId(msg);
    if (!messageId || deletingId || !groupId) return;

    setDeletingId(String(messageId));
    setBanner(null);

    try {
      await deleteGroupMessage(groupId, messageId);
      const deletedAt = new Date().toISOString();
      setMessages((prev) =>
        prev.map((item) =>
          String(getMessageId(item)) === String(messageId)
            ? { ...item, isDeleted: true, deletedAt, content: "" }
            : item
        )
      );
      setBanner({ type: "success", message: "Đã xóa tin nhắn." });
    } catch (err) {
      setBanner({
        type: "error",
        message: getErrorText(err, "Xóa tin nhắn thất bại."),
      });
    } finally {
      setDeletingId("");
    }
  };

  return (
    <div className="ulc-card flex flex-col space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Chat nhóm
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Có thể xóa tin nhắn của bạn trong vòng 15 phút đầu.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadMessages({ silent: true })}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Làm mới
          </button>
          <button
            type="button"
            onClick={() => onOpenVideoCall?.(groupId)}
            className="rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            Video call
          </button>
        </div>
      </div>

      {banner && (
        <div
          role="alert"
          className={`rounded-md border px-3 py-2 text-sm ${
            banner.type === "error"
              ? "border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300"
              : "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
          }`}
        >
          {banner.message}
        </div>
      )}

      <div className="min-h-[260px] max-h-[460px] space-y-3 overflow-y-auto pr-1">
        {viewState === "loading" && (
          <div className="space-y-2.5 py-2">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-14 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800"
              />
            ))}
          </div>
        )}

        {viewState === "error" && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300">
            <p>{errorMessage}</p>
            <button
              type="button"
              onClick={() => void loadMessages({ silent: false })}
              className="mt-3 rounded-md bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
            >
              Thử lại
            </button>
          </div>
        )}

        {viewState === "empty" && (
          <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Chưa có tin nhắn nào trong nhóm. Bắt đầu cuộc trò chuyện ngay.
          </p>
        )}

        {viewState === "ready" &&
          messages.map((msg, idx) => {
            const msgId = getMessageId(msg) || `msg-${idx}`;
            const isMine =
              currentUserId !== undefined &&
              currentUserId !== null &&
              String(getSenderId(msg)) === String(currentUserId);
            const deleted = isMessageDeleted(msg);
            const createdAt = msg?.createdAt ?? msg?.created_at;
            const allowDelete =
              isMine && !deleted && canDeleteWithin15Minutes(createdAt, nowMs);
            const remainingSecs = allowDelete
              ? getRemainingDeleteSeconds(createdAt, nowMs)
              : 0;

            return (
              <div
                key={String(msgId)}
                className={`flex flex-col ${
                  isMine ? "items-end" : "items-start"
                }`}
              >
                <div className="mb-1 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-medium">{getSenderName(msg)}</span>
                  <span>{formatTime(createdAt)}</span>
                </div>

                <div
                  className={`max-w-[78%] rounded-xl px-3.5 py-2 text-sm ${
                    deleted
                      ? "border border-dashed border-slate-300 italic text-slate-400 dark:border-slate-700 dark:text-slate-500"
                      : isMine
                        ? "bg-blue-600 text-white"
                        : "bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100"
                  }`}
                >
                  {deleted ? "Tin nhắn đã bị xóa" : msg?.content ?? ""}
                </div>

                {allowDelete && (
                  <div className="mt-1 flex items-center gap-2 text-[11px]">
                    <span className="text-slate-400 dark:text-slate-500">
                      Còn {formatRemainingWindow(remainingSecs)}
                    </span>
                    <button
                      type="button"
                      disabled={deletingId === String(msgId)}
                      onClick={() => void handleDelete(msg)}
                      className="font-medium text-rose-600 hover:underline disabled:opacity-50 dark:text-rose-400"
                    >
                      {deletingId === String(msgId) ? "Đang xóa..." : "Xóa"}
                    </button>
                  </div>
                )}
              </div>
            );
          })}

        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={handleSend}
        className="flex items-center gap-2 border-t border-slate-200 pt-3 dark:border-slate-800"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Nhập tin nhắn gửi nhóm..."
          className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        />
        <button
          type="submit"
          disabled={sending || !draft.trim() || !groupId}
          className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {sending ? "Đang gửi..." : "Gửi"}
        </button>
      </form>
    </div>
  );
}
