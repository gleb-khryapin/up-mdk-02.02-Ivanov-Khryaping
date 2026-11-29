import type { User } from "../api/types";

export interface BoardFilters {
  assignee: string;
  label: string;
  due: string;
}

export const EMPTY_FILTERS: BoardFilters = { assignee: "", label: "", due: "" };

interface Props {
  filters: BoardFilters;
  users: User[];
  labels: string[];
  currentUserId: number;
  onChange: (filters: BoardFilters) => void;
}

const selectClass = "border border-slate-200 rounded-lg px-2 py-1.5 text-sm bg-white";

export default function FilterBar({ filters, users, labels, currentUserId, onChange }: Props) {
  const active = filters.assignee || filters.label || filters.due;
  const set = (patch: Partial<BoardFilters>) => onChange({ ...filters, ...patch });

  return (
    <div className="flex flex-wrap items-center gap-2 px-6 py-2 bg-white border-b border-slate-200">
      <span className="text-xs text-slate-400 mr-1">Фильтры:</span>

      <select
        aria-label="Исполнитель"
        value={filters.assignee}
        onChange={(e) => set({ assignee: e.target.value })}
        className={selectClass}
      >
        <option value="">все исполнители</option>
        <option value={String(currentUserId)}>мои задачи</option>
        <option value="none">без исполнителя</option>
        {users
          .filter((u) => u.id !== currentUserId)
          .map((u) => (
            <option key={u.id} value={String(u.id)}>
              {u.full_name}
            </option>
          ))}
      </select>

      <select
        aria-label="Метка"
        value={filters.label}
        onChange={(e) => set({ label: e.target.value })}
        className={selectClass}
      >
        <option value="">все метки</option>
        {labels.map((label) => (
          <option key={label} value={label}>
            #{label}
          </option>
        ))}
      </select>

      <select
        aria-label="Срок"
        value={filters.due}
        onChange={(e) => set({ due: e.target.value })}
        className={selectClass}
      >
        <option value="">любой срок</option>
        <option value="overdue">просрочено</option>
        <option value="today">сегодня</option>
        <option value="week">на этой неделе</option>
        <option value="none">без срока</option>
      </select>

      {active && (
        <button
          onClick={() => onChange(EMPTY_FILTERS)}
          className="text-sm text-slate-500 hover:text-accent ml-1"
        >
          сбросить
        </button>
      )}
    </div>
  );
}
