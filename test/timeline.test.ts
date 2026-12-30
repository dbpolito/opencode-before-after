import { expect, test } from "bun:test";
import { instructions } from "../src/skill";
import timeline from "../plugins/before-after/timeline.js";

test("the bundled skill teaches a valid gallery", () => {
  const code = instructions.split("```before-after\n")[1].split("```")[0];
  expect(timeline.parse(code)).toEqual([
    { before: ".screenshots/settings-42/desktop-before.png", after: ".screenshots/settings-42/desktop-after.png", viewport: "Desktop" },
    { before: ".screenshots/settings-42/mobile-before.png", after: ".screenshots/settings-42/mobile-after.png", viewport: "Mobile" },
  ]);
});

test("a single pair accepts spaces, quotes and CRLF", () => {
  expect(timeline.parse('before: "old capture.png"\r\nafter: new capture.png\r\n')).toEqual([
    { before: "old capture.png", after: "new capture.png" },
  ]);
});

test("unsafe or incomplete blocks never start a workspace read", () => {
  for (const file of ["../old.png", "a/../old.png", "./old.png", "/old.png", "a\\.png", "file:///old.png", "https://host/old.png", "bad.txt", "same.png"]) {
    expect(timeline.parse(`before: ${file}\nafter: same.png`)).toBeNull();
  }
  for (const input of ['{"id":"36d55fe4-c14d-4b8f-96f9-9bd17a6c545e"}', "before: a.png", "after: b.png",
    "before: a.png\nafter: b.png\nafter: c.png", "- before: a.png\n  after: b.png\n".repeat(9)]) {
    expect(timeline.parse(input)).toBeNull();
  }
});

test("fit respects both limits, preserving aspect ratio for zoom and portrait captures", () => {
  const landscape = { width: 1440, height: 900 };
  expect(timeline.fit(landscape, 640, 600)).toEqual({ width: 640, height: 400 });
  expect(timeline.fit(landscape, 640, 600, 2)).toEqual({ width: 1280, height: 800 });
  expect(timeline.fit({ width: 390, height: 844 }, 560, 422)).toEqual({ width: 195, height: 422 });
});

test("each comparison gets its own tile in declaration order", () => {
  const pairs = [0, 2, 3, 4, 6, 7].map(index => ({
    index, width: index % 2 ? 390 : 1440, height: index % 2 ? 844 : 900,
  }));
  for (const width of [340, 696]) {
    const rows = timeline.rows(pairs, width);
    expect(rows.flatMap(row => row.tiles.map(tile => tile.pair))).toEqual(pairs);
    expect(rows.every(row => row.tiles.length <= (width < 440 ? 2 : 3))).toBe(true);
    expect(rows.every(row => row.height > 0 && row.height <= 330)).toBe(true);
  }
  expect(timeline.rows(pairs.slice(0, 1), 696)[0].tiles).toHaveLength(1);
});
