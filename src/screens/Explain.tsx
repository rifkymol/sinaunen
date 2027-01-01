import type { Attempt } from "../api";
import { Button, Page, Square, Title } from "../ui";
import { needsWork } from "./Result";

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

export default function Explain({ title, text, attempt, setText, onCheck }: { title: string; text: string; attempt?: Attempt; setText: (t: string) => void; onCheck: () => void }) {
  const weak = attempt?.outcome === "again" ? attempt.results.filter(needsWork) : [];
  const short = words(text) < 10;
  return (
    <Page width="max-w-[700px]" className="gap-5.5 pt-14">
      <div className="flex flex-col items-start gap-1.5">
        <Title hero>{title}</Title>
        <p data-in="" className="text-dim">Explain it in your own words, as if teaching a friend. Any language is fine.</p>
      </div>
      {weak.length > 0 && (
        <ul data-in="" aria-label="Work on these" className="flex flex-col gap-2">
          {weak.map((v) => <li key={v.id} className="flex gap-3.5"><Square status={v.status} className="mt-1.5" />{v.hint}</li>)}
        </ul>
      )}
      <textarea data-in="" aria-label="Your explanation" autoFocus maxLength={20000} value={text} onChange={(e) => setText(e.target.value)}
        className="min-h-70 w-full flex-1 resize-none rounded-md border border-edge p-5 text-[17px] leading-[1.7]" />
      <div data-in="" className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <span className="text-dim">{short ? "Write at least a few sentences" : "Draft saved"}</span>
        <Button disabled={short} onClick={onCheck}>Check</Button>
      </div>
    </Page>
  );
}
