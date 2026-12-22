// Reads the words on scanned pages, inside the browser. Nothing is uploaded. English print only; handwriting will not work.
const POINTS = 200 / 72; // draw at 200 dots per inch
export async function openScanner(size = Math.max(1, Math.min(3, Math.floor((navigator.hardwareConcurrency || 2) / 2)))) {
  const { default: T } = await import("/vendor/scan/tesseract.esm.min.js"), make = () => T.createWorker("eng", 1, { workerPath: "/vendor/scan/worker.min.js", corePath: "/vendor/scan/core", langPath: "/vendor/scan", workerBlobURL: false });
  const workers = await Promise.all(Array.from({ length: size }, make)); return { size, read: (page, k) => readPage(page, workers[k]), close: () => Promise.all(workers.map(w => w.terminate())) };
}
async function readPage(page, worker) {
  const base = page.getViewport({ scale: 1 }), view = page.getViewport({ scale: Math.min(POINTS, 4000 / Math.max(base.width, base.height)) }), c = document.createElement("canvas"); c.width = Math.ceil(view.width); c.height = Math.ceil(view.height);
  await page.render({ canvas: c, canvasContext: c.getContext("2d"), viewport: view }).promise; await worker.setParameters({ user_defined_dpi: String(Math.round(view.scale * 72)) }); const { data } = await worker.recognize(c, { rotateAuto: true }, { blocks: true, text: false }); c.width = c.height = 0; return toItems(data.blocks || [], view.scale, base.height);
}
// Recognised words to the same shape as a PDF's own text. Line heights wobble in a scan, so those near the usual size become the usual size.
export function toItems(blocks, scale, height) {
  const rows = blocks.flatMap(b => b.paragraphs.flatMap(p => p.lines)).map(l => ({ l, words: l.words.filter(w => w.confidence >= 30 && /[\p{L}\p{N}]/u.test(w.text) || w.confidence >= 60 && /^[-–•·*&+=/%$|]+$/.test(w.text) && w.text !== "|") })).filter(r => r.words.some(w => /[\p{L}\p{N}]/u.test(w.text)));
  const size = r => (r.l.rowAttributes?.rowHeight || r.l.rowAttributes?.row_height || r.l.bbox.y1 - r.l.bbox.y0) / scale, all = rows.flatMap(r => r.words.map(() => size(r))).sort((a, b) => a - b), usual = all[Math.floor(all.length / 2)] || 12;
  return rows.flatMap(r => { let h = size(r); if (Math.abs(h / usual - 1) < 0.22) h = usual; const y = height - (r.l.baseline.y0 + r.l.baseline.y1) / 2 / scale; return r.words.map(w => ({ str: w.text, x: w.bbox.x0 / scale, y, w: (w.bbox.x1 - w.bbox.x0) / scale, h })); });
}
