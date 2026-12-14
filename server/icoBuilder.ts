/**
 * Pure TypeScript Windows `.ico` container builder & inspector.
 * Encodes multi-resolution PNG frames (16–256 px) into a standard ICO binary
 * supported natively by Windows Explorer, Desktop/Start Menu shortcuts, Taskbar, and browsers.
 */

export interface IcoPngFrame {
  /** Pixel width & height (1..256). 256 is stored as 0 per ICO specification. */
  size: number;
  png: Buffer;
}

export interface IcoInspectionEntry {
  width: number;
  height: number;
  bitCount: number;
  bytesInRes: number;
  imageOffset: number;
  isPng: boolean;
}

export interface IcoInspectionResult {
  valid: boolean;
  count: number;
  entries: IcoInspectionEntry[];
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function isPngBuffer(buf: Buffer): boolean {
  return buf.length >= 24 && buf.subarray(0, 8).equals(PNG_SIGNATURE);
}

export function readPngDimensions(buf: Buffer): { width: number; height: number } | null {
  if (!isPngBuffer(buf)) return null;
  // IHDR chunk starts at offset 8 (4 length + 4 'IHDR' + 4 width + 4 height)
  if (buf.subarray(12, 16).toString('ascii') !== 'IHDR') return null;
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  return { width, height };
}

export function buildIcoFromPngBuffers(frames: IcoPngFrame[]): Buffer {
  if (frames.length === 0) {
    throw new Error('At least one PNG frame is required to build an ICO file.');
  }

  const sorted = [...frames].sort((a, b) => a.size - b.size);
  for (const frame of sorted) {
    if (!Number.isInteger(frame.size) || frame.size < 1 || frame.size > 256) {
      throw new Error(`Invalid ICO frame size: ${frame.size} (expected integer 1..256).`);
    }
    if (!isPngBuffer(frame.png)) {
      throw new Error(`Frame ${frame.size}x${frame.size} is not a valid PNG buffer.`);
    }
  }

  const headerSize = 6;
  const dirEntrySize = 16;
  const dataStartOffset = headerSize + dirEntrySize * sorted.length;

  const totalPayload = sorted.reduce((acc, f) => acc + f.png.length, 0);
  const out = Buffer.alloc(dataStartOffset + totalPayload);

  // ICONDIR header
  out.writeUInt16LE(0, 0); // reserved
  out.writeUInt16LE(1, 2); // type = 1 (ICO)
  out.writeUInt16LE(sorted.length, 4);

  let currentOffset = dataStartOffset;
  sorted.forEach((frame, idx) => {
    const entryOffset = headerSize + idx * dirEntrySize;
    const dimByte = frame.size === 256 ? 0 : frame.size;

    out.writeUInt8(dimByte, entryOffset + 0); // width
    out.writeUInt8(dimByte, entryOffset + 1); // height
    out.writeUInt8(0, entryOffset + 2); // colorCount (0 for >= 8bpp)
    out.writeUInt8(0, entryOffset + 3); // reserved
    out.writeUInt16LE(1, entryOffset + 4); // planes
    out.writeUInt16LE(32, entryOffset + 6); // bitCount
    out.writeUInt32LE(frame.png.length, entryOffset + 8); // bytesInRes
    out.writeUInt32LE(currentOffset, entryOffset + 12); // imageOffset

    frame.png.copy(out, currentOffset);
    currentOffset += frame.png.length;
  });

  return out;
}

export function inspectIcoBuffer(buf: Buffer): IcoInspectionResult {
  if (buf.length < 6) {
    return { valid: false, count: 0, entries: [] };
  }

  const reserved = buf.readUInt16LE(0);
  const type = buf.readUInt16LE(2);
  const count = buf.readUInt16LE(4);
  if (reserved !== 0 || type !== 1 || count === 0) {
    return { valid: false, count: 0, entries: [] };
  }

  const minHeaderEnd = 6 + count * 16;
  if (buf.length < minHeaderEnd) {
    return { valid: false, count: 0, entries: [] };
  }

  const entries: IcoInspectionEntry[] = [];
  for (let i = 0; i < count; i++) {
    const base = 6 + i * 16;
    const rawW = buf.readUInt8(base + 0);
    const rawH = buf.readUInt8(base + 1);
    const bitCount = buf.readUInt16LE(base + 6);
    const bytesInRes = buf.readUInt32LE(base + 8);
    const imageOffset = buf.readUInt32LE(base + 12);

    if (imageOffset < minHeaderEnd || imageOffset + bytesInRes > buf.length) {
      return { valid: false, count: 0, entries: [] };
    }

    const slice = buf.subarray(imageOffset, imageOffset + bytesInRes);
    entries.push({
      width: rawW === 0 ? 256 : rawW,
      height: rawH === 0 ? 256 : rawH,
      bitCount,
      bytesInRes,
      imageOffset,
      isPng: isPngBuffer(slice),
    });
  }

  return { valid: true, count, entries };
}
