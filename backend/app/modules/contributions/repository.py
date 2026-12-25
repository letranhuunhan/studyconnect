from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP
import json
from typing import Any

from psycopg import Connection

from app.exceptions import AppError
from app.modules.contributions.schemas import (
    AuditLogPayload,
    MetricCounters,
    MetricUpsertData,
    ReviewUpsertInput,
    SystemSignalType,
)

_TWO_PLACES = Decimal("0.01")


def _round_decimal_two(value: Any) -> float:
    return float(Decimal(str(value)).quantize(_TWO_PLACES, rounding=ROUND_HALF_UP))


def get_study_group_info(
    connection: Connection[Any],
    group_id: str,
) -> dict[str, Any] | None:
    row = connection.execute(
        """
        SELECT group_id::text, department_id::text, status::text, name
        FROM study_groups
        WHERE group_id = %s::uuid
        """,
        (group_id,),
    ).fetchone()
    if row is None:
        return None
    return {
        "groupId": str(row[0]),
        "departmentId": str(row[1]) if row[1] is not None else None,
        "status": str(row[2]),
        "name": str(row[3]),
    }


def get_active_membership(
    connection: Connection[Any],
    group_id: str,
    user_id: str,
) -> dict[str, Any] | None:
    row = connection.execute(
        """
        SELECT group_role::text, joined_at
        FROM group_memberships
        WHERE group_id = %s::uuid
          AND user_id = %s::uuid
          AND is_active = TRUE
        """,
        (group_id, user_id),
    ).fetchone()
    if row is None:
        return None
    return {
        "groupRole": str(row[0]),
        "joinedAt": row[1],
    }


def list_active_group_members(
    connection: Connection[Any],
    group_id: str,
) -> list[dict[str, Any]]:
    rows = connection.execute(
        """
        SELECT gm.user_id::text, u.full_name, gm.group_role::text, gm.joined_at
        FROM group_memberships gm
        JOIN users u ON u.user_id = gm.user_id
        WHERE gm.group_id = %s::uuid
          AND gm.is_active = TRUE
        ORDER BY
            CASE gm.group_role::text
                WHEN 'Leader' THEN 1
                WHEN 'ViceLeader' THEN 2
                ELSE 3
            END,
            gm.joined_at ASC,
            u.full_name ASC
        """,
        (group_id,),
    ).fetchall()
    return [
        {
            "userId": str(row[0]),
            "fullName": str(row[1]),
            "groupRole": str(row[2]),
            "joinedAt": row[3],
        }
        for row in rows
    ]


def acquire_reviewer_rate_lock(
    connection: Connection[Any],
    reviewer_id: str,
) -> None:
    lock_key = f"member_review_rate:{reviewer_id}"
    connection.execute(
        "SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))",
        (lock_key,),
    )


def count_recent_reviews_by_reviewer(
    connection: Connection[Any],
    reviewer_id: str,
    window_seconds: int = 60,
) -> int:
    row = connection.execute(
        """
        SELECT COUNT(*)
        FROM member_reviews
        WHERE reviewer_id = %s::uuid
          AND created_at >= NOW() - (%s * INTERVAL '1 second')
        """,
        (reviewer_id, window_seconds),
    ).fetchone()
    return int(row[0]) if row is not None else 0


def acquire_review_pair_lock(
    connection: Connection[Any],
    group_id: str,
    reviewer_id: str,
    reviewee_id: str,
) -> None:
    lock_key = f"member_review:{group_id}:{reviewer_id}:{reviewee_id}"
    connection.execute(
        "SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))",
        (lock_key,),
    )


def get_existing_review_for_pair(
    connection: Connection[Any],
    group_id: str,
    reviewer_id: str,
    reviewee_id: str,
) -> dict[str, Any] | None:
    row = connection.execute(
        """
        SELECT review_id::text, score, created_at
        FROM member_reviews
        WHERE group_id = %s::uuid
          AND reviewer_id = %s::uuid
          AND reviewee_id = %s::uuid
        FOR UPDATE
        """,
        (group_id, reviewer_id, reviewee_id),
    ).fetchone()
    if row is None:
        return None
    return {
        "reviewId": str(row[0]),
        "score": int(row[1]),
        "createdAt": row[2],
    }


