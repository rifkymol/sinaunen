import { useState } from "react";
import type { Attempt, Chapter } from "../api";
import { change } from "../motion";
import { Button, Page, Scroll, Title } from "../ui";
import Feedback from "./Feedback";

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/** The moment between reading and explaining. */
export const CloseBook = ({ onClose, onRead }: { onClose: () => void; onRead: () => void }) => (
  <Page width="max-w-[700px]" className="justify-center gap-4 pt-10">
    <div data-in=""><Title>Ready to close the book?</Title></div>
    <p data-in="" className="text-[17px]">The chapter, the simple version, and your notes stay closed while you explain. That's how you find out what you really know.</p>
    <p data-in="" className="text-dim">Your explanation doesn't have to be perfect. After the check, the chapter opens again, with feedback on what to focus on.</p>
    <div data-in="" className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-1"><Button autoFocus onClick={onClose}>Close the book</Button><Button look="link" onClick={onRead}>Keep reading</Button></div>
  </Page>
);

/** Explaining from memory. Only the feedback from the last try stays next to the text. */
export default function Explain({ chapter, text, tried, setText, onCheck, onRead }: { chapter: Chapter; text: string; tried?: Attempt; setText: (t: string) => void; onCheck: () => void; onRead: () => void }) {
  const [ask, setAsk] = useState(false);
  const short = words(text) < 10;
  return (
    <Scroll>
      <div className="mx-auto flex min-h-full w-full max-w-[1080px] flex-wrap justify-center gap-x-14 px-7">
        <main className="flex min-h-[480px] max-w-[700px] min-w-0 flex-[1_1_440px] flex-col gap-5.5 pt-12 pb-10">
          <div className="flex flex-col items-start gap-1.5">
            <Title hero>{chapter.title}</Title>
            <p data-in="" className="text-dim">Explain it in your own words, as if teaching a friend. Any language is fine.</p>
          </div>
          <textarea data-in="" aria-label="Your explanation" autoFocus maxLength={20000} value={text} onChange={(e) => setText(e.target.value)}
            className="min-h-60 w-full flex-1 resize-none rounded-md border border-edge p-5 text-[17px] leading-[1.7]" />
          {ask ? (
            <div data-claim="" role="group" aria-label="Read again" className="flex flex-col gap-2">
              <p>Open the chapter again? {text.trim() ? "This text will be cleared, so you explain from memory next time." : ""}</p>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-1"><Button onClick={onRead}>{text.trim() ? "Clear it and read" : "Open the chapter"}</Button><Button look="link" onClick={() => setAsk(false)}>Keep writing</Button></div>
            </div>
          ) : (
            <div data-in="" className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
              <Button look="link" onClick={() => change("claim", () => setAsk(true))}>I need to read again</Button>
              <div className="flex items-center gap-5"><span className="text-dim">{short ? "Write at least a few sentences" : "Draft saved"}</span><Button disabled={short} onClick={onCheck}>Check</Button></div>
            </div>
          )}
        </main>
        {tried && <aside data-in="" aria-label="Feedback" className="flex-[0_1_300px] pt-13 pb-10"><Feedback attempt={tried} chapter={chapter} /></aside>}
      </div>
    </Scroll>
  );
}
