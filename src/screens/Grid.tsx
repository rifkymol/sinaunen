// The progress squares: the weeks of this plan, or a whole year.
import type { Course } from "../api";
import { addDays, days, dayStates, monday, monthName, planWeeks, shortDay, type Day, type DayState } from "../calendar";

const LOOK: Record<DayState, string> = {
  passed: "bg-passed",
  again: "bg-again",
  missed: "bg-missed",
  planned: "shadow-[inset_0_0_0_1px_var(--color-edge)]",
  today: "shadow-[inset_0_0_0_2px_var(--color-ink)]",
  none: "bg-[#262626]",
};

export const Legend = () => (
  <div data-flip="legend" className="flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-dim">
    {([["passed", "Passed"], ["again", "Try again"], ["missed", "Missed"]] as const).map(([state, name]) => (
      <span key={state} className="flex items-center gap-1.5"><span aria-hidden="true" className={`size-[11px] rounded-[2px] ${LOOK[state]}`} />{name}</span>
    ))}
  </div>
);

export function PlanGrid({ course, courses, today, selected, onPick, onHover }: {
  course: Course; courses: Course[]; today: string; selected: number; onPick: (n: number) => void; onHover: (n: number) => void;
}) {
  const { from, weeks } = planWeeks(course, today);
  const cells = days(from, weeks * 7, dayStates(courses, today));
  const open = course.chapters.find((c) => !c.passed_on)?.n ?? Infinity;
  return (
    <div data-grid="" className="overflow-x-auto">
      <div className="grid w-max grid-cols-[44px_repeat(7,20px)] items-center gap-[5px] p-[3px] text-xs text-dim">
        <span />
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i} data-soft="" aria-hidden="true" className="text-center">{d}</span>)}
        {cells.map((d, i) => {
          const can = !!d.chapter && d.chapter <= open;
          return [
            i % 7 === 0 && <span key={`w${d.date}`} data-soft="">{shortDay(d.date)}</span>,
            <button key={d.date} type="button" tabIndex={-1} data-day={d.date} data-box={d.chapter} disabled={!can} aria-label={d.title} title={d.title}
              onClick={() => d.chapter && onPick(d.chapter)} onMouseEnter={() => onHover(d.chapter ?? 0)} onMouseLeave={() => onHover(0)}
              className={`h-5 rounded ${LOOK[d.state]} ${d.chapter === selected && d.state === "planned" ? "shadow-[inset_0_0_0_2px_var(--color-ink)]" : ""}`} />,
          ];
        })}
      </div>
    </div>
  );
}

const YearDay = ({ d, moves }: { d: Day; moves: boolean }) => <span {...(moves ? { "data-day": d.date } : {})} title={d.title} className={`rounded-[2px] ${LOOK[d.state]}`} />;

export function YearGrid({ courses, today, plan }: { courses: Course[]; today: string; plan?: Course }) {
  // 53 weeks, ending with the last week of the plan, so the plan is always in view.
  const range = plan && planWeeks(plan, today);
  const lastWeek = range ? addDays(range.from, (range.weeks - 1) * 7) : monday(today);
  const first = addDays(lastWeek, -52 * 7);
  const cells = days(first, 53 * 7, dayStates(courses, today));
  const starts = Array.from({ length: 53 }, (_, w) => cells[w * 7]!.date);
  const months = starts.flatMap((date, w) => (w < 51 && (w === 0 ? date.slice(8) <= "14" : date.slice(0, 7) !== starts[w - 1]!.slice(0, 7)) ? [{ w, name: monthName(date) }] : []));
  const split = range ? 53 * 7 - range.weeks * 7 : 53 * 7;
  const block = "grid auto-cols-[11px] grid-flow-col grid-rows-[repeat(7,11px)] gap-[3px]";
  const count = (state: DayState) => cells.filter((d) => d.state === state).length;
  return (
    <div data-grid="" className="overflow-x-auto">
      <div role="img" aria-label={`Study days in the last year: ${count("passed")} passed, ${count("again")} to try again, ${count("missed")} missed`}
        className="grid w-max grid-cols-[30px_max-content] gap-x-1 gap-y-1.5 p-[3px] text-xs leading-[11px] text-dim">
        <span />
        <div data-soft="" className="grid h-3.5 grid-cols-[repeat(53,11px)] gap-x-[3px]">{months.map((m) => <span key={m.w} className="row-1 whitespace-nowrap" style={{ gridColumn: `${m.w + 1} / span 3` }}>{m.name}</span>)}</div>
        <div data-soft="" className="grid grid-rows-[repeat(7,11px)] gap-y-[3px]"><span>Mon</span><span /><span>Wed</span><span /><span>Fri</span></div>
        <div className="flex gap-[3px]">
          <div data-past="" className={block}>{cells.slice(0, split).map((d) => <YearDay key={d.date} d={d} moves={false} />)}</div>
          {range && <div className={block}>{cells.slice(split).map((d) => <YearDay key={d.date} d={d} moves />)}</div>}
        </div>
      </div>
    </div>
  );
}
