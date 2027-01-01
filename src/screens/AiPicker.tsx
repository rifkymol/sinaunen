import { useEffect, useState } from "react";
import { aiTitle, type Ai, type Found } from "../api";
import { choose, current, effortTitle, findAi, readModels, useModels } from "../models";
import { Button, RefreshButton } from "../ui";
import { Spinner } from "../waiting";
import { Remaining } from "./Usage";

type Pick = (ai: Ai) => void;
const NAMES: Ai["name"][] = ["codex", "claude"];
const PLAN = { codex: "ChatGPT plan", claude: "Claude plan" };
const SIGN_IN = { codex: "codex login", claude: "claude auth login" };
const INSTALL = { codex: "developers.openai.com/codex", claude: "code.claude.com" };
const ready = (f?: Found) => !!f?.installed && f.signed_in;

const Help = ({ f }: { f: Found }) => (
  <p>{f.installed ? <>To use the {aiTitle(f)} CLI, run <code className="text-ink">{SIGN_IN[f.name]}</code> in a terminal.</> : <>Get the {aiTitle(f)} CLI at {INSTALL[f.name]}.</>}</p>
);

/** The models of one AI, as the program itself lists them. Choosing one also switches to that AI. */
function ModelList({ name, ai, onPick }: { name: Ai["name"]; ai: Ai; onPick: Pick }) {
  const { list, reading, failed } = useModels()[name];
  useEffect(() => readModels(name), [name]);
  const used = name === ai.name ? current(ai, list) : undefined;
  if (!list.length) return <p role="status" className="flex items-center gap-2.5 px-3 py-3 text-dim">{failed && !reading ? `${aiTitle({ name })} didn't say which models it has. It may need an update.` : <><Spinner />Looking for models</>}</p>;
  return list.map((m) => (
    <button key={m.id} type="button" aria-pressed={m === used} className={`flex min-h-10 w-full items-center gap-2 rounded-md px-3 text-left ${m === used ? "bg-[#333]" : "hover:bg-pick"}`} onClick={() => onPick(choose(name, m, ai.effort))}>
      <span className="font-medium">{m.name}</span>
      {m.is_default && <span className="text-[13px] text-dim">Default</span>}
      {m === used && <svg aria-hidden="true" viewBox="0 0 16 16" className="ml-auto size-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 8.5l3.2 3.2L13 5" /></svg>}
    </button>
  ));
}

function Effort({ ai, onPick }: { ai: Ai; onPick: Pick }) {
  const model = current(ai, useModels()[ai.name].list), known = model?.efforts ?? [];
  // Follows the hand at once, also while the last choice is still being saved.
  const [effort, setEffort] = useState(ai.effort);
  useEffect(() => setEffort(ai.effort), [ai.effort, ai.name, ai.model]);
  if (known.length < 2) return null;
  const at = known.indexOf(effort || model!.default_effort), i = at < 0 ? Math.floor((known.length - 1) / 2) : at, last = known.length - 1;
  const pick = (next = "") => {
    setEffort(next);
    if (next !== effort) onPick({ ...ai, effort: next });
  };
  const place = (n: number) => `calc(12px + ${n / last} * (100% - 24px))`;
  return (
    <div className="flex min-h-13 items-center gap-4">
      <span className="w-20 font-medium">{effortTitle(effort)}</span>
      <span className="relative h-6 w-44 flex-none rounded-full bg-[#333] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink">
        <span aria-hidden="true" className={`absolute inset-y-0 left-0 rounded-full transition-[width] duration-150 ${effort ? "bg-ink" : "bg-edge"}`} style={{ width: `calc(24px + ${i / last} * (100% - 24px))` }} />
        {known.map((e, n) => <span key={e} aria-hidden="true" className={`absolute top-1/2 size-1 -translate-1/2 rounded-full ${n < i ? "bg-paper" : "bg-dim"}`} style={{ left: place(n) }} />)}
        <span aria-hidden="true" className={`absolute top-1/2 size-6 -translate-1/2 rounded-full border-2 bg-paper transition-[left] duration-150 ${effort ? "border-ink" : "border-edge"}`} style={{ left: place(i) }} />
        <input type="range" aria-label="Effort" aria-valuetext={effortTitle(effort)} min={0} max={last} step={1} value={i} className="absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0"
          onChange={(e) => pick(known[Number(e.target.value)])} onClick={() => pick(known[i])} />
      </span>
      {effort && <Button look="link" className="ml-auto" onClick={() => pick("")}>Use default</Button>}
    </div>
  );
}

