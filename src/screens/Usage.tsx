import { useEffect, type ReactNode } from "react";
import { aiTitle, type Ai, type Limit } from "../api";
import { fillBars } from "../motion";
import { Button } from "../ui";
import { ago, isLow, lowest, readUsage, resetsIn, resetsOn, useUsage, windowName, type Name } from "../usage";
import { effortName, modelName } from "./AiPicker";

const NAMES: Name[] = ["codex", "claude"];
const settings = (ai: Ai) => [modelName(ai) || "Default model", effortName(ai) || "default effort"].join(", ");
const Left = ({ limit }: { limit: Limit }) => <span className={`font-semibold tabular-nums ${isLow(limit) ? "text-again" : "text-ink"}`}>{limit.left}%</span>;

export const Refresh = () => {
  const reading = Object.values(useUsage()).some((u) => u.reading);
  return (
    <button type="button" aria-label="Refresh" title="Refresh" disabled={reading} className="relative flex h-11 w-8 flex-none items-center justify-center text-dim hover:text-ink" onClick={() => readUsage()}>
      <svg aria-hidden="true" viewBox="0 0 16 16" className={`size-[15px] ${reading ? "motion-safe:animate-spin" : ""}`} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M13.5 6.5A5.7 5.7 0 0 0 3.2 5M2.5 9.5A5.7 5.7 0 0 0 12.8 11M3 2.2V5h2.8M13 13.8V11h-2.8" />
      </svg>
    </button>
  );
};

/** The short version on the bottom line: "Codex 87%". */
export function UsageLine({ ai }: { ai: Ai }) {
  const usage = useUsage();
  const shown = NAMES.filter((name) => name === ai.name || usage[name].limits.length);
  return (
    <span className="flex flex-wrap gap-x-4.5">
      <span>Remaining</span>
      {shown.map((name) => {
        const low = lowest(usage[name].limits, name === ai.name ? ai.model : ""), u = usage[name];
        return <span key={name}>{aiTitle({ name })} {low ? <><Left limit={low} /> {windowName(low).toLowerCase()}</> : u.readAt ? "unavailable" : "checking"}</span>;
      })}
    </span>
  );
}

function Limits({ name, exact }: { name: Name; exact?: boolean }) {
  const u = useUsage()[name];
  // Bars grow when they appear, and again when new numbers arrive.
  useEffect(() => fillBars(), [name, u.readAt]);
  if (!u.limits.length) {
    return <p className="text-dim">{!u.readAt || u.reading ? "Checking." : u.problem === "missing" ? `The ${aiTitle({ name })} CLI isn't installed on this computer.` : `${aiTitle({ name })} didn't say how much is left. It may need an update, or you may need to sign in.`}</p>;
  }
  return (
    <div className="flex flex-col gap-3.5">
      {u.limits.map((l) => (
        <div key={`${l.minutes} ${l.model}`} className="flex flex-col gap-1.5">
          <div className="flex justify-between gap-4">
            <span><span className="font-semibold">{windowName(l)}{l.model && `, ${l.model}`}</span> <span className="ml-1 text-dim">{resetsIn(l)}{exact && l.resets_at ? `, ${resetsOn(l)}` : ""}</span></span>
            <Left limit={l} />
          </div>
          <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-line">
            <div data-fill="" className={`h-full origin-left rounded-full ${isLow(l) ? "bg-again" : "bg-passed"}`} style={{ width: `${l.left}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function Use({ name, ai, onPick }: { name: Name; ai: Ai; onPick: (ai: Ai) => void }) {
  const ready = useUsage()[name].limits.length > 0;
  return name === ai.name ? <span className="text-dim">Checks your work</span>
    : ready ? <Button look="outline" className="min-h-9! px-3.5!" onClick={() => onPick({ name, model: "", effort: ai.effort })}>Use this AI</Button> : null;
}

const Card = ({ label, children }: { label: string; children: ReactNode }) => (
  <section aria-label={label} data-pop="" className="w-[400px] max-w-full overflow-hidden rounded-xl border border-[#3A3A3A] bg-[#1A1A1A] text-sm text-ink shadow-2xl">{children}</section>
);

/** Opens above the bottom line: every AI on the left, the limits of one on the right. */
export function UsagePanel({ ai, peek, setPeek, onPick }: { ai: Ai; peek: Name; setPeek: (name: Name) => void; onPick: (ai: Ai) => void }) {
  const usage = useUsage(), u = usage[peek];
  return (
    <div className="absolute bottom-[calc(100%+8px)] left-4 flex max-w-[calc(100%-32px)] flex-wrap items-end gap-2">
      <Card label="Usage">
        <div className="flex min-h-11 items-center border-b border-line px-4"><span className="font-semibold">Usage</span></div>
        {NAMES.filter((name) => usage[name].problem !== "missing" || name === ai.name).map((name) => {
          const low = lowest(usage[name].limits, name === ai.name ? ai.model : "");
          return (
            <button key={name} type="button" aria-pressed={name === peek} className={`flex min-h-12 w-full items-center justify-between gap-3 px-4 text-left ${name === peek ? "bg-[#333]" : "hover:bg-pick"}`} onClick={() => setPeek(name)}>
              <span className="font-semibold">{aiTitle({ name })}</span>
              <span className="text-[13px] text-dim">{low ? <>{windowName(low)}, {resetsIn(low)} <span className="ml-2 inline-block w-10 text-right text-sm"><Left limit={low} /></span></> : usage[name].readAt ? "Unavailable" : "Checking"}</span>
            </button>
          );
        })}
      </Card>
      <Card label={`${aiTitle({ name: peek })} limits`}>
        <div className="flex items-center justify-between py-0.5 pr-2 pl-4">
          <span className="font-semibold">{aiTitle({ name: peek })}</span>
          <span className="flex items-center gap-0.5 text-[13px] text-dim"><span role="status">{u.reading ? "Updating" : u.readAt ? ago(u.readAt) : ""}</span><Refresh /></span>
        </div>
        <div className="mx-2 mb-2 rounded-[10px] border border-line px-3 pt-3.5 pb-4"><Limits name={peek} /></div>
        {(peek === ai.name || u.limits.length > 0) && (
          <div className="flex min-h-13 items-center justify-between gap-4 border-t border-line px-4">
            <span>{peek === ai.name ? settings(ai) : ""}</span>
            <Use name={peek} ai={ai} onPick={onPick} />
          </div>
        )}
      </Card>
    </div>
  );
}

/** The same numbers in Settings, with the exact times. */
export function UsagePage({ ai, onPick }: { ai: Ai; onPick: (ai: Ai) => void }) {
  const usage = useUsage(), times = NAMES.map((n) => usage[n].readAt).filter(Boolean);
  useEffect(() => readUsage(60_000), []);
  return (
    <>
      <div className="flex items-center justify-between gap-6">
        <h2 className="text-[28px] leading-tight font-semibold tracking-[-0.015em]">Usage</h2>
        <span className="flex items-center gap-0.5 text-[13px] text-dim">{times.length > 0 && ago(Math.min(...times))}<Refresh /></span>
      </div>
      <p className="mt-1.5 mb-4 text-dim">What's left of your own plans. Checking this doesn't use any of it.</p>
      {NAMES.map((name) => (
        <section key={name} aria-label={aiTitle({ name })} className="flex flex-col gap-3 border-b border-line py-5">
          <div className="flex min-h-9 items-center justify-between gap-4"><h3 className="font-semibold">{aiTitle({ name })}</h3><Use name={name} ai={ai} onPick={onPick} /></div>
          <Limits name={name} exact />
        </section>
      ))}
    </>
  );
}
