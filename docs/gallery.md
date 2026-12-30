# Comparison galleries

The bundled `before-after` skill shows agents how to write the block below. You can also include it directly in a reply. Each pair produces one clickable preview.

````markdown
```before-after
- before: .screenshots/settings-42/desktop-before.png
  after: .screenshots/settings-42/desktop-after.png
  viewport: Desktop
- before: .screenshots/settings-42/mobile-before.png
  after: .screenshots/settings-42/mobile-after.png
  viewport: Mobile
```
````

For one pair, the dash is optional:

````markdown
```before-after
before: before.png
after: after.png
```
````

Use 1–8 pairs in display order. Each pair takes `before` and `after` on separate lines and an optional `viewport` label. The format accepts plain or quoted values. Use workspace-relative paths with forward slashes. Absolute paths, URLs, and `..` are rejected.

Match the data, theme, scroll position, viewport, and device scale. Both still PNGs must have the same pixel dimensions. Each can be up to 4 MiB and 16 megapixels, with no side longer than 8192 pixels.

Use fresh paths for each change. Other clients can see the paths in the Markdown.

- **Local workspace:** Rune saves a copy on first display. Keep the originals until the gallery opens. Reusing a path in the same session reuses the saved image on this device.
- **Remote workspace:** Rune loads images from the session directory through the server's `/api/fs/read/` endpoint. Keep the originals on the server. The native image cache does not provide a permanent local copy.
