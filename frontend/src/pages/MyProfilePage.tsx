import {
  ChangeEvent,
  FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  ApiError,
  DepartmentOption,
  fetchMyProfile,
  getAllowedEmailDomains,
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

  const [form, setForm] = useState<ProfileFormState>(EMPTY_FORM);
  const [savedForm, setSavedForm] = useState<ProfileFormState>(EMPTY_FORM);
  const [privacy, setPrivacy] = useState<PrivacySettings>(DEFAULT_PRIVACY);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);

  const allowedEmailDomains = getAllowedEmailDomains();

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

      setForm(nextForm);
      setSavedForm(nextForm);
      setDepartmentName(updated.department_name ?? "");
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
      setFeedback({
        type: "success",
        message: "Đã cập nhật cài đặt quyền riêng tư.",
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

  if (status === "loading") {
    return (
      <div className="max-w-3xl mx-auto p-6 bg-[var(--bg-surface)] dark:bg-[var(--bg-surface-dark)] text-[var(--text-primary)] dark:text-[var(--text-primary-dark)]">
        <p className="text-sm text-[var(--text-muted)] dark:text-[var(--text-muted-dark)]">
          Đang tải thông tin hồ sơ...
        </p>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="max-w-3xl mx-auto p-6 space-y-3 bg-[var(--bg-surface)] dark:bg-[var(--bg-surface-dark)] text-[var(--text-primary)] dark:text-[var(--text-primary-dark)] border border-[var(--border-color)] dark:border-[var(--border-color-dark)] rounded-lg">
        <p className="text-sm text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]">
          {loadError.message}
        </p>
        {loadError.canRetry && (
          <button
            type="button"
            onClick={() => void loadProfile()}
            className="px-4 py-2 rounded bg-[var(--color-primary)] dark:bg-[var(--color-primary-dark)] text-[var(--text-on-primary)] text-sm"
          >
            Thử lại
          </button>
        )}
      </div>
    );
  }

  if (status === "empty") {
    return (
      <div className="max-w-3xl mx-auto p-6 space-y-3 bg-[var(--bg-surface)] dark:bg-[var(--bg-surface-dark)] text-[var(--text-primary)] dark:text-[var(--text-primary-dark)] border border-[var(--border-color)] dark:border-[var(--border-color-dark)] rounded-lg">
        <p className="text-sm text-[var(--text-muted)] dark:text-[var(--text-muted-dark)]">
          Chưa có dữ liệu hồ sơ cá nhân.
        </p>
        <button
          type="button"
          onClick={() => void loadProfile()}
          className="px-4 py-2 rounded bg-[var(--color-primary)] dark:bg-[var(--color-primary-dark)] text-[var(--text-on-primary)] text-sm"
        >
          Tải lại
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto p-6 space-y-6 bg-[var(--bg-surface)] dark:bg-[var(--bg-surface-dark)] text-[var(--text-primary)] dark:text-[var(--text-primary-dark)]">
      <div className="flex items-center justify-between border-b border-[var(--border-color)] dark:border-[var(--border-color-dark)] pb-4 gap-4 flex-wrap">
        <div>
          <h1 className="text-xl font-bold">Hồ sơ cá nhân</h1>
          <p className="text-sm text-[var(--text-muted)] dark:text-[var(--text-muted-dark)]">
            {departmentName || "Chưa cập nhật khoa"}
          </p>
        </div>

        {!isEditing ? (
          <button
            type="button"
            onClick={() => {
              setFeedback(null);
              setIsEditing(true);
            }}
            className="px-4 py-2 rounded bg-[var(--color-primary)] dark:bg-[var(--color-primary-dark)] text-[var(--text-on-primary)] text-sm"
          >
            Chỉnh sửa hồ sơ
          </button>
        ) : (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleCancelEdit}
              className="px-4 py-2 rounded border border-[var(--border-color)] dark:border-[var(--border-color-dark)] bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated-dark)] text-[var(--text-primary)] dark:text-[var(--text-primary-dark)] text-sm"
            >
              Hủy
            </button>
            <button
              type="submit"
              form="myProfileForm"
              disabled={isSavingProfile}
              className="px-4 py-2 rounded bg-[var(--color-primary)] dark:bg-[var(--color-primary-dark)] text-[var(--text-on-primary)] text-sm disabled:opacity-60"
            >
              {isSavingProfile ? "Đang lưu..." : "Lưu thay đổi"}
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <div
          role="alert"
          className={`text-sm p-3 rounded border border-[var(--border-color)] dark:border-[var(--border-color-dark)] ${
            feedback.type === "error"
              ? "bg-[var(--bg-danger-subtle)] dark:bg-[var(--bg-danger-subtle-dark)] text-[var(--color-danger)] dark:text-[var(--color-danger-dark)]"
              : "bg-[var(--bg-success-subtle)] dark:bg-[var(--bg-success-subtle-dark)] text-[var(--color-success)] dark:text-[var(--color-success-dark)]"
          }`}
        >
          {feedback.message}
        </div>
      )}

      <form
        id="myProfileForm"
        onSubmit={handleSaveProfile}
        className="grid grid-cols-1 sm:grid-cols-2 gap-4"
      >
        <div>
          <label
            htmlFor="full_name"
            className="block text-sm mb-1 text-[var(--text-secondary)] dark:text-[var(--text-secondary-dark)]"
          >
            Họ và tên *
          </label>
          <input
            id="full_name"
            name="full_name"
            value={form.full_name}
            onChange={handleFieldChange}
            disabled={!isEditing || isSavingProfile}
            maxLength={FIELD_MAX_LENGTH.full_name}
            required
            className="w-full border border-[var(--border-color)] dark:border-[var(--border-color-dark)] rounded p-2 bg-[var(--bg-input)] dark:bg-[var(--bg-input-dark)] text-[var(--text-primary)] dark:text-[var(--text-primary-dark)] disabled:bg-[var(--bg-disabled)] dark:disabled:bg-[var(--bg-disabled-dark)]"
          />
        </div>

        <div>
          <label
            htmlFor="student_code"
            className="block text-sm mb-1 text-[var(--text-secondary)] dark:text-[var(--text-secondary-dark)]"
          >
            Mã số sinh viên
          </label>
          <input
            id="student_code"
            name="student_code"
            value={form.student_code}
            onChange={handleFieldChange}
            disabled={!isEditing || isSavingProfile}
            maxLength={FIELD_MAX_LENGTH.student_code}
            className="w-full border border-[var(--border-color)] dark:border-[var(--border-color-dark)] rounded p-2 bg-[var(--bg-input)] dark:bg-[var(--bg-input-dark)] text-[var(--text-primary)] dark:text-[var(--text-primary-dark)] disabled:bg-[var(--bg-disabled)] dark:disabled:bg-[var(--bg-disabled-dark)]"
          />
        </div>

        <div>
          <label
            htmlFor="email"
            className="block text-sm mb-1 text-[var(--text-secondary)] dark:text-[var(--text-secondary-dark)]"
          >
            Email trường
            {allowedEmailDomains.length > 0
              ? ` (${allowedEmailDomains.join(", ")})`
              : ""}
          </label>
          <input
            id="email"
            type="email"
            name="email"
            value={form.email}
            disabled
            className="w-full border border-[var(--border-color)] dark:border-[var(--border-color-dark)] rounded p-2 bg-[var(--bg-disabled)] dark:bg-[var(--bg-disabled-dark)] text-[var(--text-muted)] dark:text-[var(--text-muted-dark)]"
          />
        </div>

        <div>
          <label
            htmlFor="department_id"
            className="block text-sm mb-1 text-[var(--text-secondary)] dark:text-[var(--text-secondary-dark)]"
          >
            Khoa / Bộ môn
          </label>
          <select
            id="department_id"
            name="department_id"
            value={form.department_id}
            onChange={handleFieldChange}
            disabled={!isEditing || isSavingProfile}
            className="w-full border border-[var(--border-color)] dark:border-[var(--border-color-dark)] rounded p-2 bg-[var(--bg-input)] dark:bg-[var(--bg-input-dark)] text-[var(--text-primary)] dark:text-[var(--text-primary-dark)] disabled:bg-[var(--bg-disabled)] dark:disabled:bg-[var(--bg-disabled-dark)]"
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
            className="block text-sm mb-1 text-[var(--text-secondary)] dark:text-[var(--text-secondary-dark)]"
          >
            Chuyên ngành
          </label>
          <input
            id="major"
            name="major"
            value={form.major}
            onChange={handleFieldChange}
            disabled={!isEditing || isSavingProfile}
            maxLength={FIELD_MAX_LENGTH.major}
            className="w-full border border-[var(--border-color)] dark:border-[var(--border-color-dark)] rounded p-2 bg-[var(--bg-input)] dark:bg-[var(--bg-input-dark)] text-[var(--text-primary)] dark:text-[var(--text-primary-dark)] disabled:bg-[var(--bg-disabled)] dark:disabled:bg-[var(--bg-disabled-dark)]"
          />
        </div>

        <div>
          <label
            htmlFor="cohort_year"
            className="block text-sm mb-1 text-[var(--text-secondary)] dark:text-[var(--text-secondary-dark)]"
          >
            Khóa học
          </label>
          <input
            id="cohort_year"
            type="number"
            name="cohort_year"
            value={form.cohort_year}
            onChange={handleFieldChange}
            disabled={!isEditing || isSavingProfile}
            min={1990}
            max={2100}
            className="w-full border border-[var(--border-color)] dark:border-[var(--border-color-dark)] rounded p-2 bg-[var(--bg-input)] dark:bg-[var(--bg-input-dark)] text-[var(--text-primary)] dark:text-[var(--text-primary-dark)] disabled:bg-[var(--bg-disabled)] dark:disabled:bg-[var(--bg-disabled-dark)]"
          />
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor="bio"
            className="block text-sm mb-1 text-[var(--text-secondary)] dark:text-[var(--text-secondary-dark)]"
          >
            Giới thiệu bản thân
          </label>
          <textarea
            id="bio"
            name="bio"
            rows={3}
            value={form.bio}
            onChange={handleFieldChange}
            disabled={!isEditing || isSavingProfile}
            maxLength={FIELD_MAX_LENGTH.bio}
            className="w-full border border-[var(--border-color)] dark:border-[var(--border-color-dark)] rounded p-2 bg-[var(--bg-input)] dark:bg-[var(--bg-input-dark)] text-[var(--text-primary)] dark:text-[var(--text-primary-dark)] disabled:bg-[var(--bg-disabled)] dark:disabled:bg-[var(--bg-disabled-dark)]"
          />
        </div>
      </form>

      <div className="border-t border-[var(--border-color)] dark:border-[var(--border-color-dark)] pt-4 space-y-3">
        <h2 className="font-semibold">Cài đặt quyền riêng tư</h2>

        <label className="flex items-center justify-between py-1 cursor-pointer">
          <span className="text-sm">Hiển thị Mã số sinh viên</span>
          <input
            type="checkbox"
            checked={privacy.show_student_code}
            disabled={isSavingPrivacy}
            onChange={() => void handleTogglePrivacy("show_student_code")}
            className="accent-[var(--color-primary)] dark:accent-[var(--color-primary-dark)]"
          />
        </label>

        <label className="flex items-center justify-between py-1 cursor-pointer">
          <span className="text-sm">Hiển thị Giới thiệu bản thân</span>
          <input
            type="checkbox"
            checked={privacy.show_bio}
            disabled={isSavingPrivacy}
            onChange={() => void handleTogglePrivacy("show_bio")}
            className="accent-[var(--color-primary)] dark:accent-[var(--color-primary-dark)]"
          />
        </label>
      </div>
    </div>
  );
}
