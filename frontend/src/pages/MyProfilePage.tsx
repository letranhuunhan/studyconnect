import { Eye, EyeOff, KeyRound, Pencil, ShieldCheck } from "lucide-react";
import {
  ChangeEvent,
  FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { changePassword } from "../services/authApi";
import {
  ApiError,
  DepartmentOption,
  fetchMyProfile,
  MyProfileData,
  PrivacySettings,
  updateMyPrivacy,
  updateMyProfile,
  UpdateMyProfilePayload,
} from "../services/profileService";

export type ProfileViewStatus = "loading" | "ready" | "empty" | "error";

export interface ProfileFormState {
  full_name: string;
  email: string;
  student_code: string;
  department_id: string;
  major: string;
  cohort_year: string;
  bio: string;
}

export interface FeedbackBanner {
  type: "success" | "error";
  message: string;
}

const DEFAULT_PRIVACY: PrivacySettings = {
  show_student_code: false,
  show_bio: true,
};

const EMPTY_FORM: ProfileFormState = {
  full_name: "",
  email: "",
  student_code: "",
  department_id: "",
  major: "",
  cohort_year: "",
  bio: "",
};

const FIELD_MAX_LENGTH = {
  full_name: 120,
  student_code: 32,
  major: 120,
  bio: 500,
};

function mapProfileToForm(data: MyProfileData): ProfileFormState {
  return {
    full_name: data.full_name ?? "",
    email: data.email ?? "",
    student_code: data.student_code ?? "",
    department_id: data.department_id ?? "",
    major: data.major ?? "",
    cohort_year:
      data.cohort_year !== null && data.cohort_year !== undefined
        ? String(data.cohort_year)
        : "",
    bio: data.bio ?? "",
  };
}

function getSafeErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    return err.message;
  }
  if (err instanceof Error && err.message && err.message !== "Failed to fetch") {
    return err.message;
  }
  return fallback;
}