def has_open_report_on_review(
    connection: Connection[Any],
    review_id: str,
) -> bool:
    """[FR-RATE-06] Kiểm tra xem đánh giá có đang bị khiếu nại ở trạng thái mở hay không."""
    row = connection.execute(
        """
        SELECT 1
        FROM reports
        WHERE target_type = 'Review'::report_target_type
          AND target_id = %s::uuid
          AND status IN (
              'New'::report_status,
              'In Review'::report_status,
              'Escalated'::report_status
          )
        LIMIT 1
        """,
        (review_id,),
    ).fetchone()
    return row is not None


def get_latest_moderated_review_removal_at(
    connection: Connection[Any],
    group_id: str,
    reviewer_id: str,
    reviewee_id: str,
) -> datetime | None:
    """[P2-2] Lấy thời điểm gần nhất đánh giá của cặp (reviewer, reviewee) bị Kiểm duyệt gỡ do vi phạm."""
    row = connection.execute(
        """
        SELECT created_at
        FROM audit_logs
        WHERE entity_type = 'reports'
          AND action = 'RESOLVE_REPORT'
          AND metadata->'removedReviewMeta'->>'groupId' = %s
          AND metadata->'removedReviewMeta'->>'reviewerId' = %s
          AND metadata->'removedReviewMeta'->>'revieweeId' = %s
        ORDER BY created_at DESC, log_id DESC
        LIMIT 1
        """,
        (group_id, reviewer_id, reviewee_id),
    ).fetchone()
    if row is None or not isinstance(row[0], datetime):
        return None
    return row[0]


def get_recent_reverse_low_review(
    connection: Connection[Any],
    group_id: str,
    reviewer_id: str,
    reviewee_id: str,
) -> dict[str, Any] | None:
    """Kiểm tra dấu hiệu trả đũa đối xứng: reviewee vừa chấm reviewer <= 2 sao trong 24h gần đây."""
    row = connection.execute(
        """
        SELECT review_id::text, score, created_at
        FROM member_reviews
        WHERE group_id = %s::uuid
          AND reviewer_id = %s::uuid
          AND reviewee_id = %s::uuid
          AND score <= 2
          AND created_at >= NOW() - INTERVAL '24 hours'
        LIMIT 1
        """,
        (group_id, reviewee_id, reviewer_id),
    ).fetchone()
    if row is None:
        return None
    return {
        "reviewId": str(row[0]),
        "score": int(row[1]),
        "createdAt": row[2].isoformat() if row[2] else None,
    }


def upsert_member_review(
    connection: Connection[Any],
    entry: ReviewUpsertInput,
) -> dict[str, Any]:
    criteria_json = (
        json.dumps(entry.criteria_detail)
        if entry.criteria_detail is not None
        else None
    )
    row = connection.execute(
        """
        INSERT INTO member_reviews (
            group_id, reviewer_id, reviewee_id, score, criteria_detail, comment, created_at
        )
        VALUES (%s::uuid, %s::uuid, %s::uuid, %s, %s::jsonb, %s, NOW())
        ON CONFLICT (group_id, reviewer_id, reviewee_id) DO UPDATE
        SET score = EXCLUDED.score,
            criteria_detail = EXCLUDED.criteria_detail,
            comment = EXCLUDED.comment,
            created_at = NOW()
        RETURNING review_id::text, score, criteria_detail, comment, created_at
        """,
        (
            entry.group_id,
            entry.reviewer_id,
            entry.reviewee_id,
            entry.score,
            criteria_json,
            entry.comment,
        ),
    ).fetchone()
    if row is None:
        raise AppError(500, "REVIEW_SAVE_FAILED", "Không thể lưu đánh giá thành viên.")
    return {
        "reviewId": str(row[0]),
        "score": int(row[1]),
        "criteriaDetail": row[2] if isinstance(row[2], dict) else {},
        "comment": row[3],
        "createdAt": row[4].isoformat() if isinstance(row[4], datetime) else None,
    }