/** Opens above the bottom line: what's left, then the AIs with their models, and the effort below. */
export function AiPanel({ ai, onPick }: { ai: Ai; onPick: Pick }) {
  const all = useModels(), [peek, setPeek] = useState(ai.name);
  const f = all.found?.find((x) => x.name === peek);
  useEffect(() => findAi(), []);
  return (
    <section data-pop="" aria-label="AI and usage" className="absolute bottom-[calc(100%+8px)] left-4 max-h-[calc(100vh-100px)] w-[460px] max-w-[calc(100%-32px)] overflow-x-hidden overflow-y-auto rounded-xl border border-[#3A3A3A] bg-[#1A1A1A] text-sm text-ink shadow-2xl">
      <div className="border-b border-line pt-0.5 pr-4 pb-3 pl-4"><Remaining name={ai.name} /></div>
      <div className="flex items-center justify-between border-b border-line py-0.5 pr-2 pl-4">
        <h3 className="font-semibold">Model</h3>
        <RefreshButton busy={all[peek].reading} label="Refresh models" onClick={() => { findAi(true); readModels(peek, true); }} />
      </div>
      <div className="flex">
        <div role="group" aria-label="AI" className="flex w-32 flex-none flex-col gap-0.5 border-r border-line p-2">
          {NAMES.map((name) => <button key={name} type="button" aria-pressed={name === peek} className={`min-h-10 rounded-md px-2.5 text-left ${name === peek ? "bg-pick font-medium" : "text-dim hover:text-ink"}`} onClick={() => setPeek(name)}>{aiTitle({ name })}</button>)}
        </div>
        <div className="h-[212px] min-w-0 flex-1 overflow-y-auto p-2">
          {peek === ai.name || ready(f) ? <ModelList name={peek} ai={ai} onPick={onPick} /> : <div className="px-3 py-3 text-dim">{f ? <Help f={f} /> : all.found ? "Not found." : <span className="flex items-center gap-2.5"><Spinner />Looking</span>}</div>}
        </div>
      </div>
      <div className="border-t border-line px-4"><Effort ai={ai} onPick={onPick} /></div>
    </section>
  );
}

/** Choose which AI checks your work. Only programs that are installed and signed in can be chosen. */
export default function AiPicker({ ai, onPick }: { ai: Ai | null; onPick: Pick }) {
  const { found } = useModels();
  useEffect(() => findAi(), []);
  const help = found?.filter((f) => !ready(f)) ?? [];
  return (
    <div className="flex flex-col gap-4">
      <fieldset>
        <legend className="sr-only">AI on this computer</legend>
        {NAMES.map((name) => {
          const f = found?.find((x) => x.name === name);
          return (
            <label key={name} className="flex min-h-17 items-center gap-3.5 border-b border-line">
              <input type="radio" name="ai" className="size-4.5 accent-ink" checked={ai?.name === name} disabled={!ready(f)} onChange={() => onPick({ name, model: "", effort: ai?.effort ?? "" })} />
              <span className="font-medium">{aiTitle({ name })}</span>
              <span className="flex-1 text-dim">{PLAN[name]}</span>
              <span className="flex items-center gap-2.5 text-dim">{!found ? <><Spinner />Looking</> : ready(f) ? "Ready" : f?.installed ? "Not signed in" : "Not installed"}</span>
            </label>
          );
        })}
      </fieldset>
      {help.length > 0 && (
        <div className="text-dim">
          {help.map((f) => <Help key={f.name} f={f} />)}
          <Button look="link" onClick={() => findAi(true)}>Look again</Button>
        </div>
      )}
      {ai && (
        <div className="flex flex-col gap-7 pt-3">
          <Remaining name={ai.name} exact />
          <section aria-label="Model" className="flex flex-col gap-1"><h3 className="text-dim">Model</h3><div className="-mx-3"><ModelList name={ai.name} ai={ai} onPick={onPick} /></div></section>
          <section aria-label="Effort"><h3 className="text-dim">Effort</h3><Effort ai={ai} onPick={onPick} /></section>
        </div>
      )}
    </div>
  );
}
