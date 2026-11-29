import axios from "axios";
import type { AuthResponse, BoardDetail, Task, TaskEvent, TaskStatus, User } from "./types";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? "http://127.0.0.1:8000/api",
});

const TOKEN_KEY = "teamboard_token";
const END_OF_COLUMN = 1_000_000;

/**
 * Идентификатор вкладки. Сервер возвращает его в событиях WebSocket, и вкладка
 * пропускает только свои изменения, а не все изменения своего пользователя.
 */
export const CLIENT_ID: string =
  globalThis.crypto?.randomUUID?.() ?? `tab-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export function setToken(token: string | null) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  config.headers["X-Client-Id"] = CLIENT_ID;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      setToken(null);
    }
    return Promise.reject(error);
  },
);

export const authApi = {
  login: (email: string, password: string) =>
    api.post<AuthResponse>("/auth/login", { email, password }).then((r) => r.data),
  register: (email: string, full_name: string, password: string, role: string) =>
    api
      .post<AuthResponse>("/auth/register", { email, full_name, password, role })
      .then((r) => r.data),
  me: () => api.get<User>("/auth/me").then((r) => r.data),
  users: () => api.get<User[]>("/auth/users").then((r) => r.data),
};

export const boardApi = {
  list: () => api.get("/boards").then((r) => r.data),
  detail: (id: number, filters: Record<string, string> = {}) => {
    // пустые значения фильтров не отправляются, чтобы сервер не принял их за условие
    const params = Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== ""));
    return api.get<BoardDetail>(`/boards/${id}`, { params }).then((r) => r.data);
  },
  create: (title: string, description = "") =>
    api.post("/boards", { title, description }).then((r) => r.data),
  createTask: (boardId: number, payload: Partial<Task>) =>
    api.post<Task>(`/boards/${boardId}/tasks`, payload).then((r) => r.data),
  updateTask: (boardId: number, taskId: number, payload: Partial<Task>) =>
    api.patch<Task>(`/boards/${boardId}/tasks/${taskId}`, payload).then((r) => r.data),
  /**
   * Перенос карточки. beforeId - задача, перед которой встать: при включённом фильтре
   * интерфейс видит не все карточки колонки, и только сервер знает точную позицию.
   * Без beforeId карточка уходит в конец колонки.
   */
  moveTask: (boardId: number, taskId: number, status: TaskStatus, beforeId: number | null) =>
    api
      .patch<Task>(
        `/boards/${boardId}/tasks/${taskId}/move`,
        // либо «перед задачей», либо позиция; позиция больше числа карточек ставит в конец
        beforeId === null ? { status, position: END_OF_COLUMN } : { status, before_id: beforeId },
      )
      .then((r) => r.data),
  deleteTask: (boardId: number, taskId: number) => api.delete(`/boards/${boardId}/tasks/${taskId}`),
  taskHistory: (boardId: number, taskId: number) =>
    api.get<TaskEvent[]>(`/boards/${boardId}/tasks/${taskId}/history`).then((r) => r.data),
  boardHistory: (boardId: number) =>
    api.get<TaskEvent[]>(`/boards/${boardId}/history`).then((r) => r.data),
};

export default api;
