// Finds the pictures and drawings on a PDF page, so they can be shown next to an explanation exactly as they are.
import type { PageViewport, PDFPageProxy } from "pdfjs-dist";

/** left, top, right, bottom. Measured from the top left of the page. */
export type Box = [number, number, number, number];
/** left, top, width and height as parts of the page, from 0 to 1. */
export type Area = [number, number, number, number];
type Matrix = [number, number, number, number, number, number];
type Text = { str: string; transform: number[]; width: number; height: number };

const NEAR = 10, MOST = 6;

const multiply = (a: Matrix, b: ArrayLike<number>): Matrix => [
  a[0] * b[0]! + a[2] * b[1]!, a[1] * b[0]! + a[3] * b[1]!,
  a[0] * b[2]! + a[2] * b[3]!, a[1] * b[2]! + a[3] * b[3]!,
  a[0] * b[4]! + a[2] * b[5]! + a[4], a[1] * b[4]! + a[3] * b[5]! + a[5],
];
const place = (m: Matrix, [x0, y0, x1, y1]: ArrayLike<number> & Iterable<number>): Box => {
  const xs = [x0!, x1!].flatMap((x) => [y0!, y1!].map((y) => m[0] * x + m[2] * y + m[4]));
  const ys = [x0!, x1!].flatMap((x) => [y0!, y1!].map((y) => m[1] * x + m[3] * y + m[5]));
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
const touch = (a: Box, b: Box, gap: number) => a[0] - gap <= b[2] && b[0] - gap <= a[2] && a[1] - gap <= b[3] && b[1] - gap <= a[3];
const join = (a: Box, b: Box): Box => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];

/** Words on the same line become one box. A wide gap starts a new one, so the labels of a chart stay apart. */
function lines(words: Box[]): Box[] {
  const out: Box[] = [];
  for (const w of words) {
    const last = out.at(-1), high = w[3] - w[1];
    if (last && Math.abs(last[3] - w[3]) < high * 0.5 && w[0] - last[2] < high * 1.2 && w[0] > last[0] - 1) out[out.length - 1] = join(last, w);
    else out.push(w);
  }
  return out;
}

/** Puts pieces that belong together in one figure, with the labels around it. Small bits and page backgrounds are left out. */
export function group(pictures: Box[], strokes: Box[], words: Box[], width: number, height: number): Area[] {
  const page = width * height, size = (b: Box) => (b[2] - b[0]) * (b[3] - b[1]);
  let found = [...pictures.map((box) => ({ box, parts: 3 })), ...strokes.map((box) => ({ box, parts: 1 }))].filter((f) => size(f.box) < page * 0.8);
  for (let merged = true; merged; ) {
    merged = false;
    const next: typeof found = [];
    for (const f of found) {
      const other = next.find((o) => touch(o.box, f.box, NEAR));
      if (!other) next.push(f);
      else {
        other.box = join(other.box, f.box);
        other.parts += f.parts;
        merged = true;
      }
    }
    found = next;
  }
  const text = lines(words);
  return found
    .filter(({ box, parts }) => parts >= 3 && box[2] - box[0] >= 60 && box[3] - box[1] >= 36 && size(box) < page * 0.8)
    .map(({ box }) => {
      // Labels sit close to a drawing and are short. Lines of a paragraph are not.
      const inside = (t: Box) => t[0] >= box[0] && t[2] <= box[2] && t[1] >= box[1] && t[3] <= box[3];
      const labels = (b: Box) => text.filter((t) => touch(b, t, NEAR) && (t[2] - t[0] < width * 0.35 || inside(t))).reduce(join, b);
      // Twice, because the name of an axis comes after its numbers.
      const b = labels(labels(box)), pad = 5;
      return [Math.max(0, b[0] - pad), Math.max(0, b[1] - pad), Math.min(width, b[2] + pad), Math.min(height, b[3] + pad)] as Box;
    })
    .sort((a, b) => a[1] - b[1] || a[0] - b[0])
    .slice(0, MOST)
    .map((b) => [b[0] / width, b[1] / height, (b[2] - b[0]) / width, (b[3] - b[1]) / height]);
}

/** Follows the drawing steps of a page and notes where each picture and line ends up. */
export async function findFigures(page: PDFPageProxy, view: PageViewport, OPS: Record<string, number>): Promise<Area[]> {
  const [{ fnArray, argsArray }, { items }] = await Promise.all([page.getOperatorList(), page.getTextContent()]);
  const pictures: Box[] = [], strokes: Box[] = [], saved: { at: Matrix; white: boolean }[] = [];
  const images = [OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject];
  const fills = [OPS.fill, OPS.eoFill], unseen = [OPS.endPath, OPS.clip, OPS.eoClip];
  let at = view.transform as Matrix, white = false, notes = 0;
  fnArray.forEach((fn, i) => {
    const args = argsArray[i];
    if (fn === OPS.beginAnnotation) notes++;
    else if (fn === OPS.endAnnotation) notes--;
    else if (fn === OPS.save || fn === OPS.paintFormXObjectBegin) {
      saved.push({ at, white });
      if (fn !== OPS.save && args?.[0]) at = multiply(at, args[0]);
    } else if (fn === OPS.restore || fn === OPS.paintFormXObjectEnd) ({ at, white } = saved.pop() ?? { at, white });
    else if (fn === OPS.transform) at = multiply(at, args);
    else if (fn === OPS.setFillRGBColor) white = String(args[0]).toLowerCase() === "#ffffff";
    else if (notes) return;
    else if (images.includes(fn)) pictures.push(place(at, [0, 0, 1, 1]));
    else if (fn === OPS.constructPath && args[2] && !unseen.includes(args[0]) && !(white && fills.includes(args[0]))) strokes.push(place(at, args[2]));
  });
  const words = (items as Partial<Text>[]).flatMap((t) => {
    if (!t.str?.trim() || !t.transform) return [];
    // Text can also be turned, such as the name of an upright axis.
    const [a, b, , , x, y] = t.transform as Matrix, size = Math.hypot(a, b) || 1;
    const turned: Matrix = [a / size, b / size, -b / size, a / size, x, y];
    return [place(multiply(view.transform as Matrix, turned), [0, t.height! * -0.2, t.width!, t.height! * 0.8])];
  });
  const small = pictures.filter((b) => b[2] - b[0] >= 24 && b[3] - b[1] >= 24);
  return group(small, strokes, words, view.width, view.height);
}
