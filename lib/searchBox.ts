/**
 * The search box shows what the user types; the debounced text is pushed into the URL, and the URL
 * flows back here. `pending` lists the values this page pushed that have not come back yet, so the
 * page's own pushes never overwrite newer typing, while a change from outside (Back, a shared link,
 * "reset filters") is adopted into the box.
 */
export function reconcileText(text: string, urlQ: string, pending: string[]): { text: string; pending: string[] } {
  const own = pending.indexOf(urlQ);
  if (own >= 0) return { text, pending: pending.slice(own + 1) };
  if (text.trim() === urlQ) return { text, pending: [] };
  return { text: urlQ, pending: [] };
}
