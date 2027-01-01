import { expect, test, vi } from "vitest";
import type { Limit } from "./api";

vi.mock("./api", () => ({ api: {}, onAiUsed: () => {}, toFail: () => {} }));
const { ago, lowest, resetsIn, resetsOn, windowName } = await import("./usage");

const now = new Date(2027, 0, 1, 12, 0);
const limit = (left: number, hours: number, model = "", minutes = 300): Limit => ({ minutes, left, model, resets_at: now.getTime() / 1000 + hours * 3600 });

test("the limit that runs out first is shown, but not one for another model", () => {
  const limits = [limit(80, 1), limit(40, 1), limit(5, 1, "Opus")];
  expect(lowest(limits)?.left).toBe(40);
  expect(lowest(limits, "opus")?.left).toBe(5);
  expect(lowest([])).toBeUndefined();
});

test("times are easy to read", () => {
  expect([0.01, 0.5, 1, 4.4, 30, 110, -1].map((h) => resetsIn(limit(1, h), now.getTime()))).toEqual(
    ["1 minute", "30 minutes", "1 hour", "4 hours", "1 day", "5 days"].map((t) => `resets in ${t}`).concat("resets now"));
  expect(resetsOn(limit(1, 3), now).replace(/\s/g, " ")).toBe("3:00 PM");
  expect(resetsOn(limit(1, 27), now).replace(/\s/g, " ")).toBe("Sat, Jan 2, 3:00 PM");
  expect([300, 10080, 1440 * 30, 45].map((m) => windowName(limit(1, 1, "", m)))).toEqual(["5 hours", "Week", "30 days", "45 minutes"]);
  expect([0, 5, 130].map((m) => ago(now.getTime() - m * 60000, now.getTime()))).toEqual(["Updated just now", "Updated 5 min ago", "Updated 2 hours ago"]);
});
