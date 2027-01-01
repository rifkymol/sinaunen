// Animations. Each one starts from the finished layout, so nothing depends on them running.
import { flushSync } from "react-dom";

const PASSED = "#3FB950", INK = "#EDEDED", DIM = "#A3A3A3", PAPER = "#151515";

const root = () => document.getElementById("root")!;
const all = (name: string) => [...root().querySelectorAll<HTMLElement>(`[data-${name}]`)];
const only = (name: string, value: string | number) => all(name).filter((e) => e.dataset[name] === String(value));
export const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Quick start, soft landing. */
const play = (el: Element, frames: Keyframe[], duration: number, delay = 0) =>
  el.animate(frames, { duration, delay, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" });
/** Slow start, soft landing: for things that travel across the screen. */
const glide = (el: Element, frames: Keyframe[], duration: number, delay = 0) =>
  el.animate(frames, { duration, delay, easing: "cubic-bezier(0.5, 0, 0.15, 1)", fill: "backwards" });
const rise = (els: Element[], x: number, y: number, duration: number, wait = 0, step = 0) =>
  els.forEach((el, i) => play(el, [{ opacity: 0, transform: `translate(${x}px, ${y}px)` }, { opacity: 1, transform: "none" }], duration, wait + i * step));

/** Moves to another screen. The chapter title travels from its old place to its new one. */
export function changeScreen(update: () => void, keepTitle = true) {
  const before = all("hero")[0];
  const old = before && { box: before.getBoundingClientRect(), size: parseFloat(getComputedStyle(before).fontSize) };
  flushSync(update);
  all("scroll").forEach((e) => e.scrollTo(0, 0));
  if (still()) return;
  const hero = keepTitle && old ? all("hero")[0] : undefined;
  if (hero && old) {
    const box = hero.getBoundingClientRect(), k = old.size / parseFloat(getComputedStyle(hero).fontSize);
    hero.style.transformOrigin = "0 0";
    play(hero, [{ transform: `translate(${old.box.left - box.left}px, ${old.box.top - box.top}px) scale(${k})` }, { transform: "none" }], 520);
  }
  rise(all("in").filter((e) => e !== hero), 0, 14, 420, 120, 50);
}

/** Small changes inside a screen: a new page, a panel, another chapter. */
export function change(name: "page" | "focus" | "side" | "claim" | "pop", update: () => void, x = 0, y = 8) {
  flushSync(update);
  if (!still()) rise(all(name), x, y, 300, 0, name === "focus" ? 40 : 0);
}

/** Bars grow from empty to what's left. */
export function fillBars() {
  if (!still()) all("fill").forEach((e, i) => glide(e, [{ transform: "scaleX(0)" }, { transform: "none" }], 620, i * 60));
}

/** One chapter after another: its day turns green and its name is crossed out. Then the next one opens. */
export function playPassed(chapters: number[], firstWasToday: boolean) {
  if (still() || !chapters.length) return;
  const step = Math.max(380, 860 - 80 * (chapters.length - 1));
  chapters.forEach((n, i) => {
    const start = 550 + i * step, edge = i === 0 && firstWasToday ? `inset 0 0 0 2px ${INK}` : "inset 0 0 0 1px #6E6E6E";
    only("box", n).forEach((e) =>
      play(e, [
        { transform: "scale(1)", backgroundColor: PAPER, boxShadow: `${edge}, 0 0 0 0 rgba(63, 185, 80, 0)` },
        { transform: "scale(0.8)", backgroundColor: PAPER, boxShadow: `${edge}, 0 0 0 0 rgba(63, 185, 80, 0.7)`, offset: 0.18 },
        { transform: "scale(1.45)", backgroundColor: PASSED, boxShadow: `inset 0 0 0 0 ${INK}, 0 0 0 4px rgba(63, 185, 80, 0.45)`, offset: 0.5 },
        { transform: "scale(1)", backgroundColor: PASSED, boxShadow: `inset 0 0 0 0 ${INK}, 0 0 0 14px rgba(63, 185, 80, 0)` },
      ], 1100, start));
    only("strike", n).forEach((e) =>
      glide(e, [{ backgroundSize: "0% 1px", color: INK }, { backgroundSize: "100% 1px", color: INK, offset: 0.75 }, { backgroundSize: "100% 1px", color: DIM }], 950, start + 450));
  });
  only("row", chapters.at(-1)! + 1).forEach((e) =>
    play(e, [{ opacity: 0.45, backgroundColor: "transparent" }, { opacity: 1, backgroundColor: "#3A3A3A", offset: 0.45 }, { opacity: 1, backgroundColor: "#242424" }], 1100, 550 + (chapters.length - 1) * step + 1250));
}

/** Small squares fly out of the middle. */
function burst(wait: number) {
  all("bit").forEach((e, i) => {
    const [x = 0, y = 0, turn = 0] = e.dataset.bit!.split(" ").map(Number);
    play(e, [
      { opacity: 1, transform: "scale(0.3)" },
      { opacity: 1, transform: `translate(${x * 0.85}px, ${y * 0.85}px) rotate(${turn * 0.8}deg)`, offset: 0.55 },
      { opacity: 0, transform: `translate(${x}px, ${y + 26}px) rotate(${turn}deg)` },
    ], 1500, wait + (i % 5) * 18);
  });
}

/** The full-screen moment after a pass. */
export function playCheer() {
  if (still()) return;
  const part = (name: string) => only("cheer", name);
  part("sheet").forEach((e) => e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280, easing: "ease-out" }));
  part("box").forEach((e) =>
    play(e, [
      { transform: "scale(0.6)", backgroundColor: PAPER, boxShadow: "inset 0 0 0 3px #6E6E6E, 0 0 0 0 rgba(63, 185, 80, 0)" },
      { transform: "scale(0.82)", backgroundColor: PAPER, boxShadow: `inset 0 0 0 3px ${INK}, 0 0 0 0 rgba(63, 185, 80, 0.6)`, offset: 0.3 },
      { transform: "scale(1.14)", backgroundColor: PASSED, boxShadow: `inset 0 0 0 0 ${INK}, 0 0 0 14px rgba(63, 185, 80, 0.3)`, offset: 0.62 },
      { transform: "scale(1)", backgroundColor: PASSED, boxShadow: `inset 0 0 0 0 ${INK}, 0 0 0 44px rgba(63, 185, 80, 0)` },
    ], 1000, 150));
  part("check").forEach((e) => glide(e, [{ strokeDashoffset: 40 }, { strokeDashoffset: 0 }], 460, 620));
  burst(560);
  rise(part("title"), 0, 16, 420, 200, 70);
  part("strike").forEach((e) =>
    glide(e, [{ backgroundSize: "0% 4px", color: INK }, { backgroundSize: "100% 4px", color: INK, offset: 0.8 }, { backgroundSize: "100% 4px", color: DIM }], 1000, 1000));
  rise(part("late"), 0, 12, 420, 1750, 90);
  part("now").forEach((e) =>
    play(e, [{ transform: "scale(1)", backgroundColor: PAPER }, { transform: "scale(1.5)", backgroundColor: PASSED, offset: 0.5 }, { transform: "none", backgroundColor: PASSED }], 700, 2250));
  rise(part("go"), 0, 0, 420, 2500);
}

