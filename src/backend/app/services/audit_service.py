"""Запись событий в журнал действий с задачами."""

from sqlalchemy.orm import Session

from app.models.audit import TaskAction, TaskEvent
from app.models.board import Task
from app.models.user import User

# Поля, изменение которых попадает в журнал. Позиция внутри колонки не пишется:
# это порядок карточек, а не действие с задачей.
TRACKED_FIELDS = (
    "title",
    "description",
    "status",
    "priority",
    "assignee_id",
    "branch",
    "estimate_hours",
    "labels",
    "due_date",
)


def _as_text(value) -> str | None:
    if value is None:
        return None
    if hasattr(value, "value"):
        return str(value.value)
    if isinstance(value, list):
        return ", ".join(value)[:255]
    return str(value)[:255]


def record(
    db: Session,
    task: Task,
    user: User,
    action: TaskAction,
    field: str | None = None,
    old_value=None,
    new_value=None,
) -> TaskEvent:
    event = TaskEvent(
        board_id=task.board_id,
        task_id=task.id,
        task_title=task.title,
        user_id=user.id,
        action=action,
        field=field,
        old_value=_as_text(old_value),
        new_value=_as_text(new_value),
    )
    db.add(event)
    return event


def record_changes(db: Session, task: Task, user: User, before: dict) -> None:
    """Сравнивает задачу с её состоянием до изменения и пишет событие на каждое изменённое поле."""
    for field in TRACKED_FIELDS:
        old, new = before.get(field), getattr(task, field)
        if old == new:
            continue
        action = TaskAction.MOVED if field == "status" else TaskAction.UPDATED
        record(db, task, user, action, field, old, new)


def snapshot(task: Task) -> dict:
    # список меток копируется, иначе «до» и «после» будут одним и тем же объектом
    return {field: _copy(getattr(task, field)) for field in TRACKED_FIELDS}


def _copy(value):
    return list(value) if isinstance(value, list) else value
