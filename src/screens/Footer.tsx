import { useEffect, useState } from "react";
import { api, type Ai } from "../api";
import { useApp } from "../app-context";
import { change } from "../motion";
import { effortName, modelName, readModels, useModels } from "../models";
import { readUsage } from "../usage";
import { AiPanel } from "./AiPicker";
import { UpdateLine } from "./Updates";
import { UsageLine } from "./Usage";

const OLD = 5 * 60_000;

/** Always shows what's left and which AI checks the work. One button opens both, without leaving the screen. */
export default function Footer({ ai, calm }: { ai: Ai; calm: boolean }) {
  const { refresh } = useApp();
  const [open, setOpen] = useState(false);
  const models = useModels()[ai.name].list;
  const pick = (next: Ai) => void api.setAi(next).then(refresh);
  const toggle = () => {
    if (!open) readUsage(ai.name, 60_000);
    change("pop", () => setOpen(!open));
  };
  useEffect(() => {
    const look = () => readUsage(ai.name, OLD);
    look();
    readModels(ai.name);
    window.addEventListener("focus", look);
    return () => window.removeEventListener("focus", look);
  }, [ai.name]);
  // On the window, because the button that had the focus can disappear.
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);
  return (
    <footer className="relative z-4 flex flex-none items-center justify-between gap-6 border-t border-line bg-paper px-6 text-[13px] text-dim">
      {open && <div aria-hidden="true" className="fixed inset-0" onClick={() => setOpen(false)} />}
      {open && <AiPanel ai={ai} onPick={pick} />}
      <button type="button" id="choose-ai" title="AI and usage" aria-expanded={open} className="relative flex min-h-10 items-center gap-3.5 text-left hover:text-ink" onClick={toggle}>
        <UsageLine ai={ai} />
        <span aria-hidden="true" className="h-4 w-px bg-[#3A3A3A]" />
        <span>{[modelName(ai, models) || "Default model", effortName(ai)].filter(Boolean).join(", ")}</span>
      </button>
      {calm && <UpdateLine />}
    </footer>
  );
}
