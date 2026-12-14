import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { validateUploadFile } from '../src/shared/storage/uploadValidation.js';

describe('uploadValidation', () => {
  it('accepts valid magic-byte signatures for allowlisted extensions', async () => {
    const samples = [
      { originalname: 'scan.pdf', buffer: Buffer.from('%PDF-1.4\n') },
      { originalname: 'photo.jpg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]) },
      {
        originalname: 'photo.png',
        buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      },
      { originalname: 'anim.gif', buffer: Buffer.from('GIF89a') },
      { originalname: 'report.docx', buffer: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]) },
      {
        originalname: 'legacy.xls',
        buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
      },
      { originalname: 'notes.txt', buffer: Buffer.from('Approved by manager\n') },
      { originalname: 'data.csv', buffer: Buffer.from('id,name\n1,Ali\n') },
    ];

    for (const sample of samples) {
      const result = await validateUploadFile(sample);
      assert.equal(result.ok, true, sample.originalname);
    }
  });

  it('rejects disallowed extensions including xml/html/svg and spoofed signatures', async () => {
    const bad = [
      { originalname: 'payload.xml', buffer: Buffer.from('<?xml version="1.0"?><a/>') },
      { originalname: 'page.html', buffer: Buffer.from('<html></html>') },
      { originalname: 'icon.svg', buffer: Buffer.from('<svg></svg>') },
      { originalname: 'fake.pdf', buffer: Buffer.from('<html><script>alert(1)</script></html>') },
      { originalname: 'fake.png', buffer: Buffer.from('%PDF-1.4\n') },
      { originalname: 'fake.txt', buffer: Buffer.from('<!doctype html><script>alert(1)</script>') },
      { originalname: 'nul.csv', buffer: Buffer.from('a,b\x00c') },
      { originalname: 'empty.pdf', buffer: Buffer.alloc(0) },
    ];

    for (const sample of bad) {
      const result = await validateUploadFile(sample);
      assert.equal(result.ok, false, sample.originalname);
    }
  });

  it('validates disk-staged files by reading only from file.path', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'zr-upload-val-'));
    try {
      const pdfPath = path.join(dir, 'staged.upload');
      await writeFile(pdfPath, Buffer.from('%PDF-1.7\nbody'));
      const ok = await validateUploadFile({ originalname: 'doc.pdf', path: pdfPath, size: 13 });
      assert.equal(ok.ok, true);

      const spoofPath = path.join(dir, 'spoof.upload');
      await writeFile(spoofPath, Buffer.from('MZ\x90\x00'));
      const bad = await validateUploadFile({ originalname: 'doc.pdf', path: spoofPath, size: 4 });
      assert.equal(bad.ok, false);
      assert.equal(bad.reason, 'SIGNATURE');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
