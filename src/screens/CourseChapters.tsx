import { useApp } from "../app-context";
import { longDay } from "../calendar";
import { Button, Header, Page } from "../ui";

/** The passed chapters of a course that is no longer running. */
export default function CourseChapters({ id, back }: { id: number; back?: "progress" }) {
  const { data, go } = useApp();
  const course = data.courses.find((c) => c.id === id);
  if (!course) return null;
  const passed = course.chapters.filter((c) => c.passed_on);
  return (
    <>
      <Header><Button look="plain" onClick={() => void go({ at: back ?? "home" })}>Back</Button></Header>
      <Page width="max-w-[756px]" className="gap-8 pt-10">
        <h1 data-in="" className="text-[44px] leading-tight font-semibold tracking-[-0.03em]">{course.name}</h1>
        {passed.length ? (
          <ol data-in="" aria-label="Passed chapters">
            {passed.map((c) => (
              <li key={c.id} className="border-b border-line">
                <button type="button" className="flex min-h-13 w-full items-center justify-between gap-6 text-left text-[17px]" onClick={() => void go({ at: "details", chapter: c.id })}>
                  <span>{c.n}. {c.title}</span><span className="text-[15px] text-dim">{longDay(c.passed_on!)}</span>
                </button>
              </li>
            ))}
          </ol>
        ) : <p className="text-dim">No chapter was passed in this course.</p>}
      </Page>
    </>
  );
}
