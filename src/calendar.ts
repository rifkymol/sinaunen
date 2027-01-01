// Days and weeks for the progress squares. Dates are "2027-01-31" strings in the learner's own time zone.
import type { Course } from "./api";

export type DayState = "passed" | "again" | "missed" | "planned" | "today" | "none";
export type Day = { date: string; state: DayState; chapter?: number; title: string };

const at = (date: string) => new Date(`${date}T12:00:00Z`);

export function addDays(date: string, n: number): string {
  const d = at(date);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 0 is Monday, 6 is Sunday. */
export const weekday = (date: string) => (at(date).getUTCDay() + 6) % 7;
export const monday = (date: string) => addDays(date, -weekday(date));

const format = (options: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options });
  return (date: string) => f.format(at(date));
};
export const longDay = format({ month: "long", day: "numeric" });
export const shortDay = format({ month: "short", day: "numeric" });
export const weekdayDay = format({ weekday: "short", month: "short", day: "numeric" });
export const monthName = format({ month: "short" });

const WORDS: Record<DayState, string> = { passed: "passed", again: "try again", missed: "missed", planned: "planned", today: "today", none: "" };

/** What happened, or will happen, on each day. */
export function dayStates(courses: Course[], today: string): Map<string, { state: DayState; chapter?: number }> {
  const days = new Map<string, { state: DayState; chapter?: number }>();
  // The running course goes last, so it wins when two courses share a day.
  const ordered = [...courses].filter((c) => c.status !== "draft").sort((a, b) => Number(a.status === "active") - Number(b.status === "active"));
  for (const c of ordered) {
    const active = c.status === "active";
    for (const s of c.slips) if (s.kind !== "paused") days.set(s.day, { state: s.kind === "tried" ? "again" : "missed" });
    for (const ch of c.chapters) {
      if (!ch.due_on) continue;
      const chapter = active ? ch.n : undefined;
      if (ch.passed_on) days.set(ch.due_on, { state: "passed", chapter });
      else if (active) days.set(ch.due_on, { state: ch.due_on !== today ? "planned" : ch.tried_today ? "again" : "today", chapter });
    }
  }
  return days;
}

export function days(from: string, count: number, states: ReturnType<typeof dayStates>): Day[] {
  return Array.from({ length: count }, (_, i) => {
    const date = addDays(from, i), found = states.get(date), state = found?.state ?? "none";
    const chapter = found?.chapter ? `, chapter ${found.chapter}` : "";
    return { date, state, chapter: found?.chapter, title: longDay(date) + chapter + (WORDS[state] ? `, ${WORDS[state]}` : "") };
  });
}

/** The weeks around the plan. A long plan shows six weeks, with this week near the top. */
export function planWeeks(course: Course, today: string): { from: string; weeks: number } {
  const dates = [...course.slips.map((s) => s.day), ...course.chapters.flatMap((c) => c.due_on ?? [])].sort();
  const first = monday(dates[0] ?? today), last = monday(dates.at(-1) ?? today);
  const count = (a: string, b: string) => Math.round((at(b).getTime() - at(a).getTime()) / 604_800_000);
  const total = count(first, last) + 1;
  if (total <= 6) return { from: first, weeks: total };
  const skip = Math.min(Math.max(count(first, monday(today)) - 1, 0), total - 6);
  return { from: addDays(first, skip * 7), weeks: 6 };
}
