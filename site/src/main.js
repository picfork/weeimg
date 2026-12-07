import "./style.css";
import { createPool, formatBytes } from "./compressor.js";
import { buildZip } from "./zip.js";

const OUTPUT = document.body.dataset.output === "webp" ? "webp" : "auto";

/* ---------- strings ---------- */

// Injected per page by scripts/build-i18n.mjs: the English table with this language laid over it,
// so a key a translation has not reached yet reads as English rather than as a missing label.
const ui = JSON.parse(document.getElementById("i18n")?.textContent || "{}");
const t = (key, vars) => {
  let text = ui[key] ?? key;
  if (vars) for (const [name, value] of Object.entries(vars)) text = text.replaceAll(`{${name}}`, value);
  return text;
};

const drop = document.getElementById("drop");
const input = document.getElementById("file");
const results = document.getElementById("results");
const list = document.getElementById("list");
const total = document.getElementById("total");
const downloadAll = document.getElementById("download-all");

const pool = createPool();
const entries = [];
let nextId = 0;

/* ---------- naming and format ---------- */

const isJpeg = (file) =>
  file.type === "image/jpeg" || /\.jpe?g$/i.test(file.name);
const isPng = (file) =>
  file.type === "image/png" || /\.png$/i.test(file.name);

/** The extension the result gets: WebP pages rename, everything else keeps its own. */
function outputName(name, format) {
  if (format !== "webp") return name;
  return `${name.replace(/\.[^.\\/]+$/, "")}.webp`;
}

const mime = { png: "image/png", jpeg: "image/jpeg", webp: "image/webp" };

/* ---------- rows ---------- */

function rowFor(entry) {
  const li = document.createElement("li");
  li.className = "row";
  li.innerHTML = `
    <button class="thumb" type="button" disabled><img alt="" width="44" height="44"></button>
    <div class="meta"><span class="name"></span><span class="dims"></span></div>
    <span class="sizes"></span>
    <span class="saved pending">…</span>
    <button class="btn" type="button" disabled>${t("download")}</button>`;
  const thumb = li.querySelector(".thumb");
  if (entry.thumb) thumb.firstChild.src = entry.thumb;
  else thumb.style.visibility = "hidden";
  li.querySelector(".name").textContent = entry.name;
  li.querySelector(".dims").textContent = entry.dims;
  return li;
}

function paintSummary() {
  const done = entries.filter((e) => e.status === "done");
  const pending = entries.filter((e) => e.status === "queued").length;
  const failed = entries.length - done.length - pending;
  const before = done.reduce((n, e) => n + e.before, 0);
  const after = done.reduce((n, e) => n + e.after, 0);

  const count = t(done.length === 1 ? "imagesOne" : "imagesMany", { n: done.length });
  total.textContent = done.length
    ? `${count} · ${formatBytes(before)} → ${formatBytes(after)}` +
      (before ? ` (−${Math.round((1 - after / before) * 100)}%)` : "")
    : pending
      ? t("compressing")
      : "";
  // Failed rows sit further down the list; the summary is the one place a screen reader hears about them.
  if (failed) total.textContent += `${total.textContent ? " · " : ""}${t("failedMany", { n: failed })}`;

  downloadAll.hidden = done.length === 0;
  downloadAll.disabled = pending > 0;
  downloadAll.textContent = pending ? t("downloadAllLeft", { n: pending }) : t("downloadAll");
}

function settle(entry) {
  entry.status = "done";
  clearInterval(entry.timer);
  entry.blob = new Blob([entry.result], { type: mime[entry.format] });
  entry.url = URL.createObjectURL(entry.blob);

  const row = entry.row;
  row.querySelector(".sizes").innerHTML =
    `<s>${formatBytes(entry.before)}</s> → <b>${formatBytes(entry.after)}</b>`;
  const saved = row.querySelector(".saved");
  const ratio = 1 - entry.after / entry.before;
  saved.className = `saved${ratio > 0 ? "" : " bigger"}`;
  saved.textContent = `${ratio > 0 ? "−" : "+"}${Math.abs(Math.round(ratio * 100))}%`;

  const thumb = row.querySelector(".thumb");
  thumb.disabled = false;
  thumb.setAttribute("aria-label", t("compareAria", { name: entry.name }));
  thumb.onclick = () => openCompare(entry);

  const button = row.querySelector(".btn");
  button.disabled = false;
  button.textContent = t("download");
  button.setAttribute("aria-label", t("downloadAria", { name: entry.outName }));
  button.onclick = () => {
    const a = document.createElement("a");
    a.href = entry.url;
    a.download = entry.outName;
    a.click();
  };
  paintSummary();
}

