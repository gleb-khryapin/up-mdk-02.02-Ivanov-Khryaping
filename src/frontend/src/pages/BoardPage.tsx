import { DndContext, PointerSensor, closestCorners, useSensor, useSensors } from "@dnd-kit/core";
import type { DragEndEvent } from "@dnd-kit/core";
import { useCallback, useEffect, useState } from "react";
import { authApi, boardApi, CLIENT_ID, getToken } from "../api/client";
import { isOwnChange, useBoardSocket } from "../api/socket";
import type { BoardMessage } from "../api/socket";
import BoardColumn from "../components/BoardColumn";
import { applyMove } from "../components/boardState";
import FilterBar from "../components/FilterBar";
import { EMPTY_FILTERS } from "../components/filters";
import type { BoardFilters } from "../components/filters";
import HistoryList from "../components/HistoryList";
import TaskDialog from "../components/TaskDialog";
import { useAuth } from "../context/AuthContext";
import type { BoardDetail, Task, TaskEvent, TaskStatus, User } from "../api/types";

/** Подписи действий для уведомления о чужих изменениях. */
const ACTION_TEXT: Record<string, string> = {
  created: "добавил задачу",
  updated: "изменил задачу",
  moved: "перенёс задачу",
  deleted: "удалил задачу",
};

