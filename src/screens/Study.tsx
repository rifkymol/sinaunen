import { useEffect, useRef, useState } from "react";
import { api, toFail, type Attempt, type Fail } from "../api";
import { findChapter, useApp } from "../app-context";
import { changeScreen } from "../motion";
import { Button } from "../ui";
import Cheer from "./Cheer";
import Explain, { CloseBook } from "./Explain";
import { needsWork } from "./Feedback";
import Read, { type Panel } from "./Read";
import Result from "./Result";

/** "close" is the question between reading and explaining. */
type Step = "read" | "close" | "explain" | "result";
const STEPS = ["Read", "Explain", "Result"];
const PLACE: Record<Step, number> = { read: 0, close: 1, explain: 1, result: 2 };

/** One study session: read the chapter, close the book, explain it, see the result. */
export default function Study({ id }: { id: number }) {
  const { data, go, refresh } = useApp();
  const { course, chapter } = findChapter(data, id)!;
  // A closed book stays closed, also after leaving the session or the app.
  const [step, setStep] = useState<Step>(chapter.closed ? "explain" : "read");
  const [page, setPage] = useState(chapter.first_page);
  const [panel, setPanel] = useState<Panel>("");
  const [note, setNote] = useState(chapter.note);
  const [text, setText] = useState(chapter.draft);
  const [attempt, setAttempt] = useState<Attempt>();
  const [tried, setTried] = useState<Attempt>();
  const [fail, setFail] = useState<Fail>();
  const [checking, setChecking] = useState(false);
  const [cheer, setCheer] = useState<"next" | "finish">();
  const here = useRef(true);

  const judged = (a: Attempt) => {
    setAttempt(a);
    setTried(a.outcome === "again" ? a : undefined);
  };
  useEffect(() => {
    here.current = true;
    // The key ideas are written while the learner reads, so the check is faster.
    // If this fails, the check tries again and shows why.
    void api.prepare(id).catch(() => {});
    void api.history(id).then((list) => {
      const last = list.at(-1);
      if (!last || !here.current) return;
      judged(last);
      if (last.outcome === "follow_up" && !chapter.closed) setStep("result");
    });
    return () => { here.current = false; };
    // Only when the session opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const show = (next: Step) => changeScreen(() => setStep(next));
  const save = (t: string) => {
    setText(t);
    api.saveDraft(id, t);
  };
  const explain = () => {
    void api.closeBook(id, true);
    show("explain");
  };
  /** Opens the chapter at the first idea that needs work. */
  const read = (last?: Attempt) => changeScreen(() => {
    const weak = last?.results.find(needsWork);
    if (weak) setPage(weak.page);
    setPanel(last ? "feedback" : "");
    setStep("read");
  });
  const check = async () => {
    changeScreen(() => {
      setStep("result");
      setChecking(true);
      setFail(undefined);
      setAttempt(undefined);
    });
    try {
      const result = await api.check(id, text);
      if (here.current) judged(result);
    } catch (e) {
      const f = toFail(e);
      if (!here.current) return;
      if (f.kind === "cancelled") show("explain");
      else setFail(f);
    } finally {
      if (here.current) setChecking(false);
    }
  };
  const celebrate = async (then: "next" | "finish") => {
    await refresh();
    setCheer(then);
  };

  const now = PLACE[step], passed = attempt?.outcome === "passed" && step === "result" && !checking;
  const back = () => {
    if (checking) void api.stop();
    else if (passed) void celebrate("finish");
    else void go({ at: "home" });
  };

  return (
    <>
      <header data-tauri-drag-region="" className="bar relative flex flex-none items-center justify-between gap-x-6 px-6 py-2">
        <Button look="plain" className="min-w-28 text-left" onClick={back}>{checking ? "Stop checking" : "Back to plan"}</Button>
        <ol aria-label="Steps for this session" className="flex gap-5">
          {STEPS.map((name, i) => <li key={name} aria-current={i === now ? "step" : undefined} className={`transition-colors duration-300 ${i <= now ? "text-ink" : "text-dim"}`}>{name}</li>)}
        </ol>
        <div className="flex min-h-11 min-w-28 justify-end">{step === "read" && <Button onClick={() => show("close")}>Explain it</Button>}</div>
        <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-line">
          <div className="h-0.5 bg-ink transition-[width] duration-450 ease-[cubic-bezier(0.22,1,0.36,1)]" style={{ width: `${((now + 1) / 3) * 100}%` }} />
        </div>
      </header>
      {step === "read" && (
        <Read course={course} chapter={chapter} page={page} setPage={setPage} note={note} tried={tried} panel={panel} setPanel={setPanel}
          setNote={(t) => { setNote(t); api.saveNote(id, t); }} />
      )}
      {step === "close" && <CloseBook onClose={explain} onRead={() => show("read")} />}
      {step === "explain" && (
        <Explain chapter={chapter} text={text} tried={tried} setText={save} onCheck={() => void check()}
          onRead={() => { save(""); void api.closeBook(id, false); read(tried); }} />
      )}
      {step === "result" && (
        <Result chapter={chapter} text={text} attempt={attempt} fail={fail} setAttempt={judged} onCheck={() => void check()}
          isLast={chapter.n === course.chapters.length} onRewrite={explain} onRead={() => read(attempt)} onDone={(then) => void celebrate(then)} />
      )}
      {cheer && (
        <Cheer course={course} chapter={chapter} today={data.today} then={cheer}
          onLeave={() => {
            const next = course.chapters[chapter.n];
            void go(cheer === "next" && next ? { at: "study", chapter: next.id } : { at: "home" }, false);
          }} />
      )}
    </>
  );
}