def fetch_raw_metric_counters(
    connection: Connection[Any],
    group_id: str,
    user_id: str,
) -> MetricCounters:
    """Đồng bộ chính xác tín hiệu hợp lệ đang is_deleted=FALSE và điểm peer từ thành viên Active."""
    existing_row = connection.execute(
        """
        SELECT valid_messages_cnt, files_uploaded_cnt, schedule_updates_cnt
        FROM contribution_metrics
        WHERE group_id = %s::uuid AND user_id = %s::uuid
        """,
        (group_id, user_id),
    ).fetchone()
    existing_msg = int(existing_row[0]) if existing_row else 0
    existing_file = int(existing_row[1]) if existing_row else 0
    existing_sched = int(existing_row[2]) if existing_row else 0

    total_msg_row = connection.execute(
        "SELECT COUNT(*) FROM group_messages WHERE group_id = %s::uuid AND sender_id = %s::uuid",
        (group_id, user_id),
    ).fetchone()
    total_db_msg = int(total_msg_row[0]) if total_msg_row else 0

    valid_msg_row = connection.execute(
        """
        WITH dedup_per_minute AS (
            SELECT DISTINCT ON (
                DATE_TRUNC('minute', created_at),
                REGEXP_REPLACE(LOWER(BTRIM(content)), '\\s+', ' ', 'g')
            )
                message_id,
                created_at,
                REGEXP_REPLACE(LOWER(BTRIM(content)), '\\s+', ' ', 'g') AS norm_content
            FROM group_messages
            WHERE group_id = %s::uuid
                AND sender_id = %s::uuid
                AND is_deleted = FALSE
                AND LENGTH(BTRIM(content)) >= 5
            ORDER BY
                DATE_TRUNC('minute', created_at) ASC,
                REGEXP_REPLACE(LOWER(BTRIM(content)), '\\s+', ' ', 'g') ASC,
                created_at ASC
        ),
        ordered_msgs AS (
            SELECT
                norm_content,
                LAG(norm_content) OVER (ORDER BY created_at ASC, message_id ASC) AS prev_content
            FROM dedup_per_minute
        )
        SELECT COUNT(*)
        FROM ordered_msgs
        WHERE prev_content IS NULL OR norm_content <> prev_content
        """,
        (group_id, user_id),
    ).fetchone()
    active_db_msg = int(valid_msg_row[0]) if valid_msg_row else 0

    file_row = connection.execute(
        """
        SELECT
            COUNT(*),
            COUNT(*) FILTER (WHERE is_deleted = FALSE)
        FROM group_files
        WHERE group_id = %s::uuid AND owner_id = %s::uuid
        """,
        (group_id, user_id),
    ).fetchone()
    total_db_file = int(file_row[0]) if file_row else 0
    active_db_file = int(file_row[1]) if file_row else 0

    sched_row = connection.execute(
        """
        SELECT CASE WHEN COUNT(*) > 0 THEN 1 ELSE 0 END
        FROM availability_slots
        WHERE group_id = %s::uuid AND user_id = %s::uuid
        """,
        (group_id, user_id),
    ).fetchone()
    db_sched = int(sched_row[0]) if sched_row else 0

    peer_row = connection.execute(
        """
        SELECT COALESCE(AVG(mr.score), 0), COUNT(*)
        FROM member_reviews mr
        JOIN users reviewer ON reviewer.user_id = mr.reviewer_id
        JOIN group_memberships gm
          ON gm.group_id = mr.group_id
         AND gm.user_id = mr.reviewer_id
        WHERE mr.group_id = %s::uuid
          AND mr.reviewee_id = %s::uuid
          AND reviewer.status = 'Active'::account_status
          AND gm.is_active = TRUE
        """,
        (group_id, user_id),
    ).fetchone()
    peer_score = _round_decimal_two(peer_row[0]) if peer_row else 0.0
    review_count = int(peer_row[1]) if peer_row else 0

    resolved_msg = active_db_msg if existing_msg <= total_db_msg else existing_msg
    resolved_file = active_db_file if existing_file <= total_db_file else existing_file
    resolved_sched = max(existing_sched, db_sched)

    return MetricCounters(
        valid_messages_cnt=resolved_msg,
        files_uploaded_cnt=resolved_file,
        schedule_updates_cnt=resolved_sched,
        peer_score=peer_score,
        review_count=review_count,
    )


