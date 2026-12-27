from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
import math
from typing import Any

from psycopg import Connection
from psycopg_pool import ConnectionPool

from app.config.env import settings
from app.exceptions import AppError
from app.middlewares.rbac import CurrentUser
from app.modules.contributions import repository
from app.modules.contributions.schemas import (
    AdminRecordSignalInput,
    AuditLogPayload,
    MetricUpsertData,
    RecordSignalInput,
    ReviewUpsertInput,
    SubmitReviewInput,
)

# Ngưỡng chuẩn hóa tín hiệu hệ thống về thang 0.00 .. 5.00 bằng Decimal chính xác (FR-RATE-01, OPEN-06)
_MESSAGE_TARGET_COUNT = Decimal("20")
_MESSAGE_MAX_POINTS = Decimal("2.50")
_FILE_TARGET_COUNT = Decimal("3")
_FILE_MAX_POINTS = Decimal("1.50")
_SCHEDULE_TARGET_COUNT = Decimal("2")
_SCHEDULE_MAX_POINTS = Decimal("1.00")
_MAX_SCORE_DEC = Decimal("5.00")
_HALF_WEIGHT = Decimal("0.5")
_TWO_PLACES = Decimal("0.01")
_MAX_CRITERIA_SCORE_DEVIATION = Decimal("1.0")

_ACCESSIBLE_GROUP_STATUSES = ("Active", "Full")


def _round_score(value: Decimal) -> float:
    return float(value.quantize(_TWO_PLACES, rounding=ROUND_HALF_UP))


def compute_system_score(
    valid_messages_cnt: int,
    files_uploaded_cnt: int,
    schedule_updates_cnt: int,
) -> float:
    """Quy đổi 3 tín hiệu hệ thống sang thang điểm 0.00 .. 5.00 bằng Decimal(ROUND_HALF_UP)."""
    msg_ratio = min(Decimal(max(valid_messages_cnt, 0)) / _MESSAGE_TARGET_COUNT, Decimal("1"))
    file_ratio = min(Decimal(max(files_uploaded_cnt, 0)) / _FILE_TARGET_COUNT, Decimal("1"))
    sched_ratio = min(Decimal(max(schedule_updates_cnt, 0)) / _SCHEDULE_TARGET_COUNT, Decimal("1"))

    total = (
        msg_ratio * _MESSAGE_MAX_POINTS
        + file_ratio * _FILE_MAX_POINTS
        + sched_ratio * _SCHEDULE_MAX_POINTS
    )
    return _round_score(min(_MAX_SCORE_DEC, total))


def compute_final_score(system_score: float, peer_score: float) -> float:
    """[FR-RATE-03] [BR-15] Công thức cố định 50% + 50% dùng Decimal(ROUND_HALF_UP) khớp NUMERIC(5,2)."""
    sys_dec = Decimal(str(system_score))
    peer_dec = Decimal(str(peer_score))
    return _round_score(_HALF_WEIGHT * sys_dec + _HALF_WEIGHT * peer_dec)


def resolve_contribution_label(final_score: float, has_data: bool) -> str:
    """Quy ước nhãn đóng góp theo API Contract mục A6."""
    if not has_data:
        return "Thành viên mới"
    if final_score >= 4.0:
        return "Tích cực"
    if final_score >= 2.5:
        return "Đóng góp tốt"
    return "Cần cố gắng"


def _ensure_accessible_group(
    connection: Connection[Any],
    group_id: str,
) -> dict[str, Any]:
    group = repository.get_study_group_info(connection, group_id)
    if group is None:
        raise AppError(404, "GROUP_NOT_FOUND", "Không tìm thấy phòng học.")
    if group["status"] not in _ACCESSIBLE_GROUP_STATUSES:
        raise AppError(
            403,
            "GROUP_NOT_ACCESSIBLE",
            "Phòng học hiện không ở trạng thái hoạt động để thực hiện thao tác này.",
        )
    return group


