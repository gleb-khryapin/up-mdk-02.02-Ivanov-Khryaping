"""Рассылка событий доски подключённым клиентам через WebSocket."""

from collections import defaultdict

from fastapi import WebSocket


class BoardHub:
    """Хранит открытые соединения по доскам и рассылает им события.

    Соединения живут в памяти процесса, поэтому сервер запускается в один процесс.
    Для нескольких процессов понадобится общий брокер (например, Redis pub/sub).
    """

    def __init__(self) -> None:
        self._connections: dict[int, set[WebSocket]] = defaultdict(set)

    def online(self, board_id: int) -> int:
        return len(self._connections.get(board_id, ()))

    async def connect(self, board_id: int, websocket: WebSocket) -> None:
        await websocket.accept()
        self._connections[board_id].add(websocket)
        await self.broadcast(board_id, {"type": "presence", "online": self.online(board_id)})

    async def disconnect(self, board_id: int, websocket: WebSocket) -> None:
        self._connections[board_id].discard(websocket)
        if not self._connections[board_id]:
            del self._connections[board_id]
            return
        await self.broadcast(board_id, {"type": "presence", "online": self.online(board_id)})

    async def broadcast(self, board_id: int, message: dict) -> None:
        dead = []
        for websocket in list(self._connections.get(board_id, ())):
            try:
                await websocket.send_json(message)
            except Exception:  # клиент отключился, не дождавшись закрытия
                dead.append(websocket)
        for websocket in dead:
            self._connections[board_id].discard(websocket)


hub = BoardHub()
