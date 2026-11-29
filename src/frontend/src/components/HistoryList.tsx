import type { BoardColumn, TaskEvent, User } from "../api/types";
import { describeEvent, formatTime } from "./historyFormat";

interface Props {
  events: TaskEvent[];
  columns: BoardColumn[];
  users: User[];
  showTaskTitle?: boolean;
}

export default function HistoryList({ events, columns, users, showTaskTitle = false }: Props) {
  if (events.length === 0) {
    return <p className="text-sm text-slate-400 py-4 text-center">Событий пока нет</p>;
  }

  return (
    <ol className="space-y-2" aria-label="История задачи">
      {events.map((event) => (
        <li key={event.id} className="text-sm border-l-2 border-slate-200 pl-3">
          <div className="flex justify-between gap-2 text-xs text-slate-400">
            <span>{event.user.full_name}</span>
            <time dateTime={event.created_at}>{formatTime(event.created_at)}</time>
          </div>
          <p className="text-slate-700">
            {showTaskTitle && <span className="font-medium">«{event.task_title}»: </span>}
            {describeEvent(event, { columns, users })}
          </p>
        </li>
      ))}
    </ol>
  );
}
