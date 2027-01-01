import { useEffect, useRef, useState } from "react";
import { api, toFail, type Attempt, type Fail } from "../api";
import { findChapter, useApp } from "../app-context";
import { changeScreen } from "../motion";
import { Button } from "../ui";
import Cheer from "./Cheer";
import Explain from "./Explain";
import Read from "./Read";
import Result from "./Result";

export type Step = "read" | "explain" | "result";
const STEPS: [Step, string][] = [["read", "Read"], ["explain", "Explain"], ["result", "Result"]];

/** One study session: read the chapter, explain it, see the result. */
export default function Study({ id }: { id: number }) {
  const { data, go, refresh } = useApp();
  const { course, chapter } = findChapter(data, id)!;
  const [step, setStep] = useState<Step>("read");
  const [page, setPage] = useState(chapter.first_page);
  const [note, setNote] = useState(chapter.note);
  const [text, setText] = useState(chapter.draft);
  const [attempt, setAttempt] = useState<Attempt>();
  const [fail, setFail] = useState<Fail>();
  const [checking, setChecking] = useState(false);
  const [cheer, setCheer] = useState<"next" | "finish">();
  const here = useRef(true);

  useEffect(() => {
    here.current = true;
    // The key ideas are written while the learner reads, so the check is faster.
    // If this fails, the check tries again and shows why.
    void api.prepare(id).catch(() => {});
    void api.history(id).then((list) => {
      const last = list.at(-1);
      if (!last || !here.current) return;
      setAttempt(last);
      if (last.outcome === "follow_up") setStep("result");
    });
    return () => { here.current = false; };
  }, [id]);

  const show = (next: Step) => changeScreen(() => setStep(next));
  const check = async () => {
    changeScreen(() => {
      setStep("result");
      setChecking(true);
      setFail(undefined);
      setAttempt(undefined);
    });
    try {
      const result = await api.check(id, text);
      if (here.current) setAttempt(result);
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

  const now = STEPS.findIndex(([s]) => s === step), passed = attempt?.outcome === "passed" && step === "result" && !checking;
  const back = () => {
    if (checking) void api.stop();
    else if (passed) void celebrate("finish");
    else if (step === "explain") show("read");
    else void go({ at: "home" });
  };

  return (
    <>
      <header className="relative flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-7 py-2.5">
        <Button look="plain" className="min-w-28 text-left" onClick={back}>{checking ? "Stop checking" : step === "explain" ? "Back to chapter" : "Back to plan"}</Button>
        <ol aria-label="Steps for this session" className="flex gap-5">
          {STEPS.map(([s, name], i) => <li key={s} aria-current={s === step ? "step" : undefined} className={`transition-colors duration-300 ${i <= now ? "text-ink" : "text-dim"}`}>{name}</li>)}
        </ol>
        <div className="flex min-w-28 justify-end">{step === "read" && <Button onClick={() => show("explain")}>Explain it</Button>}</div>
        <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-line">
          <div className="h-0.5 bg-ink transition-[width] duration-450 ease-[cubic-bezier(0.22,1,0.36,1)]" style={{ width: `${((now + 1) / 3) * 100}%` }} />
        </div>
      </header>
      {step === "read" && (
        <Read course={course} chapter={chapter} page={page} setPage={setPage} note={note} onExplain={() => show("explain")}
          setNote={(t) => { setNote(t); api.saveNote(id, t); }} />
      )}
      {step === "explain" && (
        <Explain title={chapter.title} text={text} attempt={attempt} onCheck={() => void check()} setText={(t) => { setText(t); api.saveDraft(id, t); }} />
      )}
      {step === "result" && (
        <Result chapter={chapter} text={text} attempt={attempt} fail={fail} checking={checking} setAttempt={setAttempt} onCheck={() => void check()}
          isLast={chapter.n === course.chapters.length} onRewrite={() => show("explain")} onDone={(then) => void celebrate(then)}
          onRead={(p) => changeScreen(() => { setPage(p); setStep("read"); })} />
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
