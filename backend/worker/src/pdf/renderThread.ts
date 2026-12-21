import { parentPort, workerData } from "node:worker_threads";

const TARGET_WIDTH = 1920;

/** Rendering blocks, so it runs off the worker's main thread */
const render = async (pdf: Uint8Array) => {
  const mupdf = await import("mupdf");
  const doc = mupdf.Document.openDocument(pdf, "application/pdf");
  const totalPages = doc.countPages();

  let scale = -1;
  const images: Uint8Array[] = [];
  for (let i = 0; i < totalPages; i++) {
    const page = doc.loadPage(i);
    if (scale === -1) {
      const bounds = page.getBounds();
      scale = TARGET_WIDTH / (bounds[2] - bounds[0]);
    }
    const pixmap = page.toPixmap(
      mupdf.Matrix.scale(scale, scale),
      mupdf.ColorSpace.DeviceRGB,
    );
    images.push(pixmap.asJPEG(80, false));
  }
  return images;
};

render(workerData.pdf).then((images) =>
  parentPort!.postMessage(
    images,
    images.map((image) => image.buffer as ArrayBuffer),
  ),
);
