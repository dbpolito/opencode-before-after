# Before & After

Compare screenshots beside your conversation in **OpenCode Desktop (Electron)** and **OpenCode Rune**. Ask the agent for a before and an after shot, then drag the divider to see what changed. The comparison stays with the session.

[npm](https://www.npmjs.com/package/opencode-before-after) · [Agent tool](https://github.com/dbpolito/opencode-before-after/blob/main/docs/tools.md) · [MIT license](https://github.com/dbpolito/opencode-before-after/blob/main/LICENSE)

![Before & After in Rune, comparing the settings page beside the conversation](https://raw.githubusercontent.com/dbpolito/opencode-before-after/main/screenshots/rune-desktop.png)

## Install

The plugin works in local workspaces and needs Node.js 24 or later on the app's `PATH`.

### OpenCode Desktop (Electron)

```sh
opencode plugin add opencode-before-after
```

Desktop 2.4.4 or later loads the panel and publishing tool from the npm package.

### OpenCode Rune

Rune needs a build with the JavaScript plugin API (contract 1.15). [Download the ZIP](https://github.com/dbpolito/opencode-before-after/releases/latest/download/before-after-rune.zip) and copy the extracted `before-after` folder into Rune's plugins directory:

| Platform | Rune plugins directory |
| --- | --- |
| macOS | `~/Library/Application Support/rune-opencode/plugins/` |
| Windows | `%APPDATA%\rune-opencode\plugins\` |
| Linux | `${XDG_DATA_HOME:-$HOME/.local/share}/rune-opencode/plugins/` |

Reopen Rune and approve **Before & After**. Rune loads the folder directly and does not need the npm package.

### Update

- **Electron:** Run `opencode plugin update opencode-before-after`.
- **Rune:** Replace the plugin folder with the one from the new ZIP and approve the update.

## Compare a change

In a local session, ask your agent something like:

> Tighten the spacing on /settings. Before editing, capture it at 1440×900 and 390×844. After the change, capture both sizes again with the same data, theme, scroll position, and device scale. Save both pairs to Before & After.

Click the **Before & After · 2 comparisons** pill above the composer, or run `/before-after` to open the panel. Each viewport gets its own card. Drag anywhere on the image to move the split. Use the toolbar to filter by device or change the canvas zoom. The card's **⋯** menu lets you archive, restore, or delete that pair.

In Desktop, focus the divider and use the arrow keys. In Rune, use the **Before**, **Split**, and **After** buttons.

Capture the baseline before the first edit. If the edit already happened, use a known earlier revision in a separate checkout and label it. If there's no reliable baseline, leave the comparison unpublished.

The agent calls `before_after.publish` (`rune.before_after_publish` in Rune) with matching PNGs. See [tool inputs and examples](https://github.com/dbpolito/opencode-before-after/blob/main/docs/tools.md).

## Your data

The plugin copies published PNGs into app data, so you can remove the workspace copies. Comparisons survive restarts. Electron and Rune keep separate local stores.

## Development

Run `bun install && bun run check` for type checking, storage tests, and the Desktop build. To try the Desktop build, add the checkout's absolute path to `plugins` in your global `opencode.json` or `opencode.jsonc`.

Rune can load the plugin directly from a checkout:

```sh
"/Applications/OpenCode (Rune).app/Contents/MacOS/opencode-desktop" \
  --plugin-dir "$PWD/plugins/before-after" --plugin-hot
```

See the [release and publishing steps](https://github.com/dbpolito/opencode-before-after/blob/main/docs/releasing.md).