def increment_signal_counter(
    connection: Connection[Any],
    group_id: str,
    user_id: str,
    signal_type: SystemSignalType,
    delta: int,
) -> None:
    baseline = fetch_raw_metric_counters(connection, group_id, user_id)
    msg_delta = delta if signal_type == "valid_message" else 0
    file_delta = delta if signal_type == "file_uploaded" else 0
    sched_delta = delta if signal_type == "schedule_updated" else 0
    connection.execute(
        """
        INSERT INTO contribution_metrics (
            group_id, user_id, valid_messages_cnt, files_uploaded_cnt, schedule_updates_cnt, updated_at
        )
        VALUES (%s::uuid, %s::uuid, %s, %s, %s, NOW())
        ON CONFLICT (group_id, user_id) DO UPDATE
        SET valid_messages_cnt = %s,
            files_uploaded_cnt = %s,
            schedule_updates_cnt = %s,
            updated_at = NOW()
        """,
        (
            group_id,
            user_id,
            baseline.valid_messages_cnt + msg_delta,
            baseline.files_uploaded_cnt + file_delta,
            baseline.schedule_updates_cnt + sched_delta,
            baseline.valid_messages_cnt + msg_delta,
            baseline.files_uploaded_cnt + file_delta,
            baseline.schedule_updates_cnt + sched_delta,
        ),
    )


def touch_group_last_activity(
    connection: Connection[Any],
    group_id: str,
) -> None:
    """[OPEN-11] Ghi nhận tương tác hợp lệ để reset đồng hồ cảnh báo không hoạt động 14 ngày."""
    connection.execute(
        """
        UPDATE study_groups
        SET last_activity_at = NOW(),
            inactivity_warned_at = NULL,
            updated_at = NOW()
        WHERE group_id = %s::uuid
        """,
        (group_id,),
    )


def upsert_contribution_metric(
    connection: Connection[Any],
    data: MetricUpsertData,
) -> None:
    connection.execute(
        """
        INSERT INTO contribution_metrics (
            group_id,
            user_id,
            valid_messages_cnt,
            files_uploaded_cnt,
            schedule_updates_cnt,
            system_score,
            peer_score,
            final_score,
            updated_at
        )
        VALUES (%s::uuid, %s::uuid, %s, %s, %s, %s, %s, %s, NOW())
        ON CONFLICT (group_id, user_id) DO UPDATE
        SET valid_messages_cnt = EXCLUDED.valid_messages_cnt,
            files_uploaded_cnt = EXCLUDED.files_uploaded_cnt,
            schedule_updates_cnt = EXCLUDED.schedule_updates_cnt,
            system_score = EXCLUDED.system_score,
            peer_score = EXCLUDED.peer_score,
            final_score = EXCLUDED.final_score,
            updated_at = NOW()
        """,
        (
            data.group_id,
            data.user_id,
            data.valid_messages_cnt,
            data.files_uploaded_cnt,
            data.schedule_updates_cnt,
            data.system_score,
            data.peer_score,
            data.final_score,
        ),
    )


def list_anonymous_feedbacks(
    connection: Connection[Any],
    group_id: str,
    reviewee_id: str,
) -> list[dict[str, Any]]:
    """[OPEN-07] [BR-15] Chỉ lấy đánh giá từ người chấm đang Active trong nhóm, không trả thông tin người chấm."""
    rows = connection.execute(
        """
        SELECT mr.review_id::text, mr.score, mr.criteria_detail, mr.comment, mr.created_at
        FROM member_reviews mr
        JOIN users reviewer ON reviewer.user_id = mr.reviewer_id
        JOIN group_memberships gm
          ON gm.group_id = mr.group_id
         AND gm.user_id = mr.reviewer_id
        WHERE mr.group_id = %s::uuid
          AND mr.reviewee_id = %s::uuid
          AND reviewer.status = 'Active'::account_status
          AND gm.is_active = TRUE
        ORDER BY mr.created_at DESC, mr.review_id DESC
        """,
        (group_id, reviewee_id),
    ).fetchall()
    return [
        {
            "reviewId": str(row[0]),
            "score": int(row[1]),
            "criteriaDetail": row[2] if isinstance(row[2], dict) else {},
            "comment": row[3],
            "createdAt": row[4].isoformat() if isinstance(row[4], datetime) else None,
        }
        for row in rows
    ]


def create_audit_log(
    connection: Connection[Any],
    entry: AuditLogPayload,
) -> str:
    metadata_json = json.dumps(entry.metadata) if entry.metadata is not None else None
    row = connection.execute(
        """
        INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, reason, metadata)
        VALUES (%s::uuid, %s, %s, %s::uuid, %s, %s::jsonb)
        RETURNING log_id::text
        """,
        (
            entry.actor_id,
            entry.action,
            entry.entity_type,
            entry.entity_id,
            entry.reason,
            metadata_json,
        ),
    ).fetchone()
    if row is None:
        raise AppError(500, "AUDIT_LOG_FAILED", "Không thể ghi nhật ký kiểm toán.")
    return str(row[0])
