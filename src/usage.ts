// How much of each plan is left. Kept here once, so the bottom line, the panel, and Settings show the same numbers.
import { useSyncExternalStore } from "react";
import { api, onAiUsed, toFail, type Ai, type Limit } from "./api";

export type Name = Ai["name"];
export type Usage = { limits: Limit[]; readAt: number; reading: boolean; problem: "" | "missing" | "unknown" };

const NAMES: Name[] = ["codex", "claude"];
const none: Usage = { limits: [], readAt: 0, reading: false, problem: "" };
let all: Record<Name, Usage> = { codex: none, claude: none };
const watching = new Set<() => void>();
const set = (name: Name, next: Partial<Usage>) => {
  all = { ...all, [name]: { ...all[name], ...next } };
  watching.forEach((tell) => tell());
};

/** Asks the programs again. Numbers younger than `age` milliseconds are kept. */
export const readUsage = (age = 0, names = NAMES) => names.forEach((name) => {
  if (all[name].reading || Date.now() - all[name].readAt < age) return;
  set(name, { reading: true });
  const done = (next: Partial<Usage>) => set(name, { ...next, readAt: Date.now(), reading: false });
  api.usage(name).then(
    (limits) => done({ limits, problem: "" }),
    (e) => done({ limits: [], problem: toFail(e).kind === "missing" ? "missing" : "unknown" }),
  );
});

// Every plan, check, and exam uses some of the plan. Several calls close together are read once.
let soonRead = 0;
onAiUsed((name) => {
  clearTimeout(soonRead);
  soonRead = window.setTimeout(() => readUsage(0, [name]), 1500);
});

export const useUsage = () => useSyncExternalStore((tell) => (watching.add(tell), () => watching.delete(tell)), () => all);

/** The limit that runs out first. Limits for a model that isn't used don't count. */
export const lowest = (limits: Limit[], model = "") =>
  limits.filter((l) => !l.model || l.model.toLowerCase() === model).reduce<Limit | undefined>((low, l) => (low && low.left <= l.left ? low : l), undefined);

export const isLow = (limit: Limit) => limit.left < 20;

export const windowName = ({ minutes }: Limit) =>
  minutes === 10080 ? "Week" : minutes % 1440 === 0 ? `${minutes / 1440} days` : minutes % 60 === 0 ? `${minutes / 60} hours` : `${minutes} minutes`;

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
/** "resets in 4 hours" */
export function resetsIn(limit: Limit, now = Date.now()) {
  if (!limit.resets_at) return "";
  const minutes = Math.ceil((limit.resets_at * 1000 - now) / 60000);
  if (minutes <= 0) return "resets now";
  return `resets in ${minutes < 60 ? count(minutes, "minute") : minutes < 1440 ? count(Math.round(minutes / 60), "hour") : count(Math.round(minutes / 1440), "day")}`;
}
/** "3:10 PM" today, "Wed, Jan 6, 10:00 AM" later. */
export function resetsOn(limit: Limit, now = new Date()) {
  if (!limit.resets_at) return "";
  const at = new Date(limit.resets_at * 1000), time = { hour: "numeric", minute: "2-digit" } as const;
  return at.toDateString() === now.toDateString() ? at.toLocaleTimeString("en-US", time) : at.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", ...time });
}
export const ago = (at: number, now = Date.now()) => {
  const minutes = Math.floor((now - at) / 60000);
  return minutes < 1 ? "Updated just now" : minutes < 60 ? `Updated ${minutes} min ago` : `Updated ${count(Math.floor(minutes / 60), "hour")} ago`;
};
