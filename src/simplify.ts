// Simplifies a whole chapter, page by page, while the learner reads. It starts with the page on screen.
import { useSyncExternalStore } from "react";
import { api, toFail, type Chapter, type Fail, type Simple } from "./api";
import { sheetPicture, sheetSources } from "./document";
import type { Area } from "./figures";
import { order } from "./paginate";
import { pageFigures, pagePicture } from "./pdf";

export type Work = { pages: Record<number, Simple>; running: boolean; /** A page that gets another explanation. */ redo: number; fail?: Fail };
const TOGETHER = 2, none: Work = { pages: {}, running: false, redo: 0 };

const all = new Map<number, Work>(), watching = new Set<() => void>();
const near = new Map<number, number>(), round = new Map<number, number>(), inFlight = new Map<number, Set<number>>(), loaded = new Set<number>();
// Goes up when everything is forgotten, so an answer that is still on its way isn't kept.
let age = 0;
const of = (chapter: number) => all.get(chapter) ?? none;
const set = (chapter: number, next: Partial<Work>) => {
  all.set(chapter, { ...of(chapter), ...next });
  watching.forEach((tell) => tell());
};
export const useSimple = (chapter: number) => useSyncExternalStore((tell) => (watching.add(tell), () => watching.delete(tell)), () => of(chapter));

const pagesOf = (c: Chapter) => Array.from({ length: c.last_page - c.first_page + 1 }, (_, i) => c.first_page + i);

async function write(course: number, page: number): Promise<Simple> {
  const html = await api.sheet(course, page);
  // A picture in a Word or Markdown file has no fixed place on the page, only an order.
  const figures: Area[] = html === null ? await pageFigures(course, page) : sheetSources(html).map(() => [0, 0, 0, 0]);
  return api.simplifyPage(course, page, html === null ? await pagePicture(course, page) : await sheetPicture(html), figures);
}

async function one(course: number, c: Chapter, page: number) {
  const now = round.get(c.id), busy = inFlight.get(c.id)!, born = age;
  busy.add(page);
  try {
    const simple = await write(course, page);
    if (born !== age) return;
    set(c.id, { pages: { ...of(c.id).pages, [page]: simple }, ...(of(c.id).redo === page ? { redo: 0 } : {}) });
  } catch (e) {
    const fail = toFail(e);
    // Something that was stopped doesn't end the work that started after it.
    if (born === age && now === round.get(c.id)) set(c.id, { running: false, redo: 0, fail: fail.kind === "cancelled" ? undefined : fail });
  } finally {
    busy.delete(page);
    if (born === age) fill(course, c);
  }
}

function fill(course: number, c: Chapter) {
  const busy = inFlight.get(c.id)!;
  while (of(c.id).running && busy.size < TOGETHER) {
    const next = order(pagesOf(c), near.get(c.id) ?? c.first_page).find((p) => !of(c.id).pages[p] && !busy.has(p));
    if (next === undefined) {
      if (!busy.size) set(c.id, { running: false });
      return;
    }
    void one(course, c, next);
  }
}

const begin = (c: Chapter) => {
  round.set(c.id, (round.get(c.id) ?? 0) + 1);
  if (!inFlight.has(c.id)) inFlight.set(c.id, new Set());
};

export const simplifier = {
  /** A new course can get the numbers of a deleted one. */
  forget: () => {
    age++;
    for (const memory of [all, near, round, inFlight, loaded]) memory.clear();
  },
  /** Tells which page is on screen, so that one is next. */
  at: (c: Chapter, page: number) => void near.set(c.id, page),
  start: async (course: number, c: Chapter) => {
    begin(c);
    set(c.id, { running: true, redo: 0, fail: undefined });
    const born = age;
    if (!loaded.has(c.id)) {
      const saved = await Promise.all(pagesOf(c).map((p) => api.simplePage(course, p).catch(() => null)));
      if (born !== age) return;
      loaded.add(c.id);
      set(c.id, { pages: { ...Object.fromEntries(saved.flatMap((s, i) => (s ? [[c.first_page + i, s]] : []))), ...of(c.id).pages } });
    }
    fill(course, c);
  },
  /** No new pages. The ones being written are finished and saved, because they already used some of the plan. */
  pause: (c: Chapter) => of(c.id).running && set(c.id, { running: false }),
  stop: (c: Chapter) => {
    set(c.id, { running: false, redo: 0 });
    void api.stopSimplify();
  },
  redo: (course: number, c: Chapter, page: number) => {
    begin(c);
    set(c.id, { redo: page, fail: undefined });
    void one(course, c, page);
  },
};
