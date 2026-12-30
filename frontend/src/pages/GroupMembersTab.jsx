import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  fetchGroupMembers,
  fetchJoinRequests,
  GROUP_ROLES,
  leaveGroup,
  processJoinRequest,
  transferLeadership,
  updateMemberRole,
} from "../services/groupMemberApi";

const ROLE_LABELS = {
  [GROUP_ROLES.LEADER]: "Trưởng nhóm",
  [GROUP_ROLES.VICE_LEADER]: "Phó nhóm",
  [GROUP_ROLES.MEMBER]: "Thành viên",
};

function getErrorText(err, fallback) {
  if (err?.message && err.message !== "Failed to fetch") {
    return err.message;
  }
  return fallback;
}

function getRequestId(req) {
  return req?.requestId ?? req?.request_id ?? req?.id;
}

function getMemberId(member) {
  return member?.userId ?? member?.user_id ?? member?.id;
}

function getMemberRole(member) {
  return member?.role ?? member?.groupRole ?? member?.group_role;
}

function getDisplayName(item) {
  return item?.fullName ?? item?.full_name ?? "Thành viên";
}

// NFR-SEC-04 / FR-PROFILE-03: Chỉ hiển thị email/MSSV nếu API trả về rõ ràng.
function renderProtectedContact(member) {
  const email =
    Object.prototype.hasOwnProperty.call(member, "email") &&
    typeof member.email === "string"
      ? member.email.trim()
      : "";
  const studentCode =
    Object.prototype.hasOwnProperty.call(member, "studentCode") &&
    typeof member.studentCode === "string"
      ? member.studentCode.trim()
      : Object.prototype.hasOwnProperty.call(member, "student_code") &&
          typeof member.student_code === "string"
        ? member.student_code.trim()
        : "";

  const parts = [];
  if (studentCode) parts.push(studentCode);
  if (email) parts.push(email);

  if (parts.length === 0) {
    return (
      <span className="italic text-ulc-secondary dark:text-ulc-dark-secondary">
        Đã ẩn thông tin liên hệ
      </span>
    );
  }
  return <span>{parts.join(" · ")}</span>;
}

function normalizeRequestsPayload(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.joinRequests)) return payload.joinRequests;
  if (Array.isArray(payload?.join_requests)) return payload.join_requests;
  return [];
}

