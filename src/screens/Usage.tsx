import { useEffect } from "react";
import { aiTitle, type Ai, type Limit } from "../api";
import { fillBars } from "../motion";
import { RefreshButton } from "../ui";
import { Spinner } from "../waiting";
import { ago, isLow, lowest, readUsage, resetsIn, resetsOn, useUsage, windowName, type Name } from "../usage";

/** Asks for the numbers again. */
const Fresh = ({ name }: { name: Name }) => {
  const u = useUsage()[name];
  return <span className="flex items-center gap-0.5 text-[13px] text-dim"><span role="status">{u.reading ? "Updating" : u.readAt ? ago(u.readAt) : ""}</span><RefreshButton busy={u.reading} label="Refresh usage" onClick={() => readUsage(name)} /></span>;
};

const Left = ({ limit }: { limit: Limit }) => <span className={`font-semibold tabular-nums ${isLow(limit) ? "text-again" : "text-ink"}`}>{limit.left}%</span>;

/** The short version on the bottom line: "Codex 87% week left". Only for the AI in use. */
export function UsageLine({ ai }: { ai: Ai }) {
  const u = useUsage()[ai.name], low = lowest(u.limits, ai.model);
  return <span className="inline-flex items-center gap-1.5">{aiTitle(ai)} {low ? <><Left limit={low} /> {windowName(low).toLowerCase()} left</> : !u.readAt && <Spinner className="size-3!" />}</span>;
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

/** Every limit of the AI in use, with a button to look again. */
export function Remaining({ name, exact }: { name: Name; exact?: boolean }) {
  return (
    <section aria-label="Usage">
      <div className="flex items-center justify-between gap-4"><h3 className={exact ? "text-dim" : "font-semibold"}>Left on your {aiTitle({ name })} plan</h3><Fresh name={name} /></div>
      <div className="pt-1.5 pb-1"><Limits name={name} exact={exact} /></div>
    </section>
  );
}