def _calculate_member_contribution_readonly(
    connection: Connection[Any],
    group_id: str,
    user_id: str,
) -> dict[str, Any]:
    """[P2-6] Tính toán chỉ đọc (không UPSERT, không giữ write-lock) cho các endpoint GET."""
    counters = repository.fetch_raw_metric_counters(connection, group_id, user_id)
    system_score = compute_system_score(
        counters.valid_messages_cnt,
        counters.files_uploaded_cnt,
        counters.schedule_updates_cnt,
    )
    if counters.review_count == 0 and settings.review_unreviewed_uses_system_score:
        final_score = system_score
    else:
        final_score = compute_final_score(system_score, counters.peer_score)

    has_data = any(
        (
            counters.valid_messages_cnt > 0,
            counters.files_uploaded_cnt > 0,
            counters.schedule_updates_cnt > 0,
            counters.review_count > 0,
        )
    )
    label = resolve_contribution_label(final_score, has_data)
    return {
        "groupId": group_id,
        "userId": user_id,
        "validMessagesCnt": counters.valid_messages_cnt,
        "filesUploadedCnt": counters.files_uploaded_cnt,
        "scheduleUpdatesCnt": counters.schedule_updates_cnt,
        "systemScore": system_score,
        "peerScore": counters.peer_score,
        "finalScore": final_score,
        "contributionLabel": label,
        "reviewCount": counters.review_count,
    }


def sync_member_contribution_in_tx(
    connection: Connection[Any],
    group_id: str,
    user_id: str,
) -> dict[str, Any]:
    """Tính toán và lưu bảng contribution_metrics — chỉ gọi từ các thao tác ghi (POST/moderation/signal)."""
    summary = _calculate_member_contribution_readonly(connection, group_id, user_id)
    repository.upsert_contribution_metric(
        connection,
        MetricUpsertData(
            group_id=group_id,
            user_id=user_id,
            valid_messages_cnt=summary["validMessagesCnt"],
            files_uploaded_cnt=summary["filesUploadedCnt"],
            schedule_updates_cnt=summary["scheduleUpdatesCnt"],
            system_score=summary["systemScore"],
            peer_score=summary["peerScore"],
            final_score=summary["finalScore"],
        ),
    )
    return summary


