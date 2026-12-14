import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

/*
 * Physical attachment storage (README §6 — owner decision: local disk, legacy './attachments/'
 * parity). Files are stored as `<attachmentId>_<sanitised name>` so identical upload names can
 * never overwrite each other and removal is exact; the DB FILE_NAME keeps the client's original
 * name (README §1.2). The database row is authoritative: removing an already-missing file is a
 * no-op. Tests inject an in-memory double instead of this adapter.
 *
 * Writes happen OUTSIDE the database transaction (see stagedUploads.js): `stage` puts the bytes on
 * disk under a temporary name before the transaction opens (an upload streamed to disk by multer
 * is already staged), and `promote` renames the staged file to its final name only after the
 * attachment rows have committed. `discard` drops a staged file when anything fails. A
 * connection (and any row lock) is therefore never held while files are written.
 */
export const ATTACHMENTS_DIR = path.join(process.cwd(), 'attachments');

const safeName = (fileName) => fileName.replace(/[^A-Za-z0-9._-]/g, '_');

export function createDiskStorage({ dir = ATTACHMENTS_DIR } = {}) {
  const fileOf = ({ attachmentId, fileName }) =>
    path.join(dir, `${attachmentId}_${safeName(fileName)}`);
  const stagingDir = path.join(dir, '.staging');

  return {
    async save({ attachmentId, fileName, buffer }) {
      await mkdir(dir, { recursive: true });
      await writeFile(fileOf({ attachmentId, fileName }), buffer);
    },
    async remove({ attachmentId, fileName }) {
      await rm(fileOf({ attachmentId, fileName }), { force: true });
    },
    async read({ attachmentId, fileName }) {
      return readFile(fileOf({ attachmentId, fileName }));
    },
    /** Puts the bytes on disk under a temporary name; a file multer already wrote is kept as is. */
    async stage({ buffer, path: source }) {
      if (source) return { file: source };
      await mkdir(stagingDir, { recursive: true });
      const file = path.join(stagingDir, `${randomUUID()}.upload`);
      await writeFile(file, buffer);
      return { file };
    },
    /** Gives a staged file its final name (after the attachment row committed). */
    async promote({ file }, target) {
      await mkdir(dir, { recursive: true });
      try {
        await rename(file, fileOf(target));
      } catch (error) {
        // A temporary directory on another volume cannot be renamed across; copy instead.
        if (error?.code !== 'EXDEV') throw error;
        await copyFile(file, fileOf(target));
        await rm(file, { force: true });
      }
    },
    async discard({ file }) {
      await rm(file, { force: true });
    },
  };
}