/** Squares breathe while the AI writes or checks an exam. Returns a function that stops them. */
export function pulse(): () => void {
  if (still()) return () => {};
  const running = all("mark").map((e, i) =>
    e.animate([{ opacity: 1 }, { opacity: 0.25 }, { opacity: 1 }], { duration: 1200, delay: i * 130, iterations: Infinity, easing: "ease-in-out" }));
  return () => running.forEach((a) => a.cancel());
}

/** The result arrives: squares fill one by one, then the text follows. */
export function playResult() {
  if (still()) return;
  const marks = all("mark"), step = Math.min(140, 1000 / marks.length);
  marks.forEach((e, i) => play(e, [{ transform: "scale(0.3)", opacity: 0.2 }, { transform: "scale(1.2)", opacity: 1, offset: 0.6 }, { transform: "none", opacity: 1 }], 420, i * step));
  burst(marks.length * step);
  rise(all("late"), 0, 12, 420, marks.length * step, 70);
}

let ghost: HTMLElement | undefined;
let settle = 0;

/** Plan to year and back. The same days travel between the two layouts, and the rest makes room for them. */
export function changeZoom(update: () => void, out: boolean) {
  if (still()) return update();
  const TIME = 720;
  const boxes = (name: string) => new Map(all(name).map((e) => [e.dataset[name]!, e.getBoundingClientRect()]));
  const oldDays = boxes("day"), oldSpots = boxes("flip"), old = all("grid")[0], oldBox = old?.getBoundingClientRect();
  const copy = old?.cloneNode(true) as HTMLElement | undefined;
  flushSync(update);

  ghost?.remove();
  if (copy && oldBox) {
    // A fading copy of the old grid, without the days that are travelling.
    ghost = copy;
    copy.querySelectorAll<HTMLElement>("[data-day]").forEach((e) => (e.style.visibility = "hidden"));
    copy.querySelectorAll("*").forEach((e) => ["data-day", "data-box", "data-soft", "data-past"].forEach((n) => e.removeAttribute(n)));
    copy.removeAttribute("data-grid");
    copy.setAttribute("aria-hidden", "true");
    copy.inert = true;
    const home = root().getBoundingClientRect();
    Object.assign(copy.style, { position: "absolute", left: `${oldBox.left - home.left}px`, top: `${oldBox.top - home.top}px`, width: `${oldBox.width}px`, pointerEvents: "none" });
    root().appendChild(copy);
    copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: "ease-out", fill: "forwards" });
    setTimeout(() => copy.remove(), 280);
  }
  const grid = all("grid")[0];
  if (grid) {
    Object.assign(grid.style, { overflow: "visible", position: "relative", zIndex: "1" });
    clearTimeout(settle);
    settle = window.setTimeout(() => Object.assign(grid.style, { overflow: "", position: "", zIndex: "" }), TIME + 260);
  }
  const from = (a: DOMRect, b: DOMRect) => `translate(${a.left - b.left}px, ${a.top - b.top}px)`;
  const days = all("day").map((e) => [e, e.getBoundingClientRect()] as const);
  days.forEach(([e, b], i) => {
    const a = oldDays.get(e.dataset.day!);
    if (!a) return;
    e.style.transformOrigin = "0 0";
    glide(e, [{ transform: `${from(a, b)} scale(${a.width / b.width})` }, { transform: "none" }], TIME, (out ? days.length - 1 - i : i) * 3);
  });
  all("past").forEach((e) => glide(e, [{ opacity: 0 }, { opacity: 1 }], 820, 240));
  all("soft").forEach((e) => e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360, delay: 460, easing: "ease-out", fill: "backwards" }));
  all("flip").map((e) => [e, e.getBoundingClientRect()] as const).forEach(([e, b]) => {
    const a = oldSpots.get(e.dataset.flip!);
    if (a) glide(e, [{ transform: from(a, b), opacity: 1 }, ...(e.dataset.flip === "focus" ? [{ opacity: 0.25, offset: 0.45 }] : []), { transform: "none", opacity: 1 }], TIME);
  });
}
