import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";
import type { Chapter } from "../api";
import { change } from "../motion";
import { openPdf } from "../pdf";
import { Button } from "../ui";
import SimplePage from "./SimplePage";

const WIDTH = 640;

/** One page exactly as it is in the PDF, images included. */
export default function PdfPage({ course, page, scale = 100, dark = false }: { course: number; page: number; scale?: number; dark?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [problem, setProblem] = useState(false);
  const [shape, setShape] = useState(1.4);
  const width = (WIDTH * scale) / 100;

  useEffect(() => {
    let task: RenderTask | undefined, gone = false;
    const draw = async (pdf: PDFDocumentProxy) => {
      const p = await pdf.getPage(page);
      if (gone || !canvas.current) return;
      const plain = p.getViewport({ scale: 1 }), sharp = Math.min(window.devicePixelRatio || 1, 3);
      const viewport = p.getViewport({ scale: (width / plain.width) * sharp });
      setShape(plain.height / plain.width);
      canvas.current.width = Math.floor(viewport.width);
      canvas.current.height = Math.floor(viewport.height);
      task = p.render({ canvas: canvas.current, viewport });
      await task.promise;
    };
    setProblem(false);
    openPdf(course).then(draw).catch((e: unknown) => {
      if (!gone && (e as Error)?.name !== "RenderingCancelledException") setProblem(true);
    });
    return () => {
      gone = true;
      task?.cancel();
    };
  }, [course, page, width]);

  if (problem) return <p role="alert">This page couldn't be shown.</p>;
  return (
    <div className="overflow-x-auto">
      <canvas ref={canvas} data-page="" role="img" aria-label={`Page ${page} of the PDF`} className="mx-auto block bg-white"
        style={{ width, height: width * shape, filter: dark ? "invert(0.9) hue-rotate(180deg)" : undefined }} />
    </div>
  );
}

/** Switches between the page itself and an easier explanation of it. */
export const SimplifyButton = ({ on, set }: { on: boolean; set: (on: boolean) => void }) => (
  <button type="button" onClick={() => change("page", () => set(!on), on ? -24 : 24, 0)} className="min-h-9 rounded-md border border-edge px-4 font-medium text-ink">{on ? "Back to PDF" : "Simplify"}</button>
);

/** The pages of one chapter, to read again. */
export function Pages({ course, chapter, start = chapter.first_page }: { course: number; chapter: Chapter; start?: number }) {
  const [page, setPage] = useState(start);
  const [simple, setSimple] = useState(false);
  const turn = (step: number) => change("page", () => { setSimple(false); setPage(page + step); }, step * 24, 0);
  return (
    <div className="flex w-full max-w-[640px] flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-5 text-dim">
        <nav aria-label="Pages" className="flex items-center gap-4">
          <Button look="plain" disabled={page <= chapter.first_page} onClick={() => turn(-1)}>Previous</Button>
          <span>Page {page - chapter.first_page + 1} of {chapter.last_page - chapter.first_page + 1}</span>
          <Button look="plain" disabled={page >= chapter.last_page} onClick={() => turn(1)}>Next</Button>
        </nav>
        <SimplifyButton on={simple} set={setSimple} />
      </div>
      {simple ? <SimplePage key={page} course={course} page={page} /> : <PdfPage course={course} page={page} />}
    </div>
  );
}
