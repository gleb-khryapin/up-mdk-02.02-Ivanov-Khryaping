import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import HistoryList from "../../src/frontend/src/components/HistoryList";
import { describeEvent } from "../../src/frontend/src/components/historyFormat";
import type { BoardColumn, TaskEvent, User } from "../../src/frontend/src/api/types";

const lead: User = { id: 1, email: "lead@teamboard.ru", full_name: "Хряпин Г. С.", role: "lead" };
const dev: User = {
  id: 2,
  email: "dev@teamboard.ru",
  full_name: "Иванов В. В.",
  role: "developer",
};

const columns: BoardColumn[] = [
  { status: "backlog", title: "Бэклог", position: 0, wip_limit: null },
  { status: "in_progress", title: "В работе", position: 2, wip_limit: 3 },
];

function event(overrides: Partial<TaskEvent>): TaskEvent {
  return {
    id: 1,
    task_id: 7,
    task_title: "Журнал действий",
    action: "moved",
    field: "status",
    old_value: "backlog",
    new_value: "in_progress",
    created_at: "2026-11-29T10:15:00Z",
    user: dev,
    ...overrides,
  };
}

const lookup = { columns, users: [lead, dev] };

describe("Журнал действий", () => {
  it("переводит перенос карточки в названия колонок", () => {
    expect(describeEvent(event({}), lookup)).toBe("перенёс из «Бэклог» в «В работе»");
  });

  it("показывает имя исполнителя вместо его номера", () => {
    const text = describeEvent(
      event({ action: "updated", field: "assignee_id", old_value: null, new_value: "2" }),
      lookup,
    );
    expect(text).toBe("изменил исполнителя: пусто → Иванов В. В.");
  });

  it("переводит приоритет на русский язык", () => {
    const text = describeEvent(
      event({ action: "updated", field: "priority", old_value: "low", new_value: "high" }),
      lookup,
    );
    expect(text).toBe("изменил приоритет: низкий → высокий");
  });

  it("выводит автора события и название задачи в журнале доски", () => {
    render(
      <HistoryList
        events={[event({ action: "deleted", new_value: null })]}
        columns={columns}
        users={[lead, dev]}
        showTaskTitle
      />,
    );
    expect(screen.getByText("Иванов В. В.")).toBeInTheDocument();
    expect(screen.getByText("«Журнал действий»:")).toBeInTheDocument();
    expect(screen.getByText(/удалил задачу/)).toBeInTheDocument();
  });

  it("сообщает, что событий нет", () => {
    render(<HistoryList events={[]} columns={columns} users={[]} />);
    expect(screen.getByText("Событий пока нет")).toBeInTheDocument();
  });
});
