# Before & After

Compare screenshots beside your OpenCode conversation. Drag the divider to see what changed at each screen size.

[npm](https://www.npmjs.com/package/opencode-before-after) · [Agent tool](https://github.com/dbpolito/opencode-before-after/blob/main/docs/tools.md) · [MIT license](https://github.com/dbpolito/opencode-before-after/blob/main/LICENSE)

![Before & After in Rune, comparing the settings page beside the conversation](https://raw.githubusercontent.com/dbpolito/opencode-before-after/main/screenshots/rune-desktop.png)

## Install

Run this on the machine running OpenCode Dev (Rune). Use a local workspace with Node.js 24 or later on the app’s `PATH`.

```sh
opencode plugin add opencode-before-after
```

Approve `process` so Before & After can run Node.js to save and load screenshots locally. To update, run `opencode plugin update opencode-before-after`.

## Compare a change

Ask your agent in a local session:

> Capture /settings at 1440×900 and 390×844 before editing. Tighten the spacing, capture both sizes again with the same data and theme, and save both pairs to Before & After.

Click the pill above the composer or run `/before-after`. Each pair gets a card. The plugin saves copies of the PNGs locally with the session.

## Upgrading from an older install

If you installed a ZIP, move `before-after` out of Rune's `plugins` folder and reload plugins. The manual copy takes priority over npm. Leave `plugin-data` in place.

For Electron, use [opencode-before-after@0.1.2](https://github.com/dbpolito/opencode-before-after/tree/v0.1.2).
