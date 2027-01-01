import type { Attempt, Chapter, Status, Verdict } from "../api";
import { plural, Square } from "../ui";

export const needsWork = (v: Verdict) => v.status === "wrong" || (v.required && v.status !== "covered");
export const KIND: Record<Status, string> = { wrong: "Doesn't match the chapter", partial: "Almost there", missing: "Not explained yet", covered: "" };

/** What to work on, from the last try. While reading, each idea leads to its page. While explaining, the book stays closed. */
export default function Feedback({ attempt, chapter, page, onPage }: { attempt: Attempt; chapter: Chapter; page?: number; onPage?: (page: number) => void }) {
  const weak = attempt.results.filter(needsWork), clear = attempt.results.filter((v) => v.status === "covered").length;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[13px] text-dim">{onPage ? "From your last try. Focus on these while you read." : "From your last try."}</p>
      <ul className="-mx-3 flex flex-col gap-1">
        {weak.map((v) => {
          const here = v.page === page;
          const inside = (
            <>
              <Square status={v.status} className="mt-1.5" />
              <span className="flex min-w-0 flex-col">
                <span className="text-dim">{KIND[v.status]}</span>
                <span>{v.hint}</span>
                {v.quote && <span className="text-dim">You wrote: "{v.quote}"</span>}
                {onPage && <span className={`mt-1 text-dim ${here ? "" : "underline decoration-edge underline-offset-4"}`}>{here ? "You're on this page" : `Go to page ${v.page - chapter.first_page + 1}`}</span>}
              </span>
            </>
          );
          const look = `flex w-full gap-3 rounded-lg px-3 py-2.5 text-left ${here ? "bg-pick" : ""}`;
          return <li key={v.id}>{onPage ? <button type="button" aria-current={here || undefined} className={`${look} ${here ? "" : "hover:bg-[#1B1B1B]"}`} onClick={() => !here && onPage(v.page)}>{inside}</button> : <div className={look}>{inside}</div>}</li>;
        })}
      </ul>
      {clear > 0 && <p className="text-[13px] text-dim">{plural(clear, "other idea")} {clear === 1 ? "is" : "are"} already clear.</p>}
    </div>
  );
}
