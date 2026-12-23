import type { Conference } from "./types";

/** The next submission date that hasn't passed. */
export const nextDeadline = (c: Conference, today: string) => c.deadlines.filter((d) => d.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];

export interface Filter { department: string; query: string; place: string; openOnly: boolean; today: string }

/** Matches the filter, with the nearest deadline first, then undated ones, then closed ones. */
export function filterConferences(all: Conference[], f: Filter): Conference[] {
  const has = (text: string, search: string) => search.toLowerCase().split(/\s+/).filter(Boolean).every((w) => text.toLowerCase().includes(w));
  const rank = (c: Conference) => nextDeadline(c, f.today)?.date ?? (c.deadlines.length ? `9999-2-${c.start ?? ""}` : `9999-1-${c.start ?? ""}`);
  return all
    .filter((c) => c.departments.includes(f.department))
    .filter((c) => (c.end ?? c.start ?? "9999") >= f.today)
    .filter((c) => has(`${c.short} ${c.name} ${c.note ?? ""}`, f.query) && has(c.place, f.place))
    .filter((c) => !f.openOnly || !c.deadlines.length || nextDeadline(c, f.today))
    .sort((a, b) => rank(a).localeCompare(rank(b)));
}

const format = (iso: string, options: Intl.DateTimeFormatOptions) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", ...options });
export const formatDay = (iso: string) => format(iso, { day: "numeric", month: "short", year: "numeric" });

export function formatDates(c: Conference): string {
  if (!c.start) return !c.dateText || /^tb[da]$/i.test(c.dateText) ? "Dates not announced" : c.dateText;
  if (!c.end || c.end === c.start) return formatDay(c.start);
  const sameYear = c.start.slice(0, 4) === c.end.slice(0, 4);
  const sameMonth = c.start.slice(0, 7) === c.end.slice(0, 7);
  return `${format(c.start, sameMonth ? { day: "numeric" } : { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) })} to ${formatDay(c.end)}`;
}
