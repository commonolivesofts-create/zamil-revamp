// Implements: FR-CAP-02/03/04, TRD §9 pipeline: check type → SHA-256 → strip metadata → store
// → QR (ZATCA) → OCR only for fields the QR did not give → save results. Synchronous (< 10 s).
import { createHash } from 'node:crypto';
import { scanUploadedFile } from '../../../shared/storage/malwareScan.js';
import { decodeZatcaQr } from '../shared/index.js';
import { EhError } from '../expenseHub.errors.js';
import { sniffMime } from './files.js';
import { ReceiptAnalyzer } from './analyzer.js';
import { sanitize } from './image.js';
import { parseReceiptText } from './parse-text.js';
import { WorkQueue } from './workQueue.js';

export const receiptUrl = (receiptId) => `/api/v1/expense-hub/receipts/${receiptId}/file`;

const EMPTY_OCR = { merchant: null, date: null, total: null, vat: null };

export class ReceiptService {
  deps;
  queue;
  analyzer;
  constructor(deps) {
    this.deps = deps;
    this.queue = deps.queue ?? new WorkQueue();
    this.analyzer = deps.analyzer ?? new ReceiptAnalyzer();
  }

  async upload(personId, file) {
    const mime = sniffMime(file.buffer);
    if (!mime) throw new EhError('VALIDATION', 'Upload a JPG, PNG or PDF receipt.');

    await scanUploadedFile(file.buffer, { fileName: file.originalname });

    const read = await this.queue.run(() => this.readReceipt(file.buffer, mime));
    return this.store(personId, file, mime, read);
  }

  /** The cleaned file and what could be read from it. Reading never stops an upload. */
  async readReceipt(buffer, mime) {
    const { ocr, clock, logger } = this.deps;
    let stored;
    try {
      stored = await sanitize(buffer, mime);
    } catch {
      throw new EhError('VALIDATION', 'This image could not be read. Try another photo or a PDF.');
    }

    // QR first (exact), then OCR for whatever the QR did not supply (FR-CAP-03).
    const started = Date.now();
    const { png, qrText } = await this.analyzer.analyze(stored, mime).catch((err) => {
      logger.warn({ err: err.message }, 'receipt could not be analysed; stored without proposals');
      return { png: null, qrText: null };
    });
    const zatca = qrText ? decodeZatcaQr(qrText, clock()) : null;
    let ocrResult = { engine: ocr.name, text: '', fields: EMPTY_OCR };
    const qrComplete =
      zatca?.decoded && zatca.fields.sellerName && zatca.fields.total && zatca.fields.timestamp;
    if (png && !qrComplete && ocr.name !== 'none') {
      try {
        const text = await ocr.recognize(png);
        ocrResult = { engine: ocr.name, text: text.slice(0, 4000), fields: parseReceiptText(text) };
      } catch (err) {
        logger.warn({ err: err.message }, 'OCR failed; continuing without proposals');
      }
    }
    logger.info(
      { ms: Date.now() - started, qr: Boolean(zatca?.decoded), ocr: ocrResult.engine },
      'receipt analysed',
    );
    return { stored, qrText, zatca, ocrResult };
  }

  async store(personId, file, mime, { stored, qrText, zatca, ocrResult }) {
    const { data, files, clock } = this.deps;
    const sha256 = createHash('sha256').update(file.buffer).digest('hex');
    const filePath = await files.save(stored, mime, clock());
    const row = await data.withTransaction(async (r) => {
      const receipt = await r.receipts.insert(
        {
          expenseId: null,
          personId,
          filePath,
          originalName: file.originalname.slice(0, 255) || `receipt.${mime.split('/')[1]}`,
          mime,
          sizeBytes: stored.length,
          sha256,
          ocrJson: ocrResult,
          qrJson: qrText && zatca ? { text: qrText, result: zatca } : null,
          qrValid: zatca?.decoded ? (zatca.valid ? 'Y' : 'N') : null,
          qrErrors: zatca && !zatca.valid ? zatca.errors.join('; ').slice(0, 1000) : null,
          verifiedByAuditor: 'N',
          source: 'UPLOAD',
        },
        { actorId: personId },
      );
      const sameImage = [...(await r.expenses.findByReceiptHash(sha256))].some(
        (e) => e.personId === personId,
      );
      return { receipt, duplicate: sameImage };
    });

    return toUploadResponse(row.receipt, row.duplicate);
  }

  /** The stored file (caller has checked access). */
  absolutePath(receipt) {
    return this.deps.files.resolve(receipt.filePath);
  }

  async close() {
    await Promise.all([this.analyzer.close(), this.deps.ocr.close()]);
  }
}

export function storedQr(receipt) {
  return receipt.qrJson ?? null;
}

export function toUploadResponse(receipt, duplicate) {
  const qr = storedQr(receipt);
  const ocr = receipt.ocrJson ?? {
    engine: 'none',
    text: '',
    fields: EMPTY_OCR,
  };
  return {
    receiptId: receipt.receiptId,
    originalName: receipt.originalName,
    mime: receipt.mime,
    sizeBytes: receipt.sizeBytes,
    url: receiptUrl(receipt.receiptId),
    qr: {
      found: qr !== null,
      valid: qr?.result.valid ?? false,
      fields: qr?.result.decoded ? qr.result.fields : null,
      errors: qr?.result.errors ?? [],
    },
    ocr: { engine: ocr.engine, fields: ocr.fields },
    duplicate,
  };
}
