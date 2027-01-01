import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";
import { api, type Chapter } from "../api";
import { useApp } from "../app-context";
import { change } from "../motion";
import { openPdf } from "../pdf";
import { Button } from "../ui";
import SimplePage from "./SimplePage";

const WIDTH = 640;

type Props = { course: number; page: number; scale?: number; dark?: boolean };

/** One page of the learner's own material. */
export default function BookPage(props: Props) {
  const { data } = useApp();
  return data.courses.find((c) => c.id === props.course)?.sheets ? <Sheet {...props} /> : <PdfPage {...props} />;
}

/** A page from a Word or Markdown file. The HTML was cleaned when the file was added. */
function Sheet({ course, page, scale = 100, dark = false }: Props) {
  const [found, setFound] = useState<{ page: number; html: string | null }>();
  useEffect(() => {
    let gone = false;
    const show = (html: string | null) => { if (!gone) setFound({ page, html }); };
    api.sheet(course, page).then(show, () => show(null));
    return () => { gone = true; };
  }, [course, page]);

  const html = found?.page === page ? found.html : "";
  if (html === null) return <p role="alert">This page couldn't be shown.</p>;
  return (
    <div className="overflow-x-auto">
      <div data-page="" role="document" aria-label={`Page ${page}`} className={`sheet mx-auto ${dark ? "sheet-dark" : ""}`} style={{ width: WIDTH, maxWidth: scale > 100 ? undefined : "100%", zoom: scale / 100 }} dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}

/** One page exactly as it is in the PDF, images included. */
function PdfPage({ course, page, scale = 100, dark = false }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [problem, setProblem] = useState(false);
  const [shape, setShape] = useState(1.4);
  const [drawn, setDrawn] = useState(false);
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
      if (!gone) setDrawn(true);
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
      <canvas ref={canvas} data-page="" role="img" aria-label={`Page ${page} of the PDF`} aria-busy={!drawn} className={`mx-auto block bg-white ${drawn ? "" : "wait-page"}`}
        style={{ width, height: width * shape, filter: dark ? "invert(0.9) hue-rotate(180deg)" : undefined }} />
    </div>
  );
}

/** Switches between the page itself and an easier explanation of it. */
export const SimplifyButton = ({ on, set }: { on: boolean; set: (on: boolean) => void }) => (
  <button type="button" onClick={() => change("page", () => set(!on), on ? -24 : 24, 0)} className="min-h-9 rounded-md border border-edge px-4 font-medium text-ink">{on ? "Back to original" : "Simplify"}</button>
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
      {simple ? <SimplePage key={page} course={course} page={page} /> : <BookPage course={course} page={page} />}
    </div>
  );
}