function fail(entry, message) {
  entry.status = "failed";
  clearInterval(entry.timer);
  const row = entry.row;
  row.querySelector(".sizes").textContent = "";
  const saved = row.querySelector(".saved");
  saved.className = "saved failed";
  saved.textContent = t("failed");
  const note = document.createElement("p");
  note.className = "err";
  note.textContent = message;
  row.append(note);
  row.querySelector(".btn").remove();
  paintSummary();
}

/* ---------- compare ---------- */

// One dialog for every row. It flips between the original and the result in the same frame,
// because a lossy compressor is only trusted once you have looked for the difference yourself.
const compare = document.createElement("dialog");
compare.className = "compare";
compare.setAttribute("aria-labelledby", "compare-title");
compare.innerHTML = `
  <div class="compare-body">
    <div class="compare-head">
      <h2 class="compare-title" id="compare-title"></h2>
      <button class="btn" type="button" data-close>${t("close")}</button>
    </div>
    <div class="compare-switch" role="group" aria-label="${t("versions")}">
      <button type="button" data-show="before"></button>
      <button type="button" data-show="after"></button>
    </div>
    <div class="compare-view"><img alt=""></div>
  </div>`;
document.body.append(compare);

const compareImg = compare.querySelector("img");
const [showBefore, showAfter] = compare.querySelectorAll("[data-show]");
let comparing = null;

function show(after) {
  compareImg.src = after ? comparing.url : comparing.thumb;
  compareImg.alt = t(after ? "altCompressed" : "altOriginal", { name: comparing.name });
  showBefore.setAttribute("aria-pressed", String(!after));
  showAfter.setAttribute("aria-pressed", String(after));
}

function openCompare(entry) {
  comparing = entry;
  compare.querySelector(".compare-title").textContent = entry.name;
  showBefore.textContent = t("original", { size: formatBytes(entry.before) });
  showAfter.textContent = t("compressed", { size: formatBytes(entry.after) });
  show(true);
  compare.showModal();
}

showBefore.addEventListener("click", () => show(false));
showAfter.addEventListener("click", () => show(true));
compare.querySelector("[data-close]").addEventListener("click", () => compare.close());
// A click on the backdrop lands on the dialog itself; the padded body catches everything inside.
compare.addEventListener("click", (event) => {
  if (event.target === compare) compare.close();
});

/* ---------- files ---------- */

/** The row goes in the list first, so a folder of two hundred files shows its size before any work. */
function prepare(file) {
  const name = file.name || "image.png";
  const jpeg = isJpeg(file);
  const format = OUTPUT === "webp" ? "webp" : jpeg ? "jpeg" : "png";

  const entry = {
    id: nextId++,
    name,
    outName: outputName(name, format),
    format,
    before: file.size,
    dims: "",
    thumb: URL.createObjectURL(file),
    status: "queued",
  };
  entry.row = rowFor(entry);
  list.append(entry.row);
  entries.push(entry);
  results.hidden = false;
  drop.classList.add("compact");
  drop.querySelector(".drop-line").textContent = t("addMore");
  drop.querySelector(".drop-hint").textContent = "";
  paintSummary();
  return entry;
}

async function run(entry, file) {
  const bytes = new Uint8Array(await file.arrayBuffer());

  // The dimensions, for the row's second line; a file the browser cannot draw keeps the name only.
  createImageBitmap(file)
    .then((bitmap) => {
      entry.dims = `${bitmap.width} × ${bitmap.height}`;
      entry.row.querySelector(".dims").textContent = entry.dims;
      bitmap.close();
    })
    .catch(() => {});

  // Seconds spent so far, once this file is the one being worked on: the search takes a while on a
  // big image, and a number that keeps moving is the only honest progress available.
  const reply = await pool.run(bytes, entry.format, () => {
    const cell = entry.row.querySelector(".saved");
    const started = performance.now();
    entry.timer = setInterval(() => {
      cell.textContent = `${Math.round((performance.now() - started) / 1000)}s`;
    }, 1000);
  });
  if (reply.error) {
    fail(entry, t("errCompress", { code: reply.error }));
    return;
  }
  entry.result = reply.file;
  entry.after = reply.file.length;
  settle(entry);
}

// Three files in flight at a time: enough to keep the pool busy, few enough that dropping a folder
// of photos does not read all of them into memory at once.
const RUNNING = 3;

