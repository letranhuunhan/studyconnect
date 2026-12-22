import json
from typing import Any
from uuid import UUID

from app.modules.group_members.schemas import (
    AuditLogInput,
    GroupSummary,
    LockedGroup,
    NotificationInput,
)


def get_int_config(connection: Any, config_key: str, default_value: int) -> int:
    row = connection.execute(
        "SELECT config_value FROM system_configs WHERE config_key = %s",
        (config_key,),
    ).fetchone()
    if row is None or not str(row[0]).strip().isdigit():
        return default_value
    parsed = int(str(row[0]).strip())
    return parsed if parsed >= 1 else default_value


def insert_audit_log(connection: Any, entry: AuditLogInput) -> None:
    metadata_json = json.dumps(entry.metadata) if entry.metadata is not None else None
    connection.execute(
        """
        INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, reason, metadata)
        VALUES (%s, %s, 'study_group', %s, %s, %s::jsonb)
        """,
        (entry.actor_id, entry.action, entry.entity_id, entry.reason, metadata_json),
    )


def insert_notification(connection: Any, entry: NotificationInput) -> None:
    connection.execute(
        """
        INSERT INTO notifications (user_id, title, body, link_url)
        VALUES (%s, %s, %s, %s)
        """,
        (entry.user_id, entry.title, entry.body, entry.link_url),
    )


def fetch_group_summary(connection: Any, group_id: UUID) -> GroupSummary | None:
    row = connection.execute(
        """
        SELECT group_id, status::text, department_id
        FROM study_groups
        WHERE group_id = %s
        """,
        (group_id,),
    ).fetchone()
    if row is None:
        return None
    return GroupSummary(group_id=row[0], status=str(row[1]), department_id=row[2])


def lock_group_for_update(connection: Any, group_id: UUID) -> LockedGroup | None:
    row = connection.execute(
        """
        SELECT group_id, name, status::text, max_members, department_id
        FROM study_groups
        WHERE group_id = %s
        FOR UPDATE
        """,
        (group_id,),
    ).fetchone()
    if row is None:
        return None
    return LockedGroup(
        group_id=row[0],
        name=str(row[1]),
        status=str(row[2]),
        max_members=int(row[3]),
        department_id=row[4],
    )


def is_active_member(connection: Any, group_id: UUID, user_id: UUID) -> bool:
    row = connection.execute(
        """
        SELECT 1
        FROM group_memberships
        WHERE group_id = %s
          AND user_id = %s
          AND is_active = TRUE
        """,
        (group_id, user_id),
    ).fetchone()
    return row is not None


def lock_active_membership(
    connection: Any,
    group_id: UUID,
    user_id: UUID,
) -> tuple[UUID, str] | None:
    row = connection.execute(
        """
        SELECT membership_id, group_role::text
        FROM group_memberships
        WHERE group_id = %s
          AND user_id = %s
          AND is_active = TRUE
        FOR UPDATE
        """,
        (group_id, user_id),
    ).fetchone()
    if row is None:
        return None
    return row[0], str(row[1])


def is_department_admin_in_scope(
    connection: Any,
    actor_id: UUID,
    department_id: UUID | None,
) -> bool:
    if department_id is None:
        return False
    row = connection.execute(
        """
        SELECT 1
        FROM user_role_assignments
        WHERE user_id = %s
          AND role = 'DepartmentAdmin'::system_role_type
          AND department_id = %s
        """,
        (actor_id, department_id),
    ).fetchone()
    return row is not None


def list_active_members(connection: Any, group_id: UUID) -> list[tuple[Any, ...]]:
    return connection.execute(
        """
        SELECT
            gm.user_id,
            u.full_name,
            u.avatar_url,
            gm.group_role::text,
            d.name AS department_name,
            sp.major,
            gm.joined_at
        FROM group_memberships gm
        JOIN users u ON u.user_id = gm.user_id
        LEFT JOIN student_profiles sp ON sp.user_id = gm.user_id
        LEFT JOIN departments d ON d.department_id = sp.department_id
        WHERE gm.group_id = %s
          AND gm.is_active = TRUE
        ORDER BY
            CASE gm.group_role
                WHEN 'Leader'::member_group_role THEN 1
                WHEN 'ViceLeader'::member_group_role THEN 2
                ELSE 3
            END,
            gm.joined_at ASC,
            gm.membership_id ASC
        """,
        (group_id,),
    ).fetchall()