export default function GroupMembersTab({ groupId, onLeftGroup }) {
  // 4 trạng thái: loading | ready | empty | error
  const [viewState, setViewState] = useState("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [myRole, setMyRole] = useState(GROUP_ROLES.MEMBER);
  const [members, setMembers] = useState([]);
  const [joinRequests, setJoinRequests] = useState([]);

  const [busyId, setBusyId] = useState(null);
  const [banner, setBanner] = useState(null);

  const loadControllerRef = useRef(null);

  const canManageRequests =
    myRole === GROUP_ROLES.LEADER || myRole === GROUP_ROLES.VICE_LEADER;
  const isLeader = myRole === GROUP_ROLES.LEADER;

  const executeLoad = useCallback(
    async ({ controller }) => {
      const membersData = await fetchGroupMembers(groupId, controller.signal);
      if (controller.signal.aborted) return;

      const nextMembers = Array.isArray(membersData)
        ? membersData
        : Array.isArray(membersData?.members)
          ? membersData.members
          : [];

      const nextRole =
        membersData?.myRole ||
        membersData?.my_role ||
        membersData?.groupRole ||
        GROUP_ROLES.MEMBER;

      let nextRequests = normalizeRequestsPayload(membersData);
      let requestLoadError = null;

      if (
        nextRole === GROUP_ROLES.LEADER ||
        nextRole === GROUP_ROLES.VICE_LEADER
      ) {
        try {
          const reqData = await fetchJoinRequests(groupId, controller.signal);
          if (controller.signal.aborted) return;
          nextRequests = normalizeRequestsPayload(reqData);
        } catch (reqErr) {
          if (reqErr?.name === "AbortError") throw reqErr;
          requestLoadError = getErrorText(
            reqErr,
            "Không thể tải danh sách yêu cầu tham gia."
          );
        }
      }

      setMyRole(nextRole);
      setMembers(nextMembers);
      setJoinRequests(nextRequests);

      if (requestLoadError) {
        setBanner({ type: "error", message: requestLoadError });
      }

      if (nextMembers.length === 0 && nextRequests.length === 0) {
        setViewState("empty");
      } else {
        setViewState("ready");
      }
    },
    [groupId]
  );

  const loadMembers = useCallback(
    async ({ silent = false } = {}) => {
      loadControllerRef.current?.abort();
      const controller = new AbortController();
      loadControllerRef.current = controller;

      if (!silent) {
        setViewState("loading");
        setErrorMessage("");
      }

      try {
        await executeLoad({ controller });
      } catch (err) {
        if (err?.name === "AbortError") return;
        const msg = getErrorText(err, "Không thể tải danh sách thành viên.");
        if (!silent) {
          setErrorMessage(msg);
          setViewState("error");
        } else {
          setBanner({ type: "error", message: msg });
        }
      }
    },
    [executeLoad]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadControllerRef.current = controller;

    Promise.resolve()
      .then(() => {
        if (controller.signal.aborted) return null;
        return executeLoad({ controller });
      })
      .catch((err) => {
        if (err?.name === "AbortError") return;
        setErrorMessage(getErrorText(err, "Không thể tải danh sách thành viên."));
        setViewState("error");
      });

    return () => {
      controller.abort();
    };
  }, [executeLoad]);

  const handleRequestAction = async (requestId, action) => {
    setBusyId(requestId);
    try {
      await processJoinRequest({ groupId, requestId, action });
      setJoinRequests((prev) =>
        prev.filter((item) => getRequestId(item) !== requestId)
      );
      setBanner({
        type: "success",
        message:
          action === "approve"
            ? "Đã duyệt yêu cầu tham gia nhóm."
            : "Đã từ chối yêu cầu tham gia nhóm.",
      });
      await loadMembers({ silent: true });
    } catch (err) {
      setBanner({
        type: "error",
        message: getErrorText(err, "Không thể xử lý yêu cầu tham gia."),
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleDeputy = async (member) => {
    const memberId = getMemberId(member);
    const currentRole = getMemberRole(member);
    const nextRole =
      currentRole === GROUP_ROLES.VICE_LEADER
        ? GROUP_ROLES.MEMBER
        : GROUP_ROLES.VICE_LEADER;

    setBusyId(memberId);
    try {
      await updateMemberRole({ groupId, userId: memberId, role: nextRole });
      setMembers((prev) =>
        prev.map((m) =>
          getMemberId(m) === memberId ? { ...m, role: nextRole } : m
        )
      );
      setBanner({
        type: "success",
        message:
          nextRole === GROUP_ROLES.VICE_LEADER
            ? `Đã bổ nhiệm ${getDisplayName(member)} làm Phó nhóm.`
            : `Đã gỡ quyền Phó nhóm của ${getDisplayName(member)}.`,
      });
    } catch (err) {
      setBanner({
        type: "error",
        message: getErrorText(err, "Cập nhật vai trò thất bại."),
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleTransferLeader = async (member) => {
    const memberId = getMemberId(member);
    const memberName = getDisplayName(member);
    if (!window.confirm(`Chuyển quyền Trưởng nhóm cho ${memberName}?`)) return;

    setBusyId(memberId);
    try {
      await transferLeadership(groupId, memberId);
      setBanner({
        type: "success",
        message: `Đã chuyển quyền Trưởng nhóm cho ${memberName}.`,
      });
      await loadMembers({ silent: true });
    } catch (err) {
      setBanner({
        type: "error",
        message: getErrorText(err, "Chuyển quyền Trưởng nhóm thất bại."),
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleLeaveGroup = async () => {
    const confirmText = isLeader
      ? "Bạn đang là Trưởng nhóm. Rời nhóm sẽ để hệ thống tự động kế nhiệm theo quy định. Tiếp tục?"
      : "Bạn chắc chắn muốn rời khỏi nhóm này?";
    if (!window.confirm(confirmText)) return;

    setBusyId("leave-group");
    try {
      await leaveGroup(groupId);
      setBanner({ type: "success", message: "Bạn đã rời khỏi nhóm." });
      onLeftGroup?.();
    } catch (err) {
      setBanner({
        type: "error",
        message: getErrorText(err, "Rời nhóm thất bại."),
      });
    } finally {
      setBusyId(null);
    }
  };

  if (viewState === "loading") {
    return (
      <div className="ulc-card space-y-3 p-6">
        <div className="h-4 w-48 animate-pulse rounded bg-ulc-muted dark:bg-ulc-dark-muted" />
        <div className="h-12 animate-pulse rounded-ulc-md bg-ulc-muted dark:bg-ulc-dark-muted" />
        <div className="h-12 animate-pulse rounded-ulc-md bg-ulc-muted dark:bg-ulc-dark-muted" />
      </div>
    );
  }

  if (viewState === "error") {
    return (
      <div className="ulc-card space-y-3 p-6">
        <p className="text-sm text-ulc-danger dark:text-ulc-dark-danger">
          {errorMessage}
        </p>
        <button
          type="button"
          onClick={() => loadMembers({ silent: false })}
          className="ulc-btn-primary px-4 py-2 text-sm"
        >
          Thử lại
        </button>
      </div>
    );
  }

  if (viewState === "empty") {
    return (
      <div className="ulc-card space-y-3 p-6">
        <p className="text-sm text-ulc-secondary dark:text-ulc-dark-secondary">
          Nhóm hiện chưa có thành viên hoặc yêu cầu tham gia nào.
        </p>
        <button
          type="button"
          onClick={() => loadMembers({ silent: false })}
          className="ulc-btn-secondary px-4 py-2 text-sm"
        >
          Tải lại
        </button>
      </div>
    );
  }

  return (
    <div className="ulc-card space-y-6 p-6">
      {banner && (
        <div
          role="alert"
          className={`rounded-ulc-md border px-4 py-3 text-sm font-medium ${
            banner.type === "error"
              ? "border-ulc-danger/30 bg-ulc-danger-bg text-ulc-danger dark:border-ulc-dark-danger/35 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger"
              : "border-ulc-success/30 bg-ulc-success-bg text-ulc-success dark:border-ulc-dark-success/35 dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success"
          }`}
        >
          {banner.message}
        </div>
      )}

      {canManageRequests && (
        <section className="space-y-3">
          <h2 className="text-base font-bold text-ulc-text dark:text-ulc-dark-text">
            Yêu cầu tham gia ({joinRequests.length})
          </h2>

          {joinRequests.length === 0 ? (
            <p className="text-sm italic text-ulc-secondary dark:text-ulc-dark-secondary">
              Không có yêu cầu chờ duyệt.
            </p>
          ) : (
            <div className="divide-y divide-ulc-border overflow-hidden rounded-ulc-md border border-ulc-border dark:divide-ulc-dark-border dark:border-ulc-dark-border">
              {joinRequests.map((req) => {
                const requestId = getRequestId(req);
                const requesterId = getMemberId(req);
                return (
                  <div
                    key={requestId}
                    className="flex flex-wrap items-center justify-between gap-4 p-4"
                  >
                    <div>
                      {requesterId ? (
                        <Link
                          to={`/members/${encodeURIComponent(requesterId)}`}
                          className="text-sm font-semibold text-ulc-text hover:text-ulc-primary hover:underline dark:text-ulc-dark-text dark:hover:text-ulc-dark-accent"
                        >
                          {getDisplayName(req)}
                        </Link>
                      ) : (
                        <p className="text-sm font-semibold text-ulc-text dark:text-ulc-dark-text">
                          {getDisplayName(req)}
                        </p>
                      )}
                      <p className="mt-0.5 text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
                        {renderProtectedContact(req)}
                      </p>
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busyId === requestId}
                        onClick={() => handleRequestAction(requestId, "reject")}
                        className="ulc-btn-secondary px-3.5 py-2 text-xs disabled:opacity-50"
                      >
                        Từ chối
                      </button>
                      <button
                        type="button"
                        disabled={busyId === requestId}
                        onClick={() => handleRequestAction(requestId, "approve")}
                        className="ulc-btn-primary px-3.5 py-2 text-xs disabled:opacity-50"
                      >
                        Duyệt
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-base font-bold text-ulc-text dark:text-ulc-dark-text">
            Thành viên nhóm ({members.length})
          </h2>

          <button
            type="button"
            disabled={busyId === "leave-group"}
            onClick={handleLeaveGroup}
            className="inline-flex items-center justify-center rounded-ulc-control bg-ulc-danger-solid px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-ulc-danger disabled:opacity-50"
          >
            {busyId === "leave-group" ? "Đang xử lý..." : "Rời nhóm"}
          </button>
        </div>

        <div className="divide-y divide-ulc-border overflow-hidden rounded-ulc-md border border-ulc-border dark:divide-ulc-dark-border dark:border-ulc-dark-border">
          {members.map((member) => {
            const memberId = getMemberId(member);
            const memberRole = getMemberRole(member);
            const isRoleHighlighted =
              memberRole === GROUP_ROLES.LEADER ||
              memberRole === GROUP_ROLES.VICE_LEADER;
            return (
              <div
                key={memberId}
                className="flex flex-wrap items-center justify-between gap-4 p-4"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    {memberId ? (
                      <Link
                        to={`/members/${encodeURIComponent(memberId)}`}
                        className="text-sm font-semibold text-ulc-text hover:text-ulc-primary hover:underline dark:text-ulc-dark-text dark:hover:text-ulc-dark-accent"
                      >
                        {getDisplayName(member)}
                      </Link>
                    ) : (
                      <span className="text-sm font-semibold text-ulc-text dark:text-ulc-dark-text">
                        {getDisplayName(member)}
                      </span>
                    )}
                    <span
                      className={`rounded-ulc-badge px-2.5 py-0.5 text-[11px] font-semibold ${
                        isRoleHighlighted
                          ? "bg-ulc-accent-soft text-ulc-primary dark:bg-ulc-dark-accent-soft dark:text-ulc-dark-accent"
                          : "bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary"
                      }`}
                    >
                      {ROLE_LABELS[memberRole] || memberRole}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
                    {renderProtectedContact(member)}
                  </p>
                </div>

                {isLeader && memberRole !== GROUP_ROLES.LEADER && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyId === memberId}
                      onClick={() => handleToggleDeputy(member)}
                      className="ulc-btn-secondary px-3 py-1.5 text-xs disabled:opacity-50"
                    >
                      {memberRole === GROUP_ROLES.VICE_LEADER
                        ? "Gỡ Phó nhóm"
                        : "Bổ nhiệm Phó nhóm"}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === memberId}
                      onClick={() => handleTransferLeader(member)}
                      className="ulc-btn-primary px-3 py-1.5 text-xs disabled:opacity-50"
                    >
                      Chuyển Trưởng nhóm
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
