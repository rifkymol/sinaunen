import { useEffect, useState } from "react";
import { api, type Progress as Numbers } from "../api";
import { findChapter, useApp } from "../app-context";
import { Button, Header, Page, plural } from "../ui";
import { Legend, YearGrid } from "./Grid";

const STATUS = { draft: "", active: "Now", finished: "Finished", ended: "Ended" };

/** The year, the ideas that were hard, and every course. */
export default function Progress() {
  const { data, go } = useApp();
  const [numbers, setNumbers] = useState<Numbers>();
  useEffect(() => void api.progress().then(setNumbers), []);
  const courses = data.courses.filter((c) => c.status !== "draft");
  const passed = (id: number) => data.courses.find((c) => c.id === id)!.chapters.filter((c) => c.passed_on).length;
  return (
    <>
      <Header />
      <Page width="max-w-[892px]" className="gap-10 pt-3">
        <div data-in="" className="flex flex-col gap-1">
          <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.015em]">Progress</h1>
          <p className="min-h-6 text-dim">{!courses.length ? "Your days and courses appear here when you start learning." : numbers && `${plural(numbers.days, "day")} studied in the last year, across ${plural(courses.length, "course")}.`}</p>
        </div>
        {courses.length > 0 && (
          <>
            <section data-in="" aria-label="The last year" className="flex flex-col gap-4"><YearGrid courses={courses} today={data.today} /><Legend /></section>
            {!!numbers?.looks.length && (
              <section aria-labelledby="looks">
                <h2 id="looks" className="text-[17px] font-semibold">Worth another look</h2>
                <p className="mb-2 text-dim">Ideas that took you more than one try.</p>
                <ul>
                  {numbers.looks.map((l, i) => {
                    const at = findChapter(data, l.chapter_id);
                    return at && (
                      <li key={i} className="flex flex-wrap items-center justify-between gap-x-6 border-b border-line py-2.5">
                        <div className="min-w-0 flex-[1_1_320px]"><div>{l.idea}</div><div className="text-sm text-dim">{at.chapter.title}, {l.tries} tries</div></div>
                        <Button look="link" aria-label={`Read it again: ${l.idea}`} onClick={() => void go({ at: "details", chapter: l.chapter_id, page: l.page, back: "progress" })}>Read it again</Button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
            <section data-in="" aria-labelledby="courses">
              <h2 id="courses" className="mb-2 text-[17px] font-semibold">Courses</h2>
              <ul>
                {courses.map((c) => {
                  const score = numbers?.scores.find(([id]) => id === c.id);
                  return (
                    <li key={c.id} className="border-b border-line">
                      <button type="button" className="flex min-h-16 w-full items-center justify-between gap-6 py-2.5 text-left" onClick={() => void go(c.status === "active" ? { at: "home" } : { at: "course", course: c.id, back: "progress" })}>
                        <span><span className="block font-medium">{c.name}</span><span className="block text-sm text-dim">{score ? `${plural(c.chapters.length, "chapter")}, final exam ${Math.round((score[1] / score[2]) * 100)}%` : `${passed(c.id)} of ${plural(c.chapters.length, "chapter")} passed`}</span></span>
                        <span className="text-dim">{STATUS[c.status]}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          </>
        )}
      </Page>
    </>
  );
}
