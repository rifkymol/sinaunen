// New versions of the app. Kept here once, so the bottom line and Settings show the same.
import { useSyncExternalStore } from "react";
import { api } from "./api";

/** `ready` is the version that is downloaded and waits for a restart. */
export type Update = { ready: string; looking: boolean; lookedAt: number; installing: boolean; problem: "" | "look" | "install" };

let now: Update = { ready: "", looking: false, lookedAt: 0, installing: false, problem: "" };
const watching = new Set<() => void>();
const set = (next: Partial<Update>) => {
  now = { ...now, ...next };
  watching.forEach((tell) => tell());
};

/** Looks for a new version and downloads it, unless that was done less than `age` milliseconds ago. */
export const findUpdate = async (age = 0) => {
  if (now.looking || now.installing || Date.now() - now.lookedAt < age) return;
  set({ looking: true, problem: "" });
  const found = await api.findUpdate().then((ready): Partial<Update> => ({ ready: ready ?? "" }), (): Partial<Update> => ({ problem: "look" }));
  set({ ...found, looking: false, lookedAt: Date.now() });
};

/** Closes the app, installs the new version, and opens it again. */
export const installUpdate = async () => {
  if (now.installing || !now.ready) return;
  set({ installing: true, problem: "" });
  await api.installUpdate().catch(() => set({ problem: "install" }));
  set({ installing: false });
};

export const getUpdate = () => now;
export const useUpdate = () => useSyncExternalStore((tell) => (watching.add(tell), () => watching.delete(tell)), getUpdate);
