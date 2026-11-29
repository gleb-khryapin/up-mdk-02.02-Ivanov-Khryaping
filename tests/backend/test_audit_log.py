"""Журнал действий: история перемещений и изменений задач."""

from sqlalchemy import inspect


def _create(client, board, headers, title="Задача для журнала", **extra):
    response = client.post(
        f"/api/boards/{board['id']}/tasks",
        json={"title": title, **extra},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def _move(client, board, headers, task_id, status, position=0):
    return client.patch(
        f"/api/boards/{board['id']}/tasks/{task_id}/move",
        json={"status": status, "position": position},
        headers=headers,
    )


def _history(client, board, headers, task_id):
    response = client.get(f"/api/boards/{board['id']}/tasks/{task_id}/history", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


def test_creation_is_recorded(client, board, lead_headers, lead):
    task = _create(client, board, lead_headers)

    events = _history(client, board, lead_headers, task["id"])
    assert len(events) == 1
    assert events[0]["action"] == "created"
    assert events[0]["new_value"] == "backlog"
    assert events[0]["user"]["id"] == lead["user"]["id"]


def test_move_records_old_and_new_column(client, board, lead_headers):
    task = _create(client, board, lead_headers)
    _move(client, board, lead_headers, task["id"], "in_progress")

    latest = _history(client, board, lead_headers, task["id"])[0]
    assert latest["action"] == "moved"
    assert latest["old_value"] == "backlog"
    assert latest["new_value"] == "in_progress"


def test_reorder_inside_column_is_not_recorded(client, board, lead_headers):
    """Смена порядка внутри одной колонки не является перемещением задачи."""
    _create(client, board, lead_headers, "Первая")
    second = _create(client, board, lead_headers, "Вторая")
    _move(client, board, lead_headers, second["id"], "backlog", position=0)

    events = _history(client, board, lead_headers, second["id"])
    assert [e["action"] for e in events] == ["created"]


def test_rejected_move_is_not_recorded(client, board, lead_headers):
    """Перенос, отклонённый лимитом колонки, не должен попадать в историю."""
    for number in range(3):
        busy = _create(client, board, lead_headers, f"Занимает место {number}")
        _move(client, board, lead_headers, busy["id"], "in_progress")

    extra = _create(client, board, lead_headers, "Не пройдёт")
    assert _move(client, board, lead_headers, extra["id"], "in_progress").status_code == 409

    events = _history(client, board, lead_headers, extra["id"])
    assert [e["action"] for e in events] == ["created"]


def test_update_records_each_changed_field(client, board, lead_headers, developer):
    task = _create(client, board, lead_headers, priority="low")
    client.patch(
        f"/api/boards/{board['id']}/tasks/{task['id']}",
        json={"priority": "high", "assignee_id": developer["user"]["id"], "title": task["title"]},
        headers=lead_headers,
    )

    changed = {
        e["field"]: e for e in _history(client, board, lead_headers, task["id"]) if e["action"] == "updated"
    }
    assert set(changed) == {"priority", "assignee_id"}
    assert changed["priority"]["old_value"] == "low"
    assert changed["priority"]["new_value"] == "high"
    assert changed["assignee_id"]["new_value"] == str(developer["user"]["id"])


def test_board_history_keeps_deleted_tasks(client, board, lead_headers):
    task = _create(client, board, lead_headers, "Будет удалена")
    client.delete(f"/api/boards/{board['id']}/tasks/{task['id']}", headers=lead_headers)

    events = client.get(f"/api/boards/{board['id']}/history", headers=lead_headers).json()
    assert events[0]["action"] == "deleted"
    assert events[0]["task_title"] == "Будет удалена"
    assert [e["action"] for e in events] == ["deleted", "created"]


def test_developer_can_read_history(client, board, lead_headers, dev_headers):
    task = _create(client, board, lead_headers)
    assert (
        client.get(f"/api/boards/{board['id']}/tasks/{task['id']}/history", headers=dev_headers).status_code
        == 200
    )


def test_history_requires_authorization(client, board, lead_headers):
    task = _create(client, board, lead_headers)
    assert client.get(f"/api/boards/{board['id']}/tasks/{task['id']}/history").status_code == 401


def test_history_of_missing_task_returns_404(client, board, lead_headers):
    assert client.get(f"/api/boards/{board['id']}/tasks/999/history", headers=lead_headers).status_code == 404


def test_board_history_limit_is_bounded(client, board, lead_headers):
    for value in (0, -1, 201):
        response = client.get(
            f"/api/boards/{board['id']}/history", params={"limit": value}, headers=lead_headers
        )
        assert response.status_code == 422, value


def test_board_history_respects_limit(client, board, lead_headers):
    for number in range(3):
        _create(client, board, lead_headers, f"Задача {number}")
    events = client.get(
        f"/api/boards/{board['id']}/history", params={"limit": 2}, headers=lead_headers
    ).json()
    assert len(events) == 2


def test_events_have_composite_index(db_session):
    """История задачи выбирается по доске и задаче - для этого нужен составной индекс."""
    indexes = inspect(db_session.get_bind()).get_indexes("task_events")
    assert {"name": "ix_task_events_board_task", "column_names": ["board_id", "task_id"]} in [
        {"name": index["name"], "column_names": index["column_names"]} for index in indexes
    ]
