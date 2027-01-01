import { useEffect, useState } from "react";
import { aiTitle, api, toFail, type Fail, type Simple } from "../api";
import { useApp } from "../app-context";
import { change } from "../motion";
import { sheetPicture } from "../document";
import { pagePicture } from "../pdf";
import { Button, capital } from "../ui";
import { Loading } from "../waiting";

// Pages being written now. Leaving a page doesn't stop it, and coming back doesn't ask for it twice.
const writing = new Map<string, Promise<Simple>>();
function write(course: number, page: number) {
  const key = `${course} ${page}`;
  const running = writing.get(key);
  if (running) return running;
  const picture = api.sheet(course, page).then((html) => (html === null ? pagePicture(course, page) : sheetPicture(html)));
  const next = picture.then((image) => api.simplifyPage(course, page, image)).finally(() => writing.delete(key));
  writing.set(key, next);
  return next;
}

/** An easier explanation of one page, written by the AI the first time and then kept. */
export default function SimplePage({ course, page }: { course: number; page: number }) {
  const { data } = useApp();
  const [simple, setSimple] = useState<Simple>();
  const [fail, setFail] = useState<Fail>();
  const [busy, setBusy] = useState(true);
  const [again, setAgain] = useState(0);

  useEffect(() => {
    let gone = false;
    const show = (update: () => void) => { if (!gone) change("page", update); };
    setBusy(true);
    setFail(undefined);
    const saved = again || writing.has(`${course} ${page}`) ? Promise.resolve(null) : api.simplePage(course, page);
    saved.then((found) => found ?? write(course, page)).then(
      (found) => show(() => { setSimple(found); setBusy(false); }),
      (e) => show(() => { setFail(toFail(e)); setBusy(false); }),
    );
    return () => { gone = true; };
  }, [course, page, again]);

  const retry = () => setAgain(again + 1);
  return (
    <section aria-label="Simplified page" aria-live="polite" className="mx-auto min-h-[560px] w-full max-w-[640px] pt-3.5">
      {busy ? (
        <div data-page="" className="flex min-h-[420px] flex-col items-center justify-center gap-5 text-center"><Loading /><p className="max-w-[420px] text-[17px] text-dim">Simplifying this page{data.ai ? ` with ${aiTitle(data.ai)}` : ""}. You can keep reading the original while you wait.</p></div>
      ) : fail ? (
        <div data-page="" className="flex flex-col items-start gap-4">
          <p className="text-[17px]">{fail.message}</p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
            <Button onClick={retry}>Try again</Button>
            <Button look="link" onClick={() => document.getElementById("choose-ai")?.click()}>Switch AI</Button>
          </div>
        </div>
      ) : simple && (
        <div data-page="" className="flex flex-col gap-5.5 text-[17px] leading-[1.7]">
          <h2 className="text-2xl leading-[1.3] font-semibold tracking-[-0.01em] text-balance">{simple.title}</h2>
          {simple.text.map((p, i) => <p key={i}>{p}</p>)}
          {simple.steps.length > 0 && <Steps steps={simple.steps} />}
          {simple.chart.bars.length > 0 && <Chart chart={simple.chart} />}
          <div className="text-[13px] leading-[1.55] text-dim">
            <p>Made by {simple.by_ai} from this page. Your explanation is checked against the original.</p>
            <Button look="link" onClick={retry}>Explain it another way</Button>
          </div>
        </div>
      )}
    </section>
  );
}

/** Boxes with arrows: side by side when there are few, below each other when there are many. */
function Steps({ steps }: { steps: Simple["steps"] }) {
  const wide = steps.length <= 4;
  return (
    <ol className={`my-1.5 flex flex-col ${wide ? "sm:flex-row" : ""}`}>
      {steps.map((s, i) => (
        <li key={i} className={`flex min-w-0 flex-col items-center ${wide ? `sm:flex-row sm:items-start ${i ? "sm:flex-[1_1_24px]" : "sm:flex-[1_1_0px]"}` : ""}`}>
          {i > 0 && (
            <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className={`my-1 flex-none rotate-90 text-dim ${wide ? "sm:mx-0 sm:my-[23px] sm:rotate-0" : ""}`}>
              <path d="M3 12h17M15 7l5 5-5 5" />
            </svg>
          )}
          <div className="flex w-full min-w-0 flex-col gap-1.5 text-center">
            <div className={`flex items-center justify-center rounded-lg border border-edge bg-[#1E1E1E] px-2.5 py-2 text-[15px] leading-[1.35] font-medium wrap-anywhere ${wide ? "min-h-[70px]" : "min-h-12"}`}>{s.label}</div>
            {s.note && <div className="text-[13px] leading-[1.35] text-dim">{s.note}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}

const FROM = { page: "", none: "", picture: "read from the picture", example: "example numbers" };

function Chart({ chart }: { chart: Simple["chart"] }) {
  const top = Math.max(...chart.bars.map((b) => b.value));
  const full = chart.unit === "%" && top <= 100 ? 100 : top;
  // A short unit goes with every number, a long one only in the caption.
  const long = chart.unit.length > 3, unit = long || !chart.unit ? "" : chart.unit === "%" ? "%" : ` ${chart.unit}`;
  const from = FROM[chart.numbers], about = long ? [chart.unit, from].filter(Boolean).join(", ") : capital(from);
  return (
    <figure className="my-1.5 flex flex-col gap-3 text-[15px] leading-[1.4]">
      <figcaption><span className="font-medium">{chart.title}</span>{about && <span className="ml-2 text-dim">{about}</span>}</figcaption>
      <ul className="grid grid-cols-[fit-content(180px)_minmax(0,1fr)_auto] gap-x-4 gap-y-4">
        {chart.bars.map((b, i) => (
          <li key={i} className="col-span-full grid grid-cols-subgrid items-center">
            <span className="wrap-anywhere">{b.label}</span>
            <span aria-hidden="true" className="h-[22px] rounded bg-[#262626]"><span className={`block h-full rounded ${b.value === top ? "bg-ink" : "bg-[#8C8C8C]"}`} style={{ width: `${(b.value / full) * 100}%` }} /></span>
            <span className="text-right font-semibold">{b.value.toLocaleString("en")}{unit}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
