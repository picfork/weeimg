// Screenshots a page through the Chrome DevTools Protocol, after running an optional expression in
// it. Used to look at the real page — with the real headers, worker and WebAssembly — while building.
// Run: node scripts/shot.mjs <url> <out.png> [expression]
import { writeFileSync } from "node:fs";

const [, , url, out, expression] = process.argv;
if (!url || !out) {
  console.error("usage: node scripts/shot.mjs <url> <out.png> [expression]");
  process.exit(1);
}

const CDP = process.env.CDP_PORT || 9222;
const list = await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json();
const target = list.find((t) => t.type === "page");
if (!target) throw new Error("no page target");

const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((open, fail) => {
  socket.onopen = open;
  socket.onerror = fail;
});

let nextId = 0;
const waiting = new Map();
socket.onmessage = ({ data }) => {
  const message = JSON.parse(data);
  if (message.id && waiting.has(message.id)) {
    const { resolve, reject } = waiting.get(message.id);
    waiting.delete(message.id);
    message.error ? reject(new Error(JSON.stringify(message.error))) : resolve(message.result);
  }
};

const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++nextId;
    waiting.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });

await send("Page.enable");
await send("Runtime.enable");

// SHOT_WIDTH=390 gives the phone layout; the height follows the page.
const width = Number(process.env.SHOT_WIDTH || 0);
await send("Emulation.setDeviceMetricsOverride", {
  width: width || 1280,
  height: 1000,
  deviceScaleFactor: width ? 2 : 1,
  mobile: Boolean(width),
});

// Console errors are the thing most easily missed in a headless run.
const logs = [];
socket.addEventListener("message", ({ data }) => {
  const message = JSON.parse(data);
  if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") {
    logs.push(message.params.args.map((a) => a.value ?? a.description).join(" "));
  }
  if (message.method === "Runtime.exceptionThrown") {
    logs.push(message.params.exceptionDetails.text + " " + (message.params.exceptionDetails.exception?.description ?? ""));
  }
});

await send("Page.navigate", { url });
await new Promise((r) => setTimeout(r, 1500));

if (expression) {
  const result = await send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  console.log("expression ->", JSON.stringify(result.result.value));
}

const shot = await send("Page.captureScreenshot", { format: "png" });
writeFileSync(out, Buffer.from(shot.data, "base64"));
if (logs.length) console.log("console errors:\n" + logs.join("\n"));
console.log(`wrote ${out}`);
socket.close();
