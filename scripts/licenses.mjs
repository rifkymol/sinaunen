// Writes the licenses of every package that ends up in the app to one file.
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const out = process.argv[2];
if (!out) throw new Error("Say where to write the file.");

/** The license texts in a package's own folder. */
const texts = (folder) => readdirSync(folder, { withFileTypes: true })
  .filter((f) => f.isFile() && /^(licen[cs]e|copying|notice|copyright)/i.test(f.name))
  .map((f) => readFileSync(join(folder, f.name), "utf8").trim());

// Rust: what the app itself needs, not the tools that only build or test it.
const rust = JSON.parse(execFileSync("cargo", ["metadata", "--format-version", "1", "--locked"], { cwd: "src-tauri", maxBuffer: 1 << 28, encoding: "utf8" }));
const nodes = new Map(rust.resolve.nodes.map((n) => [n.id, n]));
const used = new Set();
const visit = (id) => {
  if (used.has(id)) return;
  used.add(id);
  nodes.get(id).deps.filter((d) => d.dep_kinds.some((k) => k.kind === null)).forEach((d) => visit(d.pkg));
};
visit(rust.resolve.root);
const crates = rust.packages.filter((p) => used.has(p.id) && p.id !== rust.resolve.root)
  .map((p) => ({ name: `${p.name} ${p.version}`, license: p.license ?? "See the text", folder: dirname(p.manifest_path), from: p.repository ?? `https://crates.io/crates/${p.name}` }));

const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
const npm = Object.entries(lock.packages).filter(([folder, p]) => folder && !p.dev && !p.optional)
  .map(([folder, p]) => ({ name: `${folder.split("node_modules/").at(-1)} ${p.version}`, license: p.license ?? "See the text", folder, from: `https://www.npmjs.com/package/${folder.split("node_modules/").at(-1)}` }));

const all = [...npm, ...crates].sort((a, b) => a.name.localeCompare(b.name));
const parts = all.map((p) => [`${"=".repeat(80)}\n${p.name}\nLicense: ${p.license}\n${p.from}`, ...texts(p.folder)].join("\n\n"));
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `Sinaunen uses these open source packages. Thank you to everyone who made them.\n\n${parts.join("\n\n")}\n`);
console.log(`${npm.length} npm packages, ${crates.length} Rust packages`);
