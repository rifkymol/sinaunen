import { useEffect, useState } from "react";
import { aiTitle, api, type Ai, type Found } from "../api";
import { Button } from "../ui";

// Short names that Claude Code accepts. Codex picks a model that fits the learner's plan.
const MODELS: Record<Ai["name"], [string, string][]> = {
  codex: [],
  claude: [["", "Default"], ["haiku", "Haiku"], ["sonnet", "Sonnet"], ["opus", "Opus"]],
};
const EFFORTS: [string, string][] = [["", "Default"], ["low", "Low"], ["medium", "Medium"], ["high", "High"]];
const PLAN = { codex: "ChatGPT plan", claude: "Claude plan" };
const SIGN_IN = { codex: "codex login", claude: "claude auth login" };
const INSTALL = { codex: "developers.openai.com/codex", claude: "code.claude.com" };

export const effortName = (ai: Ai) => (ai.effort ? `${ai.effort} effort` : "");
export const modelName = (ai: Ai) => MODELS[ai.name].find(([value]) => value && value === ai.model)?.[1] ?? "";

const Choice = ({ label, options, value, pick }: { label: string; options: [string, string][]; value: string; pick: (v: string) => void }) => (
  <div role="group" aria-label={label} className="flex flex-wrap items-center gap-x-5">
    <span className="w-14">{label}</span>
    {options.map(([v, name]) => <Button key={v} look="plain" aria-pressed={v === value} onClick={() => pick(v)}>{name}</Button>)}
  </div>
);

/** Choose which AI checks your work. Only programs that are installed and signed in can be chosen. */
export default function AiPicker({ ai, onPick }: { ai: Ai | null; onPick: (ai: Ai) => void }) {
  const [found, setFound] = useState<Found[]>();
  const look = () => {
    setFound(undefined);
    void api.findAi().then(setFound);
  };
  useEffect(look, []);
  const help = found?.filter((f) => !f.installed || !f.signed_in) ?? [];

  return (
    <div className="flex flex-col gap-4">
      <fieldset>
        <legend className="sr-only">AI on this computer</legend>
        {(["codex", "claude"] as const).map((name) => {
          const f = found?.find((x) => x.name === name), ready = !!f?.installed && f.signed_in;
          return (
            <label key={name} className="flex min-h-17 items-center gap-3.5 border-b border-line">
              <input type="radio" name="ai" className="size-4.5 accent-ink" checked={ai?.name === name} disabled={!ready} onChange={() => onPick({ name, model: "", effort: ai?.effort ?? "" })} />
              <span className="font-medium">{aiTitle({ name })}</span>
              <span className="flex-1 text-dim">{PLAN[name]}</span>
              <span className="text-dim">{!found ? "Looking" : ready ? "Ready" : f?.installed ? "Not signed in" : "Not installed"}</span>
            </label>
          );
        })}
      </fieldset>
      {help.length > 0 && (
        <div className="text-dim">
          {help.map((f) => (
            <p key={f.name}>
              {f.installed ? <>To use the {aiTitle(f)} CLI, run <code className="text-ink">{SIGN_IN[f.name]}</code> in a terminal.</> : <>Get the {aiTitle(f)} CLI at {INSTALL[f.name]}.</>}
            </p>
          ))}
          <Button look="link" onClick={look}>Look again</Button>
        </div>
      )}
      {ai && (
        <div>
          {MODELS[ai.name].length > 0 && <Choice label="Model" options={MODELS[ai.name]} value={ai.model} pick={(model) => onPick({ ...ai, model })} />}
          <Choice label="Effort" options={EFFORTS} value={ai.effort} pick={(effort) => onPick({ ...ai, effort })} />
        </div>
      )}
    </div>
  );
}
