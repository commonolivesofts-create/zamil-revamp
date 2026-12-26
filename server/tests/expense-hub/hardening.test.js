// Regressions of the merge review: input rules lost in the zod → Joi conversion, and limits on
// what an uploaded file or a failing helper can do to the API process.
import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import { describe, it } from 'node:test';
import sharp from 'sharp';
import { publicErrorText } from '../../src/modules/expense-hub/expenseHub.errors.js';
import { TeamsWebhookNotifier } from '../../src/modules/expense-hub/notifications/transports.js';
import { ReceiptAnalyzer } from '../../src/modules/expense-hub/receipts/analyzer.js';
import {
  MAX_INPUT_PIXELS,
  rasterize,
  sanitize,
} from '../../src/modules/expense-hub/receipts/image.js';
import { TesseractOcr } from '../../src/modules/expense-hub/receipts/ocr.js';
import { WorkQueue } from '../../src/modules/expense-hub/receipts/workQueue.js';
import {
  coaQuerySchema,
  expenseInputSchema,
  expenseUpdateSchema,
  reportCreateSchema,
  sendRequestSchema,
} from '../../src/modules/expense-hub/validation/schemas.js';
import { jpegToPdf, sampleReceipt } from './support/sample.js';
import { seededApp, signedIn } from './support/test-utils.js';

const refused = (schema, value, field) =>
  assert.throws(
    () => schema.parse(value),
    (error) => {
      assert.equal(error.code, 'VALIDATION');
      assert.ok(field in error.details.fields, `${field} in ${Object.keys(error.details.fields)}`);
      return true;
    },
  );

describe('input rules of the standalone hub', () => {
  const EXPENSE = {
    typeId: 1,
    expenseDate: '2026-10-12',
    merchant: ' Al Baik ',
    description: '',
    attendees: null,
    justification: '   ',
    amount: '115.00',
    currency: 'SAR',
    quantity: null,
    tripId: null,
    quickPayId: null,
    costCenter: null,
    taxInvoice: false,
    receiptId: null,
  };

  it('stores blank texts as null', () => {
    assert.deepEqual(expenseInputSchema.parse(EXPENSE), {
      ...EXPENSE,
      merchant: 'Al Baik',
      description: null,
      justification: null,
    });
  });

  it('refuses a missing field instead of erasing what was stored', () => {
    for (const field of Object.keys(EXPENSE)) {
      const rest = { ...EXPENSE, version: 1 };
      delete rest[field];
      refused(expenseUpdateSchema, rest, field);
    }
  });

  it('drops unknown fields and refuses loose types', () => {
    const parsed = expenseInputSchema.parse({ ...EXPENSE, personId: 5, approvedAmountSar: 1 });
    assert.equal('personId' in parsed || 'approvedAmountSar' in parsed, false);
    refused(expenseInputSchema, { ...EXPENSE, typeId: '1' }, 'typeId');
    refused(expenseInputSchema, { ...EXPENSE, amount: 115 }, 'amount');
    refused(expenseInputSchema, { ...EXPENSE, amount: '1.234' }, 'amount');
    refused(expenseInputSchema, { ...EXPENSE, taxInvoice: 'true' }, 'taxInvoice');
    refused(expenseInputSchema, { ...EXPENSE, currency: ' SAR' }, 'currency');
    refused(expenseInputSchema, { ...EXPENSE, expenseDate: '2026-02-30' }, 'expenseDate');
  });

  it('takes id lists as JSON arrays only', () => {
    refused(sendRequestSchema, { ids: '[1,2]' }, 'ids');
    refused(reportCreateSchema, { purpose: 'Trip', expenseIds: '[1]' }, 'expenseIds');
    refused(sendRequestSchema, { ids: ['1'] }, 'ids.0');
  });

  it('reads the same yes / no words in a query', () => {
    const read = (includeDisabled) =>
      coaQuerySchema.parse({ segment: 'ACCOUNT', includeDisabled }).includeDisabled;
    for (const word of ['true', '1', 'yes', 'on']) assert.equal(read(word), true);
    for (const word of ['false', '0', 'no', 'off']) assert.equal(read(word), false);
    assert.throws(() => read('maybe'));
  });
});

