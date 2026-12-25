// Worker thread: receipt (picture or PDF) → page image and QR text. See analyzer.js.
import { parentPort } from 'node:worker_threads';
import { findQrText, rasterize } from './image.js';

parentPort.on('message', async ({ buffer, mime }) => {
  const png = await rasterize(Buffer.from(buffer), mime);
  const qrText = png ? await findQrText(png) : null;
  parentPort.postMessage({ png, qrText });
});
