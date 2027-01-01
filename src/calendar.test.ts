import { expect, test } from "vitest";
import type { Chapter, Course } from "./api";
import { addDays, dayStates, days, monday, planWeeks } from "./calendar";

const chapter = (n: number, due_on: string, extra: Partial<Chapter> = {}): Chapter => ({
  id: n, n, title: `Chapter ${n}`, hook: "", first_page: n, last_page: n, minutes: 30, due_on, passed_on: null, seen: false, note: "", draft: "", tried_today: false, closed: false, ...extra,
});
const course = (chapters: Chapter[], extra: Partial<Course> = {}): Course => ({
  id: 1, name: "Test", pages: 9, minutes: 45, weekdays: [1, 2, 3, 4, 5, 6, 7], status: "active", started_on: null, finished_on: null, sheets: false, chapters, slips: [],
  exam: { on: null, status: "", tried_today: false, size: 6, need: 5 }, ...extra,
});

test("weeks start on Monday, also across a new year", () => {
  expect(monday("2027-01-01")).toBe("2026-12-28");
  expect(monday("2026-12-28")).toBe("2026-12-28");
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
});

test("a chapter passed early turns its own planned day green", () => {
  const states = dayStates([course([chapter(1, "2027-01-04", { passed_on: "2027-01-04" }), chapter(2, "2027-01-05", { passed_on: "2027-01-04" }), chapter(3, "2027-01-06")])], "2027-01-04");
  expect(days("2027-01-04", 4, states).map((d) => d.state)).toEqual(["passed", "passed", "planned", "none"]);
});

test("today is yellow after a try, and a day the AI failed has no colour", () => {
  const c = course([chapter(1, "2027-01-06", { tried_today: true })], { slips: [{ day: "2027-01-04", kind: "missed" }, { day: "2027-01-05", kind: "paused" }] });
  expect(days("2027-01-04", 3, dayStates([c], "2027-01-06")).map((d) => d.state)).toEqual(["missed", "none", "again"]);
});

test("the exam has its own day, which turns green when the course is finished", () => {
  const exam = { on: "2027-01-06", status: "" as const, tried_today: false, size: 6, need: 5 };
  const chapters = [chapter(1, "2027-01-05", { passed_on: "2027-01-05" })];
  const look = (c: Course) => days("2027-01-05", 2, dayStates([c], "2027-01-05"))[1];
  expect(look(course(chapters, { exam }))).toMatchObject({ state: "planned", step: 2, title: "January 6, final exam, planned" });
  expect(look(course(chapters, { status: "finished", exam: { ...exam, status: "passed" } }))).toMatchObject({ state: "passed", step: undefined });
});

test("the plan shows whole weeks, and six at most", () => {
  expect(planWeeks(course([chapter(1, "2027-01-06"), chapter(2, "2027-01-12")]), "2027-01-06")).toEqual({ from: "2027-01-04", weeks: 2 });
  const long = course(Array.from({ length: 70 }, (_, i) => chapter(i + 1, addDays("2027-01-04", i))));
  expect(planWeeks(long, "2027-01-04")).toEqual({ from: "2027-01-04", weeks: 6 });
  expect(planWeeks(long, "2027-02-10")).toEqual({ from: "2027-02-01", weeks: 6 });
  expect(planWeeks(long, "2027-03-14").from).toBe("2027-02-01");
});
