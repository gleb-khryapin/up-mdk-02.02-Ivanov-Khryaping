"""Обновления доски в реальном времени через WebSocket."""

import pytest
from starlette.websockets import WebSocketDisconnect


def _socket_url(board, token):
    return f"/ws/boards/{board['id']}?token={token}"


def _create(client, board, headers, title="Задача в реальном времени"):
    response = client.post(f"/api/boards/{board['id']}/tasks", json={"title": title}, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


def test_connection_without_token_is_rejected(client, board):
    with pytest.raises(WebSocketDisconnect) as error, client.websocket_connect(f"/ws/boards/{board['id']}"):
        pass
    assert error.value.code == 4401


def test_connection_with_broken_token_is_rejected(client, board):
    with pytest.raises(WebSocketDisconnect) as error, client.websocket_connect(_socket_url(board, "broken")):
        pass
    assert error.value.code == 4401


def test_connection_to_missing_board_is_rejected(client, lead):
    with (
        pytest.raises(WebSocketDisconnect) as error,
        client.websocket_connect(f"/ws/boards/999?token={lead['access_token']}"),
    ):
        pass
    assert error.value.code == 4404


def test_subscriber_receives_presence_on_connect(client, board, lead):
    with client.websocket_connect(_socket_url(board, lead["access_token"])) as socket:
        assert socket.receive_json() == {"type": "presence", "online": 1}


def test_created_task_is_broadcast(client, board, lead, lead_headers):
    with client.websocket_connect(_socket_url(board, lead["access_token"])) as socket:
        socket.receive_json()  # presence
        task = _create(client, board, lead_headers)

        message = socket.receive_json()
        assert message == {
            "type": "task_changed",
            "action": "created",
            "task_id": task["id"],
            "user_id": lead["user"]["id"],
            "client_id": None,
        }


def test_other_participant_sees_move(client, board, lead_headers, developer, dev_headers):
    """Разработчик подписан на доску и узнаёт о переносе карточки, который сделал тимлид."""
    task = _create(client, board, lead_headers)

    with client.websocket_connect(_socket_url(board, developer["access_token"])) as socket:
        socket.receive_json()  # presence
        client.patch(
            f"/api/boards/{board['id']}/tasks/{task['id']}/move",
            json={"status": "todo", "position": 0},
            headers=lead_headers,
        )
        message = socket.receive_json()
        assert message["action"] == "moved"
        assert message["task_id"] == task["id"]


def test_rejected_move_is_not_broadcast(client, board, lead, lead_headers):
    """Перенос, отклонённый лимитом колонки, не рассылается: на доске ничего не изменилось."""
    for number in range(3):
        busy = _create(client, board, lead_headers, f"Занимает место {number}")
        client.patch(
            f"/api/boards/{board['id']}/tasks/{busy['id']}/move",
            json={"status": "in_progress", "position": 0},
            headers=lead_headers,
        )
    extra = _create(client, board, lead_headers, "Не пройдёт")

    with client.websocket_connect(_socket_url(board, lead["access_token"])) as socket:
        socket.receive_json()  # presence
        response = client.patch(
            f"/api/boards/{board['id']}/tasks/{extra['id']}/move",
            json={"status": "in_progress", "position": 0},
            headers=lead_headers,
        )
        assert response.status_code == 409
        client.delete(f"/api/boards/{board['id']}/tasks/{extra['id']}", headers=lead_headers)
        # первым пришло удаление: событие об отклонённом переносе не отправлялось
        assert socket.receive_json()["action"] == "deleted"


def test_presence_counts_two_subscribers(client, board, lead, developer):
    with client.websocket_connect(_socket_url(board, lead["access_token"])) as first:
        first.receive_json()
        with client.websocket_connect(_socket_url(board, developer["access_token"])) as second:
            assert second.receive_json() == {"type": "presence", "online": 2}
            assert first.receive_json() == {"type": "presence", "online": 2}


def test_socket_releases_db_session(client, board, lead, db_session, monkeypatch):
    """Сессия базы закрывается сразу после проверок, а не держится всё время жизни сокета."""
    closed = []
    original_close = db_session.close

    def spy_close():
        closed.append(True)
        original_close()

    monkeypatch.setattr(db_session, "close", spy_close)
    with client.websocket_connect(_socket_url(board, lead["access_token"])) as socket:
        socket.receive_json()  # presence: соединение уже установлено и ещё открыто
        assert closed, "сессия должна быть закрыта до окончания соединения"


def test_presence_decreases_when_participant_leaves(client, board, lead, developer):
    with client.websocket_connect(_socket_url(board, lead["access_token"])) as first:
        first.receive_json()
        with client.websocket_connect(_socket_url(board, developer["access_token"])) as second:
            second.receive_json()
            first.receive_json()
        # второй участник закрыл вкладку
        assert first.receive_json() == {"type": "presence", "online": 1}


def test_broken_connection_is_dropped_on_broadcast():
    """Клиент, пропавший без закрытия соединения, удаляется при первой же рассылке."""
    import asyncio

    from app.core.realtime import BoardHub

    class BrokenSocket:
        async def send_json(self, message):
            raise RuntimeError("соединение потеряно")

    hub = BoardHub()
    hub._connections[1].add(BrokenSocket())
    asyncio.run(hub.broadcast(1, {"type": "presence", "online": 1}))
    assert hub.online(1) == 0


def test_message_carries_client_id_of_the_tab(client, board, lead, lead_headers):
    """По client_id вкладка отличает свои изменения от изменений того же пользователя в другой вкладке."""
    with client.websocket_connect(_socket_url(board, lead["access_token"])) as socket:
        socket.receive_json()  # presence
        client.post(
            f"/api/boards/{board['id']}/tasks",
            json={"title": "Из первой вкладки"},
            headers={**lead_headers, "X-Client-Id": "tab-1"},
        )
        assert socket.receive_json()["client_id"] == "tab-1"
