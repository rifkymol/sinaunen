import { useEffect, useState } from "react";
import { aiTitle, api, type Ai } from "../api";
import { useApp } from "../app-context";
import { change } from "../motion";
import { readUsage, type Name } from "../usage";
import AiPicker, { effortName, modelName } from "./AiPicker";
import { Refresh, UsageLine, UsagePanel } from "./Usage";

const OLD = 5 * 60_000;

/** Always shows what's left and which AI checks the work. Both open without leaving the screen. */
export default function Footer({ ai }: { ai: Ai }) {
  const { refresh } = useApp();
  const [open, setOpen] = useState<"" | "usage" | "ai">("");
  const [peek, setPeek] = useState<Name>(ai.name);
  const pick = (next: Ai) => void api.setAi(next).then(refresh);
  const toggle = (panel: "usage" | "ai") => {
    if (panel === "usage" && open !== panel) {
      setPeek(ai.name);
      readUsage(60_000);
    }
    change("pop", () => setOpen(open === panel ? "" : panel));
  };
  useEffect(() => {
    const look = () => readUsage(OLD);
    look();
    window.addEventListener("focus", look);
    return () => window.removeEventListener("focus", look);
  }, []);
  // On the window, because the button that had the focus can disappear.
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => e.key === "Escape" && setOpen("");
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);
  return (
    <footer className="sticky bottom-0 z-2 border-t border-line bg-paper px-7 text-[13px] text-dim">
      {open && <div aria-hidden="true" className="fixed inset-0" onClick={() => setOpen("")} />}
      {open === "usage" && <UsagePanel ai={ai} peek={peek} setPeek={setPeek} onPick={pick} />}
      {open === "ai" && (
        <section data-pop="" aria-label="AI, model and effort" className="absolute bottom-[calc(100%+8px)] left-4 w-[440px] max-w-[calc(100%-32px)] rounded-xl border border-[#3A3A3A] bg-[#1A1A1A] px-4 pt-1 pb-3 text-sm text-ink shadow-2xl">
          <AiPicker ai={ai} onPick={pick} />
        </section>
      )}
      <div className="flex flex-wrap items-center gap-x-1">
        <button type="button" title="Show usage" aria-expanded={open === "usage"} className="relative min-h-11 text-left hover:text-ink" onClick={() => toggle("usage")}><UsageLine ai={ai} /></button>
        <Refresh />
        <span aria-hidden="true" className="mr-3.5 ml-2 h-4 w-px bg-[#3A3A3A]" />
        <button type="button" id="choose-ai" title="Change AI, model and effort" aria-expanded={open === "ai"} className="relative min-h-11 hover:text-ink" onClick={() => toggle("ai")}>
          {[aiTitle(ai), modelName(ai), effortName(ai)].filter(Boolean).join(", ")}
        </button>
      </div>
    </footer>
  );
}
