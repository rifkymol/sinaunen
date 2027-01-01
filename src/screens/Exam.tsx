import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, toFail, type Course, type Exam as Paper, type Fail, type Question } from "../api";
import { useApp } from "../app-context";
import { longDay } from "../calendar";
import { change, changeScreen, playResult, pulse } from "../motion";
import { BigSquare, Button, capital, Header, Page, plural, word } from "../ui";
import { Confetti } from "./Cheer";
import { Pages } from "./BookPage";

/** The final exam: answer, see the score, read the weak chapters again, or finish the course. */
export default function Exam({ id }: { id: number }) {
  const { data, go, refresh } = useApp();
  const course = data.courses.find((c) => c.id === id)!;
  const [exam, setExam] = useState<Paper>();
  const [busy, setBusy] = useState<"" | "writing" | "checking">("");
  const [fail, setFail] = useState<Fail>();
  const [review, setReview] = useState<number>();
  const here = useRef(true);

  const write = async () => {
    setFail(undefined);
    setBusy("writing");
    try {
      const next = await api.startExam(id);
      if (here.current) changeScreen(() => { setExam(next); setBusy(""); });
    } catch (e) {
      const f = toFail(e);
      if (!here.current) return;
      if (f.kind === "cancelled") return void go({ at: "home" });
      setFail(f);
      setBusy("");
    }
  };
  const handIn = async () => {
    setFail(undefined);
    changeScreen(() => setBusy("checking"));
    try {
      const next = await api.handIn(id);
      // A passed exam also finishes the course, so the plan needs to know.
      await refresh();
      if (here.current) changeScreen(() => { setExam(next); setBusy(""); });
      if (here.current) playResult();
    } catch (e) {
      const f = toFail(e);
      if (!here.current) return;
      if (f.kind !== "cancelled") setFail(f);
      setBusy("");
    }
  };

  useEffect(() => {
    here.current = true;
    void api.exam(id).then((found) => (found ? here.current && setExam(found) : write()), (e) => setFail(toFail(e)));
    return () => { here.current = false; };
    // Only when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  useEffect(() => (busy ? pulse() : undefined), [busy]);

  const leave = () => void go({ at: "home" });
  if (busy || fail) {
    const wait = busy || (exam?.status === "open" ? "checking" : "writing");
    const size = (wait === "checking" && exam?.questions.length) || course.exam.size;
    return (
      <>
        <Header><Button look="plain" onClick={() => (busy ? void api.stop() : exam ? setFail(undefined) : leave())}>{!busy ? "Back" : busy === "writing" ? "Stop" : "Stop checking"}</Button></Header>
        <Page width="max-w-[756px]" className="gap-4.5 pt-14">
          <section aria-live="polite" className="flex flex-col items-start gap-4.5">
            {busy && <Marks>{Array.from({ length: size }, (_, i) => <BigSquare key={i} status="waiting" />)}</Marks>}
            <Big>{fail ? (wait === "writing" ? "The exam isn't ready yet" : "The check didn't finish") : wait === "writing" ? "Writing your exam" : "Checking your exam"}</Big>
            <p className="text-dim">
              {fail ? `${fail.message}${wait === "checking" ? " Your answers are saved." : ""}` : wait === "writing" ? "New questions about everything you explained. This can take a few minutes." : "This can take a minute."}
            </p>
            {fail && (
              <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
                <Button onClick={() => void (wait === "writing" ? write() : handIn())}>Try again</Button>
                <Button look="link" onClick={() => document.getElementById("choose-ai")?.click()}>Switch AI</Button>
              </div>
            )}
          </section>
        </Page>
      </>
    );
  }
  if (!exam) return null;
  if (exam.status === "open") return <Ask exam={exam} setExam={setExam} onHandIn={() => void handIn()} onLeave={leave} />;
  if (exam.status === "passed") return <Passed course={course} exam={exam} />;
  const chapter = course.chapters.find((c) => c.id === review);
  if (chapter) {
    const done = () => void api.review(id, chapter.id).then((next) => changeScreen(() => { setExam(next); setReview(undefined); }), (e) => setFail(toFail(e)));
    const missed = exam.questions.filter((q) => q.chapter_id === chapter.id && q.correct === false);
    return (
      <>
        <Header><Button look="plain" onClick={() => changeScreen(() => setReview(undefined))}>Back to result</Button></Header>
        <Page width="max-w-[756px]" className="gap-8 pt-10">
          <div data-in=""><Big>{chapter.n}. {chapter.title}</Big></div>
          <section data-in="" className="flex flex-col gap-2.5">
            <h2 className="font-medium">What you missed</h2>
            {missed.map((q) => <p key={q.id} className="flex gap-3.5 text-[17px]"><span aria-hidden="true" className="mt-2 size-[11px] flex-none rounded-[2px] bg-missed" />{q.question}</p>)}
          </section>
          <section data-in="" aria-label="From the chapter" className="flex flex-col gap-2.5">
            <Pages course={id} chapter={chapter} start={missed[0]?.page} />
          </section>
          <div data-in=""><Button onClick={done}>I've read this again</Button></div>
        </Page>
      </>
    );
  }
  return <Failed course={course} exam={exam} onReview={(c) => changeScreen(() => setReview(c))} onAgain={() => void write()} onLeave={leave} />;
}

const Big = ({ children }: { children: ReactNode }) => <h1 className="text-[44px] leading-[1.1] font-semibold tracking-[-0.03em] text-balance">{children}</h1>;
const Marks = ({ children }: { children: ReactNode }) => <div aria-hidden="true" className="flex flex-wrap gap-1.5">{children}</div>;

function Ask({ exam, setExam, onHandIn, onLeave }: { exam: Paper; setExam: (e: Paper) => void; onHandIn: () => void; onLeave: () => void }) {
  const list = exam.questions, empty = list.filter((q) => !q.reply.trim());
  const [at, setAt] = useState(() => Math.max(0, list.findIndex((q) => !q.reply.trim())));
  const [sure, setSure] = useState(false);
  const q = list[at]!, last = at === list.length - 1;
  const show = (to: number) => change("page", () => { setAt(to); setSure(false); }, to > at ? 24 : -24, 0);
  const reply = (text: string) => {
    setSure(false);
    setExam({ ...exam, questions: list.map((x) => (x.id === q.id ? { ...x, reply: text } : x)) });
    api.saveReply(q.id, text);
  };
  const handIn = () => (empty.length && !sure ? change("claim", () => setSure(true)) : onHandIn());

  return (
    <>
      <Header right={<Button look="link" onClick={handIn}>Hand in</Button>}><Button look="plain" onClick={onLeave}>Save and close</Button></Header>
      <Page width="max-w-[640px]" className="gap-6 pt-18">
        <div data-in="" role="group" aria-label="Questions" className="-ml-[7px] flex flex-wrap">
          {list.map((x, i) => (
            <button key={x.id} type="button" aria-label={`Question ${x.n}, ${x.reply.trim() ? "answered" : "not answered"}`} aria-current={i === at ? "step" : undefined}
              className="flex h-8 w-[25px] items-center justify-center" onClick={() => show(i)}>
              <span className={`size-[11px] rounded-[2px] ${x.reply.trim() ? "bg-dim" : i === at ? "" : "shadow-[inset_0_0_0_1px_var(--color-edge)]"} ${i === at ? "outline-2 outline-offset-2 outline-ink" : ""}`} />
            </button>
          ))}
        </div>
        <section data-in="" className="min-h-[340px]">
          <div data-page="" key={q.id} className="flex flex-col gap-2">
            <p className="text-dim">Question {q.n} of {list.length}</p>
            <Reply q={q} onChange={reply} />
          </div>
        </section>
        {sure && (
          <div data-claim="" role="alert" className="flex flex-wrap items-center gap-x-6 gap-y-1">
            <p className="w-full">{plural(empty.length, "question")} {empty.length === 1 ? "has" : "have"} no answer yet. You can't change your answers after you hand in.</p>
            <Button onClick={onHandIn}>Hand in anyway</Button>
            <Button look="link" onClick={() => show(list.indexOf(empty[0]!))}>Go to the empty {empty.length === 1 ? "question" : "questions"}</Button>
          </div>
        )}
        {!sure && (
          <div data-in="" className="flex justify-between gap-5">
            {at > 0 ? <Button look="link" onClick={() => show(at - 1)}>Previous</Button> : <span />}
            <Button onClick={() => (last ? handIn() : show(at + 1))}>{last ? "Hand in" : "Next"}</Button>
          </div>
        )}
      </Page>
    </>
  );
}

function Reply({ q, onChange }: { q: Question; onChange: (text: string) => void }) {
  const title = "mb-4 text-[22px] leading-[1.4] font-medium text-pretty";
  if (q.kind === "choice") {
    return (
      <>
        <h1 id="question" className={title}>{q.question}</h1>
        <div role="radiogroup" aria-labelledby="question" className="flex flex-col">
          {q.options.map((o) => (
            <label key={o} className="flex min-h-12 cursor-pointer items-center gap-3.5 py-1.5">
              <input type="radio" name={`q${q.id}`} className="size-4.5 flex-none accent-ink" checked={q.reply === o} onChange={() => onChange(o)} />{o}
            </label>
          ))}
        </div>
      </>
    );
  }
  const look = "rounded-md border border-edge text-[17px]";
  return (
    <>
      <h1 className={title}><label htmlFor="reply">{q.question}</label></h1>
      {q.kind === "short"
        ? <input id="reply" type="text" autoComplete="off" maxLength={200} value={q.reply} onChange={(e) => onChange(e.target.value)} className={`${look} min-h-12 w-full max-w-[360px] px-3.5`} />
        : <textarea id="reply" maxLength={4000} value={q.reply} onChange={(e) => onChange(e.target.value)} className={`${look} min-h-52 w-full resize-none p-4 leading-[1.6]`} />}
    </>
  );
}

function Failed({ course, exam, onReview, onAgain, onLeave }: { course: Course; exam: Paper; onReview: (chapter: number) => void; onAgain: () => void; onLeave: () => void }) {
  const list = exam.questions, right = list.filter((q) => q.correct).length;
  const weak = course.chapters.flatMap((c) => {
    const asked = list.filter((q) => q.chapter_id === c.id), missed = asked.filter((q) => q.correct === false).length;
    return missed ? [{ c, asked: asked.length, missed, done: exam.reviewed.includes(c.id) }] : [];
  });
  const left = weak.filter((w) => !w.done).length;
  return (
    <>
      <Header><Button look="plain" onClick={onLeave}>Back to plan</Button></Header>
      <Page width="max-w-[756px]" className="gap-10 pt-14">
        <section aria-live="polite" className="flex flex-col items-start gap-4.5">
          <Marks>{list.map((q) => <BigSquare key={q.id} status={q.correct ? "covered" : "wrong"} />)}</Marks>
          <div data-late=""><Big>{right * 2 >= list.length ? "Almost." : "Not yet."} {capital(word(weak.length))} {weak.length === 1 ? "chapter needs" : "chapters need"} another look.</Big></div>
          <p data-late="" className="text-dim">{right} of {plural(list.length, "question")} right. You need {exam.need} to finish.</p>
        </section>
        <ul data-late="" aria-label="Chapters to read again">
          {weak.map(({ c, asked, missed, done }) => (
            <li key={c.id} className="flex min-h-18 flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-line py-2">
              <div>
                <div className="text-[17px] font-medium"><span className={done ? "strike text-dim" : ""}>{c.n}. {c.title}</span>{done && <span className="sr-only">, read again</span>}</div>
                <div className="text-dim">Missed {missed} of {plural(asked, "question")}</div>
              </div>
              <Button look="outline" aria-label={`${done ? "Open again" : "Read again"}: ${c.title}`} onClick={() => onReview(c.id)}>{done ? "Open again" : "Read again"}</Button>
            </li>
          ))}
        </ul>
        <div data-late="" className="flex flex-wrap items-center gap-x-6 gap-y-1">
          <Button disabled={left > 0} onClick={onAgain}>Take a new exam</Button>
          <span className="text-dim">{left ? `Read ${left === 1 ? (weak.length === 1 ? "this chapter" : "one more chapter") : `${word(left)} chapters`} again first.` : "The questions will be new."}</span>
        </div>
      </Page>
    </>
  );
}

const DAY = { tried: "bg-again", missed: "bg-missed", passed: "bg-passed" };

function Passed({ course, exam }: { course: Course; exam: Paper }) {
  const { go } = useApp();
  // The whole course as it went, day by day.
  const days = [
    ...course.slips.flatMap((s) => (s.kind === "paused" ? [] : [{ day: s.day, kind: s.kind }])),
    ...[...course.chapters.map((c) => c.due_on), course.exam.on].flatMap((day) => (day ? [{ day, kind: "passed" as const }] : [])),
  ].sort((a, b) => a.day.localeCompare(b.day));
  return (
    <>
    <Header />
    <Page width="max-w-[916px]" className="items-start pt-20">
      <div aria-hidden="true" className="relative grid grid-cols-[repeat(7,20px)] gap-[5px]">
        <Confetti />
        {days.map((d, i) => <span key={i} data-mark="" title={longDay(d.day)} className={`h-5 rounded ${DAY[d.kind]}`} />)}
      </div>
      <p data-late="" className="mt-10 text-[17px] text-dim">Congratulations! You finished</p>
      <h1 data-late="" className={`mt-3.5 leading-none font-semibold tracking-[-0.04em] text-balance wrap-anywhere ${course.name.length > 34 ? "text-[52px]" : "text-[76px]"}`}>{course.name}</h1>
      <p data-late="" role="status" className="mt-7 text-xl">{plural(course.chapters.length, "chapter")} explained in your own words, and {exam.questions.filter((q) => q.correct).length} of {exam.questions.length} exam questions right.</p>
      <div data-late="" className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-1">
        <Button big onClick={() => void go({ at: "new" })}>Learn something new</Button>
        <Button look="link" onClick={() => void go({ at: "course", course: course.id })}>Look back at my chapters</Button>
      </div>
    </Page>
    </>
  );
}
