// Turns a Word or Markdown file into clean pages. The result is saved, so this runs only once per file.
import { api } from "./api";
import { paginate, type Block, type Sheet } from "./paginate";

export type Kind = "pdf" | "docx" | "md";
export type Doc = { sheets: Sheet[]; notes: string[] };

// No links, styles or scripts: a file can come from anywhere, and a page is only for reading.
const TAGS = "h1 h2 h3 h4 h5 h6 p ul ol li table thead tbody tr th td strong b em i u s del sup sub code pre blockquote br hr img".split(" ");
const LARGEST = 1400;

const load = async (src: string) => {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
};

/** Draws pictures below each other on white and returns them as one JPEG. */
function draw(images: HTMLImageElement[], width: number, height: number): string {
  const wide = Math.max(...images.map((i) => i.naturalWidth)), high = images.reduce((sum, i) => sum + i.naturalHeight, 0);
  const scale = Math.min(1, width / wide, height / high);
  const canvas = document.createElement("canvas"), c = canvas.getContext("2d")!;
  canvas.width = Math.max(1, Math.round(wide * scale));
  canvas.height = Math.max(1, Math.round(high * scale));
  c.fillStyle = "#fff";
  c.fillRect(0, 0, canvas.width, canvas.height);
  let y = 0;
  for (const i of images) {
    c.drawImage(i, 0, y, i.naturalWidth * scale, i.naturalHeight * scale);
    y += i.naturalHeight * scale;
  }
  return canvas.toDataURL("image/jpeg", 0.88);
}

/** The pictures on a page of ours, from top to bottom. */
export const sheetSources = (html: string) => [...new DOMParser().parseFromString(html, "text/html").images].map((i) => i.src);

/** The pictures on a page as one JPEG in base64, or nothing when it has none. */
export async function sheetPicture(html: string): Promise<string> {
  const sources = sheetSources(html);
  if (!sources.length) return "";
  return draw(await Promise.all(sources.map(load)), LARGEST, LARGEST * 2).split(",")[1]!;
}

/** Plain text with the structure still visible, because this is what the AI reads. */
function textOf(node: Node): string {
  // Line breaks in the source only mean something in code.
  if (node.nodeType === Node.TEXT_NODE) return node.parentElement?.closest("pre") ? node.textContent! : node.textContent!.replace(/\s+/g, " ");
  if (!(node instanceof Element)) return "";
  const inner = [...node.childNodes].map(textOf).join("");
  const name = node.tagName;
  if (/^H[1-6]$/.test(name)) return `${"#".repeat(Number(name[1]))} ${inner.trim()}\n`;
  if (name === "LI") return `- ${inner.trim()}\n`;
  if (name === "TR") return `${[...node.children].map((cell) => textOf(cell).trim()).join(" | ")}\n`;
  if (name === "IMG") return node.getAttribute("alt") ? `[Picture: ${node.getAttribute("alt")}]` : "[Picture]";
  if (name === "UL" || name === "OL") return `\n${inner}\n`;
  return ["P", "PRE", "BLOCKQUOTE", "TABLE", "BR"].includes(name) ? `${inner}\n` : inner;
}

const block = (el: Element): Block => ({
  html: el.outerHTML,
  text: el.tagName === "PRE" ? el.textContent!.trimEnd() : textOf(el).split("\n").map((line) => line.trim()).filter(Boolean).join("\n"),
  level: /^H[1-6]$/.test(el.tagName) ? Number(el.tagName[1]) : 0,
  pictures: el.tagName === "IMG" ? 1 : el.querySelectorAll("img").length,
});

/** A long list may continue on the next page, so each item becomes its own piece. */
function pieces(el: Element): Element[] {
  if (!["UL", "OL"].includes(el.tagName) || (el.textContent ?? "").length < 1000) return [el];
  const first = Number(el.getAttribute("start") ?? 1);
  return [...el.children].map((item, i) => {
    const list = document.createElement(el.tagName);
    if (el.tagName === "OL") list.setAttribute("start", String(first + i));
    list.append(item.cloneNode(true));
    return list;
  });
}

