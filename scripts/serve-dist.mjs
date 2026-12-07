// Serves site/dist the way Cloudflare Pages will: the headers in dist/_headers applied, so
// cross-origin isolation and the CSP can be checked locally before deploying.
// Run: node scripts/serve-dist.mjs [PORT]
import { createServer } from "node:http";
import { readFile, stat, appendFile } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "../site/dist");
const PORT = Number(process.argv[2] || 4173);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".wasm": "application/wasm",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

/** Parses the subset of _headers Cloudflare Pages documents: path rules, then `Name: value` lines. */
async function loadRules() {
  let text = "";
  try {
    text = await readFile(join(ROOT, "_headers"), "utf8");
  } catch {
    return [];
  }
  const rules = [];
  let current = null;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    if (!line.startsWith(" ") && !line.startsWith("\t")) {
      if (line.startsWith("#")) continue;
      if (line.includes(":") && current) {
        const at = line.indexOf(":");
        current.headers.push([line.slice(0, at).trim(), line.slice(at + 1).trim()]);
      } else {
        current = { paths: [line.trim()], headers: [] };
        rules.push(current);
      }
    } else if (current) {
      const at = line.indexOf(":");
      if (at > 0) current.headers.push([line.slice(0, at).trim(), line.slice(at + 1).trim()]);
    }
  }
  return rules;
}

const match = (pattern, path) => {
  if (pattern.endsWith("/*")) return path.startsWith(pattern.slice(0, -1));
  return pattern === path;
};

const rules = await loadRules();

// Page-side probes post their findings here, so a headless run can be read back from the shell.
const LOG = resolve(import.meta.dirname, ".probe.log");

createServer(async (req, res) => {
  if (req.method === "POST" && req.url === "/__log") {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    await appendFile(LOG, `${Buffer.concat(chunks).toString("utf8")}\n`);
    res.writeHead(204, { "Access-Control-Allow-Origin": "*" }).end();
    return;
  }

  const url = new URL(req.url, "http://localhost");
  let path = decodeURIComponent(url.pathname);
  if (path.endsWith("/")) path += "index.html";

  const file = normalize(join(ROOT, path));
  if (!file.startsWith(ROOT)) {
    res.writeHead(403).end("forbidden");
    return;
  }

  let body;
  try {
    if (!(await stat(file)).isFile()) throw new Error("not a file");
    body = await readFile(file);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain" }).end(`not found: ${path}`);
    return;
  }

  const headers = { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" };
  for (const rule of rules) {
    if (rule.paths.some((p) => match(p, path))) {
      for (const [name, value] of rule.headers) headers[name] = value;
    }
  }
  res.writeHead(200, headers).end(body);
}).listen(PORT, "127.0.0.1", () => {
  console.log(`http://127.0.0.1:${PORT}/`);
});