describe('uploads cannot exhaust or stop the API', () => {
  const flat = (width, height) =>
    sharp({ create: { width, height, channels: 3, background: '#fff' }, limitInputPixels: false });

  it('refuses a small file that unpacks to a huge picture', async () => {
    const side = Math.ceil(Math.sqrt(MAX_INPUT_PIXELS)) + 100;
    const bomb = await flat(side, side).png({ compressionLevel: 9 }).toBuffer();
    assert.ok(bomb.length < 1024 * 1024);
    await assert.rejects(sanitize(bomb, 'image/png'));
    const { app } = await seededApp();
    const res = await (
      await signedIn(app, '1011')
    )
      .post('/api/v1/receipts')
      .attach('file', bomb, 'bomb.png')
      .expect(400);
    assert.equal(res.body.error.code, 'VALIDATION');
  });

  it('works on at most 12 megapixels of a photo', async () => {
    const photo = await flat(8000, 6000).jpeg().toBuffer();
    const { width, height } = await sharp(await rasterize(photo, 'image/jpeg')).metadata();
    assert.ok(width * height <= 12_050_000);
    assert.ok(Math.abs(width / height - 8 / 6) < 0.01);
  });

  it('limits the canvas of a PDF whose page is enormous', async () => {
    const pdf = await jpegToPdf(await sampleReceipt({ format: 'jpeg' }));
    for (const box of ['14400 14400', '3 999999']) {
      const huge = Buffer.from(
        pdf.toString('latin1').replace(/\/MediaBox \[0 0 \d+ \d+\]/, `/MediaBox [0 0 ${box}]`),
        'latin1',
      );
      const png = await rasterize(huge, 'application/pdf');
      const { width, height } = await sharp(png).metadata();
      assert.ok(width * height <= 12_050_000 && height <= 10_001, `${width} x ${height}`);
    }
  });

  it('gives up on a file that takes too long and reads the next one', async () => {
    const analyzer = new ReceiptAnalyzer({ timeoutMs: 1 });
    const receipt = await sampleReceipt();
    await assert.rejects(analyzer.analyze(receipt, 'image/png'), /too long/);
    analyzer.timeoutMs = 30_000;
    assert.ok((await analyzer.analyze(receipt, 'image/png')).qrText);
    assert.deepEqual(await analyzer.analyze(Buffer.from('%PDF-1.4 junk'), 'application/pdf'), {
      png: null,
      qrText: null,
    });
    await analyzer.close();
  });

  it('survives an OCR failure and starts a new worker', async () => {
    const ocr = new TesseractOcr();
    // Without an error handler this ended the process, not only the call.
    await assert.rejects(ocr.recognize(Buffer.from('not a picture')));
    const png = await sampleReceipt({ zatca: null, lines: ['CAREEM TAXI', 'TOTAL SAR 48.00'] });
    assert.match(await ocr.recognize(png), /CAREEM/);
    await ocr.close();
  });

  it('still stores the receipt when reading it fails', async () => {
    const { app, services } = await seededApp();
    services.receipts.analyzer = {
      analyze: async () => {
        throw new Error('worker died');
      },
      close: async () => {},
    };
    const res = await (
      await signedIn(app, '1011')
    )
      .post('/api/v1/receipts')
      .attach('file', await sampleReceipt(), 'a.png')
      .expect(201);
    assert.equal(res.body.qr.found, false);
  });

  it('reads one receipt at a time and refuses a long queue', async () => {
    const queue = new WorkQueue({ maxWaiting: 1 });
    let running = 0;
    const task = async () => {
      running += 1;
      assert.equal(running, 1);
      await new Promise((resolve) => setTimeout(resolve, 20));
      running -= 1;
      return 'done';
    };
    const first = queue.run(task);
    const second = queue.run(task);
    await assert.rejects(queue.run(task), { code: 'RATE_LIMITED', statusCode: 429 });
    assert.deepEqual(await Promise.all([first, second]), ['done', 'done']);
    await assert.rejects(
      queue.run(async () => {
        throw new Error('bad file');
      }),
      /bad file/,
    );
    assert.equal(await queue.run(task), 'done', 'a failure does not block the queue');
  });

  it('answers 400, not 500, to a malformed or unexpected upload', async () => {
    const { app } = await seededApp();
    const agent = await signedIn(app, '1011');
    const part = 'Content-Disposition: form-data; name="file"; filename="a.png"';
    for (const [type, body] of [
      ['multipart/form-data; boundary=x', `--x\r\n${part}\r\n\r\nabc`],
      ['multipart/form-data', 'zz'],
      [
        'multipart/form-data; boundary=x',
        `--x\r\n${part.replace('"file"', '"b"')}\r\n\r\na\r\n--x--`,
      ],
    ]) {
      const res = await agent
        .post('/api/v1/receipts')
        .set('Content-Type', type)
        .send(body)
        .expect(400);
      assert.equal(res.body.error.code, 'VALIDATION');
    }
  });

  it('refuses malware before anything is stored', async () => {
    const { app, data } = await seededApp();
    const count = () => data.read(async (r) => (await r.receipts.list()).length);
    const before = await count();
    const eicar = ['X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR', '-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'];
    const res = await (
      await signedIn(app, '1011')
    )
      .post('/api/v1/receipts')
      .attach('file', Buffer.from(`%PDF-1.4\n${eicar.join('')}`), 'a.pdf')
      .expect(422);
    assert.equal(res.body.error.code, 'MALWARE_DETECTED');
    assert.equal(await count(), before);
  });

  it('answers a clean 404 when the stored file is gone', async () => {
    const { app, data, services } = await seededApp();
    const agent = await signedIn(app, '1011');
    const { body } = await agent
      .post('/api/v1/receipts')
      .attach('file', await sampleReceipt(), 'a.png')
      .expect(201);
    const row = await data.read((r) => r.receipts.get(body.receiptId));
    await rm(services.receipts.absolutePath(row));
    const res = await agent.get(body.url).expect(404);
    assert.match(res.headers['content-type'], /json/);
    assert.equal(res.headers['content-disposition'], undefined);
    assert.equal(res.body.error.code, 'NOT_FOUND');
    assert.throws(() => services.receipts.absolutePath({ filePath: '../../../.env' }), {
      code: 'NOT_FOUND',
    });
  });

  it('limits job runs per client', async () => {
    const { app } = await seededApp();
    const admin = await signedIn(app, '1009');
    const statuses = [];
    for (let i = 0; i < 11; i += 1) {
      statuses.push((await admin.post('/api/v1/admin/jobs/sync-rates/run')).status);
    }
    assert.deepEqual([...new Set(statuses.slice(0, 10))], [200]);
    assert.equal(statuses[10], 429);
  });
});

describe('what users read about failures', () => {
  it('keeps Fusion messages and hides database errors', () => {
    assert.equal(publicErrorText('Supplier site is not valid'), 'Supplier site is not valid');
    assert.equal(publicErrorText(null), null);
    const shown = publicErrorText('ORA-00001: unique constraint (ZRV.EH_REPORTS_UK) violated');
    assert.doesNotMatch(shown, /ORA|EH_REPORTS/);
    const file = publicErrorText("ENOENT: no such file or directory, open 'C:\\\\data\\\\1.pdf'");
    assert.doesNotMatch(file, /ENOENT|data/);
  });

  it('does not wait for ever for the Teams webhook', async () => {
    let options;
    const teams = new TeamsWebhookNotifier('https://example.invalid/hook', async (_url, init) => {
      options = init;
      return { ok: true };
    });
    await teams.post({ title: 'a', text: 'b', url: null });
    assert.ok(options.signal instanceof AbortSignal);
  });
});
