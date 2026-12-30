# Before & After

Each before-and-after pair appears as a separate image in the reply. Click one to open it full screen, then drag the divider to see what changed.

[npm](https://www.npmjs.com/package/opencode-before-after) · [Gallery syntax](https://github.com/dbpolito/opencode-before-after/blob/v0.4.1/docs/gallery.md) · [MIT license](LICENSE)

![Desktop and mobile comparisons side by side in an OpenCode reply](https://raw.githubusercontent.com/dbpolito/opencode-before-after/v0.4.0/screenshots/rune-timeline.png)

## Install

Use OpenCode Desktop (Rune) with GUI plugin contract 1.22 or later. Install on the machine running Desktop:

```sh
opencode plugin add opencode-before-after
```

The plugin includes the **Before & After** skill, which teaches the agent how to capture screenshots and show a gallery in its reply. No Node.js executable or `process` permission is required.

For remote sessions, run the same command on the server if you want the remote agent to have the skill. Desktop can display galleries without a server plugin. It loads images through your existing OpenCode connection using `/api/fs/read/`. Keep the files in the remote workspace so you can reopen them.

## Compare a change

Ask your agent:

> Use the before-after skill. Capture /settings at 1440×900 and 390×844 before editing. Tighten the spacing, capture both sizes again with the same data and theme, and show both comparisons in your reply.

Use **‹** and **›** to move between comparisons, **−**, **+**, and **Fit** to zoom, or **Before**, **Split**, and **After** to switch views. Press Escape to return to the reply.

Use new filenames for each change. In local workspaces, keep the originals until the gallery has rendered. Rune saves a copy on first display, scoped to the session and file path. If the plugin reaches its 64 MiB storage limit, the gallery warns you to keep the originals.

## Upgrading from an older install

Run `opencode plugin update opencode-before-after`. If you installed a ZIP, move `before-after` out of Rune's `plugins` folder and reload plugins. The new renderer accepts workspace paths only. Old ID blocks display as code; the update leaves existing saved files on disk.

For Electron, use [opencode-before-after@0.1.2](https://github.com/dbpolito/opencode-before-after/tree/v0.1.2).