def lock_target_member_with_status(
    connection: Any,
    group_id: UUID,
    target_user_id: UUID,
) -> tuple[UUID, str, str] | None:
    row = connection.execute(
        """
        SELECT gm.membership_id, gm.group_role::text, u.status::text
        FROM group_memberships gm
        JOIN users u ON u.user_id = gm.user_id
        WHERE gm.group_id = %s
          AND gm.user_id = %s
          AND gm.is_active = TRUE
        FOR UPDATE OF gm
        """,
        (group_id, target_user_id),
    ).fetchone()
    if row is None:
        return None
    return row[0], str(row[1]), str(row[2])


def update_membership_role(connection: Any, membership_id: UUID, new_role: str) -> None:
    connection.execute(
        """
        UPDATE group_memberships
        SET group_role = %s::member_group_role
        WHERE membership_id = %s
        """,
        (new_role, membership_id),
    )


def deactivate_membership(connection: Any, membership_id: UUID) -> None:
    connection.execute(
        """
        UPDATE group_memberships
        SET is_active = FALSE,
            group_role = 'Member'::member_group_role,
            left_at = NOW()
        WHERE membership_id = %s
        """,
        (membership_id,),
    )


def revoke_member_download_requests(
    connection: Any,
    group_id: UUID,
    user_id: UUID,
) -> None:
    connection.execute(
        """
        UPDATE file_download_requests
        SET status = 'Revoked'::download_request_status, updated_at = NOW()
        WHERE requester_id = %s
          AND status IN (
              'Pending'::download_request_status,
              'Approved'::download_request_status
          )
          AND file_id IN (
              SELECT file_id
              FROM group_files
              WHERE group_id = %s
          )
        """,
        (user_id, group_id),
    )


def lock_remaining_active_members(
    connection: Any,
    group_id: UUID,
    excluded_user_id: UUID,
) -> list[tuple[Any, ...]]:
    return connection.execute(
        """
        SELECT
            gm.membership_id,
            gm.user_id,
            gm.group_role::text,
            gm.joined_at,
            u.status::text
        FROM group_memberships gm
        JOIN users u ON u.user_id = gm.user_id
        WHERE gm.group_id = %s
          AND gm.is_active = TRUE
          AND gm.user_id <> %s
        ORDER BY gm.joined_at ASC, gm.membership_id ASC
        FOR UPDATE OF gm
        """,
        (group_id, excluded_user_id),
    ).fetchall()


def archive_empty_group(connection: Any, group_id: UUID) -> None:
    connection.execute(
        """
        UPDATE study_groups
        SET status = 'Archived'::group_status,
            archived_at = NOW(),
            updated_at = NOW()
        WHERE group_id = %s
        """,
        (group_id,),
    )


def cancel_group_open_join_requests(connection: Any, group_id: UUID) -> None:
    connection.execute(
        """
        UPDATE join_requests
        SET status = 'Cancelled'::join_request_status,
            waitlist_position = NULL,
            offer_expires_at = NULL,
            updated_at = NOW()
        WHERE group_id = %s
          AND status IN (
              'Pending'::join_request_status,
              'Waitlisted'::join_request_status
          )
        """,
        (group_id,),
    )


def list_active_admins_for_department(
    connection: Any,
    department_id: UUID | None,
) -> list[UUID]:
    rows = connection.execute(
        """
        SELECT DISTINCT ura.user_id
        FROM user_role_assignments ura
        JOIN users u ON u.user_id = ura.user_id
        WHERE u.status = 'Active'::account_status
          AND (
              ura.role = 'SchoolAdmin'::system_role_type
              OR (
                  %s::uuid IS NOT NULL
                  AND ura.role = 'DepartmentAdmin'::system_role_type
                  AND ura.department_id = %s::uuid
              )
          )
        ORDER BY ura.user_id
        """,
        (department_id, department_id),
    ).fetchall()
    return [row[0] for row in rows]


def expire_overdue_waitlist_offers(
    connection: Any,
    group_id: UUID,
) -> list[tuple[UUID, UUID]]:
    rows = connection.execute(
        """
        UPDATE join_requests
        SET status = 'Expired'::join_request_status,
            waitlist_position = NULL,
            updated_at = NOW()
        WHERE group_id = %s
          AND status = 'Waitlisted'::join_request_status
          AND offer_expires_at IS NOT NULL
          AND offer_expires_at <= NOW()
        RETURNING request_id, user_id
        """,
        (group_id,),
    ).fetchall()
    return [(row[0], row[1]) for row in rows]