export default function MyProfilePage() {
  // FR-PROFILE-01: Quản lý đủ 4 trạng thái hiển thị: loading | ready | empty | error.
  const [status, setStatus] = useState<ProfileViewStatus>("loading");
  const [loadError, setLoadError] = useState<{
    message: string;
    canRetry: boolean;
  }>({ message: "", canRetry: true });

  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [isSavingProfile, setIsSavingProfile] = useState<boolean>(false);
  const [isSavingPrivacy, setIsSavingPrivacy] = useState<boolean>(false);

  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [departmentName, setDepartmentName] = useState<string>("");
  const [contributionLabel, setContributionLabel] = useState<string | null>(null);
  const [averageScore, setAverageScore] = useState<number | null>(null);

  const [form, setForm] = useState<ProfileFormState>(EMPTY_FORM);
  const [savedForm, setSavedForm] = useState<ProfileFormState>(EMPTY_FORM);
  const [privacy, setPrivacy] = useState<PrivacySettings>(DEFAULT_PRIVACY);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);

  // Đổi mật khẩu bằng mật khẩu hiện tại
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showPwdFields, setShowPwdFields] = useState({
    current: false,
    next: false,
    confirm: false,
  });
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<FeedbackBanner | null>(null);

  const loadControllerRef = useRef<AbortController | null>(null);
  const actionControllerRef = useRef<AbortController | null>(null);

  const loadProfile = useCallback(async () => {
    loadControllerRef.current?.abort();
    const controller = new AbortController();
    loadControllerRef.current = controller;

    setStatus("loading");
    setLoadError({ message: "", canRetry: true });

    try {
      const data = await fetchMyProfile(controller.signal);
      if (controller.signal.aborted) return;

      if (!data || !data.id) {
        setStatus("empty");
        return;
      }

      const mapped = mapProfileToForm(data);
      setForm(mapped);
      setSavedForm(mapped);
      setPrivacy({
        show_student_code: Boolean(data.privacy_settings?.show_student_code),
        show_bio: Boolean(data.privacy_settings?.show_bio),
      });
      setDepartmentName(data.department_name ?? "");
      setContributionLabel(data.contribution_label ?? null);
      setAverageScore(data.average_contribution_score ?? null);
      if (Array.isArray(data.departments)) {
        setDepartments(data.departments);
      }
      setStatus("ready");
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      const isNotFound = err instanceof ApiError && err.status === 404;
      setLoadError({
        message: getSafeErrorMessage(err, "Không thể tải thông tin hồ sơ."),
        canRetry: !isNotFound,
      });
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    void loadProfile();
    return () => {
      loadControllerRef.current?.abort();
      actionControllerRef.current?.abort();
    };
  }, [loadProfile]);

  const handleFieldChange = (
    e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  // FR-PROFILE-02: Hủy chỉnh sửa sẽ khôi phục toàn bộ dữ liệu gốc đã lưu.
  const handleCancelEdit = () => {
    actionControllerRef.current?.abort();
    setIsSavingProfile(false);
    setForm(savedForm);
    setIsEditing(false);
    setFeedback(null);
  };

  // FR-PROFILE-02: Gọi updateMyProfile và báo lỗi rõ nếu thất bại (không báo thành công giả).
  const handleSaveProfile = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedback(null);

    const trimmedName = form.full_name.trim();
    if (!trimmedName) {
      setFeedback({ type: "error", message: "Họ và tên không được để trống." });
      return;
    }

    const parsedCohort = form.cohort_year.trim()
      ? Number(form.cohort_year.trim())
      : null;

    if (
      parsedCohort !== null &&
      (!Number.isInteger(parsedCohort) || parsedCohort < 1990 || parsedCohort > 2100)
    ) {
      setFeedback({ type: "error", message: "Khóa học không hợp lệ." });
      return;
    }

    const payload: UpdateMyProfilePayload = {
      full_name: trimmedName,
      student_code: form.student_code.trim() || null,
      department_id: form.department_id || null,
      major: form.major.trim() || null,
      cohort_year: parsedCohort,
      bio: form.bio.trim() || null,
    };

    actionControllerRef.current?.abort();
    const controller = new AbortController();
    actionControllerRef.current = controller;

    setIsSavingProfile(true);
    try {
      const updated = await updateMyProfile(payload, controller.signal);
      if (controller.signal.aborted) return;

      const nextForm = mapProfileToForm({
        ...updated,
        email: updated.email || savedForm.email,
      });

      const resolvedDeptName =
        updated.department_name ||
        departments.find((d) => d.department_id === nextForm.department_id)?.name ||
        "";

      setForm(nextForm);
      setSavedForm(nextForm);
      setDepartmentName(resolvedDeptName);
      if (updated.contribution_label !== undefined) {
        setContributionLabel(updated.contribution_label ?? null);
      }
      if (updated.average_contribution_score !== undefined) {
        setAverageScore(updated.average_contribution_score ?? null);
      }
      if (updated.privacy_settings) {
        setPrivacy({
          show_student_code: Boolean(updated.privacy_settings.show_student_code),
          show_bio: Boolean(updated.privacy_settings.show_bio),
        });
      }
      setIsEditing(false);
      setFeedback({ type: "success", message: "Đã lưu thay đổi hồ sơ." });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setFeedback({
        type: "error",
        message: getSafeErrorMessage(err, "Lưu hồ sơ thất bại. Vui lòng thử lại."),
      });
    } finally {
      if (!controller.signal.aborted) {
        setIsSavingProfile(false);
      }
    }
  };

  // FR-PROFILE-04: Đổi công tắc quyền riêng tư, rollback và báo lỗi nếu PATCH thất bại.
  const handleTogglePrivacy = async (key: keyof PrivacySettings) => {
    const previousPrivacy = privacy;
    const nextPrivacy: PrivacySettings = {
      ...privacy,
      [key]: !privacy[key],
    };

    setPrivacy(nextPrivacy);
    setFeedback(null);

    actionControllerRef.current?.abort();
    const controller = new AbortController();
    actionControllerRef.current = controller;

    setIsSavingPrivacy(true);
    try {
      const confirmed = await updateMyPrivacy(nextPrivacy, controller.signal);
      if (controller.signal.aborted) return;

      setPrivacy({
        show_student_code: Boolean(confirmed.show_student_code),
        show_bio: Boolean(confirmed.show_bio),
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setPrivacy(previousPrivacy);
      setFeedback({
        type: "error",
        message: getSafeErrorMessage(
          err,
          "Cập nhật quyền riêng tư thất bại, đã khôi phục trạng thái trước đó."
        ),
      });
    } finally {
      if (!controller.signal.aborted) {
        setIsSavingPrivacy(false);
      }
    }
  };

  const handleChangePassword = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPasswordFeedback(null);

    if (!currentPassword) {
      setPasswordFeedback({
        type: "error",
        message: "Vui lòng nhập mật khẩu hiện tại.",
      });
      return;
    }
    if (newPassword.length < 8) {
      setPasswordFeedback({
        type: "error",
        message: "Mật khẩu mới cần ít nhất 8 ký tự.",
      });
      return;
    }
    if (new TextEncoder().encode(newPassword).length > 72) {
      setPasswordFeedback({
        type: "error",
        message: "Mật khẩu mới không được vượt quá 72 byte.",
      });
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordFeedback({
        type: "error",
        message: "Mật khẩu mới không được trùng với mật khẩu hiện tại.",
      });
      return;
    }
    if (confirmNewPassword !== newPassword) {
      setPasswordFeedback({
        type: "error",
        message: "Xác nhận mật khẩu mới không khớp.",
      });
      return;
    }

    setIsChangingPassword(true);
    try {
      const res = await changePassword({ currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setPasswordFeedback({
        type: "success",
        message: res?.message || "Đổi mật khẩu thành công.",
      });
    } catch (err) {
      setPasswordFeedback({
        type: "error",
        message: getSafeErrorMessage(err, "Đổi mật khẩu thất bại."),
      });
    } finally {
      setIsChangingPassword(false);
    }
  };

  if (status === "loading") {
    return (
      <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-6">
        <div className="space-y-2">
          <div className="h-3.5 w-36 animate-pulse rounded bg-ulc-muted dark:bg-ulc-dark-muted" />
          <div className="h-10 w-64 animate-pulse rounded-ulc-sm bg-ulc-muted dark:bg-ulc-dark-muted" />
          <div className="h-4 w-80 animate-pulse rounded bg-ulc-muted dark:bg-ulc-dark-muted" />
        </div>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="ulc-card space-y-4 p-6">
            <div className="h-28 animate-pulse rounded-ulc-card bg-ulc-accent-soft/70 dark:bg-ulc-dark-accent-soft/50" />
            <div className="h-4 w-full animate-pulse rounded bg-ulc-muted dark:bg-ulc-dark-muted" />
            <div className="h-4 w-3/4 animate-pulse rounded bg-ulc-muted dark:bg-ulc-dark-muted" />
          </div>
          <div className="ulc-card space-y-4 p-6">
            <div className="h-6 w-40 animate-pulse rounded bg-ulc-muted dark:bg-ulc-dark-muted" />
            <div className="h-8 w-36 animate-pulse rounded-ulc-badge bg-ulc-muted dark:bg-ulc-dark-muted" />
            <div className="h-16 animate-pulse rounded-ulc-md bg-ulc-muted dark:bg-ulc-dark-muted" />
          </div>
        </div>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="mx-auto w-full max-w-[720px]">
        <div className="ulc-card space-y-4 border-ulc-danger/35 p-6 dark:border-ulc-dark-danger/35">
          <div className="space-y-1">
            <h1 className="text-lg font-bold text-ulc-text dark:text-ulc-dark-text">
              Không thể tải hồ sơ cá nhân
            </h1>
            <p className="text-sm text-ulc-danger dark:text-ulc-dark-danger">
              {loadError.message}
            </p>
          </div>
          {loadError.canRetry && (
            <button
              type="button"
              onClick={() => void loadProfile()}
              className="ulc-btn-primary"
            >
              Thử lại
            </button>
          )}
        </div>
      </div>
    );
  }

  if (status === "empty") {
    return (
      <div className="mx-auto w-full max-w-[720px]">
        <div className="ulc-card space-y-4 p-6">
          <p className="text-sm text-ulc-secondary dark:text-ulc-dark-secondary">
            Chưa có dữ liệu hồ sơ cá nhân.
          </p>
          <button
            type="button"
            onClick={() => void loadProfile()}
            className="ulc-btn-primary"
          >
            Tải lại
          </button>
        </div>
      </div>
    );
  }

  const displayDepartment =
    departmentName ||
    departments.find((d) => d.department_id === form.department_id)?.name ||
    "Chưa cập nhật khoa";

  return (
    <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-6">
      {/* Header theo Figma B01 · Hồ sơ của tôi (Liquid Glass) */}
      <header className="ulc-card flex flex-wrap items-end justify-between gap-4 px-6 py-5">
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-bold uppercase tracking-wider text-ulc-primary dark:text-ulc-dark-accent">
            Tài khoản sinh viên
          </span>
          <h1 className="text-3xl font-bold tracking-tight text-ulc-text dark:text-ulc-dark-text sm:text-[38px] sm:leading-[52px]">
            Hồ sơ của tôi
          </h1>
        </div>

        {!isEditing ? (
          <button
            type="button"
            onClick={() => {
              setFeedback(null);
              setIsEditing(true);
            }}
            className="ulc-btn-primary"
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
            <span>Chỉnh sửa hồ sơ</span>
          </button>
        ) : (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleCancelEdit}
              className="ulc-btn-secondary"
            >
              Hủy
            </button>
            <button
              type="submit"
              form="myProfileForm"
              disabled={isSavingProfile}
              className="ulc-btn-primary"
            >
              {isSavingProfile ? "Đang lưu..." : "Lưu thay đổi"}
            </button>
          </div>
        )}
      </header>

      {feedback && (
        <div
          role="alert"
          className={`rounded-ulc-md border px-4 py-3 text-sm font-medium ${
            feedback.type === "error"
              ? "border-ulc-danger/30 bg-ulc-danger-bg text-ulc-danger dark:border-ulc-dark-danger/35 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger"
              : "border-ulc-success/30 bg-ulc-success-bg text-ulc-success dark:border-ulc-dark-success/35 dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success"
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* Bố cục 2 cột theo Figma B01: Cột trái thông tin hồ sơ + Cột phải dữ liệu tài khoản & riêng tư */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        {/* Cột trái: Thẻ hồ sơ sinh viên */}
        <section className="ulc-card flex flex-col gap-6 p-6">
          {/* Tinted Hero Identity Block */}
          <div className="rounded-ulc-card bg-ulc-accent-soft p-5 dark:bg-ulc-dark-accent-soft">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-ulc-primary dark:text-ulc-dark-accent">
                Hồ sơ sinh viên
              </span>
              {contributionLabel && (
                <span className="inline-flex items-center gap-1.5 rounded-ulc-badge bg-ulc-surface/90 px-2.5 py-1 text-xs font-semibold text-ulc-primary dark:bg-ulc-dark-surface/90 dark:text-ulc-dark-accent">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{contributionLabel}</span>
                  {averageScore !== null && (
                    <span className="text-ulc-secondary dark:text-ulc-dark-secondary">
                      · {averageScore.toFixed(2)}/5
                    </span>
                  )}
                </span>
              )}
            </div>
            <h2 className="mt-2 text-2xl font-bold leading-tight text-ulc-text dark:text-ulc-dark-text sm:text-[32px] sm:leading-[44px]">
              {form.full_name || "Sinh viên HCMUS"}
            </h2>
          </div>

          {!isEditing ? (
            <>
              {/* Phần Giới thiệu */}
              <div className="flex flex-col gap-2">
                <h3 className="text-lg font-bold text-ulc-text dark:text-ulc-dark-text">
                  Giới thiệu
                </h3>
                {form.bio.trim() ? (
                  <p className="whitespace-pre-wrap text-[15px] leading-[22px] text-ulc-secondary dark:text-ulc-dark-secondary">
                    {form.bio}
                  </p>
                ) : (
                  <p className="text-sm italic text-ulc-secondary dark:text-ulc-dark-secondary">
                    Chưa cập nhật giới thiệu bản thân. Nhấn &ldquo;Chỉnh sửa hồ sơ&rdquo; để bổ sung.
                  </p>
                )}
              </div>

              <div className="h-px w-full bg-ulc-border dark:bg-ulc-dark-border" />

              {/* Danh sách thông tin học vụ key-value */}
              <dl className="divide-y divide-ulc-border dark:divide-ulc-dark-border">
                <div className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0">
                  <dt className="text-sm text-ulc-secondary dark:text-ulc-dark-secondary">
                    Khoa / Bộ môn
                  </dt>
                  <dd className="text-sm font-semibold text-ulc-text dark:text-ulc-dark-text">
                    {displayDepartment}
                  </dd>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <dt className="text-sm text-ulc-secondary dark:text-ulc-dark-secondary">
                    Chuyên ngành
                  </dt>
                  <dd className="text-sm font-semibold text-ulc-text dark:text-ulc-dark-text">
                    {form.major.trim() || (
                      <span className="font-normal italic text-ulc-secondary dark:text-ulc-dark-secondary">
                        Chưa cập nhật
                      </span>
                    )}
                  </dd>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <dt className="text-sm text-ulc-secondary dark:text-ulc-dark-secondary">
                    Khóa học
                  </dt>
                  <dd className="text-sm font-semibold text-ulc-text dark:text-ulc-dark-text">
                    {form.cohort_year.trim() || (
                      <span className="font-normal italic text-ulc-secondary dark:text-ulc-dark-secondary">
                        Chưa cập nhật
                      </span>
                    )}
                  </dd>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 py-3 last:pb-0">
                  <dt className="text-sm text-ulc-secondary dark:text-ulc-dark-secondary">
                    Mã số sinh viên
                  </dt>
                  <dd className="flex items-center gap-2 text-sm font-semibold text-ulc-text dark:text-ulc-dark-text">
                    <span>
                      {form.student_code.trim() || (
                        <span className="font-normal italic text-ulc-secondary dark:text-ulc-dark-secondary">
                          Chưa cập nhật
                        </span>
                      )}
                    </span>
                    {form.student_code.trim() && (
                      <span className="inline-flex items-center gap-1 rounded-ulc-badge bg-ulc-muted px-2 py-0.5 text-[11px] font-medium text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary">
                        {privacy.show_student_code ? (
                          <>
                            <Eye className="h-3 w-3" aria-hidden="true" />
                            <span>Công khai</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="h-3 w-3" aria-hidden="true" />
                            <span>Chỉ bạn thấy</span>
                          </>
                        )}
                      </span>
                    )}
                  </dd>
                </div>
              </dl>
            </>
          ) : (
            <form
              id="myProfileForm"
              onSubmit={handleSaveProfile}
              className="grid grid-cols-1 gap-4 sm:grid-cols-2"
            >
              <div>
                <label
                  htmlFor="full_name"
                  className="mb-1.5 block text-sm font-medium text-ulc-text dark:text-ulc-dark-text"
                >
                  Họ và tên <span className="text-ulc-danger dark:text-ulc-dark-danger">*</span>
                </label>
                <input
                  id="full_name"
                  name="full_name"
                  value={form.full_name}
                  onChange={handleFieldChange}
                  disabled={isSavingProfile}
                  maxLength={FIELD_MAX_LENGTH.full_name}
                  required
                  className="ulc-input"
                />
              </div>

              <div>
                <label
                  htmlFor="student_code"
                  className="mb-1.5 block text-sm font-medium text-ulc-text dark:text-ulc-dark-text"
                >
                  Mã số sinh viên
                </label>
                <input
                  id="student_code"
                  name="student_code"
                  value={form.student_code}
                  onChange={handleFieldChange}
                  disabled={isSavingProfile}
                  maxLength={FIELD_MAX_LENGTH.student_code}
                  placeholder="Ví dụ: 22120001"
                  className="ulc-input"
                />
              </div>

              <div>
                <label
                  htmlFor="email"
                  className="mb-1.5 block text-sm font-medium text-ulc-text dark:text-ulc-dark-text"
                >
                  Email trường
                </label>
                <input
                  id="email"
                  type="email"
                  name="email"
                  value={form.email}
                  disabled
                  className="ulc-input cursor-not-allowed bg-ulc-muted text-ulc-secondary dark:bg-ulc-dark-muted dark:text-ulc-dark-secondary"
                />
              </div>

              <div>
                <label
                  htmlFor="department_id"
                  className="mb-1.5 block text-sm font-medium text-ulc-text dark:text-ulc-dark-text"
                >
                  Khoa / Bộ môn
                </label>
                <select
                  id="department_id"
                  name="department_id"
                  value={form.department_id}
                  onChange={handleFieldChange}
                  disabled={isSavingProfile}
                  className="ulc-select"
                >
                  <option value="">-- Chọn khoa --</option>
                  {departments.map((d) => (
                    <option key={d.department_id} value={d.department_id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="major"
                  className="mb-1.5 block text-sm font-medium text-ulc-text dark:text-ulc-dark-text"
                >
                  Chuyên ngành
                </label>
                <input
                  id="major"
                  name="major"
                  value={form.major}
                  onChange={handleFieldChange}
                  disabled={isSavingProfile}
                  maxLength={FIELD_MAX_LENGTH.major}
                  placeholder="Ví dụ: Khoa học máy tính"
                  className="ulc-input"
                />
              </div>

              <div>
                <label
                  htmlFor="cohort_year"
                  className="mb-1.5 block text-sm font-medium text-ulc-text dark:text-ulc-dark-text"
                >
                  Khóa học
                </label>
                <input
                  id="cohort_year"
                  type="number"
                  name="cohort_year"
                  value={form.cohort_year}
                  onChange={handleFieldChange}
                  disabled={isSavingProfile}
                  min={1990}
                  max={2100}
                  placeholder="Ví dụ: 2023"
                  className="ulc-input"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="bio"
                  className="mb-1.5 block text-sm font-medium text-ulc-text dark:text-ulc-dark-text"
                >
                  Giới thiệu bản thân
                </label>
                <textarea
                  id="bio"
                  name="bio"
                  rows={4}
                  value={form.bio}
                  onChange={handleFieldChange}
                  disabled={isSavingProfile}
                  maxLength={FIELD_MAX_LENGTH.bio}
                  placeholder="Mục tiêu học tập, môn học quan tâm hoặc lịch rảnh của bạn..."
                  className="ulc-input resize-y"
                />
              </div>
            </form>
          )}
        </section>

        {/* Cột phải: Quyền riêng tư */}
        <aside className="ulc-card flex flex-col gap-3.5 p-6">
          <div>
            <h2 className="text-xl font-bold text-ulc-text dark:text-ulc-dark-text">
              Quyền riêng tư
            </h2>
            <p className="mt-1 text-xs leading-[17px] text-ulc-secondary dark:text-ulc-dark-secondary">
              Chọn thông tin được phép hiển thị khi thành viên khác xem hồ sơ của bạn.
            </p>
          </div>

            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-ulc-md border border-ulc-border p-3 transition-colors hover:bg-ulc-muted/60 dark:border-ulc-dark-border dark:hover:bg-ulc-dark-muted/60">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-ulc-text dark:text-ulc-dark-text">
                  Hiển thị Mã số sinh viên
                </div>
                <div className="text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
                  Mặc định ẩn với người khác
                </div>
              </div>
              <span className="relative inline-flex shrink-0 items-center">
                <input
                  type="checkbox"
                  checked={privacy.show_student_code}
                  disabled={isSavingPrivacy}
                  onChange={() => void handleTogglePrivacy("show_student_code")}
                  className="peer sr-only"
                />
                <span className="h-6 w-11 rounded-full bg-ulc-border transition-colors peer-checked:bg-ulc-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ulc-primary/40 peer-disabled:opacity-60 dark:bg-ulc-dark-border dark:peer-checked:bg-ulc-dark-accent" />
                <span className="pointer-events-none absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5 dark:bg-ulc-dark-bg" />
              </span>
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-ulc-md border border-ulc-border p-3 transition-colors hover:bg-ulc-muted/60 dark:border-ulc-dark-border dark:hover:bg-ulc-dark-muted/60">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-ulc-text dark:text-ulc-dark-text">
                  Hiển thị Giới thiệu bản thân
                </div>
                <div className="text-xs text-ulc-secondary dark:text-ulc-dark-secondary">
                  Cho phép thành viên xem phần bio
                </div>
              </div>
              <span className="relative inline-flex shrink-0 items-center">
                <input
                  type="checkbox"
                  checked={privacy.show_bio}
                  disabled={isSavingPrivacy}
                  onChange={() => void handleTogglePrivacy("show_bio")}
                  className="peer sr-only"
                />
              <span className="h-6 w-11 rounded-full bg-ulc-border transition-colors peer-checked:bg-ulc-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ulc-primary/40 peer-disabled:opacity-60 dark:bg-ulc-dark-border dark:peer-checked:bg-ulc-dark-accent" />
              <span className="pointer-events-none absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5 dark:bg-ulc-dark-bg" />
            </span>
          </label>

          <div className="my-1 h-px w-full bg-ulc-border dark:bg-ulc-dark-border" />

          {/* Đổi mật khẩu bằng mật khẩu cũ */}
          <form onSubmit={handleChangePassword} className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-ulc-primary dark:text-ulc-dark-accent" aria-hidden="true" />
              <h2 className="text-lg font-bold text-ulc-text dark:text-ulc-dark-text">
                Đổi mật khẩu
              </h2>
            </div>

            {passwordFeedback && (
              <div
                role="alert"
                className={`rounded-ulc-md border px-3 py-2 text-xs font-medium ${
                  passwordFeedback.type === "error"
                    ? "border-ulc-danger/30 bg-ulc-danger-bg text-ulc-danger dark:border-ulc-dark-danger/35 dark:bg-ulc-dark-danger-bg dark:text-ulc-dark-danger"
                    : "border-ulc-success/30 bg-ulc-success-bg text-ulc-success dark:border-ulc-dark-success/35 dark:bg-ulc-dark-success-bg dark:text-ulc-dark-success"
                }`}
              >
                {passwordFeedback.message}
              </div>
            )}

            <div className="flex flex-col gap-1">
              <label htmlFor="pwd-current" className="text-xs font-semibold text-ulc-text dark:text-ulc-dark-text">
                Mật khẩu hiện tại
              </label>
              <div className="relative">
                <input
                  id="pwd-current"
                  type={showPwdFields.current ? "text" : "password"}
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  disabled={isChangingPassword}
                  placeholder="Nhập mật khẩu cũ"
                  className="ulc-input py-2.5 pr-10 text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowPwdFields((p) => ({ ...p, current: !p.current }))}
                  aria-label={showPwdFields.current ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-ulc-sm p-1 text-ulc-secondary hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:text-ulc-dark-text"
                >
                  {showPwdFields.current ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="pwd-new" className="text-xs font-semibold text-ulc-text dark:text-ulc-dark-text">
                Mật khẩu mới
              </label>
              <div className="relative">
                <input
                  id="pwd-new"
                  type={showPwdFields.next ? "text" : "password"}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  disabled={isChangingPassword}
                  placeholder="Tối thiểu 8 ký tự"
                  className="ulc-input py-2.5 pr-10 text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowPwdFields((p) => ({ ...p, next: !p.next }))}
                  aria-label={showPwdFields.next ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-ulc-sm p-1 text-ulc-secondary hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:text-ulc-dark-text"
                >
                  {showPwdFields.next ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="pwd-confirm" className="text-xs font-semibold text-ulc-text dark:text-ulc-dark-text">
                Xác nhận mật khẩu mới
              </label>
              <div className="relative">
                <input
                  id="pwd-confirm"
                  type={showPwdFields.confirm ? "text" : "password"}
                  autoComplete="new-password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  disabled={isChangingPassword}
                  placeholder="Nhập lại mật khẩu mới"
                  className="ulc-input py-2.5 pr-10 text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowPwdFields((p) => ({ ...p, confirm: !p.confirm }))}
                  aria-label={showPwdFields.confirm ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-ulc-sm p-1 text-ulc-secondary hover:text-ulc-text dark:text-ulc-dark-secondary dark:hover:text-ulc-dark-text"
                >
                  {showPwdFields.confirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isChangingPassword}
              className="ulc-btn-primary mt-1 w-full py-2.5 text-xs"
            >
              {isChangingPassword ? "Đang đổi mật khẩu..." : "Cập nhật mật khẩu"}
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}
