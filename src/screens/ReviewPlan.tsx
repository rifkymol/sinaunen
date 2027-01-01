import { useState } from "react";
import { api, toFail } from "../api";
import { useApp } from "../app-context";
import { longDay, weekdayDay } from "../calendar";
import { Button, Header, Page, plural, Problem, Title } from "../ui";

export default function ReviewPlan({ course: id }: { course: number }) {
  const { data, go } = useApp();
  const [problem, setProblem] = useState("");
  const course = data.courses.find((c) => c.id === id);
  if (!course) return null;
  const last = course.exam.on;
  const start = () => void api.startCourse(id).then(() => go({ at: "home" }), (e) => setProblem(toFail(e).message));
  return (
    <>
      <Header><Button look="plain" onClick={() => void go({ at: "new" })}>Back</Button></Header>
      <Page width="max-w-[640px]" className="gap-7 pt-18">
        <div data-in="" className="flex flex-col gap-1.5">
          <p className="text-dim">{course.name}</p>
          <Title>{plural(course.chapters.length, "chapter")} and a final exam{last ? `, done by ${longDay(last)}` : ""}</Title>
          <p className="text-dim">One chapter a day, {course.minutes} minutes at most. If you miss a day, the plan moves back a day.</p>
          <div className="mt-4"><Button onClick={start}>Start</Button></div>
          <Problem>{problem}</Problem>
        </div>
        <table data-in="" className="w-full text-left">
          <thead className="text-dim">
            <tr>{["Day", "Chapter", "Pages", "Time"].map((h, i) => <th key={h} scope="col" className={`py-1.5 font-normal ${i > 1 ? "text-right" : ""}`}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {course.chapters.map((c) => (
              <tr key={c.id} className="align-top">
                <td className="w-32 py-1.5 whitespace-nowrap text-dim">{c.due_on && weekdayDay(c.due_on)}</td>
                <th scope="row" className="py-1.5 pr-4 font-normal">{c.title}</th>
                <td className="py-1.5 pl-4 text-right whitespace-nowrap text-dim">{c.first_page === c.last_page ? c.first_page : `${c.first_page}–${c.last_page}`}</td>
                <td className="py-1.5 pl-6 text-right whitespace-nowrap text-dim">{c.minutes} min</td>
              </tr>
            ))}
            {last && (
              <tr>
                <td className="py-1.5 text-dim">{weekdayDay(last)}</td>
                <th scope="row" colSpan={3} className="py-1.5 font-normal">Final exam</th>
              </tr>
            )}
          </tbody>
        </table>
      </Page>
    </>
  );
}
