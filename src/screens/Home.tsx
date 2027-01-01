import { useLayoutEffect, useState } from "react";
import { api, type Chapter, type Course } from "../api";
import { useApp } from "../app-context";
import { addDays, longDay } from "../calendar";
import { change, changeZoom, playPassed } from "../motion";
import { Button, Header, Page, plural } from "../ui";
import { Legend, PlanGrid, YearGrid } from "./Grid";

const SettingsButton = () => {
  const { go } = useApp();
  return <Button look="plain" onClick={() => void go({ at: "settings" })}>Settings</Button>;
};
const Brand = () => <span className="font-semibold">Sinaunen</span>;
const BigTitle = ({ children, hero }: { children: string; hero?: boolean }) => (
  <h2 data-focus="" {...(hero ? { "data-hero": "" } : {})} className={`leading-none font-semibold tracking-[-0.04em] text-balance wrap-anywhere ${children.length > 34 ? "text-[52px]" : "text-[76px]"}`}>{children}</h2>
);

const Lock = () => (
  <svg role="img" aria-label="Locked" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="#8C8C8C" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3.5 7.5h9v6h-9zM5.5 7.5V5a2.5 2.5 0 0 1 5 0v2.5" />
  </svg>
);

export default function Home() {
  const { data } = useApp();
  const course = data.courses.find((c) => c.status === "active");
  return course ? <Dashboard key={course.id} course={course} /> : <Empty />;
}

