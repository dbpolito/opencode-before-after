# Publish a comparison

The agent captures the images with its browser tools and calls `before_after.publish` (`rune.before_after_publish` in Rune). Capture before the first edit and match the viewport, device scale, data, theme, and scroll position. For a change that already happened, capture the baseline from a known earlier revision in a separate checkout and pass its revision in `baselineRevision`. Leave the comparison unpublished if there's no reliable baseline.

Save screenshots inside the calling session's workspace before publishing. If a browser tool or baseline checkout saves them elsewhere, copy them into the session workspace first.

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

One call accepts 1 to 8 pairs with unique viewport labels. Each pair gets its own card. Images must be still PNGs, up to 4 MiB and 16 megapixels each, with neither side longer than 8192 pixels. Both images in a pair must have the same pixel dimensions.

Paths can be absolute or relative to the workspace. Either image can also be an object like `{"base64":"<PNG bytes encoded in base64>"}`. Inline images share a 2 MiB decoded limit per call; use paths for larger captures.

To make device filtering work with high-DPI screenshots, include a `preset` (for example, `iphone-16` or `ipad-air-11`) or a `viewportSize` such as `{"width":393,"height":852}` in CSS pixels. The captured PNG dimensions can differ from the CSS viewport.
