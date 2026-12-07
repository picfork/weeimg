import "../src/main.js";

const lines = [];
const log = (line) => {
  lines.push(line);
  fetch("/__log", { method: "POST", body: line }).catch(() => {});
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

await wait(400);

try {
  const bytes = await (await fetch("/_probe-photo.png")).arrayBuffer();
  const transfer = new DataTransfer();
  transfer.items.add(new File([bytes], "photo.png", { type: "image/png" }));
  transfer.items.add(new File([bytes], "notes.txt", { type: "text/plain" }));
  dispatchEvent(new DragEvent("drop", { dataTransfer: transfer }));
  log(`dropped 2 files (1 png, 1 txt), results hidden = ${document.getElementById("results").hidden}`);

  await wait(500);
  log(`rows after 0.5s = ${document.querySelectorAll(".row").length}`);
  log(`drop compact = ${document.getElementById("drop").classList.contains("compact")}`);

  for (let i = 0; i < 120; i++) {
    const saved = [...document.querySelectorAll(".saved")];
    if (saved.length && saved.every((s) => !s.classList.contains("pending"))) break;
    await wait(1000);
  }

  for (const row of document.querySelectorAll(".row")) {
    const text = [...row.children]
      .map((c) => (c.className ? `${c.className}:${c.textContent.trim()}` : c.tagName))
      .join(" | ");
    log(`ROW ${text}`);
  }
  log(`total = ${document.getElementById("total").textContent}`);
  const all = document.getElementById("download-all");
  log(`download-all hidden=${all.hidden} disabled=${all.disabled} label="${all.textContent}"`);

  all.click();
  await wait(300);
  log("download-all clicked without throwing");
  log("DONE");
} catch (error) {
  log(`FAILED: ${error?.name}: ${error?.message ?? error}`);
}
