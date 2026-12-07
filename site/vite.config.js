import { defineConfig } from "vite";
import { resolve } from "node:path";
import { existsSync, readFileSync } from "node:fs";

const page = (p) => resolve(import.meta.dirname, p);

// scripts/build-i18n.mjs writes every localized page into site/ before the build runs and lists
// them here, because vite only compiles the entries it is given. English is compiled from the paths
// below, so it is not in the list.
const generatedMap = resolve(import.meta.dirname, ".i18n-entries.json");
const generated = existsSync(generatedMap) ? JSON.parse(readFileSync(generatedMap, "utf8")) : {};

// Cross-origin isolation headers: SharedArrayBuffer, and so the threaded WebAssembly build,
// only exist on a page served with these. Cloudflare Pages sends the same ones via public/_headers.
const isolation = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
};

export default defineConfig({
  appType: "mpa",
  build: {
    // The sandbox's bulk-delete guard refuses to clear a directory of this size, so dist is not
    // emptied automatically; scripts/build-site.sh renames the previous build aside instead.
    emptyOutDir: false,
    rollupOptions: {
      input: {
        home: page("index.html"),
        png: page("png/index.html"),
        jpeg: page("jpeg/index.html"),
        webp: page("webp/index.html"),
        vsTinypng: page("vs-tinypng/index.html"),
        vsSquoosh: page("vs-squoosh/index.html"),
        vsIloveimg: page("vs-iloveimg/index.html"),
        licenses: page("licenses/index.html"),
        notFound: page("404.html"),
        ...generated,
      },
    },
  },
  server: { headers: isolation },
  preview: { headers: isolation },
});