function Dashboard({ course }: { course: Course }) {
  const { data, go, refresh } = useApp();
  const { today } = data;
  const chapters = course.chapters, passed = chapters.filter((c) => c.passed_on).length;
  const next = chapters.find((c) => !c.passed_on);
  const [picked, setPicked] = useState(0);
  const [hover, setHover] = useState(0);
  const [year, setYear] = useState(false);
  const selected = picked || next?.n || 0;
  const ahead = chapters.filter((c) => c.passed_on && c.due_on && c.due_on > today).length;

  // Chapters passed since the plan was last on screen each get their own animation, once.
  useLayoutEffect(() => {
    const fresh = chapters.filter((c) => c.passed_on && !c.seen);
    if (!fresh.length) return;
    playPassed(fresh.map((c) => c.n), fresh[0]!.due_on === today);
    void api.markSeen(course.id).then(refresh);
    // Only when the dashboard opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pick = (n: number) => n !== selected && change("focus", () => setPicked(n), 0, n > selected ? 20 : -20);
  const zoom = (on: boolean) => on !== year && changeZoom(() => setYear(on), on);
  const last = chapters.at(-1)?.due_on;

  return (
    <>
      <Header right={<SettingsButton />}><Brand /></Header>
      <Page width="max-w-[1136px]" className="gap-9 pt-10">
        <div data-in="" className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div className="flex flex-col gap-1">
            <h1 className="text-xl font-semibold tracking-[-0.01em]">{course.name}</h1>
            <p className="text-dim">
              {passed} of {plural(chapters.length, "chapter")} passed{ahead ? `, ${plural(ahead, "day")} ahead` : ""}.{next && last ? ` Done by ${longDay(last)}.` : ""}
            </p>
          </div>
          <div role="group" aria-label="Zoom" className="flex gap-4.5">
            <Button look="plain" aria-pressed={!year} onClick={() => zoom(false)}>This plan</Button>
            <Button look="plain" aria-pressed={year} onClick={() => zoom(true)}>Year</Button>
          </div>
        </div>
        {year && <section aria-label="Progress" className="flex flex-col gap-4"><YearGrid courses={data.courses} today={today} plan={course} /><Legend /></section>}
        <div className="flex flex-wrap items-start gap-x-22 gap-y-12">
          <div className="flex min-w-65 flex-[0_1_300px] flex-col gap-7">
            {!year && (
              <section aria-label="Progress" className="flex flex-col gap-4">
                <PlanGrid course={course} courses={data.courses} today={today} selected={selected} onPick={pick} onHover={setHover} />
                <Legend />
              </section>
            )}
            <ol data-flip="list" aria-label="Chapters" className="-mx-3">
              {chapters.map((c) => <Row key={c.id} chapter={c} on={c.n === selected} lit={c.n === hover} locked={!!next && c.n > next.n} today={c === next && c.due_on === today} pick={() => pick(c.n)} />)}
            </ol>
          </div>
          <section data-flip="focus" aria-label="Selected chapter" aria-live="polite" className="sticky top-12 flex min-w-0 flex-[1_1_460px] flex-col items-start">
            {selected ? <Focus chapter={chapters[selected - 1]!} /> : (
              <>
                <p data-focus="" className="text-[17px] text-dim">All {chapters.length} chapters passed</p>
                <div className="mt-3.5"><BigTitle>You finished it.</BigTitle></div>
                <p data-focus="" className="mt-7 max-w-[30em] text-xl">Everything stays here to read again: the material, your explanations, and your notes.</p>
                <div data-focus="" className="mt-9"><Button big onClick={() => void api.endCourse(course.id).then(() => go({ at: "home" }))}>Finish this course</Button></div>
              </>
            )}
          </section>
        </div>
      </Page>
    </>
  );

  function Focus({ chapter: c }: { chapter: Chapter }) {
    const due = c.due_on ?? today, done = !!c.passed_on;
    const day = due === today ? "Today" : due === addDays(today, 1) ? "Tomorrow" : longDay(due);
    return (
      <>
        <p data-focus="" className="text-[17px] text-dim">
          {done ? `Passed on ${longDay(c.passed_on!)}${due > c.passed_on! ? ", ahead of plan" : ""}` : `${day}, chapter ${c.n}`}
        </p>
        <div className="mt-3.5"><BigTitle hero>{c.title}</BigTitle></div>
        <p data-focus="" className="mt-7 max-w-[30em] text-xl">{c.hook}</p>
        <p data-focus="" className="mt-3 text-dim">
          {done ? "Read it again, or look back at your history and notes."
            : due > today ? `About ${c.minutes} minutes. This one can wait.`
            : `${plural(c.last_page - c.first_page + 1, "page")}, about ${c.minutes} minutes. Read it, then explain it back.`}
        </p>
        <div data-focus="" className="mt-9">
          {done ? <Button look="outline" big onClick={() => void go({ at: "details", chapter: c.id })}>Details</Button>
            : <Button big onClick={() => void go({ at: "study", chapter: c.id })}>{c.draft || c.tried_today ? "Continue session" : due > today ? "Start early" : "Start session"}</Button>}
        </div>
      </>
    );
  }
}

function Row({ chapter: c, on, lit, locked, today, pick }: { chapter: Chapter; on: boolean; lit: boolean; locked: boolean; today: boolean; pick: () => void }) {
  const ink = locked ? "text-[#8C8C8C]" : c.passed_on && !on ? "text-dim" : "text-ink";
  return (
    <li data-row={c.n} className={`rounded-md transition-colors duration-150 ${on ? "bg-pick" : lit && !locked ? "bg-[#1B1B1B]" : locked ? "" : "hover:bg-[#1B1B1B]"}`}>
      <button type="button" onClick={pick} disabled={locked} aria-current={on || undefined} title={locked ? "Opens when you finish the chapter before it" : undefined}
        className={`flex min-h-10 w-full items-center gap-2.5 px-3 py-1.5 text-left ${ink} ${locked ? "cursor-not-allowed" : ""}`}>
        <span className={`min-w-0 flex-1 ${on ? "font-medium" : ""}`}>
          <span data-strike={c.n} className={c.passed_on ? "strike" : ""}>{c.n}. {c.title}</span>{c.passed_on && <span className="sr-only">, passed</span>}
        </span>
        {today && <span>Today</span>}
        {locked && <Lock />}
      </button>
    </li>
  );
}

function Empty() {
  const { data, go, refresh } = useApp();
  const courses = data.courses.filter((c) => c.status !== "draft");
  const resume = (c: Course) => void api.startCourse(c.id).then(() => go({ at: "home" }), refresh);
  return (
    <>
      <Header right={<SettingsButton />}><Brand /></Header>
      <Page width="max-w-[892px]" className="gap-16 pt-12">
        <section data-in="" className="flex flex-col items-start">
          <h1 className="text-[76px] leading-none font-semibold tracking-[-0.04em] text-balance">{courses.length ? "What will you learn next?" : "What do you want to learn?"}</h1>
          <p className="mt-7 text-xl">Pick one thing and see it through.</p>
          <Button big className="mt-9" onClick={() => void go({ at: "new" })}>Add material</Button>
        </section>
        {courses.length > 0 && (
          <>
            <section data-in="" aria-label="Progress" className="flex flex-col gap-4"><YearGrid courses={courses} today={data.today} /><Legend /></section>
            <section data-in="">
              <h2 className="mb-2 font-medium">Your courses</h2>
              {courses.map((c) => (
                <div key={c.id} className="flex min-h-16 flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-line py-2">
                  <div>
                    <div className="font-medium">{c.name}</div>
                    <div className="text-dim">{c.status === "finished" ? `Finished${c.finished_on ? ` on ${longDay(c.finished_on)}` : ""}` : `Ended, ${c.chapters.filter((x) => x.passed_on).length} of ${plural(c.chapters.length, "chapter")} passed`}</div>
                  </div>
                  <div className="flex gap-2">
                    <Button look="outline" aria-label={`Open ${c.name}`} onClick={() => void go({ at: "course", course: c.id })}>Open</Button>
                    {c.status === "ended" && <Button look="outline" aria-label={`Resume ${c.name}`} onClick={() => resume(c)}>Resume</Button>}
                  </div>
                </div>
              ))}
            </section>
          </>
        )}
      </Page>
    </>
  );
}
