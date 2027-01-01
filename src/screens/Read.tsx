import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import type { Attempt, Chapter, Course } from "../api";
import { IconButton } from "../icons";
import { change } from "../motion";
import { Button, Square } from "../ui";
import BookPage from "./BookPage";
import Feedback, { needsWork } from "./Feedback";
import SimplePage, { SimpleStatus } from "./SimplePage";

const clamp = (n: number, low: number, high: number) => Math.round(Math.max(low, Math.min(high, n)));
// Kept while the app is open, so the next page or chapter looks the same.
const view = { scale: 100, dark: false, side: 300, both: true };
/** Below this, the page and its simple version don't fit next to each other. */
const ROOMY = 720;

export type Panel = "" | "feedback" | "notes" | "earlier";
const NAMES = { feedback: "Feedback", notes: "Notes", earlier: "Earlier chapters" };

type Props = {
  course: Course; chapter: Chapter; page: number; setPage: (n: number) => void; note: string; setNote: (text: string) => void;
  tried?: Attempt; panel: Panel; setPanel: (p: Panel) => void;
};

/** The chapter on the left, its simple version next to it when asked for, and the tools on the right edge. */
export default function Read({ course, chapter, page, setPage, note, setNote, tried, panel, setPanel }: Props) {
  const [earlier, setEarlier] = useState<{ chapter: Chapter; page: number }>();
  const [scale, setScale] = useState(view.scale);
  const [dark, setDark] = useState(view.dark);
  const [simple, setSimple] = useState(false);
  const [both, setBoth] = useState(view.both);
  const [width, setWidth] = useState(view.side);
  const [space, setSpace] = useState(1200);
  Object.assign(view, { scale, dark, side: width, both });
  const panes = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const look = () => panes.current && setSpace(panes.current.offsetWidth);
    look();
    const watch = new ResizeObserver(look);
    watch.observe(panes.current!);
    return () => watch.disconnect();
  }, []);

  const shown = earlier?.chapter ?? chapter, at = earlier?.page ?? page;
  const show = (to: number) => {
    if (to === at || to < shown.first_page || to > shown.last_page) return;
    change("page", () => (earlier ? setEarlier({ ...earlier, page: to }) : setPage(to)), to > at ? 24 : -24, 0);
  };
  const showRef = useRef(show);
  showRef.current = show;
  const atRef = useRef(at);
  atRef.current = at;
  useEffect(() => {
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || (e.target as HTMLElement).closest("textarea, input, [role=separator]")) return;
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      showRef.current(atRef.current + step);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const roomy = space >= ROOMY, beside = simple && both && roomy, alone = simple && !beside;
  const passed = course.chapters.filter((c) => c.passed_on && c.n < chapter.n);
  const toggle = (next: Panel) => change("side", () => setPanel(panel === next ? "" : next), 16, 0);
  // The simple version starts a whole chapter, so it never opens by itself for another one.
  const open = (c?: Chapter) => change("page", () => { setSimple(false); setEarlier(c && { chapter: c, page: c.first_page }); }, c ? -24 : 24, 0);

  const pages = (
    <nav aria-label="Pages" className="-ml-2.5 flex flex-none items-center gap-0.5 text-dim">
      <IconButton icon="previous" name="Previous page" tip="below" disabled={at === shown.first_page} onClick={() => show(at - 1)} />
      <span className="whitespace-nowrap">Page {at - shown.first_page + 1} of {shown.last_page - shown.first_page + 1}</span>
      <IconButton icon="next" name="Next page" tip="below" disabled={at === shown.last_page} onClick={() => show(at + 1)} />
    </nav>
  );
  const title = (
    <div className="flex min-w-0 flex-1 items-center justify-center gap-4">
      <h1 data-hero="" title={shown.title} className="truncate font-medium">{shown.title}</h1>
      {earlier && <Button look="link" className="flex-none" onClick={() => open()}>Back to chapter {chapter.n}</Button>}
    </div>
  );
  return (
    <div data-in="" className="flex min-h-0 flex-1">
      <div ref={panes} className="flex min-w-0 flex-1">
        {!alone && (
          <Pane name="Original" at={at} bar={<>{pages}{title}
            <div role="group" aria-label="Zoom" className="-mr-2.5 flex flex-none items-center text-dim">
              <IconButton icon="out" name="Zoom out" tip="below" disabled={scale <= 80} onClick={() => setScale(scale - 20)} />
              <span className="w-11 text-center">{scale}%</span>
              <IconButton icon="in" name="Zoom in" tip="below" disabled={scale >= 200} onClick={() => setScale(scale + 20)} />
            </div></>}>
            {(fit) => <BookPage course={course.id} page={at} scale={scale} dark={dark} fit={fit} />}
          </Pane>
        )}
        {simple && (
          <Pane name="Simple version" at={at} edge={beside} bar={<>{alone ? <>{pages}{title}</> : <span className="text-dim">Simple version</span>}<SimpleStatus chapter={shown} /></>}>
            {() => <SimplePage course={course.id} chapter={shown} page={at} beside={beside} />}
          </Pane>
        )}
      </div>
      {panel && (
        <aside aria-label={NAMES[panel]} className="relative flex min-w-0 flex-none flex-col border-l border-line" style={{ width: `min(${width}px, 45%)` }}>
          <Grip width={width} setWidth={setWidth} />
          <div data-side="" key={panel} className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-5 pt-3.5 pb-5">
            <h2 className="flex-none font-semibold">{NAMES[panel]}</h2>
            {panel === "feedback" && tried && <Feedback attempt={tried} chapter={chapter} page={earlier ? undefined : at} onPage={(to) => (earlier ? change("page", () => { setSimple(false); setEarlier(undefined); setPage(to); }, 24, 0) : show(to))} />}
            {panel === "notes" && <textarea aria-label="Notes, only for you" placeholder="Only for you, never graded" value={note} onChange={(e) => setNote(e.target.value)} className="min-h-40 w-full flex-1 resize-none outline-none placeholder:text-dim" />}
            {panel === "earlier" && (
              <>
                {passed.map((c) => <Button key={c.id} look="plain" aria-pressed={earlier?.chapter.id === c.id} className="flex items-center gap-3 text-left" onClick={() => open(c)}><Square status="covered" />{c.title}</Button>)}
                <p className="text-[13px] text-dim">Later chapters open when you pass this one.</p>
              </>
            )}
          </div>
        </aside>
      )}
      <div role="toolbar" aria-orientation="vertical" aria-label="Reading tools" className="relative z-2 flex w-14 flex-none flex-col items-center gap-1 border-l border-line py-2">
        <IconButton icon="simple" name={simple ? "Close simple version" : "Simplify chapter"} tip="left" aria-pressed={simple} onClick={() => change("page", () => setSimple(!simple), simple ? -24 : 24, 0)} />
        {simple && roomy && <IconButton icon={both ? "single" : "both"} name={both ? "Simple version only" : "Side by side"} tip="left" onClick={() => change("page", () => setBoth(!both))} />}
        {!alone && <IconButton icon="dark" name="Dark page" tip="left" aria-pressed={dark} onClick={() => setDark(!dark)} />}
        <hr className="my-1.5 w-6 border-line" />
        {tried && <IconButton icon="feedback" name="Feedback" count={tried.results.filter(needsWork).length} tip="left" aria-pressed={panel === "feedback"} onClick={() => toggle("feedback")} />}
        <IconButton icon="notes" name="Notes" tip="left" aria-pressed={panel === "notes"} onClick={() => toggle("notes")} />
        {passed.length > 0 && <IconButton icon="earlier" name="Earlier chapters" tip="left" aria-pressed={panel === "earlier"} onClick={() => toggle("earlier")} />}
      </div>
    </div>
  );
}

