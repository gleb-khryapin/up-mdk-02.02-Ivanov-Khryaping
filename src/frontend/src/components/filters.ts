/** Состояние панели фильтров. Пустая строка означает «фильтр не задан». */
export interface BoardFilters {
  assignee: string;
  label: string;
  due: string;
}

export const EMPTY_FILTERS: BoardFilters = { assignee: "", label: "", due: "" };