export default function BoardPage() {
  const { user, logout } = useAuth();
  const [boardId, setBoardId] = useState<number | null>(null);
  const [board, setBoard] = useState<BoardDetail | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [dialogStatus, setDialogStatus] = useState<TaskStatus | null>(null);
  const [notice, setNotice] = useState("");
  const [filters, setFilters] = useState<BoardFilters>(EMPTY_FILTERS);
  // дата для подсветки сроков фиксируется при открытии доски
  const [today] = useState(() => new Date());
  const [editing, setEditing] = useState<{ task: Task; history: TaskEvent[] } | null>(null);
  const [journal, setJournal] = useState<TaskEvent[] | null>(null);
  const [connected, setConnected] = useState(false);
  const [online, setOnline] = useState(0);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const findBoard = useCallback(async () => {
    const boards = await boardApi.list();
    if (boards.length === 0) {
      const created = await boardApi.create("Доска команды", "Учебная практика УП.02");
      return created.id as number;
    }
    return boards[0].id as number;
  }, []);

  useEffect(() => {
    findBoard()
      .then(setBoardId)
      .catch(() => setNotice("Не удалось загрузить доску"));
    authApi
      .users()
      .then(setUsers)
      .catch(() => undefined);
  }, [findBoard]);

  /** Перечитывает доску с текущими фильтрами. */
  const reload = useCallback(async () => {
    if (boardId === null) return;
    setBoard(await boardApi.detail(boardId, { ...filters }));
  }, [boardId, filters]);

  useEffect(() => {
    reload().catch(() => setNotice("Не удалось загрузить доску"));
  }, [reload]);

  function handleSocket(message: BoardMessage) {
    if (message.type === "presence") {
      setOnline(message.online);
      return;
    }
    // изменения из этой вкладки уже на экране; из других вкладок того же
    // пользователя доску перечитываем, но уведомление о «своём» действии не нужно
    if (isOwnChange(message, CLIENT_ID)) return;
    reload().catch(() => undefined);
    if (message.user_id === user?.id) return;
    const author = users.find((u) => u.id === message.user_id)?.full_name ?? "Участник";
    showNotice(`${author} ${ACTION_TEXT[message.action]} #${message.task_id}`);
  }

  useBoardSocket(boardId, getToken(), handleSocket, setConnected);

  function showNotice(text: string) {
    setNotice(text);
    window.setTimeout(() => setNotice(""), 4000);
  }

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || !board) return;

    const taskId = Number(active.id);
    const task = board.tasks.find((t) => t.id === taskId);
    if (!task) return;

    const overTask = board.tasks.find((t) => t.id === Number(over.id));
    const targetStatus = (overTask ? overTask.status : over.id) as TaskStatus;
    if (!targetStatus) return;

    const columnTasks = board.tasks
      .filter((t) => t.status === targetStatus && t.id !== taskId)
      .sort((a, b) => a.position - b.position);
    const position = overTask
      ? columnTasks.findIndex((t) => t.id === overTask.id)
      : columnTasks.length;

    const previous = board;
    // карточка встаёт на новое место сразу, не дожидаясь ответа сервера;
    // при ошибке (например, лимит колонки) доска возвращается в прежнее состояние
    setBoard({
      ...board,
      tasks: applyMove(board.tasks, taskId, targetStatus, Math.max(0, position)),
    });

    try {
      await boardApi.moveTask(board.id, taskId, targetStatus, Math.max(0, position));
      await reload();
    } catch (err: any) {
      setBoard(previous);
      const detail = err?.response?.data?.detail;
      showNotice(typeof detail === "string" ? detail : "Не удалось переместить задачу");
    }
  }

  async function openTask(task: Task) {
    if (!board) return;
    let history: TaskEvent[] = [];
    try {
      history = await boardApi.taskHistory(board.id, task.id);
    } catch {
      // окно всё равно открывается: параметры задачи можно править и без истории
      showNotice("Не удалось загрузить историю задачи");
    }
    setEditing({ task, history });
  }

  async function openJournal() {
    if (!board) return;
    try {
      setJournal(await boardApi.boardHistory(board.id));
    } catch {
      showNotice("Не удалось загрузить журнал действий");
    }
  }

  async function handleDelete(task: Task) {
    if (!board || !window.confirm(`Удалить задачу «${task.title}»?`)) return;
    try {
      await boardApi.deleteTask(board.id, task.id);
      await reload();
    } catch {
      showNotice("Удалять задачи может только тимлид");
    }
  }

  if (!board) {
    return (
      <div className="min-h-screen grid place-items-center text-slate-400">Загрузка доски...</div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-white border-b border-slate-200 px-6 py-3 flex items-center justify-between">
        <div>
          <h1 className="font-semibold">{board.title}</h1>
          <p className="text-xs text-slate-400">{board.description}</p>
        </div>

        <div className="flex items-center gap-4">
          <button
            onClick={openJournal}
            className="text-sm px-3 py-1.5 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200"
          >
            Журнал
          </button>
          <span
            className={`flex items-center gap-1.5 text-xs ${connected ? "text-emerald-600" : "text-slate-400"}`}
            title={
              connected ? "Изменения участников приходят автоматически" : "Нет связи с сервером"
            }
          >
            <span
              className={`w-2 h-2 rounded-full ${connected ? "bg-emerald-500" : "bg-slate-300"}`}
            />
            {connected ? `в сети: ${online}` : "не в сети"}
          </span>
          <div className="text-right">
            <p className="text-sm font-medium">{user?.full_name}</p>
            <p className="text-xs text-slate-400">
              {user?.role === "lead" ? "тимлид" : "разработчик"}
            </p>
          </div>
          <button onClick={logout} className="text-sm text-slate-500 hover:text-red-600">
            Выйти
          </button>
        </div>
      </header>

      {user && (
        <FilterBar
          filters={filters}
          users={users}
          labels={board.labels}
          currentUserId={user.id}
          onChange={setFilters}
        />
      )}

      {notice && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-800 text-sm px-6 py-2">
          {notice}
        </div>
      )}

      <DndContext sensors={sensors} collisionDetection={closestCorners} onDragEnd={handleDragEnd}>
        <main className="flex-1 overflow-x-auto p-6">
          <div className="flex gap-4 min-h-full">
            {board.columns.map((column) => (
              <BoardColumn
                key={column.status}
                column={column}
                tasks={board.tasks
                  .filter((t) => t.status === column.status)
                  .sort((a, b) => a.position - b.position)}
                canDelete={user?.role === "lead"}
                onDelete={handleDelete}
                onAdd={(status) => setDialogStatus(status as TaskStatus)}
                onOpen={openTask}
                today={today}
              />
            ))}
          </div>
        </main>
      </DndContext>

      {dialogStatus && user && (
        <TaskDialog
          status={dialogStatus}
          users={users}
          isLead={user.role === "lead"}
          currentUserId={user.id}
          onClose={() => setDialogStatus(null)}
          onSubmit={async (payload) => {
            await boardApi.createTask(board.id, payload as Partial<Task>);
            await reload();
          }}
        />
      )}

      {editing && user && (
        <TaskDialog
          key={editing.task.id}
          status={editing.task.status}
          task={editing.task}
          history={editing.history}
          columns={board.columns}
          users={users}
          isLead={user.role === "lead"}
          currentUserId={user.id}
          onClose={() => setEditing(null)}
          onSubmit={async (payload) => {
            await boardApi.updateTask(board.id, editing.task.id, payload as Partial<Task>);
            await reload();
          }}
        />
      )}

      {journal && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50 px-4">
          <div className="bg-white rounded-xl w-full max-w-lg p-6 shadow-lg max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold">Журнал действий</h3>
              <button
                onClick={() => setJournal(null)}
                className="text-slate-400 hover:text-slate-600"
                aria-label="Закрыть журнал"
              >
                ×
              </button>
            </div>
            <div className="overflow-y-auto">
              <HistoryList events={journal} columns={board.columns} users={users} showTaskTitle />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
