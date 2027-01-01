import { useEffect } from "react";
import { aiTitle, type Ai, type Limit } from "../api";
import { fillBars } from "../motion";
import { RefreshButton } from "../ui";
import { Spinner } from "../waiting";
import { ago, isLow, lowest, readUsage, resetsIn, resetsOn, useUsage, windowName, type Name } from "../usage";

const Left = ({ limit }: { limit: Limit }) => <span className={`font-semibold tabular-nums ${isLow(limit) ? "text-again" : "text-ink"}`}>{limit.left}%</span>;

export const Refresh = ({ name }: { name: Name }) => <RefreshButton busy={useUsage()[name].reading} label="Refresh usage" onClick={() => readUsage(name)} />;

/** The short version on the bottom line: "Codex 87% week". Only for the AI in use. */
export function UsageLine({ ai }: { ai: Ai }) {
  const u = useUsage()[ai.name], low = lowest(u.limits, ai.model);
  return <>Remaining <span className="ml-3 inline-flex items-center gap-1.5">{aiTitle(ai)} {low ? <><Left limit={low} /> {windowName(low).toLowerCase()}</> : u.readAt ? "unavailable" : <><Spinner className="size-3!" />checking</>}</span></>;
}

function Limits({ name, exact }: { name: Name; exact?: boolean }) {
  const u = useUsage()[name];
  // Bars grow when they appear, and again when new numbers arrive.
  useEffect(() => fillBars(), [name, u.readAt]);
  if (!u.limits.length) {
    return <p className="flex items-center gap-2.5 text-dim">{!u.readAt || u.reading ? <><Spinner />Checking</> : u.problem === "missing" ? `The ${aiTitle({ name })} CLI isn't installed on this computer.` : `${aiTitle({ name })} didn't say how much is left. It may need an update, or you may need to sign in.`}</p>;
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

/** Opens above the bottom line: every limit of the AI in use. */
export function UsagePanel({ name }: { name: Name }) {
  const u = useUsage()[name];
  return (
    <section aria-label="Usage" data-pop="" className="absolute bottom-[calc(100%+8px)] left-4 w-[400px] max-w-[calc(100%-32px)] overflow-hidden rounded-xl border border-[#3A3A3A] bg-[#1A1A1A] text-sm text-ink shadow-2xl">
      <div className="flex items-center justify-between border-b border-line py-0.5 pr-2 pl-4">
        <span className="font-semibold">{aiTitle({ name })}</span>
        <span className="flex items-center gap-0.5 text-[13px] text-dim"><span role="status">{u.reading ? "Updating" : u.readAt ? ago(u.readAt) : ""}</span><Refresh name={name} /></span>
      </div>
      <div className="px-4 pt-3.5 pb-4"><Limits name={name} /></div>
    </section>
  );
}

/** The same numbers in Settings, with the exact times. */
export function UsagePage({ name }: { name: Name }) {
  const u = useUsage()[name];
  useEffect(() => readUsage(name, 60_000), [name]);
  return (
    <>
      <div className="flex items-center justify-between gap-6">
        <h2 className="text-[28px] leading-tight font-semibold tracking-[-0.015em]">Usage</h2>
        <span className="flex items-center gap-0.5 text-[13px] text-dim">{u.readAt > 0 && ago(u.readAt)}<Refresh name={name} /></span>
      </div>
      <p className="mt-1.5 mb-6 text-dim">What's left of your {aiTitle({ name })} plan. Checking this doesn't use any of it.</p>
      <Limits name={name} exact />
    </>
  );
}
