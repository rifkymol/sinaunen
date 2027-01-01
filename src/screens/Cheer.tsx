import { useEffect, useLayoutEffect, useRef } from "react";
import type { Chapter, Course } from "../api";
import { playCheer, still } from "../motion";
import { Button, capital, plural, word } from "../ui";

const COLORS = ["#3FB950", "#2EA043", "#56D364", "#196C2E", "#EDEDED"];

// Small squares that fly out of the box: where they land, and how far they turn.
const BITS = Array.from({ length: 20 }, (_, i) => {
  const angle = (i / 20) * Math.PI * 2 + (i % 3) * 0.12, far = 120 + ((i * 47) % 90);
  return { to: [Math.round(Math.cos(angle) * far * 1.35), Math.round(Math.sin(angle) * far * 0.8), (i % 2 ? 1 : -1) * (90 + i * 9)].join(" "), size: 8 + (i % 3) * 3, color: COLORS[i % 5] };
});

/** Starts in the middle of the element around it, which needs its own position. */
export const Confetti = () => (
  <>{BITS.map((b, i) => <span key={i} aria-hidden="true" data-bit={b.to} className="absolute top-[calc(50%-6px)] left-[calc(50%-6px)] rounded-[3px] opacity-0" style={{ width: b.size, height: b.size, background: b.color }} />)}</>
);

export function cheerLine(course: Course, today: string): string {
  const total = course.chapters.length, passed = course.chapters.filter((c) => c.passed_on).length;
  const now = course.chapters.filter((c) => c.passed_on === today).length, ahead = course.chapters.filter((c) => c.passed_on && c.due_on && c.due_on > today).length;
  if (passed === total) return "Congratulations! Every chapter passed. Only the exam is left.";
  if (now > 1) return `${capital(word(now))} chapters today, great going!${ahead ? ` You're ${ahead === 1 ? "a day" : `${ahead} days`} ahead.` : ""}`;
  if (passed === 1) return "Nice work! Your first chapter is done.";
  if (passed * 2 > total && (passed - 1) * 2 <= total) return "Nice work! You're past the halfway mark.";
  return "Nice work! That's today done.";
}

/** A full-screen moment after every passed chapter. It moves on by itself, or with a click anywhere. */
export default function Cheer({ course, chapter, today, then, onLeave }: { course: Course; chapter: Chapter; today: string; then: "next" | "finish"; onLeave: () => void }) {
  const left = useRef(false), button = useRef<HTMLButtonElement>(null);
  const leave = () => {
    if (left.current) return;
    left.current = true;
    onLeave();
  };
  const leaveRef = useRef(leave);
  leaveRef.current = leave;
  useLayoutEffect(() => {
    button.current?.focus({ preventScroll: true });
    playCheer();
  }, []);
  useEffect(() => {
    // With reduced motion it waits for a click instead.
    if (still()) return;
    const timer = setTimeout(() => leaveRef.current(), 4800);
    return () => clearTimeout(timer);
  }, []);

  const passed = course.chapters.filter((c) => c.passed_on).length;
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="cheer-line" data-cheer="sheet" onClick={leave}
      className="fixed inset-0 z-10 flex cursor-pointer flex-col items-center justify-center overflow-hidden bg-paper px-7 py-10 text-center">
      <div className="relative size-22">
        <Confetti />
        <div data-cheer="box" className="relative flex size-22 items-center justify-center rounded-2xl bg-passed">
          <svg aria-hidden="true" viewBox="0 0 48 48" width="56" height="56" fill="none" stroke="#151515" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
            <path data-cheer="check" d="M11 25.5l9 9L37.5 15" strokeDasharray="40" />
          </svg>
        </div>
      </div>
      <p data-cheer="title" className="relative z-1 mt-9 text-[17px] text-dim">Chapter {chapter.n}</p>
      <p data-cheer="title" className={`relative z-1 mt-2.5 max-w-[14em] leading-[1.08] font-semibold tracking-[-0.04em] text-balance ${chapter.title.length > 34 ? "text-5xl" : "text-7xl"}`}>
        <span data-cheer="strike" className="strike-big text-dim">{chapter.title}</span>
      </p>
      <p id="cheer-line" role="status" data-cheer="late" className="mt-8.5 text-2xl font-medium">{cheerLine(course, today)}</p>
      <div data-cheer="late" aria-hidden="true" className="mt-6.5 flex max-w-[620px] flex-wrap justify-center gap-1.5">
        {course.chapters.map((c) => <span key={c.id} data-cheer={c.id === chapter.id ? "now" : undefined} className={`size-5 rounded ${c.passed_on ? "bg-passed" : "shadow-[inset_0_0_0_1px_var(--color-edge)]"}`} />)}
      </div>
      <p data-cheer="late" className="mt-3 text-dim">{passed} of {plural(course.chapters.length, "chapter")} passed</p>
      <div data-cheer="go" className="mt-7.5"><Button ref={button} look="outline">{then === "next" ? `Start chapter ${chapter.n + 1}` : "See my plan"}</Button></div>
    </div>
  );
}
