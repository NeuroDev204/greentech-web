/** The page to move to when the current one no longer exists (e.g. after deleting its last item), else null. */
export function lastPageIfPast(page: number, totalPages: number): number | null {
  return totalPages > 0 && page > totalPages ? totalPages : null;
}
