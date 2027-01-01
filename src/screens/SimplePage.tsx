import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, type Chapter, type Simple } from "../api";
import { useApp } from "../app-context";
import { sheetSources } from "../document";
import { drawArea } from "../pdf";
import { simplifier, useSimple } from "../simplify";
import { Button, capital } from "../ui";
import { Loading } from "../waiting";

/** Small squares, one for every page of the chapter, and how many are ready. */
export function SimpleStatus({ chapter }: { chapter: Chapter }) {
  const { pages, running } = useSimple(chapter.id), total = chapter.last_page - chapter.first_page + 1, done = Object.keys(pages).length;
  if (!running) return null;
  return (
    <span role="status" className="flex items-center gap-3 text-[13px] text-dim">
      {total <= 12 && <span aria-hidden="true" className="flex gap-1">{Array.from({ length: total }, (_, i) => <i key={i} className={`size-2 rounded-[2px] ${pages[chapter.first_page + i] ? "bg-ink" : "motion-safe:animate-pulse bg-edge"}`} />)}</span>}
      Simplifying this chapter, {done} of {total}
    </span>
  );
}

/** An easier explanation of one page. Opening it starts the whole chapter, and every page is kept. */
export default function SimplePage({ course, chapter, page, beside = false }: { course: number; chapter: Chapter; page: number; beside?: boolean }) {
  const work = useSimple(chapter.id), simple = work.redo === page ? undefined : work.pages[page];
  const total = chapter.last_page - chapter.first_page + 1, done = Object.keys(work.pages).length, busy = work.running || work.redo === page;
  useLayoutEffect(() => simplifier.at(chapter, page), [chapter, page]);
  useEffect(() => {
    void simplifier.start(course, chapter);
    return () => { simplifier.pause(chapter); };
    // Only when it opens, or when another chapter is shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course, chapter.id]);

  const go = () => void simplifier.start(course, chapter);
  return (
    <section aria-label="Simple version of this page" aria-live="polite" className="mx-auto min-h-full w-full max-w-[640px]">
      {simple ? (
        <div key={page} data-page="" className="wait-done flex flex-col gap-5.5 pb-10 text-[17px] leading-[1.7]">
          <h2 className="text-2xl leading-[1.3] font-semibold tracking-[-0.01em] text-balance">{simple.title}</h2>
          {simple.text.map((p, i) => [
            <p key={i}>{p}</p>,
            ...simple.pictures.filter((x) => x.after === i + 1).map((x) => <Cut key={`p${x.figure}`} course={course} page={page} first={chapter.first_page} picture={x} />),
          ])}
          {simple.steps.length > 0 && <Steps steps={simple.steps} />}
          {simple.chart.bars.length > 0 && <Chart chart={simple.chart} />}
          <div className="text-[13px] leading-[1.55] text-dim">
            {work.fail && <p role="alert" className="mb-2 text-ink">{work.fail.message}</p>}
            <p>Made by {simple.by_ai} from this page. Your explanation is checked against the original.</p>
            <Button look="link" disabled={work.running} onClick={() => simplifier.redo(course, chapter, page)}>Explain it another way</Button>
          </div>
        </div>
      ) : (
        <div data-page="" className="flex min-h-[min(420px,60vh)] flex-col items-center justify-center gap-4 text-center">
          {busy && <Loading />}
          <h2 className="text-lg font-semibold">{work.redo === page ? "Explaining it another way" : busy ? "Simplifying this chapter" : work.fail ? "This page isn't ready" : "This page isn't simplified yet"}</h2>
          <p className="max-w-[420px] text-dim">
            {work.fail ? work.fail.message : work.redo === page ? "This takes a few seconds." : busy ? `${done} of ${total} pages ready. ${beside ? "Keep reading, this page will appear here." : "This page will appear here."}` : `${done} of ${total} pages are saved.`}
          </p>
          {busy ? <Button look="link" onClick={() => simplifier.stop(chapter)}>Stop</Button> : (
            <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1">
              <Button look="outline" onClick={go}>{work.fail ? "Try again" : "Continue"}</Button>
              {work.fail && <Button look="link" onClick={() => document.getElementById("choose-ai")?.click()}>Switch AI</Button>}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** A picture from the page itself, cut out and not redrawn. */
function Cut({ course, page, first, picture }: { course: number; page: number; first: number; picture: Simple["pictures"][number] }) {
  const { data } = useApp(), sheets = data.courses.find((c) => c.id === course)?.sheets;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [src, setSrc] = useState(""), [gone, setGone] = useState(false);
  useEffect(() => {
    let left = false;
    const fail = () => { if (!left) setGone(true); };
    if (sheets) api.sheet(course, page).then((html) => { const found = sheetSources(html ?? "")[picture.figure - 1]; if (left) return; if (found) setSrc(found); else fail(); }, fail);
    else void drawArea(course, page, picture.area, canvas.current!).catch(fail);
    return () => { left = true; };
  }, [course, page, sheets, picture]);
  if (gone) return null;
  return (
    <figure className="my-1 flex flex-col gap-2">
      <div className="rounded-lg bg-white p-3">{sheets ? src && <img src={src} alt="Picture from this page" className="mx-auto max-h-[420px] max-w-full" /> : <canvas ref={canvas} role="img" aria-label="Picture from this page" className="mx-auto block max-w-full" />}</div>
      <figcaption className="text-[13px] leading-[1.4] text-dim">From page {page - first + 1} of this chapter</figcaption>
    </figure>
  );
}

/** Boxes with arrows: side by side when there are few, below each other when there are many. */
function Steps({ steps }: { steps: Simple["steps"] }) {
  const wide = steps.length <= 4;
  return (
    <ol className={`my-1.5 flex flex-col ${wide ? "sm:flex-row" : ""}`}>
      {steps.map((s, i) => (
        <li key={i} className={`flex min-w-0 flex-col items-center ${wide ? `sm:flex-row sm:items-start ${i ? "sm:flex-[1_1_24px]" : "sm:flex-[1_1_0px]"}` : ""}`}>
          {i > 0 && (
            <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className={`my-1 flex-none rotate-90 text-dim ${wide ? "sm:mx-0 sm:my-[23px] sm:rotate-0" : ""}`}>
              <path d="M3 12h17M15 7l5 5-5 5" />
            </svg>
          )}
          <div className="flex w-full min-w-0 flex-col gap-1.5 text-center">
            <div className={`flex items-center justify-center rounded-lg border border-edge bg-[#1E1E1E] px-2.5 py-2 text-[15px] leading-[1.35] font-medium wrap-anywhere ${wide ? "min-h-[70px]" : "min-h-12"}`}>{s.label}</div>
            {s.note && <div className="text-[13px] leading-[1.35] text-dim">{s.note}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}

const FROM = { page: "", none: "", picture: "read from the picture", example: "example numbers" };

function Chart({ chart }: { chart: Simple["chart"] }) {
  const top = Math.max(...chart.bars.map((b) => b.value));
  const full = chart.unit === "%" && top <= 100 ? 100 : top;
  // A short unit goes with every number, a long one only in the caption.
  const long = chart.unit.length > 3, unit = long || !chart.unit ? "" : chart.unit === "%" ? "%" : ` ${chart.unit}`;
  const from = FROM[chart.numbers], about = long ? [chart.unit, from].filter(Boolean).join(", ") : capital(from);
  return (
    <figure className="my-1.5 flex flex-col gap-3 text-[15px] leading-[1.4]">
      <figcaption><span className="font-medium">{chart.title}</span>{about && <span className="ml-2 text-dim">{about}</span>}</figcaption>
      <ul className="grid grid-cols-[fit-content(180px)_minmax(0,1fr)_auto] gap-x-4 gap-y-4">
        {chart.bars.map((b, i) => (
          <li key={i} className="col-span-full grid grid-cols-subgrid items-center">
            <span className="wrap-anywhere">{b.label}</span>
            <span aria-hidden="true" className="h-[22px] rounded bg-[#262626]"><span className={`block h-full rounded ${b.value === top ? "bg-ink" : "bg-[#8C8C8C]"}`} style={{ width: `${(b.value / full) * 100}%` }} /></span>
            <span className="text-right font-semibold">{b.value.toLocaleString("en")}{unit}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
