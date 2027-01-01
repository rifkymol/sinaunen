// What the learner sees while something takes time. The movement is in styles.css, and stops with reduced motion.

const vary = (i: number) => ({ "--i": i }) as React.CSSProperties;

/** Four squares that light up in turn, like the logo. */
export const Loading = () => <span aria-hidden="true" className="wait-squares">{[0, 1, 3, 2].map((i) => <i key={i} style={vary(i)} />)}</span>;

/** For a short wait inside a line of text. */
export const Spinner = ({ className = "" }: { className?: string }) => (
  <svg aria-hidden="true" viewBox="0 0 16 16" className={`size-4 flex-none motion-safe:animate-spin ${className}`} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M8 2a6 6 0 1 1-6 6" /></svg>
);

/** Lines being read one by one, while the AI reads an explanation. */
export const ReadingLines = () => <span aria-hidden="true" className="wait-lines">{[0, 1, 2].map((i) => <i key={i} style={vary(i)} />)}</span>;

const GROUPS = [5, 4, 6, 4, 5], MARKS = 24;

/** Real progress: pages light up as they are read. A long book shares the same 24 marks. */
export const ReadingPages = ({ done, total }: { done: number; total: number }) => {
  const marks = Math.min(total, MARKS);
  return <div aria-hidden="true" className="wait-pages">{Array.from({ length: marks }, (_, i) => <i key={i} className={i < Math.floor((done / total) * marks) ? "read" : ""} />)}</div>;
};

/** A row of pages that parts into chapters, each with its own day. It repeats, because the AI doesn't say how far it is. */
export const Splitting = () => (
  <div aria-hidden="true" className="wait-pages wait-split">
    {GROUPS.map((n, i) => <div key={i} style={vary(i)}><p>{Array.from({ length: n }, (_, k) => <i key={k} className="read" />)}</p><b /></div>)}
  </div>
);
