import { useEffect, useRef } from "react";

export type BoardMessage =
  | { type: "presence"; online: number }
  | {
      type: "task_changed";
      action: "created" | "updated" | "moved" | "deleted";
      task_id: number;
      user_id: number;
      client_id: string | null;
    };

/** Изменение сделано в этой самой вкладке и уже есть на экране. */
export function isOwnChange(message: BoardMessage, clientId: string): boolean {
  return message.type === "task_changed" && message.client_id === clientId;
}

const API_URL: string = import.meta.env.VITE_API_URL ?? "http://127.0.0.1:8000/api";
const PING_MS = 25_000;
const RECONNECT_MS = 3_000;

/** Адрес WebSocket по адресу API: http -> ws, https -> wss, без суффикса /api. */
export function buildSocketUrl(apiUrl: string, boardId: number, token: string): string {
  const base = apiUrl.replace(/^http/, "ws").replace(/\/api\/?$/, "");
  return `${base}/ws/boards/${boardId}?token=${encodeURIComponent(token)}`;
}

/**
 * Подписка на события доски. При обрыве соединение восстанавливается
 * через несколько секунд, пока страница доски открыта.
 */
export function useBoardSocket(
  boardId: number | null,
  token: string | null,
  onMessage: (message: BoardMessage) => void,
  onStatus: (connected: boolean) => void,
) {
  // обработчики хранятся в ref, чтобы смена фильтров не переоткрывала соединение
  const handlers = useRef({ onMessage, onStatus });
  useEffect(() => {
    handlers.current = { onMessage, onStatus };
  });

  useEffect(() => {
    if (boardId === null || !token) return;
    let socket: WebSocket | null = null;
    let ping: number | undefined;
    let retry: number | undefined;
    let closed = false;

    const connect = () => {
      socket = new WebSocket(buildSocketUrl(API_URL, boardId, token));
      socket.onopen = () => {
        handlers.current.onStatus(true);
        ping = window.setInterval(() => socket?.send("ping"), PING_MS);
      };
      socket.onmessage = (event) => handlers.current.onMessage(JSON.parse(event.data));
      socket.onclose = (event) => {
        window.clearInterval(ping);
        handlers.current.onStatus(false);
        // 4401 и 4404 - отказ сервера, повторять бессмысленно
        if (!closed && event.code !== 4401 && event.code !== 4404) {
          retry = window.setTimeout(connect, RECONNECT_MS);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      window.clearTimeout(retry);
      window.clearInterval(ping);
      socket?.close();
    };
  }, [boardId, token]);
}
