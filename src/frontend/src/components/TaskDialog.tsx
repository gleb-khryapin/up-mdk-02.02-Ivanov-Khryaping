import { useState } from "react";
import type { BoardColumn, Priority, Task, TaskEvent, TaskStatus, User } from "../api/types";
import HistoryList from "./HistoryList";
import { parseLabels } from "./dueDate";

interface Props {
  status: TaskStatus;
  users: User[];
  isLead: boolean;
  currentUserId: number;
  /** Задача для редактирования. Если не передана, окно создаёт новую задачу. */
  task?: Task;
  columns?: BoardColumn[];
  history?: TaskEvent[];
  onClose: () => void;
  onSubmit: (payload: Record<string, unknown>) => Promise<void>;
}

type Tab = "fields" | "history";

export default function TaskDialog({
  status,
  users,
  isLead,
  currentUserId,
  task,
  columns = [],
  history = [],
  onClose,
  onSubmit,
}: Props) {
  const editing = task !== undefined;
  const [tab, setTab] = useState<Tab>("fields");
  const [title, setTitle] = useState(task?.title ?? "");
  const [description, setDescription] = useState(task?.description ?? "");
  const [priority, setPriority] = useState<Priority>(task?.priority ?? "medium");
  const [assigneeId, setAssigneeId] = useState<number | "">(
    task ? (task.assignee_id ?? "") : isLead ? "" : currentUserId,
  );
  const [branch, setBranch] = useState(task?.branch ?? "");
  const [estimate, setEstimate] = useState(task?.estimate_hours?.toString() ?? "");
  const [labels, setLabels] = useState((task?.labels ?? []).join(", "));
  const [dueDate, setDueDate] = useState(task?.due_date ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (title.trim().length < 3) {
      setError("Название должно содержать не менее трёх символов");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        ...(editing ? {} : { status }),
        priority,
        assignee_id: assigneeId === "" ? null : Number(assigneeId),
        branch: branch.trim() || null,
        estimate_hours: estimate ? Number(estimate) : null,
        labels: parseLabels(labels),
        due_date: dueDate || null,
      });
      onClose();
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Не удалось сохранить задачу");
    } finally {
      setBusy(false);
    }
  }

  const tabClass = (value: Tab) =>
    `px-3 py-1.5 text-sm rounded-lg ${
      tab === value ? "bg-slate-100 font-medium text-slate-800" : "text-slate-500"
    }`;

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50 px-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-xl w-full max-w-md p-6 shadow-lg max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold">
            {editing ? `Задача #${task.id}` : "Новая задача"}
          </h3>
          {editing && (
            <div className="flex gap-1" role="tablist">
              <button
                type="button"
                role="tab"
                className={tabClass("fields")}
                onClick={() => setTab("fields")}
              >
                Параметры
              </button>
              <button
                type="button"
                role="tab"
                className={tabClass("history")}
                onClick={() => setTab("history")}
              >
                История
              </button>
            </div>
          )}
        </div>

        {tab === "history" ? (
          <div className="mb-4">
            <HistoryList events={history} columns={columns} users={users} />
          </div>
        ) : (
          <>
            <label className="block text-sm text-slate-600 mb-1">Название</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
              className="w-full border border-slate-200 rounded-lg px-3 py-2 mb-3"
            />

            <label className="block text-sm text-slate-600 mb-1">Описание</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 mb-3"
            />

            <div className="grid grid-cols-2 gap-3 mb-3">
              <div>
                <label className="block text-sm text-slate-600 mb-1">Приоритет</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as Priority)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2"
                >
                  <option value="low">низкий</option>
                  <option value="medium">средний</option>
                  <option value="high">высокий</option>
                </select>
              </div>
              <div>
                <label className="block text-sm text-slate-600 mb-1">Оценка, часов</label>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={estimate}
                  onChange={(e) => setEstimate(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2"
                />
              </div>
            </div>

            <label className="block text-sm text-slate-600 mb-1">Исполнитель</label>
            <select
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value === "" ? "" : Number(e.target.value))}
              disabled={!isLead}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 mb-3 disabled:bg-slate-50"
            >
              <option value="">не назначен</option>
              {users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.full_name}
                </option>
              ))}
            </select>
            {!isLead && (
              <p className="text-xs text-slate-400 -mt-2 mb-3">
                Назначать задачи другим участникам может только тимлид
              </p>
            )}

            <label className="block text-sm text-slate-600 mb-1">Ветка в Git</label>
            <input
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              placeholder="feature/12-task-name"
              className="w-full border border-slate-200 rounded-lg px-3 py-2 mb-3 font-mono text-sm"
            />

            <div className="grid grid-cols-2 gap-3 mb-4">
              <div>
                <label htmlFor="task-labels" className="block text-sm text-slate-600 mb-1">
                  Метки через запятую
                </label>
                <input
                  id="task-labels"
                  value={labels}
                  onChange={(e) => setLabels(e.target.value)}
                  placeholder="api, срочно"
                  className="w-full border border-slate-200 rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label htmlFor="task-due" className="block text-sm text-slate-600 mb-1">
                  Срок
                </label>
                <input
                  id="task-due"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2"
                />
              </div>
            </div>
          </>
        )}

        {error && <p className="text-sm text-red-600 mb-3">{error}</p>}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2 rounded-lg bg-slate-100 text-slate-600 font-medium"
          >
            {tab === "history" ? "Закрыть" : "Отмена"}
          </button>
          {tab === "fields" && (
            <button
              type="submit"
              disabled={busy}
              className="flex-1 py-2 rounded-lg bg-accent text-white font-medium disabled:opacity-60"
            >
              {busy ? "Сохранение..." : editing ? "Сохранить" : "Создать"}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
