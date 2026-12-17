import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import {
  ApiError,
  fetchMemberProfile,
  MemberProfileData,
} from "../services/profileService";

export type MemberViewStatus = "loading" | "ready" | "empty" | "error";

interface PrivacyAwareFieldProps {
  record: MemberProfileData;
  field: "student_code" | "bio";
}

// FR-PROFILE-03: Không có key => server đã ẩn; có key nhưng null/rỗng => chưa cập nhật.
function PrivacyAwareField({ record, field }: PrivacyAwareFieldProps) {
  const hasKey = Object.prototype.hasOwnProperty.call(record, field);
  const value = record[field];

  if (!hasKey) {
    return (
      <span className="text-xs italic text-[var(--text-muted)] dark:text-[var(--text-muted-dark)]">
        Đã ẩn thông tin
      </span>
    );
  }

  if (value === null || value === undefined || String(value).trim() === "") {
    return (
      <span className="text-xs italic text-[var(--text-muted)] dark:text-[var(--text-muted-dark)]">
        Chưa cập nhật
      </span>
    );
  }

  return (
    <span className="text-sm font-medium text-[var(--text-primary)] dark:text-[var(--text-primary-dark)]">
      {String(value)}
    </span>
  );
}

interface PlainFieldProps {
  value: string | number | null | undefined;
}

function PlainField({ value }: PlainFieldProps) {
  if (value === null || value === undefined || String(value).trim() === "") {
    return (
      <span className="text-xs italic text-[var(--text-muted)] dark:text-[var(--text-muted-dark)]">
        Chưa cập nhật
      </span>
    );
  }
  return (
    <span className="text-sm font-medium text-[var(--text-primary)] dark:text-[var(--text-primary-dark)]">
      {String(value)}
    </span>
  );
}

function getSafeErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    return err.message;
  }
  if (err instanceof Error && err.message && err.message !== "Failed to fetch") {
    return err.message;
  }
  return "Không thể tải hồ sơ thành viên.";
}

export default function MemberProfilePage() {
  const { userId } = useParams<{ userId: string }>();
  const targetUserId = userId?.trim() ?? "";

  // FR-PROFILE-03: Quản lý đủ 4 trạng thái hiển thị: loading | ready | empty | error.
  const [status, setStatus] = useState<MemberViewStatus>(
    targetUserId ? "loading" : "empty"
  );
  const [errorState, setErrorState] = useState<{
    message: string;
    canRetry: boolean;
  }>({ message: "", canRetry: true });
  const [member, setMember] = useState<MemberProfileData | null>(null);

  const controllerRef = useRef<AbortController | null>(null);

  const loadMember = useCallback(async () => {
    controllerRef.current?.abort();

    if (!targetUserId) {
      setMember(null);
      setStatus("empty");
      return;
    }

    const controller = new AbortController();
    controllerRef.current = controller;

    setStatus("loading");
    setErrorState({ message: "", canRetry: true });

    try {
      const data = await fetchMemberProfile(targetUserId, controller.signal);
      if (controller.signal.aborted) return;

      if (!data || !data.id) {
        setMember(null);
        setStatus("empty");
        return;
      }

      setMember(data);
      setStatus("ready");
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      const isNotFound = err instanceof ApiError && err.status === 404;
      setErrorState({
        message: getSafeErrorMessage(err),
        canRetry: !isNotFound,
      });
      setStatus("error");
    }
  }, [targetUserId]);

  useEffect(() => {
    void loadMember();
    return () => {
      controllerRef.current?.abort();
    };
  }, [loadMember]);

  if (status === "loading") {
    return (
      <div className="max-w-2xl mx-auto p-6 bg-[var(--bg-surface)] dark:bg-[var(--bg-surface-dark)] text-[var(--text-primary)] dark:text-[var(--text-primary-dark)]">
        <p className="text-sm text-[var(--text-muted)] dark:text-[var(--text-muted-dark)]">
          Đang tải hồ sơ thành viên...
        </p>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="max-w-2xl mx-auto p-6 space-y-3 bg-[var(--bg-surface)] dark:bg-[var(--bg-surface-dark)] text-[var(--text-primary)] dark:text-[var(--text-primary-dark)] border border-[var(--border-color)] dark:border-[var(--border-color-dark)] rounded-lg">
        <p className="text-sm text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]">
          {errorState.message}
        </p>
        {errorState.canRetry && (
          <button
            type="button"
            onClick={() => void loadMember()}
            className="px-4 py-2 rounded bg-[var(--color-primary)] dark:bg-[var(--color-primary-dark)] text-[var(--text-on-primary)] text-sm"
          >
            Thử lại
          </button>
        )}
      </div>
    );
  }

  if (status === "empty" || !member) {
    return (
      <div className="max-w-2xl mx-auto p-6 bg-[var(--bg-surface)] dark:bg-[var(--bg-surface-dark)] text-[var(--text-primary)] dark:text-[var(--text-primary-dark)] border border-[var(--border-color)] dark:border-[var(--border-color-dark)] rounded-lg">
        <p className="text-sm text-[var(--text-muted)] dark:text-[var(--text-muted-dark)]">
          Chưa chọn thành viên hoặc không có dữ liệu hồ sơ.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-4 bg-[var(--bg-surface)] dark:bg-[var(--bg-surface-dark)] text-[var(--text-primary)] dark:text-[var(--text-primary-dark)]">
      <div className="border-b border-[var(--border-color)] dark:border-[var(--border-color-dark)] pb-4">
        <h1 className="text-xl font-bold">{member.full_name || "Thành viên"}</h1>
        <p className="text-sm text-[var(--text-muted)] dark:text-[var(--text-muted-dark)]">
          {member.department_name || "Chưa cập nhật khoa"}
        </p>
      </div>

      <div className="divide-y divide-[var(--border-color)] dark:divide-[var(--border-color-dark)]">
        <div className="py-3 flex justify-between gap-4">
          <span className="text-sm text-[var(--text-muted)] dark:text-[var(--text-muted-dark)]">
            Mã số sinh viên
          </span>
          <PrivacyAwareField record={member} field="student_code" />
        </div>

        <div className="py-3 flex justify-between gap-4">
          <span className="text-sm text-[var(--text-muted)] dark:text-[var(--text-muted-dark)]">
            Chuyên ngành
          </span>
          <PlainField value={member.major} />
        </div>

        <div className="py-3 flex justify-between gap-4">
          <span className="text-sm text-[var(--text-muted)] dark:text-[var(--text-muted-dark)]">
            Khóa học
          </span>
          <PlainField value={member.cohort_year} />
        </div>

        <div className="py-3 space-y-1">
          <span className="text-sm text-[var(--text-muted)] dark:text-[var(--text-muted-dark)] block">
            Giới thiệu bản thân
          </span>
          <PrivacyAwareField record={member} field="bio" />
        </div>
      </div>
    </div>
  );
}
