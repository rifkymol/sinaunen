import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { Chapter, Course } from "../api";
import { change } from "../motion";
import { Button, Square } from "../ui";
import BookPage, { SimplifyButton } from "./BookPage";
import SimplePage from "./SimplePage";

const clamp = (n: number, low: number, high: number) => Math.round(Math.max(low, Math.min(high, n)));
// Kept while the app is open, so the next page or chapter looks the same.
const view = { scale: 100, dark: false, side: 300 };

type Props = {
  course: Course; chapter: Chapter; page: number; setPage: (n: number) => void; note: string; setNote: (text: string) => void; onExplain: () => void;
};

export default function Read({ course, chapter, page, setPage, note, setNote, onExplain }: Props) {
  const [earlier, setEarlier] = useState<{ chapter: Chapter; page: number }>();
  const [side, setSide] = useState<"notes" | "earlier">("notes");
  const [scale, setScale] = useState(view.scale);
  const [dark, setDark] = useState(view.dark);
  const [simple, setSimple] = useState(false);
  const [width, setWidth] = useState(view.side);
  Object.assign(view, { scale, dark, side: width });

  const shown = earlier?.chapter ?? chapter, at = earlier?.page ?? page;
  const turn = (step: number) => {
    const to = at + step;
    if (to > shown.last_page && !earlier) return onExplain();
    if (to < shown.first_page || to > shown.last_page) return;
    // Every page starts with the original. The simple version is there when it's needed.
    change("page", () => {
      setSimple(false);
      if (earlier) setEarlier({ ...earlier, page: to });
      else setPage(to);
    }, step * 24, 0);
  };
  const turnRef = useRef(turn);
  turnRef.current = turn;
  useEffect(() => {
    const key = (e: globalThis.KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("textarea, input, [role=separator]")) return;
      // The last page stays put: leaving the chapter takes a click.
      if (e.key === "ArrowRight" && document.getElementById("next-page")?.dataset.last !== "yes") turnRef.current(1);
      if (e.key === "ArrowLeft") turnRef.current(-1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const passed = course.chapters.filter((c) => c.passed_on && c.n < chapter.n);
  const last = at === shown.last_page;
  return (
    <div className="flex flex-1 flex-wrap">
      <main className="flex min-w-0 flex-[999_1_560px] justify-center px-7 py-14">
        <article className="flex w-full max-w-[920px] min-w-0 flex-col gap-3.5">
          <div className="mx-auto flex w-full max-w-[640px] flex-col gap-1">
            <h1 data-hero="" className="self-start text-[28px] leading-tight font-semibold tracking-[-0.015em]">{shown.title}</h1>
            <p data-in="" className="text-dim">Chapter {shown.n}{earlier ? ", already passed" : ""}</p>
          </div>
          <div data-in="" className="sticky top-0 z-1 w-full bg-paper py-1 text-dim">
            <div className="mx-auto flex max-w-[640px] flex-wrap items-center justify-between gap-x-5">
              <nav aria-label="Pages" className="flex items-center gap-4">
                <Button look="plain" disabled={at === shown.first_page} onClick={() => turn(-1)}>Previous</Button>
                <span>Page {at - shown.first_page + 1} of {shown.last_page - shown.first_page + 1}</span>
                <Button look="plain" id="next-page" data-last={last ? "yes" : "no"} className="text-ink" disabled={last && !!earlier} onClick={() => turn(1)}>{last && !earlier ? "Explain it" : "Next"}</Button>
              </nav>
              <div className="flex items-center gap-4.5">
                {!simple && (
                  <>
                    <Button look="plain" aria-pressed={dark} onClick={() => setDark(!dark)}>Dark page</Button>
                    <div role="group" aria-label="Zoom" className="flex items-center">
                      <Button look="plain" className="w-8" aria-label="Zoom out" disabled={scale <= 80} onClick={() => setScale(scale - 20)}>−</Button>
                      <span className="w-11 text-center">{scale}%</span>
                      <Button look="plain" className="w-8" aria-label="Zoom in" disabled={scale >= 200} onClick={() => setScale(scale + 20)}>+</Button>
                    </div>
                  </>
                )}
                <SimplifyButton on={simple} set={setSimple} />
              </div>
            </div>
          </div>
          {earlier && <div className="mx-auto w-full max-w-[640px]"><Button look="link" onClick={() => change("page", () => { setSimple(false); setEarlier(undefined); }, 24, 0)}>Back to chapter {chapter.n}</Button></div>}
          <div data-in="">{simple ? <SimplePage key={at} course={course.id} page={at} /> : <BookPage course={course.id} page={at} scale={scale} dark={dark} />}</div>
        </article>
      </main>
      <aside data-in="" className="relative flex min-w-0 flex-col gap-2.5 border-l border-line px-7 py-12" style={{ flex: `1 1 ${width}px` }}>
        <Grip width={width} setWidth={setWidth} />
        <div role="group" aria-label="Side panel" className="flex gap-5">
          <Button look="plain" aria-pressed={side === "notes"} onClick={() => change("side", () => setSide("notes"))}>Notes</Button>
          <Button look="plain" aria-pressed={side === "earlier"} onClick={() => change("side", () => setSide("earlier"))}>Earlier chapters</Button>
        </div>
        <div data-side="" className="flex flex-1 flex-col">
          {side === "notes" ? (
            <textarea aria-label="Notes, only for you" placeholder="Only for you, never graded" value={note} onChange={(e) => setNote(e.target.value)} className="min-h-70 w-full flex-1 resize-none outline-none placeholder:text-dim" />
          ) : (
            <>
              {passed.map((c) => (
                <Button key={c.id} look="plain" aria-pressed={earlier?.chapter.id === c.id} className="flex items-center gap-3 text-left"
                  onClick={() => change("page", () => { setSimple(false); setEarlier({ chapter: c, page: c.first_page }); }, -24, 0)}><Square status="covered" />{c.title}</Button>
              ))}
              <p className="mt-3.5 text-dim">Later chapters open when you pass this one.</p>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}

/** The edge of the side panel. Drag it, use the arrow keys, or double-click to reset. */
function Grip({ width, setWidth }: { width: number; setWidth: (w: number) => void }) {
  const limit = (el: HTMLElement, w: number) => clamp(w, 220, Math.max(220, Math.min(620, el.parentElement!.parentElement!.offsetWidth - 600)));
  const down = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = e.currentTarget, x = e.clientX, from = el.parentElement!.offsetWidth;
    el.setPointerCapture(e.pointerId);
    el.onpointermove = (m) => setWidth(limit(el, from + x - m.clientX));
    el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; };
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowLeft: 20, ArrowRight: -20 }[e.key];
    if (!step) return;
    e.preventDefault();
    setWidth(limit(e.currentTarget, width + step));
  };
  return (
    <div role="separator" tabIndex={0} aria-orientation="vertical" aria-label="Resize the side panel" aria-valuemin={220} aria-valuemax={620} aria-valuenow={width} title="Drag to resize"
      onPointerDown={down} onKeyDown={key} onDoubleClick={() => setWidth(300)} className="absolute inset-y-0 -left-2 w-4 cursor-col-resize touch-none">
      <span aria-hidden="true" className="sticky top-[45vh] mt-50 ml-1.5 block h-10 w-1 rounded-sm bg-edge" />
    </div>
  );
}
