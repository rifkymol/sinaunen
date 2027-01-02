// Every call to the Rust side, with the shapes it returns.
import { invoke } from "@tauri-apps/api/core";
import type { Kind } from "./document";
import type { Area } from "./figures";

export type Ai = { name: "codex" | "claude"; model: string; effort: string };
export type Model = { id: string; name: string; efforts: string[]; default_effort: string; is_default: boolean };
export type Found = { name: Ai["name"]; installed: boolean; signed_in: boolean };
export type Limit = { minutes: number; left: number; resets_at: number | null; model: string };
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
  /** The learner is explaining from memory. */
  closed: boolean;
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
  /** True for Word and Markdown files, which are shown from our own pages. */
  sheets: boolean;
  chapters: Chapter[];
  slips: { day: string; kind: "tried" | "missed" | "paused" }[];
  exam: { on: string | null; status: "" | Exam["status"]; tried_today: boolean; size: number; need: number };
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

export type Question = {
  id: number;
  n: number;
  chapter_id: number;
  page: number;
  kind: "choice" | "short" | "explain";
  question: string;
  options: string[];
  reply: string;
  correct: boolean | null;
};

export type Exam = { id: number; course_id: number; status: "open" | "failed" | "passed"; need: number; questions: Question[]; reviewed: number[] };

export type Simple = {
  by_ai: string;
  title: string;
  text: string[];
  steps: { label: string; note: string }[];
  chart: { title: string; unit: string; numbers: "page" | "picture" | "example" | "none"; bars: { label: string; value: number }[] };
  /** Pictures from the page itself, each below a paragraph. */
  pictures: { figure: number; after: number; area: Area }[];
};

export type Progress = { days: number; looks: { chapter_id: number; page: number; idea: string; tries: number }[]; scores: [course: number, right: number, questions: number][] };

export type Overview = { today: string; ai: Ai | null; courses: Course[] };
export type Fail = { kind: "limit" | "signed_out" | "missing" | "slow" | "cancelled" | "other"; message: string };

// Notes, drafts, and exam answers are saved on every change, one at a time. Newer text replaces text that is still waiting.
const waiting = new Map<string, () => Promise<void>>();
let saving = Promise.resolve();
function save(command: "save_note" | "save_draft" | "save_reply", args: { chapter: number; text: string } | { question: number; text: string }) {
  const key = [command, ...Object.values(args).slice(0, 1)].join(" ");
  waiting.set(key, () => invoke<void>(command, args));
  saving = saving.then(async () => {
    const next = waiting.get(key);
    waiting.delete(key);
    await next?.().catch((e) => console.error("Not saved", e));
  });
}

/** Runs after everything that is still being saved. */
const inTurn = (act: () => Promise<void>) => {
  const done = saving.then(act);
  saving = done.catch(() => {});
  return done;
};

// These calls use some of the learner's plan, also when they fail or are stopped.
let used: (name: Ai["name"]) => void = () => {}, chosen: Ai | null = null;
export const onAiUsed = (tell: typeof used) => { used = tell; };
const asks = <T>(command: string, args: Record<string, unknown>) => invoke<T>(command, args).finally(() => chosen && used(chosen.name));

export const api = {
  overview: () => saving.then(() => invoke<Overview>("overview")).then((o) => { chosen = o.ai; return o; }),
  usage: (name: Ai["name"]) => invoke<Limit[]>("usage", { name }),
  models: (name: Ai["name"]) => invoke<Model[]>("models", { name }),
  findAi: () => invoke<Found[]>("find_ai"),
  // Waits its turn too, so the last choice always wins.
  setAi: (ai: Ai) => inTurn(() => invoke<void>("set_ai", { ai })),
  importFile: (path: string) => invoke<[number, string, Kind]>("import_file", { path }),
  readFile: (course: number) => invoke<ArrayBuffer>("read_file", { course }),
  nearbyPicture: (path: string, src: string) => invoke<string>("nearby_picture", { path, src }),
  sheet: (course: number, page: number) => invoke<string | null>("sheet", { course, page }),
  makePlan: (course: number, pages: string[], sheets: string[], minutes: number, weekdays: number[]) => asks<void>("make_plan", { course, pages, sheets, minutes, weekdays }),
  startCourse: (course: number) => invoke<void>("start_course", { course }),
  endCourse: (course: number) => invoke<void>("end_course", { course }),
  deleteCourse: (course: number) => invoke<void>("delete_course", { course }),
  prepare: (chapter: number) => asks<void>("prepare", { chapter }),
  simplePage: (course: number, page: number) => invoke<Simple | null>("simple_page", { course, page }),
  simplifyPage: (course: number, page: number, image: string, figures: Area[]) => asks<Simple>("simplify_page", { course, page, image, figures }),
  stopSimplify: () => invoke<void>("stop_simplify"),
  closeBook: (chapter: number, closed: boolean) => inTurn(() => invoke<void>("close_book", { chapter, closed })),
  progress: () => invoke<Progress>("progress"),
  saveNote: (chapter: number, text: string) => save("save_note", { chapter, text }),
  saveDraft: (chapter: number, text: string) => save("save_draft", { chapter, text }),
  check: (chapter: number, text: string) => saving.then(() => asks<Attempt>("check", { chapter, text })),
  stop: () => invoke<void>("stop"),
  claim: (attempt: number, idea: number, sentence: string) => asks<Attempt>("claim", { attempt, idea, sentence }),
  answer: (attempt: number, text: string) => asks<Attempt>("answer", { attempt, text }),
  history: (chapter: number) => invoke<Attempt[]>("history", { chapter }),
  exam: (course: number) => saving.then(() => invoke<Exam | null>("exam", { course })),
  startExam: (course: number) => asks<Exam>("start_exam", { course }),
  saveReply: (question: number, text: string) => save("save_reply", { question, text }),
  handIn: (course: number) => saving.then(() => asks<Exam>("hand_in", { course })),
  review: (course: number, chapter: number) => invoke<Exam>("review", { course, chapter }),
  findUpdate: () => invoke<string | null>("find_update"),
  // The app closes, so everything that was typed is saved first.
  installUpdate: () => inTurn(() => invoke<void>("install_update")),
  markSeen: (course: number) => invoke<void>("mark_seen", { course }),
};

/** Anything thrown by a call, in the shape the screens can show. */
export function toFail(e: unknown): Fail {
  if (e && typeof e === "object" && "kind" in e && "message" in e) return e as Fail;
  return { kind: "other", message: e instanceof Error ? e.message : String(e) };
}

export const aiTitle = (ai: Pick<Ai, "name">) => (ai.name === "claude" ? "Claude Code" : "Codex");
