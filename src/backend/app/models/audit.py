"""Журнал действий с задачами (audit log)."""

import enum
from datetime import UTC, datetime

from sqlalchemy import DateTime, Enum, ForeignKey, Index, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class TaskAction(str, enum.Enum):
    CREATED = "created"
    MOVED = "moved"
    UPDATED = "updated"
    DELETED = "deleted"


class TaskEvent(Base):
    """Одно действие с задачей: кто, что и когда сделал.

    Ссылка на задачу хранится без внешнего ключа, а название копируется в событие:
    после удаления задачи её история должна остаться в журнале доски.
    """

    __tablename__ = "task_events"
    # история задачи выбирается по доске и задаче; этот же индекс обслуживает журнал доски
    __table_args__ = (Index("ix_task_events_board_task", "board_id", "task_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    board_id: Mapped[int] = mapped_column(ForeignKey("boards.id"))
    task_id: Mapped[int] = mapped_column(Integer)
    task_title: Mapped[str] = mapped_column(String(255))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    action: Mapped[TaskAction] = mapped_column(Enum(TaskAction))
    field: Mapped[str | None] = mapped_column(String(50), nullable=True)
    old_value: Mapped[str | None] = mapped_column(String(255), nullable=True)
    new_value: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(UTC))

    user = relationship("User")
