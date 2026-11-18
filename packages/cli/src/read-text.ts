import { readFile } from 'node:fs/promises';

/** Swaps the bytes of each UTF-16 code unit. Returns null for an odd byte count. */
function decodeUtf16(body: Buffer, bigEndian: boolean): string | null {
  if (body.length % 2 !== 0) return null;
  const littleEndian = bigEndian ? Buffer.from(body).swap16() : body;
  return littleEndian.toString('utf16le');
}

/** Decodes by BOM: UTF-16LE, UTF-16BE, or UTF-8 with or without a BOM. Null for NUL bytes in UTF-8. */
function decodeBytes(bytes: Buffer): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return decodeUtf16(bytes.subarray(2), false);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return decodeUtf16(bytes.subarray(2), true);
  const hasUtf8Bom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  const body = hasUtf8Bom ? bytes.subarray(3) : bytes;
  if (body.includes(0)) return null;
  return body.toString('utf8');
}

/**
 * Decodes a text file without its BOM. Returns null when the bytes are not text, including any
 * NUL character after decoding: that also rejects UTF-32LE, whose BOM starts like UTF-16LE's.
 */
export function decodeText(bytes: Buffer): string | null {
  const text = decodeBytes(bytes);
  return text === null || text.includes('\u0000') ? null : text;
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Reads and decodes a text file. Throws an Error whose message is ready to print. */
export async function readTextFile(file: string): Promise<string> {
  let bytes: Buffer;
  try {
    bytes = await readFile(file);
  } catch (error) {
    throw new Error(`Cannot read ${file}: ${errorText(error)}`);
  }
  const text = decodeText(bytes);
  if (text === null) throw new Error(`Cannot read ${file}: not a text file`);
  return text;
}
