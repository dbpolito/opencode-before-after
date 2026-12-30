import { expect, test } from "bun:test";
import captures from "../plugins/before-after/captures.js";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
const owner = { id: "ses_example", serverId: "local" };
const pair = { before: "old.png", after: "new.png" };
const active = () => true;

test("remote images use the active server's file route with the session workspace", () => {
  const server = { EncodeUri: encodeURIComponent };
  const path = ".screenshots/old #1+%?.png";
  const directory = "/home/dev/Site & Docs";
  const src = captures.remoteSource(server, directory, path);
  expect(src).toBe("/api/fs/read/.screenshots%2Fold%20%231%2B%25%3F.png?location%5Bdirectory%5D=%2Fhome%2Fdev%2FSite%20%26%20Docs");
  expect(() => captures.remoteSource(server, "", path)).toThrow("Missing remote workspace");
});

test("native image dimensions must match before the slider is enabled", () => {
  const desktop = { width: 1440, height: 900 };
  expect(captures.imageSize(desktop, desktop)).toEqual(desktop);
  expect(() => captures.imageSize(desktop, { ...desktop, width: 720 })).toThrow("must match");
  expect(() => captures.imageSize({ width: 8192, height: 8192 }, desktop)).toThrow("Unsupported");
});

function fixture() {
  const workspace = new Map([[pair.before, png], [pair.after, png]]);
  const saved = new Map<string, Buffer>();
  const services = {
    App: {
      ReadDataBytesAsync: async (path: string) => saved.get(path) ?? null,
      WriteDataFileAsync: async (path: string, bytes: Buffer) => {
        saved.set(path, bytes);
        return { ok: true };
      },
    },
    Workspace: { ReadBytesAsync: async (path: string) => workspace.get(path) ?? null },
  };
  return { workspace, saved, services };
}

test("snapshots persist after the originals disappear, scoped to session and server", async () => {
  const { workspace, saved, services } = fixture();
  const result = await captures.load(services, owner, pair, active);
  expect(saved.size).toBe(0);
  await result.save();
  workspace.clear();
  const restored = await captures.load(services, owner, pair, active);
  expect(restored.before).toEqual(png);
  expect(restored.after).toEqual(png);
  for (const other of [{ ...owner, id: "another" }, { ...owner, serverId: "another" }]) {
    await expect(captures.load(services, other, pair, active)).rejects.toThrow("Cannot read");
  }
});

test("invalid, mismatched, or interrupted pairs are never saved", async () => {
  const { workspace, saved, services } = fixture();
  await expect(captures.load(services, owner, pair, () => false)).rejects.toThrow("Session changed");
  const different = Buffer.from(png);
  different.writeUInt32BE(2, 16);
  workspace.set(pair.after, different);
  await expect(captures.load(services, owner, pair, active)).rejects.toThrow("must match");
  workspace.set(pair.after, png.subarray(0, -12));
  await expect(captures.load(services, owner, pair, active)).rejects.toThrow("Incomplete");
  expect(saved.size).toBe(0);
});

test("save failure leaves the in-memory comparison usable", async () => {
  const { services } = fixture();
  services.App.WriteDataFileAsync = async () => ({ ok: false, error: "quota exceeded" });
  const result = await captures.load(services, owner, pair, active);
  await expect(result.save()).rejects.toThrow("quota exceeded");
  expect(result.before).toEqual(png);
});
