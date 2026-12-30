import { ArrowLeft, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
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
      <span className="inline-flex rounded-ulc-badge bg-ulc-muted px-2.5 py-0.5 text-xs italic text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
        Đã ẩn thông tin
      </span>
    );
  }

  if (value === null || value === undefined || String(value).trim() === "") {
    return (
      <span className="text-xs italic text-ulc-secondary dark:text-ulc-dark-secondary">
        Chưa cập nhật
      </span>
    );
  }

  return (
    <span className="text-sm font-semibold text-ulc-text dark:text-ulc-dark-text">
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
      <span className="text-xs italic text-ulc-secondary dark:text-ulc-dark-secondary">
        Chưa cập nhật
      </span>
    );
  }
  return (
    <span className="text-sm font-semibold text-ulc-text dark:text-ulc-dark-text">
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
  const navigate = useNavigate();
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
      <div className="mx-auto w-full max-w-[780px] space-y-5">
        <div className="h-9 w-28 animate-pulse rounded-ulc-control bg-ulc-muted dark:bg-ulc-dark-muted" />
        <div className="ulc-card space-y-5 p-6">
          <div className="h-28 animate-pulse rounded-ulc-card bg-ulc-accent-soft/70 dark:bg-ulc-dark-accent-soft/50" />
          <div className="h-4 w-full animate-pulse rounded bg-ulc-muted dark:bg-ulc-dark-muted" />
          <div className="h-4 w-2/3 animate-pulse rounded bg-ulc-muted dark:bg-ulc-dark-muted" />
        </div>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="mx-auto w-full max-w-[780px] space-y-4">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="ulc-btn-secondary px-3.5 py-2 text-xs"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Quay lại</span>
        </button>
        <div className="ulc-card space-y-4 border-ulc-danger/35 p-6 dark:border-ulc-dark-danger/35">
          <p className="text-sm text-ulc-danger dark:text-ulc-dark-danger">
            {errorState.message}
          </p>
          {errorState.canRetry && (
            <button
              type="button"
              onClick={() => void loadMember()}
              className="ulc-btn-primary"
            >
              Thử lại
            </button>
          )}
        </div>
      </div>
    );
  }

  if (status === "empty" || !member) {
    return (
      <div className="mx-auto w-full max-w-[780px] space-y-4">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="ulc-btn-secondary px-3.5 py-2 text-xs"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Quay lại</span>
        </button>
        <div className="ulc-card p-6">
          <p className="text-sm text-ulc-secondary dark:text-ulc-dark-secondary">
            Chưa chọn thành viên hoặc không có dữ liệu hồ sơ.
          </p>
        </div>
      </div>
    );
  }

  const subtitleParts = [
    member.department_name || "Chưa cập nhật khoa",
    member.major ? `Ngành ${member.major}` : null,
    member.cohort_year ? `Khóa ${member.cohort_year}` : null,
  ].filter(Boolean);

  return (
    <div className="mx-auto flex w-full max-w-[780px] flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="ulc-btn-secondary px-3.5 py-2 text-xs"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Quay lại</span>
        </button>
      </div>

      <article className="ulc-card flex flex-col gap-6 p-6">
        {/* Tinted Hero Card theo Figma B01 / B03 */}
        <div className="rounded-ulc-card bg-ulc-accent-soft p-5 dark:bg-ulc-dark-accent-soft">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-ulc-primary dark:text-ulc-dark-accent">
              Hồ sơ thành viên
            </span>
            {member.contribution_label && (
              <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-surface/90 px-2.5 py-1 text-xs font-semibold text-ulc-primary dark:bg-ulc-dark-surface/90 dark:text-ulc-dark-accent">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{member.contribution_label}</span>
              </span>
            )}
          </div>
          <h1 className="mt-2 text-2xl font-bold leading-tight text-ulc-text dark:text-ulc-dark-text sm:text-[32px] sm:leading-[44px]">
            {member.full_name || "Thành viên"}
          </h1>
          <p className="mt-1.5 text-sm leading-[20px] text-ulc-secondary dark:text-ulc-dark-secondary">
            {subtitleParts.join(" · ")}
          </p>
        </div>

        {/* Giới thiệu bản thân (tôn trọng quyền riêng tư FR-PROFILE-03) */}
        <div className="flex flex-col gap-2">
          <h2 className="text-lg font-bold text-ulc-text dark:text-ulc-dark-text">
            Giới thiệu bản thân
          </h2>
          <div>
            <PrivacyAwareField record={member} field="bio" />
          </div>
        </div>

        <div className="h-px w-full bg-ulc-border dark:bg-ulc-dark-border" />

        {/* Chi tiết học vụ */}
        <dl className="divide-y divide-ulc-border dark:divide-ulc-dark-border">
          <div className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0">
            <dt className="text-sm text-ulc-secondary dark:text-ulc-dark-secondary">
              Khoa / Bộ môn
            </dt>
            <dd>
              <PlainField value={member.department_name} />
            </dd>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <dt className="text-sm text-ulc-secondary dark:text-ulc-dark-secondary">
              Mã số sinh viên
            </dt>
            <dd>
              <PrivacyAwareField record={member} field="student_code" />
            </dd>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <dt className="text-sm text-ulc-secondary dark:text-ulc-dark-secondary">
              Chuyên ngành
            </dt>
            <dd>
              <PlainField value={member.major} />
            </dd>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 py-3 last:pb-0">
            <dt className="text-sm text-ulc-secondary dark:text-ulc-dark-secondary">
              Khóa học
            </dt>
            <dd>
              <PlainField value={member.cohort_year} />
            </dd>
          </div>
        </dl>
      </article>
    </div>
  );
}
