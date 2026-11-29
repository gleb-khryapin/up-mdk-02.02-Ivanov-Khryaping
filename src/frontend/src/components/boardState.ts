import type { Task, TaskStatus } from "../api/types";

/**
 * Оптимистичный перенос: возвращает задачи доски так, как они будут выглядеть
 * после ответа сервера. Позиции в старой и новой колонке пересчитываются подряд,
 * как это делает сервер в reorder_column.
 */
export function applyMove(
  tasks: Task[],
  taskId: number,
  status: TaskStatus,
  position: number,
): Task[] {
  const moved = tasks.find((t) => t.id === taskId);
  if (!moved) return tasks;

  const byPosition = (a: Task, b: Task) => a.position - b.position || a.id - b.id;
  const source = tasks.filter((t) => t.status === moved.status && t.id !== taskId).sort(byPosition);
  const target =
    moved.status === status
      ? source
      : tasks.filter((t) => t.status === status && t.id !== taskId).sort(byPosition);

  const index = Math.max(0, Math.min(position, target.length));
  const placed = [...target.slice(0, index), { ...moved, status }, ...target.slice(index)];

  const updated = new Map<number, Task>();
  placed.forEach((t, i) => updated.set(t.id, { ...t, position: i }));
  if (moved.status !== status) {
    source.forEach((t, i) => updated.set(t.id, { ...t, position: i }));
  }
  return tasks.map((t) => updated.get(t.id) ?? t);
}

/** Куда бросили карточку: колонка, позиция среди видимых карточек и задача, перед которой встать. */
export interface DropTarget {
  status: TaskStatus;
  position: number;
  beforeId: number | null;
}

/**
 * Разбирает результат перетаскивания. overId - это id карточки, на которую бросили,
 * или статус колонки, если бросили на свободное место. Возвращает null, если
 * карточку отпустили на ней самой: переносить нечего.
 */
export function dropTarget(
  tasks: Task[],
  taskId: number,
  overId: string | number,
): DropTarget | null {
  const overTask = tasks.find((t) => t.id === Number(overId));
  if (overTask?.id === taskId) return null;

  const status = (overTask ? overTask.status : overId) as TaskStatus;
  const column = tasks
    .filter((t) => t.status === status && t.id !== taskId)
    .sort((a, b) => a.position - b.position || a.id - b.id);

  if (overTask) {
    return {
      status,
      position: column.findIndex((t) => t.id === overTask.id),
      beforeId: overTask.id,
    };
  }
  return { status, position: column.length, beforeId: null };
}