async function toPages(html: string, find: (src: string) => Promise<string>): Promise<{ sheets: Sheet[]; lost: number }> {
  const { default: purify } = await import("dompurify");
  const body = new DOMParser().parseFromString(purify.sanitize(html, { ALLOWED_TAGS: TAGS, ALLOWED_ATTR: ["src", "alt", "start", "colspan", "rowspan"] }), "text/html").body;
  let lost = 0;
  for (const img of body.querySelectorAll("img")) {
    try {
      const src = await find(img.getAttribute("src") ?? "");
      const image = await load(src);
      const big = Math.max(image.naturalWidth, image.naturalHeight) > LARGEST || src.length > 800_000;
      img.src = big ? draw([image], LARGEST, LARGEST) : src;
    } catch {
      lost++;
      img.remove();
    }
  }
  // Loose text between the blocks gets its own paragraph.
  for (const node of [...body.childNodes]) {
    if (node instanceof Element && !/^(STRONG|B|EM|I|U|S|DEL|SUP|SUB|CODE|BR)$/.test(node.tagName)) continue;
    const p = document.createElement("p");
    node.replaceWith(p);
    p.append(node);
  }
  const blocks = [...body.children].flatMap(pieces).map(block).filter((b) => b.text || b.pictures || b.html === "<hr>");
  return { sheets: paginate(blocks), lost };
}

/** What Word can hold but we can't show. */
const MISSING: [RegExp, string][] = [[/<m:oMath\b/, "equations"], [/<c:chart\b/, "charts"], [/<dgm:relIds\b|<wps:wsp\b/, "shapes"]];

async function fromWord(bytes: ArrayBuffer) {
  const [{ default: mammoth }, { default: Zip }] = await Promise.all([import("mammoth"), import("jszip")]);
  const xml = (await (await Zip.loadAsync(bytes)).file("word/document.xml")?.async("string")) ?? "";
  const { value } = await mammoth.convertToHtml({ arrayBuffer: bytes }, { styleMap: ["p[style-name='Title'] => h1:fresh", "p[style-name='Subtitle'] => p:fresh"] });
  const names = MISSING.filter(([sign]) => sign.test(xml)).map(([, name]) => name);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  return { html: value, notes: list ? [`The ${list} in this file can't be shown. To keep them, save it as a PDF in Word and add that instead.`] : [] };
}

async function fromMarkdown(bytes: ArrayBuffer) {
  const { Marked } = await import("marked");
  const start = new Uint8Array(bytes.slice(0, 2));
  const text = new TextDecoder(start[0] === 0xff && start[1] === 0xfe ? "utf-16le" : "utf-8").decode(bytes);
  const marked = new Marked({ gfm: true }).use({
    extensions: [{
      // Obsidian: [[Page]], [[Page|shown text]] and ![[picture.png]]
      name: "wiki",
      level: "inline",
      start: (src: string) => src.match(/!?\[\[/)?.index,
      tokenizer(src: string) {
        const m = /^(!?)\[\[([^[\]|\n]+)(?:\|([^[\]\n]+))?\]\]/.exec(src);
        return m ? { type: "wiki", raw: m[0], picture: !!m[1], target: m[2], shown: m[3] ?? m[2] } : undefined;
      },
      renderer: ({ picture, target, shown }) => {
        const safe = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
        return picture ? `<img src="${safe(encodeURI(target))}" alt="">` : safe(shown);
      },
    }],
  });
  // Settings at the top of the file are not part of the text.
  return marked.parse(text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, ""), { async: false });
}

/** `path` is where the file came from, so pictures next to a Markdown file can be found. */
export async function readDocument(course: number, kind: Kind, path: string): Promise<Doc> {
  const bytes = await api.readFile(course);
  const { html, notes } = kind === "docx"
    ? await fromWord(bytes).catch((e: unknown) => {
        console.warn("Word file not read", e);
        throw new Error("This Word file couldn't be read. Open it in Word, save it again, and try once more.");
      })
    : { html: await fromMarkdown(bytes), notes: [] as string[] };
  const { sheets, lost } = await toPages(html, async (src) => (src.startsWith("data:") ? src : api.nearbyPicture(path, decodeURI(src))));
  if (lost) notes.push(`${lost === 1 ? "1 picture" : `${lost} pictures`} couldn't be loaded.`);
  return { sheets, notes };
}
