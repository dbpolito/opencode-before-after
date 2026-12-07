# Before & After for OpenCode

Save before/after screenshots to an OpenCode session and compare them in a side panel. The **Before & After · 2 comparisons** pill opens the panel beside the conversation. Pick a review and viewport, then drag anywhere on the image to move the split. Hover over the image to reveal the drag handle. In Desktop, the divider also responds to the arrow keys. In Rune, use the **Before**, **Split**, and **After** buttons for keyboard access.

### Browse and manage comparisons

- Every before/after pair gets its own card, even when several pairs are published together. Expand or collapse cards independently.
- The fixed toolbar filters cards by device and sets their canvas size.
- Set **Canvas size** to **Fit**, **Fit width**, or a fixed zoom. Scroll to inspect any part of the enlarged canvas.
- Use a card's **⋯** menu to archive, restore, or delete that pair. Deletion requires confirmation and removes its two saved PNGs.

## Install

Before & After requires **Node.js 24 or later** on the app's `PATH`. It supports local workspaces.

1. **OpenCode Desktop (2.4.4 or later):** Once the package is available on npm, run `opencode plugin add opencode-before-after`. Desktop loads the panel and publishing tool from the package.
2. **OpenCode Rune (contract 1.15):** Download [before-after-rune.zip](https://github.com/dbpolito/opencode-before-after/releases/latest/download/before-after-rune.zip) and extract it into Rune's plugins directory:

   | Platform | Plugins directory |
   | --- | --- |
   | macOS | `~/Library/Application Support/rune-opencode/plugins/` |
   | Windows | `%APPDATA%\rune-opencode\plugins\` |
   | Linux | `${XDG_DATA_HOME:-$HOME/.local/share}/rune-opencode/plugins/` |

   Quit and reopen Rune, approve Before & After, and run `/before-after` in a local session. Rune includes its own publishing tool and does not need the npm package.

**Update:** Run `opencode plugin update opencode-before-after` for Desktop. For Rune, replace the plugin folder with the latest ZIP.

### Try it from a checkout

Rune can load the `plugins/before-after` directory directly:

```sh
"/Applications/OpenCode (Rune).app/Contents/MacOS/opencode-desktop" \
  --plugin-dir "$PWD/plugins/before-after" --plugin-hot
```

For Desktop, run `bun install && bun run build`, then add the checkout's absolute path to `plugins` in your global `opencode.json` or `opencode.jsonc`.

## Capture and publish

> Tighten the spacing on /settings. Before editing, capture screenshots at 1440×900 and 390×844. Capture the same views after the change, keeping the data, theme, and scroll position the same. Save both comparisons to Before & After.

Capture **before the first edit**. When the change already exists, capture from a known earlier revision in a separate checkout and include the revision in `baselineRevision`. If there is no reliable baseline, tell the user and leave the comparison unpublished.

Use the browser tools to capture PNGs and save them inside the calling session's workspace. If the tools save to a temporary directory or a separate baseline checkout, copy the PNGs into the session workspace before calling the tool. Match the device scale as well as the viewport, and use a distinct path for each capture.

Call `before_after.publish` (shown as `rune.before_after_publish` in Rune) with the paths:

```json
{
  "title": "Settings spacing",
  "comparisons": [
    {
      "viewport": "1440×900",
      "preset": "desktop",
      "before": ".screenshots/settings-desktop-before.png",
      "after": ".screenshots/settings-desktop-after.png"
    },
    {
      "viewport": "390×844",
      "before": ".screenshots/settings-mobile-before.png",
      "after": ".screenshots/settings-mobile-after.png"
    }
  ]
}
```

The tool accepts 1–8 uniquely labeled viewport pairs per review. Each screenshot must be a still PNG of up to 4 MiB and 16 megapixels, with neither side exceeding 8192 pixels. Each pair must have equal pixel dimensions. Relative and absolute paths inside the workspace are accepted.

Either image can also be an object like `{"base64":"<PNG bytes encoded in base64>"}`. Inline images share a 2 MiB decoded limit per call; use paths for larger captures. Optionally include a `preset` (for example, `iphone-16` or `ipad-air-11`) or `viewportSize: { "width": 393, "height": 852 }` in CSS pixels. This lets device filtering work even when a screenshot uses a higher device pixel ratio.

A successful publish copies the PNGs into app data, keyed by session. You can remove the workspace copies afterward. Reviews survive restarts in the client where they were published; Rune and Desktop keep separate stores. This MVP leaves capture to the agent and does not generate pixel diffs or store review notes.

## Development

Run `bun run check` for TypeScript, storage tests, and the Desktop build. See [Releasing](https://github.com/dbpolito/opencode-before-after/blob/main/docs/releasing.md) for the GitHub and npm steps.
