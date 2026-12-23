import { type RefObject, useEffect } from "react";

export const useFollow = (
  list: RefObject<HTMLElement | null>,
  current: number,
  on = true,
) => {
  useEffect(() => {
    if (!on || current < 0 || !list.current) return;
    const box = list.current;
    const row = box.querySelector<HTMLElement>(`[data-index="${current}"]`);
    if (!row) return;
    const top =
      row.getBoundingClientRect().top - box.getBoundingClientRect().top;
    if (top < 0) box.scrollTop += top;
    else if (top + row.offsetHeight > box.clientHeight)
      box.scrollTop += top + row.offsetHeight - box.clientHeight;
  }, [list, current, on]);
};
