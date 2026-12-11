import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import { logger } from '../logger/index.js';
import { ATTACHMENTS_DIR } from './diskStorage.js';

/*
 * Attachment uploads without holding a database connection while bytes are written:
 *
 *   1. multer streams each upload to a temporary file (incomingDiskStorage), not into memory;
 *   2. stageUploads() — before the transaction — makes sure every file is on disk (a buffer is
 *      written to a temporary name); a failure here saves nothing;
 *   3. the transaction inserts only the attachment rows;
 *   4. after commit, promoteUploads() renames each staged file to its final name;
 *      on any failure before that, discardUploads() deletes the staged files.
 *
 * Storage doubles without stage/promote (tests) keep the bytes in memory and `save` them after
 * commit. removeLeftoverUploads deletes any temporary file no step took over once the response
 * is done (e.g. a request refused before the service ran).
 */
export const INCOMING_DIR = path.join(ATTACHMENTS_DIR, '.incoming');

/** Multer storage that streams each uploaded file to a temporary file on disk. */
export function incomingDiskStorage({ dir = INCOMING_DIR } = {}) {
  return multer.diskStorage({
    destination: (_req, _file, done) => {
      mkdir(dir, { recursive: true }).then(
        () => done(null, dir),
        (error) => done(error),
      );
    },
    filename: (_req, _file, done) => done(null, `${randomUUID()}.upload`),
  });
}

/** Express middleware: deletes the request's temporary upload files once the response is done. */
export function removeLeftoverUploads(req, res, next) {
  const clean = () => {
    const files = Array.isArray(req.files) ? req.files : req.file ? [req.file] : [];
    for (const file of files) {
      if (file?.path) rm(file.path, { force: true }).catch(() => {});
    }
  };
  res.once('finish', clean);
  res.once('close', clean);
  next();
}

async function stageOne(storage, { buffer, path: source }) {
  if (typeof storage.stage === 'function') {
    return { handle: await storage.stage({ buffer, path: source }) };
  }
  return { buffer: buffer ?? (await readFile(source)) };
}

/** Puts every upload ({ buffer } or { path }) on disk before the transaction, in order. */
export async function stageUploads(storage, uploads) {
  const staged = [];
  try {
    for (const upload of uploads) staged.push(await stageOne(storage, upload));
  } catch (error) {
    await discardUploads(storage, staged);
    throw error;
  }
  return staged;
}

/** Deletes staged files (anything failed before the rows committed). Never throws. */
export async function discardUploads(storage, staged) {
  await Promise.allSettled(
    staged
      .filter((item) => item?.handle && typeof storage.discard === 'function')
      .map((item) => storage.discard(item.handle)),
  );
}

/**
 * After the attachment rows committed: gives each staged file its final name. A failure here
 * cannot undo the committed rows, so it is logged (the row then has no file) and the remaining
 * files are still finalised.
 */
export async function promoteUploads(storage, items) {
  for (const { staged, attachmentId, fileName } of items) {
    try {
      if (staged.handle && typeof storage.promote === 'function') {
        await storage.promote(staged.handle, { attachmentId, fileName });
      } else {
        await storage.save({ attachmentId, fileName, buffer: staged.buffer });
      }
    } catch (error) {
      logger.error(
        { err: error, attachmentId },
        'Attachment row committed but its file could not be finalised',
      );
    }
  }
}
