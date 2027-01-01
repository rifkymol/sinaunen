import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";
import type { Chapter } from "../api";
import { change } from "../motion";
import { openPdf } from "../pdf";
import { Button } from "../ui";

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

/** The pages of one chapter, to read again. */
export function Pages({ course, chapter, start = chapter.first_page }: { course: number; chapter: Chapter; start?: number }) {
  const [page, setPage] = useState(start);
  const turn = (step: number) => change("page", () => setPage(page + step), step * 24, 0);
  return (
    <div className="flex w-full max-w-[640px] flex-col gap-2.5">
      <nav aria-label="Pages" className="flex items-center gap-4 text-dim">
        <Button look="plain" disabled={page <= chapter.first_page} onClick={() => turn(-1)}>Previous</Button>
        <span>Page {page - chapter.first_page + 1} of {chapter.last_page - chapter.first_page + 1}</span>
        <Button look="plain" disabled={page >= chapter.last_page} onClick={() => turn(1)}>Next</Button>
      </nav>
      <PdfPage course={course} page={page} />
    </div>
  );
}
