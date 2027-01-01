// Reading and drawing PDF pages with PDF.js.
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { api } from "./api";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export type Pdf = pdfjs.PDFDocumentProxy;

let open: { course: number; pdf: Promise<Pdf> } | null = null;

/** A new file can get the number of a draft it replaces, so the old PDF has to go first. */
export function forgetPdf() {
  open?.pdf.then((old) => old.loadingTask.destroy()).catch(() => {});
  open = null;
}

/** Opens a course's PDF. Only one stays in memory. */
export function openPdf(course: number): Promise<Pdf> {
  if (open?.course === course) return open.pdf;
  forgetPdf();
  const pdf = api.readFile(course).then(
    (bytes) =>
      pdfjs.getDocument({
        data: new Uint8Array(bytes),
        cMapUrl: "/pdfjs/cmaps/",
        cMapPacked: true,
        standardFontDataUrl: "/pdfjs/standard_fonts/",
        wasmUrl: "/pdfjs/wasm/",
        iccUrl: "/pdfjs/iccs/",
      }).promise,
  );
  open = { course, pdf };
  pdf.catch(() => { if (open?.pdf === pdf) open = null; });
  return pdf;
}

/** Joins words that were split over two lines, so quotes can be found again. */
export const joinLines = (text: string) => text.replace(/(\p{L})[-\u00AD]\n(\p{Ll})/gu, "$1$2").replace(/[ \t]+/g, " ").trim();

/** The text of every page, in order. `onPage` hears how many are done, and can stop the reading by returning false. */
export async function readPages(pdf: Pdf, onPage: (done: number) => boolean): Promise<string[]> {
  const pages: string[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const { items } = await page.getTextContent();
    pages.push(joinLines(items.map((i) => ("str" in i ? i.str + (i.hasEOL ? "\n" : "") : "")).join("")));
    page.cleanup();
    if (!onPage(n)) break;
  }
  return pages;
}

/** One page as a JPEG in base64, sharp enough for the AI to read. */
export async function pagePicture(course: number, n: number): Promise<string> {
  const page = await (await openPdf(course)).getPage(n);
  const plain = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: 1400 / Math.max(plain.width, plain.height) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  await page.render({ canvas, viewport }).promise;
  return canvas.toDataURL("image/jpeg", 0.85).split(",")[1]!;
}
