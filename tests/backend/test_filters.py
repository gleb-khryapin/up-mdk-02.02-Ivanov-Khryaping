"""Метки и срок задачи, фильтры по исполнителю, метке и сроку."""

from datetime import date, timedelta

from app.models.board import Task, TaskStatus
from app.services.task_filter import DueFilter, filter_tasks, is_overdue

TODAY = date(2026, 11, 29)


def _task(**fields) -> Task:
    defaults = {"status": TaskStatus.TODO, "assignee_id": None, "labels": [], "due_date": None}
    return Task(**{**defaults, **fields})


def _create(client, board, headers, title, **extra):
    response = client.post(
        f"/api/boards/{board['id']}/tasks", json={"title": title, **extra}, headers=headers
    )
    assert response.status_code == 201, response.text
    return response.json()


def _titles(client, board, headers, **params):
    response = client.get(f"/api/boards/{board['id']}", params=params, headers=headers)
    assert response.status_code == 200, response.text
    return sorted(t["title"] for t in response.json()["tasks"])


# --- бизнес-логика без HTTP ---
def test_done_task_is_not_overdue():
    """Задача в «Готово» не считается просроченной, даже если срок прошёл."""
    assert is_overdue(_task(due_date=TODAY - timedelta(days=1)), TODAY)
    assert not is_overdue(_task(due_date=TODAY - timedelta(days=1), status=TaskStatus.DONE), TODAY)
    assert not is_overdue(_task(due_date=TODAY), TODAY)


def test_week_filter_includes_today_and_seventh_day():
    tasks = [_task(due_date=TODAY + timedelta(days=d)) for d in (-1, 0, 7, 8)]
    found = filter_tasks(tasks, TODAY, due=DueFilter.WEEK)
    assert [t.due_date for t in found] == [TODAY, TODAY + timedelta(days=7)]


def test_filters_work_together():
    tasks = [
        _task(assignee_id=2, labels=["api"], due_date=TODAY),
        _task(assignee_id=2, labels=["ui"], due_date=TODAY),
        _task(assignee_id=1, labels=["api"], due_date=TODAY),
    ]
    found = filter_tasks(tasks, TODAY, assignee="2", label="api", due=DueFilter.TODAY)
    assert len(found) == 1
    assert found[0].labels == ["api"]


# --- API ---
def test_labels_are_normalized(client, board, lead_headers):
    task = _create(client, board, lead_headers, "Метки", labels=[" API ", "api", "Backend", ""])
    assert task["labels"] == ["api", "backend"]


def test_more_than_five_labels_rejected(client, board, lead_headers):
    response = client.post(
        f"/api/boards/{board['id']}/tasks",
        json={"title": "Много меток", "labels": ["a", "b", "c", "d", "e", "f"]},
        headers=lead_headers,
    )
    assert response.status_code == 422


def test_filter_by_assignee_and_unassigned(client, board, lead_headers, developer):
    _create(client, board, lead_headers, "На разработчике", assignee_id=developer["user"]["id"])
    _create(client, board, lead_headers, "Без исполнителя")

    assert _titles(client, board, lead_headers, assignee=developer["user"]["id"]) == ["На разработчике"]
    assert _titles(client, board, lead_headers, assignee="none") == ["Без исполнителя"]


def test_filter_by_label_ignores_case(client, board, lead_headers):
    _create(client, board, lead_headers, "Задача API", labels=["api"])
    _create(client, board, lead_headers, "Задача UI", labels=["ui"])
    assert _titles(client, board, lead_headers, label="API") == ["Задача API"]


def test_filter_overdue(client, board, lead_headers):
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    _create(client, board, lead_headers, "Просрочена", due_date=yesterday)
    _create(client, board, lead_headers, "Сделана вовремя", due_date=yesterday, status="done")
    _create(client, board, lead_headers, "Без срока")

    assert _titles(client, board, lead_headers, due="overdue") == ["Просрочена"]
    assert _titles(client, board, lead_headers, due="none") == ["Без срока"]


def test_unknown_due_filter_rejected(client, board, lead_headers):
    response = client.get(f"/api/boards/{board['id']}", params={"due": "someday"}, headers=lead_headers)
    assert response.status_code == 422


def test_board_returns_all_labels_even_when_filtered(client, board, lead_headers):
    _create(client, board, lead_headers, "Первая", labels=["api"])
    _create(client, board, lead_headers, "Вторая", labels=["ui", "срочно"])

    detail = client.get(f"/api/boards/{board['id']}", params={"label": "api"}, headers=lead_headers).json()
    assert len(detail["tasks"]) == 1
    assert detail["labels"] == ["api", "ui", "срочно"]


def test_label_change_is_recorded_in_history(client, board, lead_headers):
    task = _create(client, board, lead_headers, "История меток", labels=["api"])
    client.patch(
        f"/api/boards/{board['id']}/tasks/{task['id']}",
        json={"labels": ["api", "ui"]},
        headers=lead_headers,
    )
    history = client.get(f"/api/boards/{board['id']}/tasks/{task['id']}/history", headers=lead_headers).json()
    assert history[0]["field"] == "labels"
    assert history[0]["old_value"] == "api"
    assert history[0]["new_value"] == "api, ui"


def test_unknown_assignee_filter_rejected(client, board, lead_headers):
    """Нечисловой исполнитель - ошибка запроса, а не пустая доска."""
    for value in ("abc", "1; drop", "-1"):
        response = client.get(f"/api/boards/{board['id']}", params={"assignee": value}, headers=lead_headers)
        assert response.status_code == 422, value
