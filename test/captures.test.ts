import { expect, test } from "bun:test";
import captures from "../plugins/before-after/captures.js";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
const owner = { id: "ses_example", serverId: "local" };
const pair = { before: "old.png", after: "new.png" };
const active = () => true;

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
