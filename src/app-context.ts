import { createContext, useContext } from "react";
import type { Chapter, Course, Overview } from "./api";

export type Screen =
  | { at: "home" }
  | { at: "connect" }
  | { at: "new" }
  | { at: "review"; course: number }
  | { at: "study"; chapter: number }
  | { at: "exam"; course: number }
  | { at: "details"; chapter: number; page?: number; back?: "progress" }
  | { at: "course"; course: number; back?: "progress" }
  | { at: "progress" }
  | { at: "settings" };

export type AppState = {
  data: Overview;
  /** Loads the latest data, then shows a screen. */
  go: (screen: Screen, keepTitle?: boolean) => Promise<void>;
  refresh: () => Promise<Overview>;
};

export const AppContext = createContext<AppState | null>(null);

export function useApp(): AppState {
  const app = useContext(AppContext);
  if (!app) throw new Error("useApp needs AppContext");
  return app;
}

export function findChapter(data: Overview, id: number): { course: Course; chapter: Chapter } | undefined {
  for (const course of data.courses) {
    const chapter = course.chapters.find((c) => c.id === id);
    if (chapter) return { course, chapter };
  }
}
