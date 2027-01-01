// Small pieces shared by every screen.
import type { ComponentProps, ReactNode } from "react";
import type { Status } from "./api";

type ButtonProps = ComponentProps<"button"> & { look?: "primary" | "outline" | "plain" | "link"; big?: boolean };

const LOOKS = {
  primary: "rounded-md bg-ink px-5 font-medium text-paper disabled:bg-pick disabled:text-dim",
  outline: "rounded-md border border-edge px-5 font-medium",
  plain: "text-dim hover:text-ink aria-pressed:text-ink disabled:text-edge",
  link: "text-dim underline decoration-edge underline-offset-4 hover:text-ink",
};

export function Button({ look = "primary", big, className = "", ...rest }: ButtonProps) {
  return <button type="button" {...rest} className={`${big ? "min-h-13 px-7! text-[17px]" : "min-h-11"} transition-colors duration-150 ${LOOKS[look]} ${className}`} />;
}

export const RefreshButton = ({ busy, label = "Refresh", onClick }: { busy: boolean; label?: string; onClick: () => void }) => (
  <button type="button" aria-label={label} title={label} disabled={busy} className="relative flex h-11 w-8 flex-none items-center justify-center text-dim hover:text-ink" onClick={onClick}>
    <svg aria-hidden="true" viewBox="0 0 16 16" className={`size-[15px] ${busy ? "motion-safe:animate-spin" : ""}`} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M13.5 6.5A5.7 5.7 0 0 0 3.2 5M2.5 9.5A5.7 5.7 0 0 0 12.8 11M3 2.2V5h2.8M13 13.8V11h-2.8" />
    </svg>
  </button>
);

const FILL: Record<Status, string> = { covered: "bg-passed", partial: "bg-again", wrong: "bg-missed", missing: "shadow-[inset_0_0_0_1px_var(--color-edge)]" };

export const Square = ({ status, className = "" }: { status: Status; className?: string }) => (
  <span aria-hidden="true" className={`size-[11px] flex-none rounded-[2px] ${FILL[status]} ${className}`} />
);

export const BigSquare = ({ status }: { status: Status | "waiting" }) => (
  <span data-mark="" className={`size-5 rounded ${status === "waiting" ? "bg-edge" : FILL[status]}`} />
);

/** The top of every screen. It is also the edge you move the window with, and it leaves room for the window buttons. */
export const Header = ({ children, right }: { children?: ReactNode; right?: ReactNode }) => (
  <header data-tauri-drag-region="" className="bar flex min-h-9 flex-none items-center justify-between gap-x-6 px-7">
    {children}
    {right}
  </header>
);

/** Everything below the top scrolls here, so the top and the menu stay in place. */
export const Scroll = ({ children }: { children: ReactNode }) => <div data-scroll="" className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto">{children}</div>;

export const Page = ({ width, className = "", children }: { width: string; className?: string; children: ReactNode }) => (
  <Scroll><main className={`mx-auto box-border flex min-h-full w-full flex-col px-7 pb-14 ${width} ${className}`}>{children}</main></Scroll>
);

export const Title = ({ children, hero }: { children: ReactNode; hero?: boolean }) => (
  <h1 {...(hero ? { "data-hero": "" } : {})} className="text-[28px] leading-tight font-semibold tracking-[-0.015em]">{children}</h1>
);

export const Problem = ({ children }: { children: ReactNode }) => (children ? <p role="alert">{children}</p> : null);

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
export const word = (n: number) => WORDS[n] ?? String(n);
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
