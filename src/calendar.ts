// Days and weeks for the progress squares. Dates are "2027-01-31" strings in the learner's own time zone.
import type { Course } from "./api";

export type DayState = "passed" | "again" | "missed" | "planned" | "today" | "none";
/** `step` is the number of a chapter. The final exam comes after the last one. */
type Plan = { state: DayState; step?: number; name?: string };
export type Day = { date: string; state: DayState; step?: number; title: string };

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
export function dayStates(courses: Course[], today: string): Map<string, Plan> {
  const days = new Map<string, Plan>();
  // The running course goes last, so it wins when two courses share a day.
  const ordered = [...courses].filter((c) => c.status !== "draft").sort((a, b) => Number(a.status === "active") - Number(b.status === "active"));
  for (const c of ordered) {
    const active = c.status === "active";
    for (const s of c.slips) if (s.kind !== "paused") days.set(s.day, { state: s.kind === "tried" ? "again" : "missed" });
    for (const ch of c.chapters) {
      if (!ch.due_on) continue;
      const step = active ? { step: ch.n, name: `chapter ${ch.n}` } : {};
      if (ch.passed_on) days.set(ch.due_on, { state: "passed", ...step });
      else if (active) days.set(ch.due_on, { state: ch.due_on !== today ? "planned" : ch.tried_today ? "again" : "today", ...step });
    }
    const { on, status, tried_today } = c.exam;
    if (on && status === "passed") days.set(on, { state: "passed", name: "final exam" });
    else if (on && active) days.set(on, { state: on !== today ? "planned" : tried_today ? "again" : "today", step: c.chapters.length + 1, name: "final exam" });
  }
  return days;
}

export function days(from: string, count: number, states: ReturnType<typeof dayStates>): Day[] {
  return Array.from({ length: count }, (_, i) => {
    const date = addDays(from, i), found = states.get(date), state = found?.state ?? "none";
    return { date, state, step: found?.step, title: [longDay(date), found?.name, WORDS[state]].filter(Boolean).join(", ") };
  });
}

/** The weeks around the plan. A long plan shows six weeks, with this week near the top. */
export function planWeeks(course: Course, today: string): { from: string; weeks: number } {
  const dates = [...course.slips.map((s) => s.day), ...course.chapters.flatMap((c) => c.due_on ?? []), ...(course.exam.on ? [course.exam.on] : [])].sort();
  const first = monday(dates[0] ?? today), last = monday(dates.at(-1) ?? today);
  const count = (a: string, b: string) => Math.round((at(b).getTime() - at(a).getTime()) / 604_800_000);
  const total = count(first, last) + 1;
  if (total <= 6) return { from: first, weeks: total };
  const skip = Math.min(Math.max(count(first, monday(today)) - 1, 0), total - 6);
  return { from: addDays(first, skip * 7), weeks: 6 };
}