/** One column with its own small bar. What's inside scrolls on its own, in every direction when it's zoomed in. */
function Pane({ name, bar, at, edge, children }: { name: string; bar: ReactNode; at: number; edge?: boolean; children: (fit: number) => ReactNode }) {
  const scroll = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(0);
  useLayoutEffect(() => {
    const el = scroll.current!, look = () => setFit(el.clientWidth - 48);
    look();
    const watch = new ResizeObserver(look);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  useLayoutEffect(() => { scroll.current!.scrollTo(0, 0); }, [at]);
  return (
    <section aria-label={name} className={`flex min-w-0 flex-1 basis-0 flex-col ${edge ? "border-l border-line" : ""}`}>
      <div className="relative z-1 flex min-h-12 flex-none items-center justify-between gap-4 px-6">{bar}</div>
      <div ref={scroll} tabIndex={0} role="region" aria-label={`${name}, page`} className="min-h-0 flex-1 overflow-auto px-6 pb-6 outline-offset-[-2px]">{fit > 0 && children(fit)}</div>
    </section>
  );
}

/** The edge of the side panel. Drag it, use the arrow keys, or double-click to reset. */
function Grip({ width, setWidth }: { width: number; setWidth: (w: number) => void }) {
  const limit = (el: HTMLElement, w: number) => clamp(w, 220, Math.max(220, Math.min(620, el.parentElement!.parentElement!.offsetWidth * 0.45)));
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
      onPointerDown={down} onKeyDown={key} onDoubleClick={() => setWidth(300)} className="absolute inset-y-0 -left-2 z-1 flex w-4 cursor-col-resize touch-none items-center justify-center">
      <span aria-hidden="true" className="h-10 w-1 rounded-sm bg-edge" />
    </div>
  );
}
