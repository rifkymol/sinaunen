import { useState } from "react";
import { aiTitle, api, type Ai } from "../api";
import { useApp } from "../app-context";
import AiPicker, { effortName, modelName } from "./AiPicker";

/** Always shows which AI checks the work, and lets you change it without leaving the screen. */
export default function Footer({ ai }: { ai: Ai }) {
  const { refresh } = useApp();
  const [open, setOpen] = useState(false);
  const pick = (next: Ai) => void api.setAi(next).then(refresh);
  return (
    <footer className="sticky bottom-0 z-2 border-t border-line bg-paper px-7 text-[13px] text-dim" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      {open && (
        <>
          <div aria-hidden="true" className="fixed inset-0" onClick={() => setOpen(false)} />
          <section aria-label="AI, model and effort" className="absolute bottom-[calc(100%+8px)] left-4 w-[440px] max-w-[calc(100%-32px)] rounded-xl border border-[#3A3A3A] bg-[#1A1A1A] px-4 pt-1 pb-3 text-sm text-ink shadow-2xl">
            <AiPicker ai={ai} onPick={pick} />
          </section>
        </>
      )}
      <button type="button" id="choose-ai" aria-expanded={open} className="relative min-h-11 hover:text-ink" onClick={() => setOpen(!open)}>
        {[aiTitle(ai), modelName(ai), effortName(ai)].filter(Boolean).join(", ")}
      </button>
    </footer>
  );
}