def count_active_members(connection: Any, group_id: UUID) -> int:
    row = connection.execute(
        """
        SELECT COUNT(*)
        FROM group_memberships
        WHERE group_id = %s AND is_active = TRUE
        """,
        (group_id,),
    ).fetchone()
    return int(row[0]) if row else 0


def count_active_waitlist_offers(connection: Any, group_id: UUID) -> int:
    row = connection.execute(
        """
        SELECT COUNT(*)
        FROM join_requests
        WHERE group_id = %s
          AND status = 'Waitlisted'::join_request_status
          AND offer_expires_at IS NOT NULL
          AND offer_expires_at > NOW()
        """,
        (group_id,),
    ).fetchone()
    return int(row[0]) if row else 0


def pop_next_waitlist_candidate(
    connection: Any,
    group_id: UUID,
) -> tuple[UUID, UUID, str] | None:
    row = connection.execute(
        """
        SELECT jr.request_id, jr.user_id, u.status::text
        FROM join_requests jr
        JOIN users u ON u.user_id = jr.user_id
        WHERE jr.group_id = %s
          AND jr.status = 'Waitlisted'::join_request_status
          AND jr.slot_offered_at IS NULL
        ORDER BY jr.waitlist_position ASC NULLS LAST, jr.created_at ASC, jr.request_id ASC
        LIMIT 1
        FOR UPDATE OF jr
        """,
        (group_id,),
    ).fetchone()
    if row is None:
        return None
    return row[0], row[1], str(row[2])


def has_active_waitlist_offer(connection: Any, group_id: UUID, user_id: UUID) -> bool:
    row = connection.execute(
        """
        SELECT 1
        FROM join_requests
        WHERE group_id = %s
          AND user_id = %s
          AND status = 'Waitlisted'::join_request_status
          AND offer_expires_at IS NOT NULL
          AND offer_expires_at > NOW()
        """,
        (group_id, user_id),
    ).fetchone()
    return row is not None


def count_user_active_groups(connection: Any, user_id: UUID) -> int:
    row = connection.execute(
        """
        SELECT COUNT(*)
        FROM group_memberships gm
        JOIN study_groups sg ON sg.group_id = gm.group_id
        WHERE gm.user_id = %s
          AND gm.is_active = TRUE
          AND sg.status IN (
              'Pending Approval'::group_status,
              'Active'::group_status,
              'Full'::group_status,
              'Locked'::group_status
          )
        """,
        (user_id,),
    ).fetchone()
    return int(row[0]) if row else 0


def cancel_waitlist_request(connection: Any, request_id: UUID) -> None:
    connection.execute(
        """
        UPDATE join_requests
        SET status = 'Cancelled'::join_request_status,
            waitlist_position = NULL,
            updated_at = NOW()
        WHERE request_id = %s
        """,
        (request_id,),
    )


def assign_waitlist_offer(connection: Any, request_id: UUID, hold_hours: int) -> None:
    connection.execute(
        """
        UPDATE join_requests
        SET slot_offered_at = NOW(),
            offer_expires_at = NOW() + make_interval(hours => %s),
            waitlist_position = NULL,
            updated_at = NOW()
        WHERE request_id = %s
        """,
        (hold_hours, request_id),
    )


def recompress_waitlist_positions(connection: Any, group_id: UUID) -> None:
    connection.execute(
        """
        WITH ranked AS (
            SELECT request_id,
                   ROW_NUMBER() OVER (
                       ORDER BY waitlist_position ASC NULLS LAST, created_at ASC, request_id ASC
                   ) AS new_pos
            FROM join_requests
            WHERE group_id = %s
              AND status = 'Waitlisted'::join_request_status
              AND slot_offered_at IS NULL
        )
        UPDATE join_requests jr
        SET waitlist_position = ranked.new_pos
        FROM ranked
        WHERE jr.request_id = ranked.request_id
          AND jr.waitlist_position IS DISTINCT FROM ranked.new_pos
        """,
        (group_id,),
    )


def update_group_status(connection: Any, group_id: UUID, target_status: str) -> None:
    connection.execute(
        """
        UPDATE study_groups
        SET status = %s::group_status, updated_at = NOW()
        WHERE group_id = %s
        """,
        (target_status, group_id),
    )
