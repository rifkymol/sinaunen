// PDF.js loads these files while it draws a page: fonts, character maps, and image decoders.
import { cpSync } from "node:fs";

for (const dir of ["cmaps", "iccs", "standard_fonts", "wasm"])
  cpSync(`node_modules/pdfjs-dist/${dir}`, `public/pdfjs/${dir}`, { recursive: true });
