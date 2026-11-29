"""Доски и задачи."""

from datetime import date

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import can_edit_task, get_current_user, require_lead
from app.core.database import get_db
from app.core.realtime import hub
from app.models.audit import TaskAction, TaskEvent
from app.models.board import Board, Column, Task
from app.models.user import User
from app.schemas.schemas import (
    BoardCreate,
    BoardDetail,
    BoardOut,
    ColumnOut,
    TaskCreate,
    TaskEventOut,
    TaskMove,
    TaskOut,
    TaskUpdate,
)
from app.services import audit_service
from app.services.board_service import create_default_columns, next_position, reorder_column
from app.services.task_filter import DueFilter, collect_labels, filter_tasks

router = APIRouter(prefix="/boards", tags=["Доски"])


def _get_board(db: Session, board_id: int) -> Board:
    board = db.get(Board, board_id)
    if board is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Доска не найдена")
    return board


# Вкладка браузера передаёт свой идентификатор, чтобы отличить собственные изменения
# от изменений того же пользователя в другой вкладке или на другом устройстве.
ClientId = Header(None, alias="X-Client-Id", max_length=64)


def _notify(
    background: BackgroundTasks,
    board_id: int,
    action: str,
    task_id: int,
    user: User,
    client_id: str | None,
) -> None:
    """Событие уходит подписчикам доски после ответа на запрос, когда изменения уже в базе."""
    message = {
        "type": "task_changed",
        "action": action,
        "task_id": task_id,
        "user_id": user.id,
        "client_id": client_id,
    }
    background.add_task(hub.broadcast, board_id, message)


def _position_before(db: Session, board_id: int, task: Task, data: TaskMove) -> int:
    """Позиция «перед задачей before_id» среди всех карточек колонки, включая скрытые фильтром."""
    before = db.get(Task, data.before_id)
    if before is None or before.board_id != board_id or before.status != data.status or before.id == task.id:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "before_id должен указывать на другую задачу в целевой колонке",
        )
    column = (
        db.query(Task)
        .filter(Task.board_id == board_id, Task.status == data.status, Task.id != task.id)
        .order_by(Task.position, Task.id)
        .all()
    )
    return [t.id for t in column].index(before.id)


def _get_task(db: Session, board_id: int, task_id: int) -> Task:
    task = db.get(Task, task_id)
    if task is None or task.board_id != board_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Задача не найдена")
    return task


