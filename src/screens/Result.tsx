import { useEffect, useRef, useState } from "react";
import { aiTitle, api, toFail, type Attempt, type Chapter, type Fail, type Status, type Verdict } from "../api";
import { useApp } from "../app-context";
import { change, playResult } from "../motion";
import { lowest, resetsOn, useUsage } from "../usage";
import { BigSquare, Button, capital, Page, plural, Problem, Square, Title, word } from "../ui";
import { ReadingLines, Spinner } from "../waiting";

export const needsWork = (v: Verdict) => v.status === "wrong" || (v.required && v.status !== "covered");
const KIND: Record<Status, string> = { wrong: "Doesn't match the chapter", partial: "Almost there", missing: "Not explained yet", covered: "" };

type Props = {
  chapter: Chapter; text: string; attempt?: Attempt; fail?: Fail; isLast: boolean; setAttempt: (a: Attempt) => void;
  onCheck: () => void; onRewrite: () => void; onRead: (page: number) => void; onDone: (then: "next" | "finish") => void;
};

export default function Result({ chapter, text, attempt, fail, isLast, setAttempt, onCheck, onRewrite, onRead, onDone }: Props) {
  const { data } = useApp();
  const ai = data.ai ? aiTitle(data.ai) : "Your AI";
  const first = useRef(attempt?.id);
  // Only said when the numbers agree that the limit is used up.
  const usage = useUsage(), low = data.ai ? lowest(usage[data.ai.name].limits, data.ai.model) : undefined;
  const again = low?.left === 0 && low.resets_at ? `It resets ${resetsOn(low).includes(",") ? "on" : "at"} ${resetsOn(low)}. ` : "";
  // A fresh result fills in square by square. One that was already there just appears.
  useEffect(() => { if (attempt && attempt.id !== first.current) playResult(); }, [attempt?.id, attempt?.outcome]);

  const weak = attempt?.results.filter(needsWork) ?? [], clear = attempt?.results.filter((v) => v.status === "covered") ?? [];
  const extra = attempt?.results.filter((v) => v.status !== "covered" && !needsWork(v)) ?? [];
  const outcome = attempt?.outcome, total = attempt?.results.length ?? 0;

  const [title, meta] =
    fail ? [fail.kind === "limit" ? `${ai} has reached its limit` : "The check didn't finish", `${fail.kind === "limit" ? again : `${fail.message} `}Your explanation is saved, and today won't count as missed.`]
    : !attempt ? ["Checking your explanation", "This usually takes less than a minute."]
    : outcome === "follow_up" ? ["One question before you pass", "The ideas are there, but most of it is word for word from the chapter. That's good for remembering. Now show that you understand it."]
    : outcome === "passed" ? [`Chapter ${chapter.n} passed`, isLast ? "That was the last chapter. The final exam is open." : "The next chapter is open. It can also wait."]
    : [`${weak.length > 2 ? "Good start" : "Almost"}. ${capital(word(weak.length))} ${weak.length === 1 ? "idea needs" : "ideas need"} work.`, `${clear.length} of ${plural(total, "key idea")} are clear. Until you pass, today stays yellow.`];

  return (
    <Page width="max-w-[700px]" className="gap-8 pt-14">
      <section aria-live="polite" className="flex flex-col items-start gap-3.5">
        <p data-hero="" className="text-dim">{chapter.title}</p>
        {!fail && <div aria-hidden="true" className="flex min-h-[29px] items-center gap-1.5">{attempt ? attempt.results.map((v) => <BigSquare key={v.id} status={v.status} />) : <ReadingLines />}</div>}
        <div data-late=""><Title>{title}</Title></div>
        <p data-late="" className="-mt-2 text-dim">{meta}</p>
        {fail && (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
            <Button onClick={onCheck}>Try again</Button>
            <Button look="link" onClick={() => document.getElementById("choose-ai")?.click()}>Switch AI</Button>
          </div>
        )}
        {outcome === "again" && <div data-late=""><Button onClick={onRewrite}>Edit my explanation</Button></div>}
        {outcome === "passed" && (
          <div data-late="" className="mt-1 flex flex-wrap gap-3">
            {!isLast && <Button onClick={() => onDone("next")}>Next chapter</Button>}
            <Button look={isLast ? "primary" : "outline"} onClick={() => onDone("finish")}>Finish for today</Button>
          </div>
        )}
      </section>
      {attempt && outcome === "again" && (
        <section data-late="" aria-label="Needs work" className="flex flex-col gap-5.5">
          {weak.map((v) => <Weak key={v.id} verdict={v} attempt={attempt} text={attempt.text || text} setAttempt={setAttempt} onRead={onRead} />)}
        </section>
      )}
      {attempt?.term && outcome === "again" && (
        <section data-late="" aria-labelledby="simpler" className="flex flex-col gap-1.5">
          <h2 id="simpler" className="font-medium">Say it more simply</h2>
          <p className="text-[17px]">You wrote "{attempt.term}". What does that mean, in words a friend would get?</p>
          <p className="text-dim">This won't stop you from passing.</p>
        </section>
      )}
      {attempt && outcome === "follow_up" && <FollowUp attempt={attempt} setAttempt={setAttempt} onRewrite={onRewrite} />}
      {clear.length > 0 && <Ideas title="Clear" list={clear} />}
      {extra.length > 0 && outcome === "passed" && <Ideas title="Worth another look" list={extra} />}
    </Page>
  );
}