def _to_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _format_remaining_cooldown(remaining_seconds: int) -> str:
    safe_secs = max(1, remaining_seconds)
    days = safe_secs // 86400
    hours = (safe_secs % 86400) // 3600
    if days > 0 and hours > 0:
        return f"{days} ngày {hours} giờ"
    if days > 0:
        return f"{days} ngày"
    if hours > 0:
        minutes = (safe_secs % 3600) // 60
        return f"{hours} giờ {minutes} phút" if minutes > 0 else f"{hours} giờ"
    minutes = max(1, (safe_secs + 59) // 60)
    return f"{minutes} phút"


def _ensure_min_membership_duration(joined_at: datetime | None) -> None:
    min_hours = settings.review_min_membership_hours
    if min_hours <= 0 or joined_at is None:
        return
    elapsed = datetime.now(timezone.utc) - _to_utc(joined_at)
    if elapsed < timedelta(hours=min_hours):
        raise AppError(
            403,
            "REVIEW_MIN_MEMBERSHIP_NOT_MET",
            f"Bạn cần tham gia nhóm tối thiểu {min_hours} giờ trước khi gửi đánh giá thành viên.",
        )


def _ensure_consistent_criteria_score(
    overall_score: int,
    criteria_detail: dict[str, int] | None,
) -> None:
    if not criteria_detail:
        return
    avg_criteria = sum(Decimal(v) for v in criteria_detail.values()) / Decimal(
        len(criteria_detail)
    )
    if abs(Decimal(overall_score) - avg_criteria) > _MAX_CRITERIA_SCORE_DEVIATION:
        raise AppError(
            400,
            "INCONSISTENT_REVIEW_SCORE",
            "Điểm đánh giá tổng thể không được lệch quá 1.0 điểm so với trung bình các tiêu chí chi tiết.",
        )


def _detect_retaliation_anomalies(
    connection: Connection[Any],
    data: SubmitReviewInput,
    reviewee_system_score: float,
) -> list[str]:
    """[FR-RATE-04] [FR-RATE-06] Gắn cờ rủi ro trả đũa vào AuditLog phục vụ hậu kiểm."""
    flags: list[str] = []
    if data.payload.score <= 2:
        reverse_low = repository.get_recent_reverse_low_review(
            connection,
            data.group_id,
            data.reviewer.user_id,
            str(data.payload.reviewee_id),
        )
        if reverse_low is not None:
            flags.append("MUTUAL_LOW_SCORE_24H")

    if data.payload.score == 1 and reviewee_system_score >= 4.0:
        flags.append("ONE_STAR_AGAINST_HIGH_SYSTEM_SCORE")
    return flags


def get_my_contribution(
    pool: ConnectionPool,
    group_id: str,
    actor: CurrentUser,
) -> dict[str, Any]:
    """[FR-RATE-01,05] [OPEN-05..07] [P2-4,P2-6] Đọc chỉ số đóng góp 50/50 và nhận xét ẩn danh (chỉ đọc)."""
    with pool.connection() as connection:
        _ensure_accessible_group(connection, group_id)
        membership = repository.get_active_membership(connection, group_id, actor.user_id)
        if membership is None:
            raise AppError(
                403,
                "NOT_GROUP_MEMBER",
                "Bạn không phải thành viên đang hoạt động của nhóm này.",
            )

        summary = _calculate_member_contribution_readonly(connection, group_id, actor.user_id)
        min_reviews_for_feedback = settings.review_min_count_to_show_feedback
        if summary["reviewCount"] < min_reviews_for_feedback:
            return {
                **summary,
                "anonymousFeedbacks": [],
                "feedbackHiddenForAnonymity": summary["reviewCount"] > 0,
            }

        anonymous_feedbacks = repository.list_anonymous_feedbacks(
            connection,
            group_id,
            actor.user_id,
        )

    return {
        **summary,
        "anonymousFeedbacks": anonymous_feedbacks,
        "feedbackHiddenForAnonymity": False,
    }


def _ensure_can_view_group_overview(
    connection: Connection[Any],
    group: dict[str, Any],
    actor: CurrentUser,
) -> None:
    if actor.is_school_admin():
        return

    if actor.has_role("DepartmentAdmin") and actor.can_manage_department(group["departmentId"]):
        return

    membership = repository.get_active_membership(connection, group["groupId"], actor.user_id)
    if membership is not None:
        if group["status"] not in _ACCESSIBLE_GROUP_STATUSES:
            raise AppError(
                403,
                "GROUP_NOT_ACCESSIBLE",
                "Phòng học hiện không khả dụng để truy cập.",
            )
        if membership["groupRole"] == "Leader":
            return
        raise AppError(
            403,
            "GROUP_ROLE_FORBIDDEN",
            "Chỉ Trưởng nhóm, Admin khoa phụ trách hoặc Admin trường mới được xem tổng quan đóng góp cả nhóm.",
        )

    if actor.has_role("DepartmentAdmin"):
        raise AppError(
            403,
            "DEPARTMENT_SCOPE_FORBIDDEN",
            "Bạn không có quyền xem đóng góp của phòng ngoài phạm vi khoa được phân công.",
        )

    raise AppError(
        403,
        "NOT_GROUP_MEMBER",
        "Bạn không phải thành viên đang hoạt động của nhóm này.",
    )


def get_group_contributions_overview(
    pool: ConnectionPool,
    group_id: str,
    actor: CurrentUser,
) -> dict[str, Any]:
    """[FR-RATE-05] [OPEN-07] [P2-6] Bảng tổng quan điểm 50/50 cả nhóm (chỉ đọc, không giữ khóa ghi)."""
    with pool.connection() as connection:
        group = repository.get_study_group_info(connection, group_id)
        if group is None:
            raise AppError(404, "GROUP_NOT_FOUND", "Không tìm thấy phòng học.")

        _ensure_can_view_group_overview(connection, group, actor)
        members = repository.list_active_group_members(connection, group_id)
        items: list[dict[str, Any]] = []
        for member in members:
            summary = _calculate_member_contribution_readonly(
                connection,
                group_id,
                member["userId"],
            )
            items.append(
                {
                    "userId": member["userId"],
                    "fullName": member["fullName"],
                    "groupRole": member["groupRole"],
                    "validMessagesCnt": summary["validMessagesCnt"],
                    "filesUploadedCnt": summary["filesUploadedCnt"],
                    "scheduleUpdatesCnt": summary["scheduleUpdatesCnt"],
                    "systemScore": summary["systemScore"],
                    "peerScore": summary["peerScore"],
                    "finalScore": summary["finalScore"],
                    "contributionLabel": summary["contributionLabel"],
                    "reviewCount": summary["reviewCount"],
                }
            )

    items.sort(key=lambda item: (-item["finalScore"], item["fullName"].lower()))
    return {
        "groupId": group_id,
        "items": items,
        "total": len(items),
    }


def submit_member_review(
    pool: ConnectionPool,
    data: SubmitReviewInput,
) -> dict[str, Any]:
    """[FR-RATE-02..04] [BR-15] Gửi/cập nhật đánh giá ẩn danh kèm cooldown 7 ngày, rate-limit & phát hiện trả đũa."""
    reviewer_id = data.reviewer.user_id
    reviewee_id = str(data.payload.reviewee_id)
    if reviewer_id == reviewee_id:
        raise AppError(
            400,
            "SELF_REVIEW_FORBIDDEN",
            "Bạn không thể tự đánh giá chính mình.",
        )
    _ensure_consistent_criteria_score(data.payload.score, data.payload.criteria_detail)

    with pool.connection() as connection:
        with connection.transaction():
            _ensure_accessible_group(connection, data.group_id)

            reviewer_membership = repository.get_active_membership(
                connection,
                data.group_id,
                reviewer_id,
            )
            if reviewer_membership is None:
                raise AppError(
                    403,
                    "NOT_GROUP_MEMBER",
                    "Bạn không phải thành viên đang hoạt động của nhóm này.",
                )
            _ensure_min_membership_duration(reviewer_membership["joinedAt"])

            reviewee_membership = repository.get_active_membership(
                connection,
                data.group_id,
                reviewee_id,
            )
            if reviewee_membership is None:
                raise AppError(
                    404,
                    "REVIEWEE_NOT_IN_GROUP",
                    "Thành viên được đánh giá không còn hoạt động trong nhóm này.",
                )

            repository.acquire_reviewer_rate_lock(connection, reviewer_id)
            repository.acquire_review_pair_lock(
                connection,
                data.group_id,
                reviewer_id,
                reviewee_id,
            )
            existing = repository.get_existing_review_for_pair(
                connection,
                data.group_id,
                reviewer_id,
                reviewee_id,
            )
            updated_existing = existing is not None
            if existing is not None:
                if repository.has_open_report_on_review(
                    connection,
                    existing["reviewId"],
                ):
                    raise AppError(
                        409,
                        "REVIEW_UNDER_MODERATION",
                        "Đánh giá này đang trong quá trình kiểm duyệt khiếu nại, không thể chỉnh sửa cho đến khi có kết luận.",
                    )

                if existing["createdAt"] is not None:
                    cooldown = timedelta(days=settings.review_cooldown_days)
                    elapsed = datetime.now(timezone.utc) - _to_utc(existing["createdAt"])
                    if elapsed < cooldown:
                        remaining_secs = max(
                            1,
                            int(math.ceil((cooldown - elapsed).total_seconds())),
                        )
                        wait_text = _format_remaining_cooldown(remaining_secs)
                        raise AppError(
                            429,
                            "REVIEW_COOLDOWN_ACTIVE",
                            f"Bạn đã đánh giá thành viên này trong chu kỳ {settings.review_cooldown_days} ngày hiện tại. Còn khoảng {wait_text} nữa mới có thể cập nhật lại.",
                        )
            else:
                removed_at = repository.get_latest_moderated_review_removal_at(
                    connection,
                    data.group_id,
                    reviewer_id,
                    reviewee_id,
                )
                if removed_at is not None:
                    cooldown = timedelta(days=settings.review_cooldown_days)
                    elapsed_since_removal = datetime.now(timezone.utc) - _to_utc(removed_at)
                    if elapsed_since_removal < cooldown:
                        remaining_secs = max(
                            1,
                            int(
                                math.ceil(
                                    (cooldown - elapsed_since_removal).total_seconds()
                                )
                            ),
                        )
                        wait_text = _format_remaining_cooldown(remaining_secs)
                        raise AppError(
                            403,
                            "REVIEW_BLOCKED_AFTER_MODERATION",
                            f"Đánh giá trước của bạn cho thành viên này đã bị gỡ do vi phạm quy định. Vui lòng chờ thêm khoảng {wait_text} trước khi gửi đánh giá mới.",
                        )

            recent_reviews_cnt = repository.count_recent_reviews_by_reviewer(
                connection,
                reviewer_id,
            )
            if recent_reviews_cnt >= settings.review_max_per_minute:
                raise AppError(
                    429,
                    "REVIEW_RATE_LIMIT_EXCEEDED",
                    f"Bạn gửi đánh giá quá nhanh (tối đa {settings.review_max_per_minute} lượt/phút). Vui lòng thử lại sau.",
                )

            saved_review = repository.upsert_member_review(
                connection,
                ReviewUpsertInput(
                    group_id=data.group_id,
                    reviewer_id=reviewer_id,
                    reviewee_id=reviewee_id,
                    score=data.payload.score,
                    criteria_detail=data.payload.criteria_detail,
                    comment=data.payload.comment,
                ),
            )
            reviewee_summary = sync_member_contribution_in_tx(
                connection,
                data.group_id,
                reviewee_id,
            )
            anomaly_flags = _detect_retaliation_anomalies(
                connection,
                data,
                reviewee_summary["systemScore"],
            )
            repository.create_audit_log(
                connection,
                AuditLogPayload(
                    actor_id=reviewer_id,
                    action="SUBMIT_MEMBER_REVIEW",
                    entity_type="member_reviews",
                    entity_id=saved_review["reviewId"],
                    reason=(
                        "Đánh giá có dấu hiệu bất thường cần lưu ý"
                        if anomaly_flags
                        else None
                    ),
                    metadata={
                        "groupId": data.group_id,
                        "revieweeId": reviewee_id,
                        "score": data.payload.score,
                        "updatedExisting": updated_existing,
                        "retaliationRisk": bool(anomaly_flags),
                        "anomalyFlags": anomaly_flags,
                    },
                ),
            )

    return {
        **saved_review,
        "groupId": data.group_id,
        "revieweeId": reviewee_id,
        "updatedExisting": updated_existing,
        "revieweeContribution": {
            "systemScore": reviewee_summary["systemScore"],
            "peerScore": reviewee_summary["peerScore"],
            "finalScore": reviewee_summary["finalScore"],
            "contributionLabel": reviewee_summary["contributionLabel"],
            "reviewCount": reviewee_summary["reviewCount"],
        },
    }


def record_system_signal_in_tx(
    connection: Connection[Any],
    signal: RecordSignalInput,
) -> dict[str, Any]:
    """Hàm dùng chung trong transaction cho các module Chat / File / Schedule ghi nhận tín hiệu hệ thống."""
    _ensure_accessible_group(connection, signal.group_id)
    membership = repository.get_active_membership(
        connection,
        signal.group_id,
        signal.user_id,
    )
    if membership is None:
        raise AppError(
            403,
            "NOT_GROUP_MEMBER",
            "Thành viên không còn hoạt động trong nhóm này.",
        )

    repository.increment_signal_counter(
        connection,
        signal.group_id,
        signal.user_id,
        signal.signal_type,
        signal.delta,
    )
    if signal.touch_group_activity:
        repository.touch_group_last_activity(connection, signal.group_id)
    return sync_member_contribution_in_tx(connection, signal.group_id, signal.user_id)


def record_system_signal(
    pool: ConnectionPool,
    signal: RecordSignalInput,
) -> dict[str, Any]:
    """[FR-RATE-01] [OPEN-11] Ghi nhận tín hiệu hệ thống (tin nhắn/tài liệu/lịch rảnh) và tính lại điểm 50/50."""
    with pool.connection() as connection:
        with connection.transaction():
            return record_system_signal_in_tx(connection, signal)


def admin_record_system_signal(
    pool: ConnectionPool,
    data: AdminRecordSignalInput,
) -> dict[str, Any]:
    """Endpoint quản trị (SchoolAdmin / DepartmentAdmin đúng khoa) ghi nhận tín hiệu để đồng bộ/kiểm thử."""
    actor = data.actor
    if not (actor.is_school_admin() or actor.has_role("DepartmentAdmin")):
        raise AppError(
            403,
            "FORBIDDEN",
            "Chỉ Admin khoa phụ trách hoặc Admin trường mới được ghi nhận tín hiệu thủ công.",
        )

    with pool.connection() as connection:
        with connection.transaction():
            group = _ensure_accessible_group(connection, data.group_id)
            if not actor.is_school_admin() and not actor.can_manage_department(group["departmentId"]):
                raise AppError(
                    403,
                    "DEPARTMENT_SCOPE_FORBIDDEN",
                    "Bạn không có quyền thao tác trên phòng học ngoài phạm vi khoa được phân công.",
                )

            summary = record_system_signal_in_tx(
                connection,
                RecordSignalInput(
                    group_id=data.group_id,
                    user_id=str(data.payload.user_id),
                    signal_type=data.payload.signal_type,
                    delta=data.payload.delta,
                    touch_group_activity=True,
                ),
            )
            repository.create_audit_log(
                connection,
                AuditLogPayload(
                    actor_id=actor.user_id,
                    action="RECORD_CONTRIBUTION_SIGNAL",
                    entity_type="study_groups",
                    entity_id=data.group_id,
                    metadata={
                        "targetUserId": str(data.payload.user_id),
                        "signalType": data.payload.signal_type,
                        "delta": data.payload.delta,
                        "systemScore": summary["systemScore"],
                        "finalScore": summary["finalScore"],
                    },
                ),
            )
    return summary
