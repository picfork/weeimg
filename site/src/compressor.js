// Drives pngdeer's WebAssembly compressor in public/worker.js from the page.
//
// On a cross-origin isolated page (public/_headers sends COOP and COEP) one worker runs the
// threaded build, whose rayon pool spreads each file over every core; a second threaded instance on
// a page hangs, so there is exactly one. Without isolation, or if that worker never reports ready,
// single-threaded workers take over, one file each.

const READY_MS = 15000;
const WORKER_URL = "/worker.js";

export function createPool() {
  const cores = Math.max(2, navigator.hardwareConcurrency || 4);
  let threaded = self.crossOriginIsolated === true;
  let pool = [];
  let failure = null;
  const queue = [];
  const pending = new Map();
  let nextId = 0;

  function start() {
    const count = threaded ? 1 : Math.max(1, Math.min(4, cores - 1));
    pool = Array.from({ length: count }, () => {
      const slot = { worker: new Worker(threaded ? WORKER_URL : `${WORKER_URL}?single`, { type: "module" }), busy: true };
      slot.worker.onmessage = ({ data }) => {
        if (data.type === "ready") {
          clearTimeout(slot.timer);
          slot.busy = false;
          pump();
          return;
        }
        slot.busy = false;
        const settle = pending.get(data.id);
        pending.delete(data.id);
        settle?.(data);
        pump();
      };
      slot.worker.onerror = (event) => {
        failure = event.message || "the compressor failed to load";
        for (const [id, settle] of pending) {
          pending.delete(id);
          settle({ error: failure });
        }
      };
      if (threaded) {
        // A reload while threads were running can leave the pool unable to pick up work; the
        // worker proves itself by compressing a test image, and silence means fall back.
        slot.timer = setTimeout(() => {
          slot.worker.terminate();
          threaded = false;
          start();
        }, READY_MS);
      }
      return slot;
    });
  }

  function pump() {
    for (const slot of pool) {
      if (slot.busy || !queue.length) continue;
      const job = queue.shift();
      slot.busy = true;
      pending.set(job.id, job.settle);
      slot.worker.postMessage({ id: job.id, bytes: job.bytes, format: job.format });
      job.started?.();
    }
  }

  start();

  return {
    /** True when the threaded build is in use, i.e. files go through one at a time on all cores. */
    get threaded() {
      return threaded;
    },
    /**
     * @param {Uint8Array} bytes
     * @param {"png"|"jpeg"|"webp"} format the wanted output
     * @returns {Promise<{file?: Uint8Array, report?: object, ms?: number, error?: string}>}
     */
    run(bytes, format, started) {
      if (failure) return Promise.resolve({ error: failure });
      return new Promise((settle) => {
        queue.push({ id: nextId++, bytes, format, settle, started });
        pump();
      });
    },
  };
}

export function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} kB`;
  return `${(n / 1048576).toFixed(n < 10485760 ? 2 : 1)} MB`;
}
