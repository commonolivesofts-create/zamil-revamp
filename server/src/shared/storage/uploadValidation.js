import { open } from 'node:fs/promises';

// Shared document-upload allowlist (no html/htm/svg/xml: prevents stored active content / XSS).
export const ALLOWED_UPLOAD_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'gif',
  'txt',
  'doc',
  'docx',
  'pdf',
  'xls',
  'xlsx',
  'csv',
  'ppt',
  'pptx',
  'odt',
]);

const HEADER_BYTES = 512;
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const GIF87A = Buffer.from('GIF87a');
const GIF89A = Buffer.from('GIF89a');
const PDF_SIG = Buffer.from('%PDF-');
const OLE2_SIG = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const RTF_SIG = Buffer.from('{\\rtf');
const ZIP_SIGNATURES = [
  Buffer.from([0x50, 0x4b, 0x03, 0x04]),
  Buffer.from([0x50, 0x4b, 0x05, 0x06]),
  Buffer.from([0x50, 0x4b, 0x07, 0x08]),
];
const BINARY_PREFIXES = [
  Buffer.from('MZ'),
  Buffer.from([0x7f, 0x45, 0x4c, 0x46]), // ELF
  PDF_SIG,
  Buffer.from([0x50, 0x4b, 0x03, 0x04]),
  Buffer.from([0x89, 0x50, 0x4e, 0x47]),
  Buffer.from([0xff, 0xd8, 0xff]),
  Buffer.from('GIF8'),
];
const ACTIVE_MARKUP_PREFIXES = ['<!doctype', '<html', '<script', '<svg', '<?xml'];

export function extractExtension(fileName) {
  if (typeof fileName !== 'string') return '';
  const dot = fileName.lastIndexOf('.');
  if (dot <= 0 || dot === fileName.length - 1) return '';
  return fileName.slice(dot + 1).toLowerCase();
}

async function readFileHeader(file, maxBytes = HEADER_BYTES) {
  if (Buffer.isBuffer(file?.buffer)) {
    return file.buffer.subarray(0, maxBytes);
  }
  if (typeof file?.path === 'string' && file.path.length > 0) {
    const handle = await open(file.path, 'r');
    try {
      const buf = Buffer.allocUnsafe(maxBytes);
      const { bytesRead } = await handle.read(buf, 0, maxBytes, 0);
      return buf.subarray(0, bytesRead);
    } finally {
      await handle.close();
    }
  }
  return Buffer.alloc(0);
}

function isSafeTextHeader(header) {
  if (!header.length || header.includes(0x00)) return false;
  if (
    BINARY_PREFIXES.some(
      (prefix) =>
        header.length >= prefix.length && header.subarray(0, prefix.length).equals(prefix),
    )
  ) {
    return false;
  }
  const text = header
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .trimStart()
    .toLowerCase();
  return !ACTIVE_MARKUP_PREFIXES.some((prefix) => text.startsWith(prefix));
}

export function matchesFileSignature(extension, header) {
  if (!Buffer.isBuffer(header) || header.length === 0) return false;
  switch (extension) {
    case 'jpg':
    case 'jpeg':
      return header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
    case 'png':
      return header.length >= PNG_SIG.length && header.subarray(0, PNG_SIG.length).equals(PNG_SIG);
    case 'gif':
      return (
        header.length >= GIF87A.length &&
        (header.subarray(0, GIF87A.length).equals(GIF87A) ||
          header.subarray(0, GIF89A.length).equals(GIF89A))
      );
    case 'pdf':
      return header.length >= PDF_SIG.length && header.subarray(0, PDF_SIG.length).equals(PDF_SIG);
    case 'docx':
    case 'xlsx':
    case 'pptx':
    case 'odt':
      return (
        header.length >= 4 &&
        ZIP_SIGNATURES.some((sig) => header.subarray(0, sig.length).equals(sig))
      );
    case 'doc':
      return (
        (header.length >= OLE2_SIG.length &&
          header.subarray(0, OLE2_SIG.length).equals(OLE2_SIG)) ||
        (header.length >= RTF_SIG.length && header.subarray(0, RTF_SIG.length).equals(RTF_SIG))
      );
    case 'xls':
    case 'ppt':
      return (
        header.length >= OLE2_SIG.length && header.subarray(0, OLE2_SIG.length).equals(OLE2_SIG)
      );
    case 'txt':
    case 'csv':
      return isSafeTextHeader(header);
    default:
      return false;
  }
}

/**
 * Validates an uploaded file's non-empty size, allowlisted extension, and magic-byte signature.
 * Supports both memory-buffered (`file.buffer`) and disk-staged (`file.path`) multer uploads.
 */
export async function validateUploadFile(file) {
  const size = file?.size ?? file?.buffer?.length ?? 0;
  if (!file || size <= 0) return { ok: false, reason: 'EMPTY' };

  const extension = extractExtension(file.originalname);
  if (!ALLOWED_UPLOAD_EXTENSIONS.has(extension)) return { ok: false, reason: 'EXTENSION' };

  const header = await readFileHeader(file);
  if (!matchesFileSignature(extension, header)) return { ok: false, reason: 'SIGNATURE' };

  return { ok: true, extension };
}
