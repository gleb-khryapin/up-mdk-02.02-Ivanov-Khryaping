import { describe, expect, it } from "vitest";
import { buildSocketUrl } from "../../src/frontend/src/api/socket";
import { applyMove } from "../../src/frontend/src/components/boardState";
import type { Task, TaskStatus } from "../../src/frontend/src/api/types";

function task(id: number, status: TaskStatus, position: number): Task {
  return {
    id,
    board_id: 1,
    title: `Задача ${id}`,
    description: "",
    status,
    priority: "medium",
    position,
    author_id: 1,
    assignee_id: null,
    branch: null,
    estimate_hours: null,
    labels: [],
    due_date: null,
    created_at: "2026-11-29T10:00:00Z",
    updated_at: "2026-11-29T10:00:00Z",
    assignee: null,
  };
}

const order = (tasks: Task[], status: TaskStatus) =>
  tasks
    .filter((t) => t.status === status)
    .sort((a, b) => a.position - b.position)
    .map((t) => t.id);

describe("Оптимистичный перенос карточки", () => {
  const board = [task(1, "todo", 0), task(2, "todo", 1), task(3, "in_progress", 0)];

  it("ставит карточку на нужное место в новой колонке", () => {
    const result = applyMove(board, 1, "in_progress", 0);
    expect(order(result, "in_progress")).toEqual([1, 3]);
  });

  it("сдвигает оставшиеся карточки в старой колонке без пропусков", () => {
    const result = applyMove(board, 1, "in_progress", 0);
    expect(result.find((t) => t.id === 2)?.position).toBe(0);
  });

  it("меняет порядок внутри одной колонки", () => {
    const result = applyMove(board, 2, "todo", 0);
    expect(order(result, "todo")).toEqual([2, 1]);
  });

  it("не меняет исходный массив, чтобы можно было откатить перенос", () => {
    const copy = structuredClone(board);
    applyMove(board, 1, "done", 5);
    expect(board).toEqual(copy);
  });
});

describe("Адрес WebSocket", () => {
  it("строится из адреса API", () => {
    expect(buildSocketUrl("http://127.0.0.1:8000/api", 1, "abc")).toBe(
      "ws://127.0.0.1:8000/ws/boards/1?token=abc",
    );
  });

  it("использует защищённый протокол для https", () => {
    expect(buildSocketUrl("https://teamboard.ru/api/", 2, "a b")).toBe(
      "wss://teamboard.ru/ws/boards/2?token=a%20b",
    );
  });
});
