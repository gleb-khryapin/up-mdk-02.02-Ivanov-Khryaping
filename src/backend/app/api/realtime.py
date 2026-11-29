"""WebSocket доски: участники получают изменения задач без перезагрузки страницы."""

from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.realtime import hub
from app.core.security import decode_access_token
from app.models.board import Board
from app.models.user import User

router = APIRouter(tags=["Обновления в реальном времени"])

# Коды закрытия из диапазона 4000-4999 отведены под приложения
CLOSE_UNAUTHORIZED = 4401
CLOSE_NOT_FOUND = 4404


@router.websocket("/ws/boards/{board_id}")
async def board_socket(
    websocket: WebSocket,
    board_id: int,
    token: str | None = Query(None),
    db: Session = Depends(get_db),
):
    """Браузер не умеет передавать заголовок Authorization при открытии WebSocket,
    поэтому токен приходит параметром запроса."""
    payload = decode_access_token(token) if token else None
    user = db.query(User).filter(User.email == payload["sub"]).first() if payload else None
    if user is None:
        db.close()
        await websocket.close(code=CLOSE_UNAUTHORIZED)
        return
    board_exists = db.get(Board, board_id) is not None
    # Сокет живёт часами, а база нужна только для проверок выше. Без close() каждая
    # открытая вкладка держала бы соединение из пула до самого отключения.
    db.close()
    if not board_exists:
        await websocket.close(code=CLOSE_NOT_FOUND)
        return

    await hub.connect(board_id, websocket)
    try:
        while True:
            # клиент присылает ping, чтобы простаивающее соединение не закрывалось
            await websocket.receive_text()
    except WebSocketDisconnect:
        await hub.disconnect(board_id, websocket)
