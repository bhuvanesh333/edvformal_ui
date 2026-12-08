/**
 * Minimal client-side `.zip` reader for the "Select Top Module" step: pull
 * the path and text of every entry that looks like an HDL source file, so its
 * module declarations can be scanned the same way an individually-uploaded
 * file's are, and the entry's in-archive path can be shown alongside each
 * candidate module. Deliberately not a general-purpose unzip — no directory
 * listing, no write support, just "give me these entries' path and text" —
 * so it stays a plain ZIP central-directory parse plus the browser's own
 * `DecompressionStream` for the deflated bytes, with no new dependency for
 * what's otherwise a one-off scan.
 */

/** Extensions worth scanning for `module` declarations. */
const SOURCE_EXTENSIONS = ['.v', '.vh', '.sv', '.svh', '.sva'];

const ZIP_EOCD_SIGNATURE = 0x06054b50;
const ZIP_CENTRAL_DIRECTORY_SIGNATURE = 0x02014b50;
/** Central directory file header is fixed-size up to the filename. */
const CENTRAL_HEADER_FIXED_SIZE = 46;
/** Local file header is fixed-size up to the filename. */
const LOCAL_HEADER_FIXED_SIZE = 30;

const STORED = 0;
const DEFLATED = 8;

interface ZipEntry {
  readonly name: string;
  readonly method: number;
  readonly data: Uint8Array;
}

/** Scans backward from the end of the file for the End Of Central Directory
 * record — its variable-length comment field is why this isn't just "the
 * last 22 bytes". */
function findEndOfCentralDirectory(view: DataView, length: number): number {
  const searchFloor = Math.max(0, length - 22 - 0xffff);
  for (let offset = length - 22; offset >= searchFloor; offset -= 1) {
    if (view.getUint32(offset, true) === ZIP_EOCD_SIGNATURE) return offset;
  }
  return -1;
}

function readCentralDirectory(bytes: Uint8Array, view: DataView): readonly ZipEntry[] {
  const eocdOffset = findEndOfCentralDirectory(view, bytes.length);
  if (eocdOffset === -1) return [];

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const centralDirectoryOffset = view.getUint32(eocdOffset + 16, true);

  const entries: ZipEntry[] = [];
  let offset = centralDirectoryOffset;

  for (let i = 0; i < totalEntries; i += 1) {
    if (view.getUint32(offset, true) !== ZIP_CENTRAL_DIRECTORY_SIGNATURE) break;

    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);
    const name = new TextDecoder().decode(
      bytes.subarray(offset + CENTRAL_HEADER_FIXED_SIZE, offset + CENTRAL_HEADER_FIXED_SIZE + nameLength),
    );

    // The local header's own filename/extra field lengths are read fresh
    // rather than reused from the central directory — they're allowed to
    // differ, so this is where the compressed data actually starts.
    const localNameLength = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLength = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + LOCAL_HEADER_FIXED_SIZE + localNameLength + localExtraLength;

    if (!name.endsWith('/')) {
      entries.push({ name, method, data: bytes.subarray(dataStart, dataStart + compressedSize) });
    }

    offset += CENTRAL_HEADER_FIXED_SIZE + nameLength + extraLength + commentLength;
  }

  return entries;
}

/** One HDL-source-looking zip entry's in-archive path and decoded text. */
export interface ZipSourceText {
  readonly path: string;
  readonly text: string;
}

async function decodeEntryText(entry: ZipEntry): Promise<string | null> {
  if (entry.method === STORED) {
    return new TextDecoder().decode(entry.data);
  }

  if (entry.method === DEFLATED && typeof DecompressionStream !== 'undefined') {
    // `Blob`'s `BlobPart` type requires an `ArrayBuffer`-backed view, not the
    // wider `ArrayBufferLike` (which also covers `SharedArrayBuffer`) that
    // `Uint8Array` is typed against generically — a plain copy satisfies it.
    const decompressed = new Blob([entry.data.slice()])
      .stream()
      .pipeThrough(new DecompressionStream('deflate-raw'));
    const buffer = await new Response(decompressed).arrayBuffer();
    return new TextDecoder().decode(buffer);
  }

  // An uncommon compression method (bzip2, LZMA, …), or a browser without
  // `DecompressionStream` — that entry just doesn't contribute candidates.
  return null;
}

/** Every HDL-source-looking entry's path and decoded text, for module-name scanning. */
export async function readZipSourceTexts(file: File): Promise<readonly ZipSourceText[]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = readCentralDirectory(bytes, view).filter((entry) =>
    SOURCE_EXTENSIONS.some((extension) => entry.name.toLowerCase().endsWith(extension)),
  );

  const results = await Promise.all(
    entries.map(async (entry) => ({ path: entry.name, text: await decodeEntryText(entry) })),
  );
  return results.filter((result): result is ZipSourceText => result.text !== null);
}
