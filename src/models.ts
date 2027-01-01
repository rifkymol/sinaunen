// The AI programs on this computer and the models they offer. Each program is asked once, and again on Refresh.
import { useSyncExternalStore } from "react";
import { api, type Ai, type Found, type Model } from "./api";

type Name = Ai["name"];
export type Models = { list: Model[]; reading: boolean; failed: boolean };
type All = { found?: Found[]; codex: Models; claude: Models };

const none: Models = { list: [], reading: false, failed: false };
let all: All = { codex: none, claude: none };
const watching = new Set<() => void>();
const set = (next: Partial<All>) => {
  all = { ...all, ...next };
  watching.forEach((tell) => tell());
};
export const useModels = () => useSyncExternalStore((tell) => (watching.add(tell), () => watching.delete(tell)), () => all);

export const readModels = (name: Name, again = false) => {
  const now = all[name];
  if (now.reading || (now.list.length && !again)) return;
  set({ [name]: { ...now, reading: true } });
  api.models(name).then(
    (list) => set({ [name]: { list, reading: false, failed: false } }),
    () => set({ [name]: { ...now, reading: false, failed: true } }),
  );
};
export const findAi = (again = false) => {
  if (again) set({ found: undefined });
  void api.findAi().then((found) => set({ found }));
};

const EFFORTS: Record<string, string> = { low: "Low", medium: "Medium", high: "High", xhigh: "Extra high", max: "Max" };
export const effortTitle = (effort: string) => EFFORTS[effort] ?? "Default";
export const effortName = (ai: Ai) => (ai.effort ? `${effortTitle(ai.effort).toLowerCase()} effort` : "");

/** The model in use. An empty setting means the program's own default. */
export const current = (ai: Ai, list: Model[]) => list.find((m) => (ai.model ? m.id === ai.model : m.is_default));
export const modelName = (ai: Ai, list: Model[]) => current(ai, list)?.name ?? ai.model;

/** The default is saved as empty, so a newer default is used as soon as the program has one. */
export const choose = (name: Name, model: Model, effort: string): Ai => ({ name, model: model.is_default ? "" : model.id, effort: model.efforts.includes(effort) ? effort : "" });
