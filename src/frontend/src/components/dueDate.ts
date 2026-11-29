import type { Task } from "../api/types";

export type DueState = "none" | "overdue" | "today" | "soon" | "later";

/** Дата в формате YYYY-MM-DD по местному времени, без сдвига часового пояса. */
export function isoDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Состояние срока задачи. Логика совпадает с сервером: задача в «Готово» не просрочена. */
export function dueState(task: Pick<Task, "due_date" | "status">, today: Date): DueState {
  if (!task.due_date) return "none";
  const todayIso = isoDay(today);
  if (task.due_date < todayIso) return task.status === "done" ? "later" : "overdue";
  if (task.due_date === todayIso) return "today";
  const week = new Date(today);
  week.setDate(week.getDate() + 7);
  return task.due_date <= isoDay(week) ? "soon" : "later";
}

export function formatDue(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${day}.${month}.${year}`;
}

/** Разбор строки «api, Срочно, api» в список меток так же, как это делает сервер. */
export function parseLabels(text: string): string[] {
  const result: string[] = [];
  for (const raw of text.split(",")) {
    const label = raw.trim().toLowerCase();
    if (label && !result.includes(label)) result.push(label);
  }
  return result;
}
