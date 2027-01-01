// Word and Markdown files have no fixed pages, so we make our own: about one printed page each.

/** One piece of a document that stays together. `level` is the heading level, or 0 for everything else. */
export type Block = { html: string; text: string; level: number; pictures: number };
export type Sheet = { html: string; text: string };

const SIZE = 1800, PICTURE = 500;
const weight = (b: Block) => b.text.length + b.pictures * PICTURE;

/** Starts a page at a big heading when it can, and never leaves a heading alone at the bottom. */
export function paginate(blocks: Block[]): Sheet[] {
  const pages: Block[][] = [];
  let page: Block[] = [], used = 0;
  for (const b of blocks) {
    const full = used + weight(b) > SIZE, newPart = used > SIZE * (b.level === 1 ? 0.4 : b.level === 2 ? 0.7 : Infinity);
    if (page.length && (full || newPart)) {
      const next: Block[] = [];
      while (page.at(-1)?.level) next.unshift(page.pop()!);
      // Headings right under each other move along together.
      if (page.length) pages.push(page);
      page = next;
      used = next.reduce((sum, x) => sum + weight(x), 0);
    }
    page.push(b);
    used += weight(b);
  }
  if (page.length) pages.push(page);
  return pages.map((p) => ({ html: p.map((b) => b.html).join("\n"), text: p.map((b) => b.text).join("\n") }));
}

/** The page on screen first, then the ones after it, then the ones before. */
export const order = (pages: number[], at: number) => [...pages.filter((p) => p >= at), ...pages.filter((p) => p < at).reverse()];