async function accept(files) {
  const jobs = [];
  for (const file of files) {
    if (!isPng(file) && !isJpeg(file)) {
      const entry = { name: file.name, thumb: "", dims: "", status: "failed" };
      entry.row = rowFor(entry);
      list.append(entry.row);
      entries.push(entry);
      results.hidden = false;
      fail(entry, t("errType"));
      continue;
    }
    jobs.push([prepare(file), file]);
  }

  const queue = jobs.slice();
  await Promise.all(
    Array.from({ length: RUNNING }, async () => {
      while (queue.length) {
        const [entry, file] = queue.shift();
        await run(entry, file);
      }
    }),
  );
}

/* ---------- input ---------- */

// A dropped folder can hold anything; these keep one optimistic drag from locking up the tab.
const MAX_FILES = 500;
const MAX_DEPTH = 6;

const open = () => input.click();

/** A line under the list, for the one thing that is not about a single file. */
function notice(text) {
  const line = document.createElement("p");
  line.className = "err";
  line.textContent = text;
  list.after(line);
}

/**
 * Chrome hands a dropped folder over as a single zero-byte File, which is useless — the tree behind
 * it is only reachable through webkitGetAsEntry, so that is what is walked. Anything dropped at the
 * top level is kept even if it is not an image, so a stray .txt still says so; inside a folder only
 * images are taken, because a real screenshot folder also holds .DS_Store and a README.
 */
async function filesFrom(transfer) {
  // The entries have to be read before the handler returns: the transfer is dead afterwards.
  const entries = [...(transfer.items ?? [])]
    .map((item) => (item.kind === "file" ? item.webkitGetAsEntry?.() : null))
    .filter(Boolean);
  if (!entries.length) return [...(transfer.files ?? [])];

  const found = [];
  for (const entry of entries) await walk(entry, found, 0);
  return found;
}

async function walk(entry, out, depth) {
  if (out.length >= MAX_FILES || depth > MAX_DEPTH) return;

  if (entry.isFile) {
    const file = await new Promise((ok) => entry.file(ok, () => ok(null)));
    if (file && (depth === 0 || isPng(file) || isJpeg(file))) out.push(file);
    return;
  }

  const reader = entry.createReader();
  // readEntries returns at most 100 entries per call and an empty batch at the end.
  for (;;) {
    const batch = await new Promise((ok) => reader.readEntries(ok, () => ok([])));
    if (!batch.length || out.length >= MAX_FILES) return;
    for (const child of batch) await walk(child, out, depth + 1);
  }
}

// Nobody drops a file on a phone: on a touch screen the drop area says what a tap does instead.
if (matchMedia("(hover: none) and (pointer: coarse)").matches) {
  const choose = t(OUTPUT === "webp" ? "tapChooseWebp" : "tapChoose");
  drop.querySelector(".drop-line").textContent = choose;
  drop.querySelector(".drop-hint").textContent = "";
  drop.setAttribute("aria-label", choose);
}

drop.addEventListener("click", open);
drop.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    open();
  }
});

input.addEventListener("change", () => {
  accept([...input.files]);
  input.value = "";
});

// Dragging anywhere on the page, not just the drop area: the whole window is a target.
let depth = 0;
addEventListener("dragenter", (event) => {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  depth++;
  drop.classList.add("over");
});
addEventListener("dragover", (event) => {
  if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
});
addEventListener("dragleave", () => {
  depth = Math.max(0, depth - 1);
  if (!depth) drop.classList.remove("over");
});
addEventListener("drop", async (event) => {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  depth = 0;
  drop.classList.remove("over");
  const files = await filesFrom(event.dataTransfer);
  if (files.length >= MAX_FILES) notice(t("tooMany", { n: MAX_FILES }));
  accept(files);
});

// Screenshots, and images copied out of another page: both land on the clipboard as a file. Some
// sources fill only items and leave files empty, so items are the fallback rather than the reverse.
addEventListener("paste", (event) => {
  const data = event.clipboardData;
  if (!data) return;
  const files = [...(data.files ?? [])];
  if (!files.length) {
    for (const item of data.items ?? []) {
      const file = item.kind === "file" ? item.getAsFile() : null;
      if (file) files.push(file);
    }
  }
  if (!files.length) return;
  event.preventDefault();
  accept(files);
});

downloadAll.addEventListener("click", async () => {
  const done = entries.filter((e) => e.status === "done");
  if (!done.length) return;
  if (done.length === 1) {
    const a = document.createElement("a");
    a.href = done[0].url;
    a.download = done[0].outName;
    return a.click();
  }
  const zip = buildZip(
    await Promise.all(
      done.map(async (e) => ({
        name: e.outName,
        data: new Uint8Array(await e.blob.arrayBuffer()),
      })),
    ),
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(zip);
  a.download = "compressed.zip";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
});
