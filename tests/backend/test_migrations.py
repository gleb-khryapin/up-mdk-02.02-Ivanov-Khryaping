"""Обновление базы, созданной версией v0.1.0."""

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.pool import StaticPool

from app.core.migrations import upgrade_schema

# Таблица задач в том виде, в каком её создавала v0.1.0: без меток и срока
V010_TASKS = """
CREATE TABLE tasks (
    id INTEGER PRIMARY KEY,
    board_id INTEGER, title VARCHAR(255), description TEXT, status VARCHAR(11),
    priority VARCHAR(6), position INTEGER, author_id INTEGER, assignee_id INTEGER,
    branch VARCHAR(255), estimate_hours FLOAT, created_at DATETIME, updated_at DATETIME
)
"""


def _old_database():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    with engine.begin() as connection:
        connection.execute(text(V010_TASKS))
        connection.execute(text("INSERT INTO tasks (id, board_id, title) VALUES (1, 1, 'Старая задача')"))
    return engine


def test_missing_columns_are_added():
    engine = _old_database()
    assert upgrade_schema(engine) == ["tasks.labels", "tasks.due_date"]
    columns = {c["name"] for c in inspect(engine).get_columns("tasks")}
    assert {"labels", "due_date"} <= columns


def test_existing_tasks_get_empty_labels():
    engine = _old_database()
    upgrade_schema(engine)
    with engine.connect() as connection:
        labels, due = connection.execute(text("SELECT labels, due_date FROM tasks WHERE id = 1")).one()
    assert labels == "[]"
    assert due is None


def test_upgrade_is_idempotent():
    engine = _old_database()
    upgrade_schema(engine)
    assert upgrade_schema(engine) == []


def test_fresh_database_is_left_alone(db_session):
    """База, созданная текущей версией, уже содержит все колонки."""
    assert upgrade_schema(db_session.get_bind()) == []
