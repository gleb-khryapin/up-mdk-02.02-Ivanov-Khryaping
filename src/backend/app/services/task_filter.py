"""Фильтрация задач доски по исполнителю, метке и сроку."""

import enum
from collections.abc import Iterable
from datetime import date, timedelta

from app.models.board import Task, TaskStatus

UNASSIGNED = "none"


class DueFilter(str, enum.Enum):
    OVERDUE = "overdue"
    TODAY = "today"
    WEEK = "week"
    NONE = "none"


def is_overdue(task: Task, today: date) -> bool:
    """Просрочена задача, у которой срок прошёл, а она ещё не в колонке «Готово»."""
    return task.due_date is not None and task.due_date < today and task.status != TaskStatus.DONE


def _match_due(task: Task, due: DueFilter, today: date) -> bool:
    if due == DueFilter.NONE:
        return task.due_date is None
    if task.due_date is None:
        return False
    if due == DueFilter.OVERDUE:
        return is_overdue(task, today)
    if due == DueFilter.TODAY:
        return task.due_date == today
    return today <= task.due_date <= today + timedelta(days=7)


def filter_tasks(
    tasks: Iterable[Task],
    today: date,
    assignee: str | None = None,
    label: str | None = None,
    due: DueFilter | None = None,
) -> list[Task]:
    """Фильтры применяются одновременно: задача должна подойти под каждый заданный."""
    result = []
    for task in tasks:
        if assignee == UNASSIGNED and task.assignee_id is not None:
            continue
        if assignee not in (None, UNASSIGNED) and str(task.assignee_id) != assignee:
            continue
        if label is not None and label.strip().lower() not in (task.labels or []):
            continue
        if due is not None and not _match_due(task, due, today):
            continue
        result.append(task)
    return result


def collect_labels(tasks: Iterable[Task]) -> list[str]:
    """Все метки доски для выпадающего списка фильтра."""
    return sorted({label for task in tasks for label in (task.labels or [])})
