from dataclasses import dataclass


@dataclass(frozen=True)
class NotificationCreateInput:
    user_id: str
    title: str
    body: str
    link_url: str | None = None


@dataclass(frozen=True)
class NotificationListFilter:
    user_id: str
    is_read: bool | None = None
    page: int = 1
    limit: int = 20


@dataclass(frozen=True)
class MarkReadParams:
    user_id: str
    notification_id: str
