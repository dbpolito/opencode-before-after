import { afterEach, beforeEach, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import storage from "../plugins/before-after/storage.js";

let temp: string;
let directory: string;
const sessionId = "ses_review_test";
const pair = { viewport: "Mobile", before: "before.png", after: "after.png" };

function png(width: number, height: number, color: number) {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const size = Buffer.alloc(4);
    const crc = Buffer.alloc(4);
    size.writeUInt32BE(data.length);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([size, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const stride = width * 3 + 1;
  const pixels = Buffer.alloc(stride * height, color);
  for (let offset = 0; offset < pixels.length; offset += stride) pixels[offset] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(pixels)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function call(action: string, args: object = {}) {
  const reply = spawnSync("node", ["-e", storage], {
    input: JSON.stringify({ action, directory, dataDir: join(temp, "saved"), sessionId, ...args }),
    encoding: "utf8",
  });
  expect(reply.status).toBe(0);
  return JSON.parse(reply.stdout);
}

function publish(comparisons: { viewport: string; before: string | { base64: string }; after: string | { base64: string }; preset?: string }[] = [pair]) {
  return call("publish", { input: { title: "Settings spacing", baselineRevision: "abc123", comparisons } });
}

beforeEach(async () => {
  temp = await mkdtemp(join(tmpdir(), "before-after-"));
  directory = join(temp, "workspace");
  await mkdir(directory);
  await writeFile(join(directory, "before.png"), png(2, 3, 20));
  await writeFile(join(directory, "after.png"), png(2, 3, 180));
});

afterEach(async () => {
  await rm(temp, { recursive: true, force: true });
});

test("publishes both viewports atomically and reopens original bytes after the workspace is removed", async () => {
  const result = publish([pair, { ...pair, viewport: "Desktop", before: join(directory, "before.png") }]);
  expect(result.error).toBeUndefined();
  expect(result.value.baselineRevision).toBe("abc123");
  expect(result.value.comparisons).toEqual([
    { viewport: "Mobile", width: 2, height: 3, index: 0, archived: false },
    { viewport: "Desktop", width: 2, height: 3, index: 1, archived: false },
  ]);
  await rm(directory, { recursive: true });
  expect(call("list").value).toEqual([result.value]);
  expect(call("image", { id: result.value.id, index: 1, side: "after" }).value).toBe(png(2, 3, 180).toString("base64"));
  expect(call("list", { sessionId: "ses_other" }).value).toEqual([]);
  expect(call("image", { sessionId: "ses_other", id: result.value.id, index: 1, side: "after" }).error).toBeDefined();
});

test("rejects a corrupt or mismatched capture without publishing any of the batch", async () => {
  await writeFile(join(directory, "wrong-size.png"), png(3, 2, 30));
  const other = { ...pair, viewport: "Desktop" };
  expect(publish([pair, { ...other, after: "wrong-size.png" }]).error).toContain("dimensions must match");
  const corrupt = png(2, 3, 30);
  corrupt[40] ^= 1;
  await writeFile(join(directory, "corrupt.png"), corrupt);
  expect(publish([pair, { ...other, after: "corrupt.png" }]).error).toContain("invalid or unsupported PNG");
  expect(call("list").value).toEqual([]);
});

test("rejects workspace escapes and duplicate viewport labels", async () => {
  const outside = join(temp, "outside.png");
  await writeFile(outside, png(2, 3, 60));
  await symlink(outside, join(directory, "link.png"), "file");
  expect(publish([{ ...pair, before: "../outside.png" }]).error).toContain("inside the session workspace");
  expect(publish([{ ...pair, before: "link.png" }]).error).toContain("resolves outside");
  expect(publish([pair, { ...pair, viewport: " mobile " }]).error).toContain("Duplicate viewport");
  expect(call("list").value).toEqual([]);
});

test("accepts inline PNGs with device metadata and still validates the bytes", () => {
  const base64 = png(2, 3, 20).toString("base64");
  const review = publish([{ ...pair, preset: "iphone-16", before: { base64 } }]).value;
  expect(review.comparisons[0]).toMatchObject({
    viewport: "Mobile", width: 2, height: 3, preset: "iphone-16",
    viewportSize: { width: 393, height: 852 },
  });
  expect(call("image", { id: review.id, index: 0, side: "before" }).value).toBe(base64);
  expect(publish([{ ...pair, before: { base64: "AAAA" } }]).error).toContain("invalid or unsupported PNG");
});

test("archives and restores a pair, then deletes it without shifting sibling image ids", () => {
  const review = publish([pair, { ...pair, viewport: "Desktop" }]).value;
  const target = { id: review.id, index: 0 };
  expect(call("manage", { ...target, operation: "archive" }).value).toBe(true);
  expect(call("list").value[0].comparisons[0].archived).toBe(true);
  expect(call("image", { ...target, side: "before" }).value).toBe(png(2, 3, 20).toString("base64"));
  expect(call("manage", { ...target, operation: "restore" }).value).toBe(true);
  expect(call("list").value[0].comparisons[0].archived).toBe(false);
  expect(call("manage", { ...target, operation: "delete" }).value).toBe(true);
  expect(call("manage", { ...target, operation: "restore" }).error).toContain("deleted");
  expect(call("image", { ...target, side: "after" }).error).toContain("deleted");
  expect(call("list").value[0].comparisons.map((pair: { index: number }) => pair.index)).toEqual([1]);
  expect(call("image", { id: review.id, index: 1, side: "after" }).value).toBe(png(2, 3, 180).toString("base64"));
});

test("restores one previously grouped archive without restoring its siblings", async () => {
  const { id } = publish([pair, { ...pair, viewport: "Desktop" }]).value;
  const folder = createHash("sha256").update(sessionId).digest("hex");
  await writeFile(join(temp, "saved", folder, id, "review.archived"), "");
  const states = () => call("list").value
    .find((review: { id: string }) => review.id === id).comparisons
    .map((pair: { archived: boolean }) => pair.archived);
  expect(states()).toEqual([true, true]);
  expect(call("manage", { id, index: 1, operation: "restore" }).value).toBe(true);
  expect(states()).toEqual([true, false]);
  expect(call("manage", { id, index: 1, operation: "archive" }).value).toBe(true);
  expect(states()).toEqual([true, true]);
});

test("reopens a legacy Visual Review batch under the new storage name", () => {
  const legacy = join(temp, "visual-review");
  const renamed = join(temp, "before-after");
  const review = call("publish", {
    dataDir: legacy, input: { title: "Legacy review", comparisons: [pair] },
  }).value;
  expect(call("list", { dataDir: renamed }).value).toEqual([review]);
  expect(call("image", { dataDir: renamed, id: review.id, index: 0, side: "before" }).value).toBe(png(2, 3, 20).toString("base64"));
});
