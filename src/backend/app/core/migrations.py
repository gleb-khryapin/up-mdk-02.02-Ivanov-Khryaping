"""Обновление схемы базы, созданной предыдущей версией приложения.

`create_all` создаёт только отсутствующие таблицы и не добавляет колонки в уже
существующие. Поэтому колонки, появившиеся после v0.1.0, добавляются здесь
при запуске сервера. Повторный запуск ничего не меняет.
"""

from sqlalchemy import Engine, inspect, text

# таблица, колонка, тип, значение для уже существующих строк
ADDED_COLUMNS: list[tuple[str, str, str, str | None]] = [
    ("tasks", "labels", "JSON", "'[]'"),
    ("tasks", "due_date", "DATE", None),
]


def upgrade_schema(engine: Engine) -> list[str]:
    """Добавляет недостающие колонки и возвращает список добавленных: «таблица.колонка»."""
    added = []
    with engine.begin() as connection:
        # схема читается через то же соединение: отдельное соединение из пула при возврате
        # делает rollback и при пуле из одного соединения откатило бы изменения ниже
        inspector = inspect(connection)
        tables = set(inspector.get_table_names())
        for table, column, column_type, fill in ADDED_COLUMNS:
            if table not in tables:
                continue
            existing = {c["name"] for c in inspector.get_columns(table)}
            if column in existing:
                continue
            connection.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {column_type}"))
            if fill is not None:
                connection.execute(text(f"UPDATE {table} SET {column} = {fill}"))
            added.append(f"{table}.{column}")
    return added
