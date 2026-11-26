export type PageSlot = number | "gap";

/** Page numbers to draw: first, last, the current one and its neighbours, with "gap" where pages are skipped (1 … 4 5 6 … 20). */
export function pageWindow(page: number, pageCount: number, neighbours = 1): PageSlot[] {
  if (pageCount <= 0) return [];
  const wanted = new Set<number>([1, pageCount]);
  for (let offset = -neighbours; offset <= neighbours; offset += 1) wanted.add(page + offset);
  const pages = [...wanted].filter((value) => value >= 1 && value <= pageCount).sort((a, b) => a - b);
  const slots: PageSlot[] = [];
  pages.forEach((value, index) => {
    const previous = pages[index - 1];
    if (previous !== undefined && value - previous === 2) slots.push(previous + 1);
    else if (previous !== undefined && value - previous > 2) slots.push("gap");
    slots.push(value);
  });
  return slots;
}
