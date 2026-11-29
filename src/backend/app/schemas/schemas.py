"""Схемы запросов и ответов. Pydantic проверяет данные до попадания в бизнес-логику."""

from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.models.audit import TaskAction
from app.models.board import Priority, TaskStatus
from app.models.user import Role


# --- пользователи ---
class UserCreate(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=255)
    password: str = Field(min_length=6, max_length=128)
    role: Role = Role.DEVELOPER


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: EmailStr
    full_name: str
    role: Role


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# --- задачи ---
MAX_LABELS = 5
MAX_LABEL_LENGTH = 30


def normalize_labels(labels: list[str] | None) -> list[str] | None:
    """Метки без пробелов по краям, в нижнем регистре и без повторов."""
    if labels is None:
        return None
    result: list[str] = []
    for raw in labels:
        label = raw.strip().lower()
        if not label:
            continue
        if len(label) > MAX_LABEL_LENGTH:
            raise ValueError(f"Метка длиннее {MAX_LABEL_LENGTH} символов")
        if label not in result:
            result.append(label)
    if len(result) > MAX_LABELS:
        raise ValueError(f"Не больше {MAX_LABELS} меток у задачи")
    return result


class TaskCreate(BaseModel):
    title: str = Field(min_length=3, max_length=255)
    description: str = ""
    status: TaskStatus = TaskStatus.BACKLOG
    priority: Priority = Priority.MEDIUM
    assignee_id: int | None = None
    branch: str | None = Field(default=None, max_length=255)
    estimate_hours: float | None = Field(default=None, ge=0, le=1000)
    labels: list[str] = []
    due_date: date | None = None

    _labels = field_validator("labels")(normalize_labels)


class TaskUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=255)
    description: str | None = None
    status: TaskStatus | None = None
    priority: Priority | None = None
    assignee_id: int | None = None
    branch: str | None = None
    estimate_hours: float | None = Field(default=None, ge=0, le=1000)
    position: int | None = None
    labels: list[str] | None = None
    due_date: date | None = None

    _labels = field_validator("labels")(normalize_labels)


class TaskMove(BaseModel):
    """Перенос карточки в другую колонку."""

    status: TaskStatus
    position: int = Field(default=0, ge=0)
    before_id: int | None = Field(
        default=None,
        description="поставить перед этой задачей; важнее position, когда часть колонки скрыта фильтром",
    )


class TaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    board_id: int
    title: str
    description: str
    status: TaskStatus
    priority: Priority
    position: int
    author_id: int
    assignee_id: int | None
    branch: str | None
    estimate_hours: float | None
    labels: list[str] = []
    due_date: date | None = None
    created_at: datetime
    updated_at: datetime
    assignee: UserOut | None = None


# --- доски ---
class BoardCreate(BaseModel):
    title: str = Field(min_length=3, max_length=255)
    description: str = ""


class BoardOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    description: str
    owner_id: int


class ColumnOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    status: TaskStatus
    title: str
    position: int
    wip_limit: int | None


class BoardDetail(BoardOut):
    columns: list[ColumnOut]
    tasks: list[TaskOut]
    labels: list[str] = []


# --- журнал действий ---
class TaskEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    task_id: int
    task_title: str
    action: TaskAction
    field: str | None
    old_value: str | None
    new_value: str | None
    created_at: datetime
    user: UserOut
