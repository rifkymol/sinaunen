import { useEffect, useState } from "react";
import { api, toFail, type Ai, type Course } from "../api";
import { useApp } from "../app-context";
import { change } from "../motion";
import { readUsage } from "../usage";
import { Button, Header, plural, Problem, Scroll } from "../ui";
import AiPicker from "./AiPicker";
import Updates from "./Updates";

const PAGES = [["ai", "AI and usage"], ["courses", "Courses"], ["updates", "Updates"]] as const;

export default function Settings() {
  const { data, refresh } = useApp();
  const [page, setPage] = useState<(typeof PAGES)[number][0]>("ai");
  const courses = data.courses.filter((c) => c.status !== "draft");
  const pick = (ai: Ai) => void api.setAi(ai).then(refresh);
  const name = data.ai?.name;
  useEffect(() => { if (name) readUsage(name, 60_000); }, [name]);
  return (
    <>
      <Header />
      <Scroll>
      <div data-in="" className="mx-auto flex w-full max-w-[1016px] flex-1 flex-wrap items-start gap-x-18 gap-y-8 px-7 pt-3 pb-12">
        <nav aria-label="Settings" className="flex w-44 flex-col">
          <h1 className="mb-3 px-3 text-xl font-semibold">Settings</h1>
          {PAGES.map(([key, name]) => (
            <button key={key} type="button" aria-current={page === key ? "page" : undefined} className={`min-h-10 rounded-md px-3 text-left ${page === key ? "bg-pick font-medium" : "text-dim hover:text-ink"}`}
              onClick={() => change("side", () => setPage(key))}>{name}</button>
          ))}
        </nav>
        <main data-side="" className="max-w-[620px] min-w-0 flex-[1_1_420px]">
          {page === "ai" ? (
            <>
              <h2 className="text-[28px] leading-tight font-semibold tracking-[-0.015em]">AI and usage</h2>
              <p className="mt-1.5 mb-4 text-dim">This AI plans your course and checks your explanations, using your own plan.</p>
              <AiPicker ai={data.ai} onPick={pick} />
            </>
          ) : page === "updates" ? <Updates /> : (
            <>
              <h2 className="text-[28px] leading-tight font-semibold tracking-[-0.015em]">Courses</h2>
              <p className="mt-1.5 mb-4 text-dim">You take one course at a time. Ending it keeps your progress, so you can resume it later.</p>
              {courses.length ? courses.map((c) => <Row key={c.id} course={c} />) : <p>No courses yet.</p>}
            </>
          )}
        </main>
      </div>
      </Scroll>
    </>
  );
}

function Row({ course }: { course: Course }) {
  const { refresh } = useApp();
  const [ask, setAsk] = useState(false);
  const [problem, setProblem] = useState("");
  const active = course.status === "active", passed = course.chapters.filter((c) => c.passed_on).length;
  const act = () => void (active ? api.endCourse : api.deleteCourse)(course.id).then(refresh).then(() => setAsk(false), (e) => setProblem(toFail(e).message));
  return (
    <section className="flex flex-col gap-1 border-b border-line py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6">
        <div>
          <div className="font-medium">{course.name}</div>
          <div className="text-dim">{active ? "" : course.status === "finished" ? "Finished, " : "Ended, "}{passed} of {plural(course.chapters.length, "chapter")} passed</div>
        </div>
        {!ask && <Button look="link" aria-label={`${active ? "End" : "Delete"} ${course.name}`} onClick={() => change("claim", () => setAsk(true))}>{active ? "End this course" : "Delete"}</Button>}
      </div>
      {ask && (
        <div data-claim="" className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2">
          <p className="w-full">{active ? "End it now? You can resume it later." : "Delete this course with its file, explanations, and notes? This can't be undone."}</p>
          <Button onClick={act}>{active ? "End course" : "Delete course"}</Button>
          <Button look="link" onClick={() => setAsk(false)}>Keep it</Button>
        </div>
      )}
      <Problem>{problem}</Problem>
    </section>
  );
}
