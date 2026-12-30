const signature = [137, 80, 78, 71, 13, 10, 26, 10];

function dimensions(bytes) {
  if (bytes.length > 4 * 1024 * 1024) throw new Error("PNG exceeds 4 MiB.");
  if (bytes.length < 45 || !signature.every((byte, i) => bytes[i] === byte))
    throw new Error("Expected a PNG screenshot.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  checkSize(width, height);
  if (view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452)
    throw new Error("Invalid PNG header.");
  for (let offset = 33; offset + 12 <= bytes.length; offset += 12 + view.getUint32(offset)) {
    const type = view.getUint32(offset + 4);
    if (type === 0x6163544c) throw new Error("Use still PNGs for comparison.");
    if (type === 0x49454e44 && offset + 12 === bytes.length) return { width, height };
  }
  throw new Error("Incomplete PNG screenshot.");
}

function checkSize(width, height) {
  if (!width || !height || width > 8192 || height > 8192 || width * height > 16_000_000)
    throw new Error("Unsupported PNG dimensions.");
}

// The same signed-in image source as Rune's Media plugin. Resolve the file
// relative to this session's root, never to a directory supplied in Markdown.
function remoteSource(server, directory, path) {
  if (!directory) throw new Error("Missing remote workspace directory.");
  return `/api/fs/read/${server.EncodeUri(path)}?location%5Bdirectory%5D=${server.EncodeUri(directory)}`;
}

function imageSize(before, after) {
  checkSize(before.width, before.height);
  if (before.width !== after.width || before.height !== after.height)
    throw new Error("Before and after PNG dimensions must match.");
  return { width: before.width, height: before.height };
}

// Reuse the first saved version of a path within this session. The agent uses
// fresh paths for each edit so later workspace changes cannot rewrite history.
async function load(services, owner, pair, active) {
  const { App, Workspace } = services;
  const folder = `captures/${encodeURIComponent(owner.serverId)}/${encodeURIComponent(owner.id)}/`;
  async function read(path) {
    const cached = await App.ReadDataBytesAsync(folder + path);
    if (cached) return { bytes: cached };
    if (!active()) throw new Error("Session changed.");
    const bytes = await Workspace.ReadBytesAsync(path);
    if (!bytes) throw new Error("Cannot read workspace screenshot: " + path);
    return { bytes, save: folder + path };
  }
  const [before, after] = await Promise.all([read(pair.before), read(pair.after)]);
  const size = imageSize(dimensions(before.bytes), dimensions(after.bytes));
  return {
    ...size, before: before.bytes, after: after.bytes,
    async save() {
      for (const file of [before, after]) {
        if (!file.save) continue;
        const result = await App.WriteDataFileAsync(file.save, file.bytes);
        if (!result.ok) throw new Error(result.error || "Could not save the screenshot.");
      }
    },
  };
}

module.exports = { load, remoteSource, imageSize };
