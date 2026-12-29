// Limits cover the entire UTF-8 JSON request, including metadata.
// A revision-aware push may contain both a new workbook and its merge base.
export const MAX_WORKBOOK_PAYLOAD_BYTES = 128 * 1024 * 1024;
export const MAX_PUSH_PAYLOAD_BYTES = 2 * MAX_WORKBOOK_PAYLOAD_BYTES;

// Avoid allocating another workbook-sized buffer during browser preflight.
export function exceedsUtf8Limit(text: string, limit: number): boolean {
  if (text.length > limit) return true;
  if (text.length * 3 <= limit) return false;
  const encoder = new TextEncoder();
  const buffer = new Uint8Array(64 * 1024);
  let bytes = 0;
  for (let offset = 0; offset < text.length;) {
    // Some browsers copy the entire input slice for each call. Bound it too.
    // Extra lookahead keeps a surrogate pair at the buffer edge intact.
    const chunk = text.slice(offset, offset + buffer.length + 1);
    const { read, written } = encoder.encodeInto(chunk, buffer);
    offset += read;
    bytes += written;
    if (bytes > limit) return true;
  }
  return false;
}
