// Every call to the Rust side, with the shapes it returns.
import { invoke } from "@tauri-apps/api/core";

export type Ai = { name: "codex" | "claude"; model: string; effort: string };
export type Found = { name: Ai["name"]; installed: boolean; signed_in: boolean };
export type Status = "covered" | "partial" | "missing" | "wrong";

export type Chapter = {
  id: number;
  n: number;
  title: string;
  hook: string;
  first_page: number;
  last_page: number;
  minutes: number;
  due_on: string | null;
  passed_on: string | null;
  seen: boolean;
  note: string;
  draft: string;
  tried_today: boolean;
};

export type Course = {
  id: number;
  name: string;
  pages: number;
  minutes: number;
  weekdays: number[];
  status: "draft" | "active" | "ended" | "finished";
  started_on: string | null;
  finished_on: string | null;
  chapters: Chapter[];
  slips: { day: string; kind: "tried" | "missed" | "paused" }[];
};

export type Verdict = { id: number; idea: string; required: boolean; page: number; status: Status; quote: string; hint: string };

export type Attempt = {
  id: number;
  chapter_id: number;
  day: string;
  text: string;
  by_ai: string;
  outcome: "passed" | "again" | "follow_up";
  results: Verdict[];
  term: string;
  answer: string;
  follow_up: string;
};

export type Overview = { today: string; ai: Ai | null; courses: Course[] };
export type Fail = { kind: "limit" | "signed_out" | "missing" | "slow" | "cancelled" | "other"; message: string };

// Notes and drafts are saved on every change, one at a time. Newer text replaces text that is still waiting.
const waiting = new Map<string, () => Promise<void>>();
let saving = Promise.resolve();
function save(command: "save_note" | "save_draft", chapter: number, text: string) {
  const key = `${command} ${chapter}`;
  waiting.set(key, () => invoke<void>(command, { chapter, text }));
  saving = saving.then(async () => {
    const next = waiting.get(key);
    waiting.delete(key);
    await next?.().catch((e) => console.error("Not saved", e));
  });
}

export const api = {
  overview: () => saving.then(() => invoke<Overview>("overview")),
  findAi: () => invoke<Found[]>("find_ai"),
  setAi: (ai: Ai) => invoke<void>("set_ai", { ai }),
  importPdf: (path: string) => invoke<[number, string]>("import_pdf", { path }),
  readPdf: (course: number) => invoke<ArrayBuffer>("read_pdf", { course }),
  makePlan: (course: number, pages: string[], minutes: number, weekdays: number[]) => invoke<void>("make_plan", { course, pages, minutes, weekdays }),
  startCourse: (course: number) => invoke<void>("start_course", { course }),
  endCourse: (course: number) => invoke<void>("end_course", { course }),
  deleteCourse: (course: number) => invoke<void>("delete_course", { course }),
  prepare: (chapter: number) => invoke<void>("prepare", { chapter }),
  saveNote: (chapter: number, text: string) => save("save_note", chapter, text),
  saveDraft: (chapter: number, text: string) => save("save_draft", chapter, text),
  check: (chapter: number, text: string) => saving.then(() => invoke<Attempt>("check", { chapter, text })),
  stop: () => invoke<void>("stop"),
  claim: (attempt: number, idea: number, sentence: string) => invoke<Attempt>("claim", { attempt, idea, sentence }),
  answer: (attempt: number, text: string) => invoke<Attempt>("answer", { attempt, text }),
  history: (chapter: number) => invoke<Attempt[]>("history", { chapter }),
  markSeen: (course: number) => invoke<void>("mark_seen", { course }),
};

/** Anything thrown by a call, in the shape the screens can show. */
export function toFail(e: unknown): Fail {
  if (e && typeof e === "object" && "kind" in e && "message" in e) return e as Fail;
  return { kind: "other", message: e instanceof Error ? e.message : String(e) };
}

export const aiTitle = (ai: Pick<Ai, "name">) => (ai.name === "claude" ? "Claude Code" : "Codex");
