import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";
import { openPdf } from "../pdf";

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
