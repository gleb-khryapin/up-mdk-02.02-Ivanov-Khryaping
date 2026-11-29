import { DndContext } from "@dnd-kit/core";
import { SortableContext } from "@dnd-kit/sortable";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import FilterBar from "../../src/frontend/src/components/FilterBar";
import { EMPTY_FILTERS } from "../../src/frontend/src/components/filters";
import TaskCard from "../../src/frontend/src/components/TaskCard";
import { dueState, parseLabels } from "../../src/frontend/src/components/dueDate";
import type { Task, User } from "../../src/frontend/src/api/types";

const today = new Date(2026, 10, 29);

const users: User[] = [
  { id: 1, email: "lead@teamboard.ru", full_name: "Хряпин Г. С.", role: "lead" },
  { id: 2, email: "dev@teamboard.ru", full_name: "Иванов В. В.", role: "developer" },
];

const task: Task = {
  id: 9,
  board_id: 1,
  title: "Фильтры доски",
  description: "",
  status: "todo",
  priority: "medium",
  position: 0,
  author_id: 1,
  assignee_id: 2,
  branch: null,
  estimate_hours: null,
  labels: ["api", "срочно"],
  due_date: "2026-11-01",
  created_at: "2026-11-25T10:00:00Z",
  updated_at: "2026-11-25T10:00:00Z",
  assignee: users[1],
};

describe("Срок задачи", () => {
  it("определяет просрочку, сегодняшний и ближайший срок", () => {
    expect(dueState({ due_date: "2026-11-28", status: "todo" }, today)).toBe("overdue");
    expect(dueState({ due_date: "2026-11-29", status: "todo" }, today)).toBe("today");
    expect(dueState({ due_date: "2026-12-06", status: "todo" }, today)).toBe("soon");
    expect(dueState({ due_date: "2026-12-07", status: "todo" }, today)).toBe("later");
    expect(dueState({ due_date: null, status: "todo" }, today)).toBe("none");
  });

  it("не считает просроченной задачу в колонке «Готово»", () => {
    expect(dueState({ due_date: "2026-11-01", status: "done" }, today)).toBe("later");
  });

  it("разбирает метки так же, как сервер", () => {
    expect(parseLabels(" API, срочно,, api ")).toEqual(["api", "срочно"]);
  });
});

describe("Карточка с метками и сроком", () => {
  it("показывает метки и отметку о просрочке", () => {
    render(
      <DndContext>
        <SortableContext items={[task.id]}>
          <TaskCard task={task} canDelete={false} onDelete={vi.fn()} today={today} />
        </SortableContext>
      </DndContext>,
    );
    expect(screen.getByText("#api")).toBeInTheDocument();
    expect(screen.getByText("#срочно")).toBeInTheDocument();
    expect(screen.getByText(/просрочено 01\.11\.2026/)).toBeInTheDocument();
  });
});

describe("Панель фильтров", () => {
  it("передаёт выбранную метку и сбрасывает фильтры", async () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <FilterBar
        filters={EMPTY_FILTERS}
        users={users}
        labels={["api", "ui"]}
        currentUserId={1}
        onChange={onChange}
      />,
    );

    await userEvent.selectOptions(screen.getByLabelText("Метка"), "ui");
    expect(onChange).toHaveBeenLastCalledWith({ assignee: "", label: "ui", due: "" });
    expect(screen.queryByText("сбросить")).not.toBeInTheDocument();

    rerender(
      <FilterBar
        filters={{ assignee: "", label: "ui", due: "overdue" }}
        users={users}
        labels={["api", "ui"]}
        currentUserId={1}
        onChange={onChange}
      />,
    );
    await userEvent.click(screen.getByText("сбросить"));
    expect(onChange).toHaveBeenLastCalledWith(EMPTY_FILTERS);
  });

  it("предлагает «мои задачи» и остальных участников", () => {
    render(
      <FilterBar
        filters={EMPTY_FILTERS}
        users={users}
        labels={[]}
        currentUserId={1}
        onChange={vi.fn()}
      />,
    );
    const options = Array.from(
      (screen.getByLabelText("Исполнитель") as HTMLSelectElement).options,
    ).map((o) => o.text);
    expect(options).toEqual(["все исполнители", "мои задачи", "без исполнителя", "Иванов В. В."]);
  });
});