const Ideas = ({ title, list }: { title: string; list: Verdict[] }) => (
  <section data-late="" className="flex flex-col gap-2.5">
    <h2 className="mb-1 font-medium">{title}</h2>
    {list.map((v) => <div key={v.id} className="flex gap-3.5"><Square status={v.status} className="mt-1.5" /><span>{v.idea}</span></div>)}
  </section>
);

function Weak({ verdict: v, attempt, text, setAttempt, onRead }: { verdict: Verdict; attempt: Attempt; text: string; setAttempt: (a: Attempt) => void; onRead: (page: number) => void }) {
  const [state, setState] = useState<"closed" | "picking" | "looking">("closed");
  const [note, setNote] = useState("");
  const sentences = text.split(/(?<=[.!?])\s+|\n+/).filter((s) => /\p{L}/u.test(s));
  const claim = async (sentence: string) => {
    setState("looking");
    setNote("Looking at that sentence again");
    try {
      const next = await api.claim(attempt.id, v.id, sentence);
      setState("closed");
      setNote("Checked again. That sentence still doesn't cover this idea.");
      setAttempt(next);
    } catch (e) {
      setState("closed");
      setNote(toFail(e).message);
    }
  };
  return (
    <div className="flex gap-3.5">
      <Square status={v.status} className="mt-1.5" />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
        <span className="text-dim">{KIND[v.status]}</span>
        <span className="text-[17px]">{v.hint}</span>
        {v.quote && <span className="text-dim">You wrote: "{v.quote}"</span>}
        <div className="flex flex-wrap gap-x-6">
          <Button look="link" onClick={() => onRead(v.page)}>Read page {v.page} again</Button>
          {state === "closed" && <Button look="link" onClick={() => change("claim", () => setState("picking"))}>I did explain this</Button>}
        </div>
        {state === "picking" && (
          <div data-claim="" role="group" aria-label="Which sentence explains it?" className="mt-2 flex w-full flex-col">
            <span className="font-medium">Which sentence explains it?</span>
            {sentences.map((s, i) => <button key={i} type="button" className="min-h-11 border-b border-line py-2 text-left hover:bg-pick" onClick={() => void claim(s)}>{s}</button>)}
            <Button look="link" className="self-start" onClick={() => setState("closed")}>Never mind</Button>
          </div>
        )}
        {note && state !== "picking" && <span role="status" className="flex items-center gap-2.5">{state === "looking" && <Spinner />}{note}</span>}
      </div>
    </div>
  );
}

function FollowUp({ attempt, setAttempt, onRewrite }: { attempt: Attempt; setAttempt: (a: Attempt) => void; onRewrite: () => void }) {
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const send = () => {
    setSending(true);
    setNote("");
    void api.answer(attempt.id, text).then(setAttempt, (e) => setNote(toFail(e).message)).finally(() => setSending(false));
  };
  return (
    <section data-late="" className="flex flex-col gap-3.5">
      <h2 id="ask" className="text-xl leading-snug font-medium text-pretty">{attempt.follow_up}</h2>
      <textarea aria-labelledby="ask" placeholder="A few sentences are enough" value={text} onChange={(e) => setText(e.target.value)}
        className="min-h-38 w-full resize-none rounded-md border border-edge px-5 py-4.5 text-[17px] leading-[1.7] placeholder:text-dim" />
      <Problem>{note}</Problem>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
        <Button disabled={sending || !text.trim()} onClick={send}>Send answer</Button>
        {sending && <span role="status" className="wait-late flex items-center gap-2.5 text-dim"><Spinner />Sending your answer</span>}
        <Button look="link" onClick={onRewrite}>Rewrite my explanation instead</Button>
      </div>
    </section>
  );
}
