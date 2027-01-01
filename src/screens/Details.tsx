import { useEffect, useState } from "react";
import { api, type Attempt } from "../api";
import { findChapter, useApp } from "../app-context";
import { longDay } from "../calendar";
import { change } from "../motion";
import { Button, Header, Page, Square } from "../ui";
import PdfPage from "./PdfPage";

const TABS = [["material", "Material"], ["history", "History"], ["notes", "Notes"]] as const;
const OUTCOME = { passed: "Passed", again: "Needed work", follow_up: "One question left" };

/** Everything about a passed chapter: the pages, every explanation, and the notes. */
export default function Details({ id }: { id: number }) {
  const { data, go } = useApp();
  const { course, chapter } = findChapter(data, id)!;
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("material");
  const [page, setPage] = useState(chapter.first_page);
  const [note, setNote] = useState(chapter.note);
  const [history, setHistory] = useState<Attempt[]>([]);
  useEffect(() => void api.history(id).then(setHistory), [id]);
  const turn = (step: number) => change("page", () => setPage(page + step), step * 24, 0);

  return (
    <>
      <Header><Button look="plain" onClick={() => void go(course.status === "active" ? { at: "home" } : { at: "course", course: course.id })}>Back</Button></Header>
      <Page width="max-w-[756px]" className="gap-7 pt-10">
        <div className="flex flex-col items-start gap-3">
          <p data-in="" className="text-dim">Chapter {chapter.n}{chapter.passed_on ? `, passed on ${longDay(chapter.passed_on)}` : ""}</p>
          <h1 data-hero="" className="text-[44px] leading-tight font-semibold tracking-[-0.03em]">{chapter.title}</h1>
        </div>
        <div data-in="" role="group" aria-label="Show" className="flex gap-5">
          {TABS.map(([key, name]) => <Button key={key} look="plain" aria-pressed={tab === key} onClick={() => change("side", () => setTab(key))}>{name}</Button>)}
        </div>
        <div data-side="" className="flex flex-1 flex-col gap-4">
          {tab === "material" && (
            <>
              <nav aria-label="Pages" className="flex items-center gap-4 text-dim">
                <Button look="plain" disabled={page === chapter.first_page} onClick={() => turn(-1)}>Previous</Button>
                <span>Page {page - chapter.first_page + 1} of {chapter.last_page - chapter.first_page + 1}</span>
                <Button look="plain" disabled={page === chapter.last_page} onClick={() => turn(1)}>Next</Button>
              </nav>
              <PdfPage course={course.id} page={page} />
            </>
          )}
          {tab === "history" && history.map((a) => (
            <article key={a.id} className="flex flex-col gap-2 border-b border-line pb-6">
              <p className="flex flex-wrap items-center gap-x-2.5 font-medium"><Square status={a.outcome === "passed" ? "covered" : "partial"} />
                {OUTCOME[a.outcome]}, {a.results.filter((v) => v.status === "covered").length} of {a.results.length} ideas clear</p>
              <p className="text-dim">{longDay(a.day)}. Checked by {a.by_ai}</p>
              <p className="text-[17px] leading-[1.7] whitespace-pre-wrap">{a.text}</p>
              {a.answer && <p className="text-[17px] leading-[1.7] whitespace-pre-wrap"><span className="text-dim">{a.follow_up}</span>{"\n"}{a.answer}</p>}
            </article>
          ))}
          {tab === "notes" && (
            <textarea aria-label="Notes, only for you" placeholder="No notes for this chapter yet. Write some here." value={note}
              onChange={(e) => { setNote(e.target.value); api.saveNote(id, e.target.value); }} className="min-h-80 w-full flex-1 resize-none text-[17px] leading-[1.7] outline-none placeholder:text-dim" />
          )}
        </div>
      </Page>
    </>
  );
}
