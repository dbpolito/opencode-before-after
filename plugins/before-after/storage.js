// Passed as a fixed Node program by both hosts. All request data goes through stdin.
module.exports = "const devices = " + JSON.stringify(require("./catalog").devices) + ";\n" + String.raw`
const fs = require("node:fs/promises");
const { constants } = require("node:fs");
const path = require("node:path");
const { randomUUID, createHash } = require("node:crypto");
const { crc32, inflateSync } = require("node:zlib");

const MAX_FILE = 4 * 1024 * 1024;
const INLINE_BYTES = 2 * 1024 * 1024;
const MAX_PIXELS = 16 * 1024 * 1024;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const BATCH_ID = /^[a-f0-9-]{36}$/;

function pngSize(bytes) {
  const invalid = () => { throw new Error("invalid or unsupported PNG"); };
  if (bytes.length < 45 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) invalid();
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (!width || !height || width > 8192 || height > 8192 || width * height > MAX_PIXELS)
    throw new Error("PNG must be at most 16 megapixels and 8192 pixels on either side");
  const depth = bytes[24];
  const color = bytes[25];
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[color];
  const depths = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] }[color];
  if (!depths?.includes(depth) || bytes[26] || bytes[27] || bytes[28] > 1) invalid();

  const data = [];
  let palette = false;
  let ended = false;
  let dataClosed = false;
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const size = bytes.readUInt32BE(offset);
    const end = offset + 8 + size;
    if (end + 4 > bytes.length) invalid();
    const type = bytes.toString("ascii", offset + 4, offset + 8);
    if (!/^[A-Za-z]{4}$/.test(type) || crc32(bytes.subarray(offset + 4, end)) !== bytes.readUInt32BE(end)) invalid();
    if (offset === 8 ? type !== "IHDR" || size !== 13 : type === "IHDR") invalid();
    if (type === "IDAT") {
      if (dataClosed || (color === 3 && !palette)) invalid();
      data.push(bytes.subarray(offset + 8, end));
    } else if (data.length) {
      dataClosed = true;
    }
    if (type === "PLTE") {
      if (palette || data.length || color === 0 || color === 4 || !size || size > 768 || size % 3 ||
          (color === 3 && size / 3 > 2 ** depth)) invalid();
      palette = true;
    }
    if (type === "IEND") {
      if (size || end + 4 !== bytes.length) invalid();
      ended = true;
      break;
    }
    if (type === "acTL" || (/^[A-Z]/.test(type) && !["IHDR", "PLTE", "IDAT"].includes(type))) invalid();
    offset = end + 4;
  }
  if (!ended || !data.length) invalid();

  // Validate the bounded decompressed scanlines, including the seven Adam7 passes.
  const passes = bytes[28]
    ? [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]
    : [[0, 0, 1, 1]];
  const scanlines = passes.map(([x, y, dx, dy]) => {
    const columns = Math.ceil((width - x) / dx);
    const rows = Math.ceil((height - y) / dy);
    return columns > 0 && rows > 0 ? [rows, 1 + Math.ceil(columns * channels * depth / 8)] : [0, 0];
  });
  const expected = scanlines.reduce((sum, [rows, stride]) => sum + rows * stride, 0);
  let pixels;
  try {
    pixels = inflateSync(Buffer.concat(data), { maxOutputLength: expected });
  } catch {
    invalid();
  }
  if (pixels.length !== expected) invalid();
  let offset = 0;
  for (const [rows, stride] of scanlines) {
    for (let row = 0; row < rows; row++, offset += stride) {
      if (pixels[offset] > 4) invalid();
    }
  }
  return { width, height };
}

function inside(root, target) {
  const relative = path.relative(root, target);
  return relative && relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative);
}

async function readCapture(workspace, root, input) {
  if (!/\.png$/i.test(input)) throw new Error("expected a .png path");
  const requested = path.resolve(workspace, input);
  if (!inside(workspace, requested)) throw new Error("path must be inside the session workspace");
  const canonical = await fs.realpath(requested);
  if (!inside(root, canonical)) throw new Error("path resolves outside the session workspace");
  const metadata = await fs.stat(canonical);
  if (!metadata.isFile() || metadata.size > MAX_FILE) throw new Error("expected a regular PNG file of at most 4 MiB");
  const handle = await fs.open(canonical, constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0));
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > MAX_FILE) throw new Error("expected a regular PNG file of at most 4 MiB");
    const current = await fs.realpath(canonical);
    const check = await fs.stat(current);
    if (!inside(root, current) || stat.ino !== check.ino || stat.dev !== check.dev)
      throw new Error("file changed while opening it");
    const bytes = Buffer.alloc(stat.size + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset !== stat.size) throw new Error("file changed while reading it");
    const png = bytes.subarray(0, offset);
    return { canonical, png, ...pngSize(png) };
  } finally {
    await handle.close();
  }
}

function text(value, max, name) {
  if (typeof value !== "string" || !value.trim() || value.length > max)
    throw new Error(name + " must be non-empty and at most " + max + " characters");
  return value.trim();
}

async function publish(folder, directory, input) {
  const title = text(input?.title, 160, "Title");
  const baselineRevision = input.baselineRevision == null ? null : text(input.baselineRevision, 120, "Baseline revision");
  if (!Array.isArray(input.comparisons) || !input.comparisons.length || input.comparisons.length > 8)
    throw new Error("Provide between 1 and 8 viewport comparisons");
  const labels = new Set();
  let inlineBytes = 0;
  function source(value) {
    if (typeof value === "string") return { path: text(value, 4096, "PNG path") };
    const base64 = value?.base64;
    if (Object.keys(value ?? {}).length !== 1 || typeof base64 !== "string" ||
        base64.length > Math.ceil(INLINE_BYTES / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64))
      throw new Error("Supply a workspace PNG path or an object with raw PNG base64");
    const png = Buffer.from(base64, "base64");
    if (png.toString("base64") !== base64) throw new Error("Invalid PNG base64");
    inlineBytes += png.length;
    if (inlineBytes > INLINE_BYTES) throw new Error("Inline PNGs must total at most 2 MiB; use workspace paths for larger captures");
    return { png };
  }
  const work = input.comparisons.map((pair) => {
    const viewport = text(pair?.viewport, 80, "Viewport");
    const key = viewport.toLowerCase().replace(/\s/g, "").replace(/×/g, "x");
    if (labels.has(key)) throw new Error("Duplicate viewport: " + viewport);
    labels.add(key);
    const device = devices.find((item) => item.id === pair.preset);
    if (pair.preset !== undefined && !device) throw new Error("Unknown viewport preset: " + pair.preset);
    const size = pair.viewportSize ?? (device && { width: device.width, height: device.height });
    if (size && ![size.width, size.height].every((n) => Number.isInteger(n) && n >= 1 && n <= 8192))
      throw new Error("Viewport CSS dimensions must be integers from 1 to 8192");
    if (device && (size.width !== device.width || size.height !== device.height))
      throw new Error("Viewport CSS dimensions must match the selected preset");
    return { viewport, preset: device?.id, viewportSize: size, before: source(pair.before), after: source(pair.after) };
  });

  if (!path.isAbsolute(directory)) throw new Error("A local workspace directory is required");
  const workspace = path.resolve(directory);
  const root = await fs.realpath(workspace);
  const id = randomUUID();
  const comparisons = [];
  await fs.mkdir(folder, { recursive: true, mode: 0o700 });
  const staging = await fs.mkdtemp(path.join(folder, ".pending-"));
  try {
    for (const [index, pair] of work.entries()) {
      const capture = async (side) => {
        try {
          const source = pair[side];
          const result = source.path
            ? await readCapture(workspace, root, source.path)
            : { png: source.png, ...pngSize(source.png) };
          await fs.writeFile(path.join(staging, index + "-" + side + ".png"), result.png, { mode: 0o600 });
          return result;
        } catch (error) {
          throw new Error(pair.viewport + " " + side + ": " + error.message);
        }
      };
      const { canonical, width, height } = await capture("before");
      const after = await capture("after");
      if (canonical && canonical === after.canonical)
        throw new Error(pair.viewport + ": before and after must use distinct capture files");
      if (width !== after.width || height !== after.height)
        throw new Error(pair.viewport + ": before and after PNG pixel dimensions must match");
      comparisons.push({ viewport: pair.viewport, preset: pair.preset, viewportSize: pair.viewportSize, width, height });
    }
    const review = { id, title, baselineRevision, createdAt: Date.now(), comparisons };
    await fs.writeFile(path.join(staging, "review.json"), JSON.stringify(review), { mode: 0o600 });
    await fs.rename(staging, path.join(folder, id));
    return { ...review, comparisons: comparisons.map((pair, index) => ({ ...pair, index, archived: false })) };
  } catch (error) {
    await fs.rm(staging, { recursive: true, force: true });
    throw error;
  }
}

async function readReview(folder) {
  return JSON.parse(await fs.readFile(path.join(folder, "review.json"), "utf8"));
}

async function migrateSession(dataDir, key) {
  const legacy = path.join(path.dirname(dataDir), "visual-review", key);
  const entries = await fs.readdir(legacy).catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const batches = entries.filter((entry) => BATCH_ID.test(entry));
  if (!batches.length) return;
  const destination = path.join(dataDir, key);
  await fs.mkdir(destination, { recursive: true, mode: 0o700 });
  await Promise.all(batches.map((entry) =>
    fs.rename(path.join(legacy, entry), path.join(destination, entry)).catch((error) => {
      // Another request may already have moved this batch. An existing destination wins.
      if (!["ENOENT", "EEXIST", "ENOTEMPTY"].includes(error.code)) throw error;
    }),
  ));
}

async function run({ action, dataDir, sessionId, directory, input, id, index, side, operation }) {
  if (!path.isAbsolute(dataDir) || typeof sessionId !== "string" || !sessionId)
    throw new Error("Before & After needs a local session and a writable data directory");
  const key = createHash("sha256").update(sessionId).digest("hex");
  if (path.basename(dataDir) === "before-after") await migrateSession(dataDir, key);
  const folder = path.join(dataDir, key);
  if (action === "publish") return publish(folder, directory, input);
  if (action === "list") {
    const entries = await fs.readdir(folder).catch((error) => {
      if (error.code === "ENOENT") return [];
      throw error;
    });
    const reviews = await Promise.all(entries.filter((entry) => BATCH_ID.test(entry)).map(async (entry) => {
      const batch = path.join(folder, entry);
      const review = await readReview(batch);
      const files = new Set(await fs.readdir(batch));
      return {
        ...review,
        comparisons: files.has("review.deleted") ? [] : review.comparisons.flatMap((pair, index) =>
          files.has(index + ".deleted") ? [] : [{
            ...pair,
            index,
            archived: files.has(index + ".archived") || (files.has("review.archived") && !files.has(index + ".restored")),
          }],
        ),
      };
    }));
    return reviews.filter((review) => review.comparisons.length)
      .sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
  }
  if (typeof id !== "string" || !BATCH_ID.test(id) || !Number.isInteger(index) || index < 0 || index >= 8)
    throw new Error("Invalid Before & After comparison");
  const batch = path.join(folder, id);
  const deleted = path.join(batch, index + ".deleted");
  const archived = path.join(batch, index + ".archived");
  if (action === "image" && (side === "before" || side === "after")) {
    const files = await fs.readdir(batch);
    if (files.includes("review.deleted") || files.includes(index + ".deleted")) throw new Error("Comparison was deleted");
    return (await fs.readFile(path.join(batch, index + "-" + side + ".png"))).toString("base64");
  }
  if (action === "manage" && ["archive", "restore", "delete"].includes(operation)) {
    const review = await readReview(batch);
    if (!review.comparisons[index]) throw new Error("Comparison does not exist");
    if (operation === "delete") {
      await fs.writeFile(deleted, "", { mode: 0o600 });
      await Promise.all(["before", "after"].map((side) =>
        fs.rm(path.join(batch, index + "-" + side + ".png"), { force: true }),
      ));
      await fs.rm(archived, { force: true });
    } else {
      const files = await fs.readdir(batch);
      if (files.includes("review.deleted") || files.includes(index + ".deleted")) throw new Error("Comparison was deleted");
      if (operation === "archive") await fs.writeFile(archived, "", { mode: 0o600 });
      else {
        if (files.includes("review.archived")) await fs.writeFile(path.join(batch, index + ".restored"), "", { mode: 0o600 });
        await fs.rm(archived, { force: true });
      }
    }
    return true;
  }
  throw new Error("Invalid Before & After request");
}

(async () => {
  try {
    if (typeof crc32 !== "function") throw new Error("Before & After needs Node.js 24+ on PATH.");
    const chunks = [];
    let length = 0;
    for await (const chunk of process.stdin) {
      length += chunk.length;
      if (length > 3 * 1024 * 1024) throw new Error("Before & After request is too large; use workspace paths");
      chunks.push(chunk);
    }
    process.stdout.write(JSON.stringify({ value: await run(JSON.parse(Buffer.concat(chunks).toString("utf8"))) }));
  } catch (error) {
    process.stdout.write(JSON.stringify({ error: error.message }));
  }
})();
`;
