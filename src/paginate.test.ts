import { expect, test } from "vitest";
import { paginate, order, type Block } from "./paginate";

const text = (name: string, length = 600): Block => ({ html: `<p>${name}</p>`, text: name.padEnd(length, "."), level: 0, pictures: 0 });
const heading = (name: string, level = 1): Block => ({ html: `<h${level}>${name}</h${level}>`, text: name, level, pictures: 0 });
const look = (blocks: Block[]) => paginate(blocks).map((p) => p.html.replace(/<[^>]+>/g, "").split("\n").join(" "));

test("a page holds about one printed page", () => {
  expect(look([text("a"), text("b"), text("c"), text("d")])).toEqual(["a b c", "d"]);
  expect(look([text("a"), { ...text("b"), pictures: 2 }, text("c")])).toEqual(["a", "b", "c"]);
  expect(look([text("long", 9000), text("b")])).toEqual(["long", "b"]);
  expect(paginate([])).toEqual([]);
});

test("a big heading starts a new page, unless the page just began", () => {
  expect(look([heading("One"), text("a"), text("b"), heading("Two"), text("c")])).toEqual(["One a b", "Two c"]);
  expect(look([text("a", 900), heading("Two", 2), text("b", 300)])).toEqual(["a Two b"]);
  expect(look([text("a", 1400), heading("Two", 2), text("b", 300)])).toEqual(["a", "Two b"]);
  expect(look([text("a", 100), heading("One"), text("b")])).toEqual(["a One b"]);
  expect(look([text("a"), text("b"), heading("Small", 3), text("c", 300)])).toEqual(["a b Small c"]);
});

test("headings are never left alone at the bottom", () => {
  expect(look([text("a"), text("b", 1000), heading("Two", 3), heading("Two point one", 4), text("c")])).toEqual(["a b", "Two Two point one c"]);
});

test("the page on screen comes first, then the next ones, then the earlier ones", () => {
  expect(order([3, 4, 5, 6], 5)).toEqual([5, 6, 4, 3]);
  expect(order([3, 4], 3)).toEqual([3, 4]);
});
