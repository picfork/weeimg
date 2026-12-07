const lines = [];
const log = (line) => {
  lines.push(line);
  const node = document.getElementById("out");
  if (node) node.textContent = lines.join("\n");
  fetch("/__log", { method: "POST", body: line }).catch(() => {});
};

const SAMPLES = ["_probe-sample.png", "_probe-illust.png", "_probe-photo.png", "_probe-big.png"];

async function measure(single, bytes, format) {
  const worker = new Worker(single ? "/worker.js?single" : "/worker.js", { type: "module" });
  try {
    await new Promise((ready, fail) => {
      worker.onmessage = ({ data }) => data.type === "ready" && ready();
      worker.onerror = (e) => fail(new Error(e.message || "worker failed"));
      setTimeout(() => fail(new Error("ready timeout")), 20000);
    });
    const started = performance.now();
    const reply = await new Promise((done) => {
      worker.onmessage = ({ data }) => done(data);
      worker.postMessage({ id: 1, bytes, format });
    });
    const ms = performance.now() - started;
    if (reply.error) throw new Error(reply.error);
    return { ms, size: reply.file.length };
  } finally {
    worker.terminate();
  }
}

try {
  log(`coi=${self.crossOriginIsolated} cores=${navigator.hardwareConcurrency}`);

  const files = await Promise.all(
    SAMPLES.map(async (name) => [name, new Uint8Array(await (await fetch(`/${name}`)).arrayBuffer())]),
  );

  for (const [name, bytes] of files) {
    const single = await measure(true, bytes, "png").catch((e) => ({ error: e.message }));
    const multi = await measure(false, bytes, "png").catch((e) => ({ error: e.message }));
    const kB = (n) => `${(n / 1024).toFixed(0)}kB`;
    log(
      `${name.padEnd(20)} in ${kB(bytes.length).padStart(7)} | ` +
        `single ${single.error ?? `${kB(single.size)} ${Math.round(single.ms)}ms`} | ` +
        `threaded ${multi.error ?? `${kB(multi.size)} ${Math.round(multi.ms)}ms`}`,
    );
  }
  log("DONE");
} catch (error) {
  log(`FAILED: ${error?.name}: ${error?.message ?? error}`);
}