@router.get("", response_model=list[BoardOut])
def list_boards(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return [BoardOut.model_validate(b) for b in db.query(Board).order_by(Board.id).all()]


@router.post("", response_model=BoardOut, status_code=status.HTTP_201_CREATED)
def create_board(data: BoardCreate, db: Session = Depends(get_db), user: User = Depends(require_lead)):
    """Создание доски. Доступно только тимлиду."""
    board = Board(title=data.title, description=data.description, owner_id=user.id)
    db.add(board)
    db.flush()
    create_default_columns(db, board.id)
    db.commit()
    db.refresh(board)
    return BoardOut.model_validate(board)


@router.get("/{board_id}", response_model=BoardDetail)
def get_board(
    board_id: int,
    assignee: str | None = Query(
        None, pattern=r"^(\d+|none)$", description="id исполнителя или none - без исполнителя"
    ),
    label: str | None = Query(None, description="метка задачи"),
    due: DueFilter | None = Query(None, description="срок: overdue, today, week, none"),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """Доска с колонками и задачами - основной запрос интерфейса. Параметры сужают список задач."""
    board = _get_board(db, board_id)
    columns = db.query(Column).filter(Column.board_id == board_id).order_by(Column.position).all()
    all_tasks = db.query(Task).filter(Task.board_id == board_id).order_by(Task.status, Task.position).all()
    tasks = filter_tasks(all_tasks, date.today(), assignee=assignee, label=label, due=due)
    return BoardDetail(
        id=board.id,
        title=board.title,
        description=board.description,
        owner_id=board.owner_id,
        columns=[ColumnOut.model_validate(c) for c in columns],
        tasks=[TaskOut.model_validate(t) for t in tasks],
        labels=collect_labels(all_tasks),
    )


@router.post("/{board_id}/tasks", response_model=TaskOut, status_code=status.HTTP_201_CREATED)
def create_task(
    board_id: int,
    data: TaskCreate,
    background: BackgroundTasks,
    client_id: str | None = ClientId,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Создать задачу. Разработчик может ставить задачи только на себя."""
    _get_board(db, board_id)

    if not user.is_lead and data.assignee_id not in (None, user.id):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Назначать задачи другим может только тимлид")

    task = Task(
        board_id=board_id,
        title=data.title,
        description=data.description,
        status=data.status,
        priority=data.priority,
        assignee_id=data.assignee_id,
        branch=data.branch,
        estimate_hours=data.estimate_hours,
        labels=data.labels,
        due_date=data.due_date,
        author_id=user.id,
        position=next_position(db, board_id, data.status),
    )
    db.add(task)
    db.flush()
    audit_service.record(db, task, user, TaskAction.CREATED, "status", None, task.status)
    db.commit()
    db.refresh(task)
    _notify(background, board_id, "created", task.id, user, client_id)
    return TaskOut.model_validate(task)


@router.patch("/{board_id}/tasks/{task_id}", response_model=TaskOut)
def update_task(
    board_id: int,
    task_id: int,
    data: TaskUpdate,
    background: BackgroundTasks,
    client_id: str | None = ClientId,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    task = _get_task(db, board_id, task_id)
    if not can_edit_task(user, task):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Нельзя изменять чужую задачу")

    payload = data.model_dump(exclude_unset=True)
    if "assignee_id" in payload and not user.is_lead and payload["assignee_id"] not in (None, user.id):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Назначать задачи другим может только тимлид")

    before = audit_service.snapshot(task)
    for field, value in payload.items():
        setattr(task, field, value)
    audit_service.record_changes(db, task, user, before)

    db.commit()
    db.refresh(task)
    _notify(background, board_id, "updated", task.id, user, client_id)
    return TaskOut.model_validate(task)


@router.patch("/{board_id}/tasks/{task_id}/move", response_model=TaskOut)
def move_task(
    board_id: int,
    task_id: int,
    data: TaskMove,
    background: BackgroundTasks,
    client_id: str | None = ClientId,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Перенос карточки между колонками с учётом лимита задач в работе."""
    task = _get_task(db, board_id, task_id)
    if not can_edit_task(user, task):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Нельзя перемещать чужую задачу")

    column = db.query(Column).filter(Column.board_id == board_id, Column.status == data.status).first()
    if column is not None and column.wip_limit is not None and task.status != data.status:
        in_column = db.query(Task).filter(Task.board_id == board_id, Task.status == data.status).count()
        if in_column >= column.wip_limit:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                "Превышен лимит задач в колонке " + column.title + ": не больше " + str(column.wip_limit),
            )

    target_position = data.position
    if data.before_id is not None:
        target_position = _position_before(db, board_id, task, data)

    old_status = task.status
    task.status = data.status
    task.position = target_position
    db.flush()
    reorder_column(db, board_id, old_status)
    reorder_column(db, board_id, data.status, moved_task_id=task.id, target_position=target_position)
    if old_status != data.status:
        audit_service.record(db, task, user, TaskAction.MOVED, "status", old_status, data.status)
    db.commit()
    db.refresh(task)
    _notify(background, board_id, "moved", task.id, user, client_id)
    return TaskOut.model_validate(task)


@router.delete("/{board_id}/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(
    board_id: int,
    task_id: int,
    background: BackgroundTasks,
    client_id: str | None = ClientId,
    db: Session = Depends(get_db),
    user: User = Depends(require_lead),
):
    """Удаление задачи. Доступно только тимлиду."""
    task = _get_task(db, board_id, task_id)
    audit_service.record(db, task, user, TaskAction.DELETED, "status", task.status, None)
    db.delete(task)
    db.commit()
    _notify(background, board_id, "deleted", task_id, user, client_id)


@router.get("/{board_id}/tasks/{task_id}/history", response_model=list[TaskEventOut])
def task_history(
    board_id: int,
    task_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """История одной задачи, от новых событий к старым."""
    _get_task(db, board_id, task_id)
    events = (
        db.query(TaskEvent)
        .filter(TaskEvent.board_id == board_id, TaskEvent.task_id == task_id)
        .order_by(TaskEvent.id.desc())
        .all()
    )
    return [TaskEventOut.model_validate(e) for e in events]


@router.get("/{board_id}/history", response_model=list[TaskEventOut])
def board_history(
    board_id: int,
    limit: int = Query(50, ge=1, le=200, description="сколько последних событий вернуть"),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """Журнал действий по всей доске, включая удалённые задачи."""
    _get_board(db, board_id)
    events = (
        db.query(TaskEvent)
        .filter(TaskEvent.board_id == board_id)
        .order_by(TaskEvent.id.desc())
        .limit(limit)
        .all()
    )
    return [TaskEventOut.model_validate(e) for e in events]
