// Reads the files inside a small zip. Only what a downloaded guide needs: no encryption, no huge archives.
const MAX_FILES = 100, MAX_SIZE = 5e6;

export async function unzip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), out = [];
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('Not a zip');
  let at = v.getUint32(end + 16, true);
  for (let n = Math.min(v.getUint16(end + 10, true), MAX_FILES); n > 0; n--) {
    if (v.getUint32(at, true) !== 0x02014b50) throw new Error('Damaged zip');
    const method = v.getUint16(at + 10, true), packed = v.getUint32(at + 20, true), size = v.getUint32(at + 24, true);
    const nameLen = v.getUint16(at + 28, true), start = v.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen));
    at += 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    if (size > MAX_SIZE || (method !== 0 && method !== 8)) continue;
    const from = start + 30 + v.getUint16(start + 26, true) + v.getUint16(start + 28, true), data = bytes.subarray(from, from + packed);
    out.push({ name, text: async () => new TextDecoder().decode(method ? await inflate(data) : data) });
  }
  return out;
}
/** Stops at the limit, whatever size the zip claims. */
async function inflate(data) {
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = [];
  for (let total = 0; ;) {
    const { done, value } = await reader.read();
    if (done) break;
    if ((total += value.length) > MAX_SIZE) { await reader.cancel(); throw new Error('Too large'); }
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}
