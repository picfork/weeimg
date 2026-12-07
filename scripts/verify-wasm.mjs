// Verifies the built WebAssembly module on real files and prints the compression each one gets.
// Run: node scripts/verify-wasm.mjs [file ...]
import { readFileSync, statSync } from "node:fs";
import { basename, extname } from "node:path";
import init, { compress, compress_webp, compress_jpeg } from "../site/public/pkg/pngdeer_wasm.js";

const WASM = new URL("../site/public/pkg/pngdeer_wasm_bg.wasm", import.meta.url);
await init({ module_or_path: readFileSync(WASM) });

const files = process.argv.slice(2);
if (!files.length) {
  console.error("usage: node scripts/verify-wasm.mjs <image> [more images]");
  process.exit(1);
}

const kb = (n) => `${(n / 1024).toFixed(1)} kB`;

for (const file of files) {
  const input = new Uint8Array(readFileSync(file));
  const ext = extname(file).toLowerCase();
  const started = performance.now();
  let out, kind;
  try {
    if (ext === ".jpg" || ext === ".jpeg") {
      const r = compress_jpeg(input, undefined);
      out = r.jpeg;
      kind = "jpeg";
      r.free();
    } else {
      const r = compress(input, undefined, undefined);
      out = r.png;
      kind = "png";
      r.free();
    }
  } catch (error) {
    console.log(`${basename(file)}  FAILED  ${error}`);
    continue;
  }
  const ms = performance.now() - started;
  const before = statSync(file).size;
  const after = out.length;
  const saved = (1 - after / before) * 100;
  console.log(
    `${basename(file).padEnd(34)} ${kind.padEnd(5)} ${kb(before).padStart(9)} -> ${kb(after).padStart(9)}` +
      `  ${saved >= 0 ? "−" : "+"}${Math.abs(saved).toFixed(1)}%  ${ms.toFixed(0)} ms`,
  );
}

// WebP from the same PNG, to prove the second entry point runs.
const png = files.find((f) => extname(f).toLowerCase() === ".png");
if (png) {
  const r = compress_webp(new Uint8Array(readFileSync(png)), undefined, undefined);
  console.log(`webp from ${basename(png).padEnd(22)} ${kb(r.webp.length).padStart(9)}`);
  r.free();
}
console.log("ok: module initialised and compressed");
