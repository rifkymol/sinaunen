import { expect, test } from "vitest";
import { group, type Box } from "./figures";

const W = 600, H = 800;
/** Back to points, rounded, so the numbers are easy to read. */
const points = (...args: [Box[], Box[], Box[]]) => group(...args, W, H).map(([x, y, w, h]) => [x * W, y * H, w * W, h * H].map(Math.round));

test("the bars of a chart become one figure, with the labels around it", () => {
  const bars: Box[] = [[100, 300, 140, 400], [148, 250, 188, 400], [196, 350, 236, 400]];
  const labels: Box[] = [[105, 404, 130, 414], [60, 340, 92, 350], [42, 300, 54, 380]];
  const paragraph: Box[] = [[50, 200, 550, 242], [50, 420, 540, 432]];
  expect(points([], bars, [...labels, ...paragraph])).toEqual([[37, 245, 204, 174]]);
});

test("single lines, small marks and page backgrounds are not figures", () => {
  expect(points([[0, 0, 600, 800]], [[50, 100, 550, 101], [50, 300, 60, 310], [0, 0, 600, 800]], [])).toEqual([]);
});

test("figures keep their order on the page", () => {
  expect(points([[300, 500, 500, 600], [100, 100, 300, 200]], [], [])).toEqual([[95, 95, 210, 110], [295, 495, 210, 110]]);
});
