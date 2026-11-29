import type { BoardColumn, TaskEvent, User } from "../api/types";
import { formatDue } from "./dueDate";

const FIELD_LABEL: Record<string, string> = {
  title: "название",
  description: "описание",
  priority: "приоритет",
  assignee_id: "исполнителя",
  branch: "ветку",
  estimate_hours: "оценку",
  labels: "метки",
  due_date: "срок",
};

const PRIORITY_LABEL: Record<string, string> = {
  low: "низкий",
  medium: "средний",
  high: "высокий",
};

interface Lookup {
  columns: BoardColumn[];
  users: User[];
}

function columnTitle(status: string | null, columns: BoardColumn[]): string {
  return columns.find((c) => c.status === status)?.title ?? status ?? "";
}

function readable(field: string | null, value: string | null, lookup: Lookup): string {
  if (value === null || value === "") return "пусто";
  if (field === "priority") return PRIORITY_LABEL[value] ?? value;
  if (field === "assignee_id") {
    return lookup.users.find((u) => String(u.id) === value)?.full_name ?? `участник #${value}`;
  }
  if (field === "estimate_hours") return `${value} ч`;
  if (field === "due_date") return formatDue(value);
  return value;
}

/** Текст события журнала для человека: «перенёс из «Бэклог» в «В работе»». */
export function describeEvent(event: TaskEvent, lookup: Lookup): string {
  switch (event.action) {
    case "created":
      return `создал задачу в колонке «${columnTitle(event.new_value, lookup.columns)}»`;
    case "moved":
      return `перенёс из «${columnTitle(event.old_value, lookup.columns)}» в «${columnTitle(
        event.new_value,
        lookup.columns,
      )}»`;
    case "deleted":
      return "удалил задачу";
    case "updated": {
      const label = FIELD_LABEL[event.field ?? ""] ?? event.field;
      if (event.field === "description") return "изменил описание";
      return `изменил ${label}: ${readable(event.field, event.old_value, lookup)} → ${readable(
        event.field,
        event.new_value,
        lookup,
      )}`;
    }
  }
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}
