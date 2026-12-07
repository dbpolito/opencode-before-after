const baselineRule = "Capture the baseline before the first edit. If the change already happened, use a known earlier revision in a separate checkout and provide baselineRevision. If no reliable baseline exists, tell the user and do not publish. Match data, theme, scroll position, viewport, and device scale in both captures.";
const { devices } = require("./catalog");

const capture = (side) => ({
  description: side + " capture. Prefer a workspace path. Inline base64 PNGs are limited to 2 MiB decoded in total per call.",
  anyOf: [
    { type: "string", minLength: 1, maxLength: 4096 },
    {
      type: "object", additionalProperties: false, required: ["base64"],
      properties: { base64: { type: "string", minLength: 4, maxLength: 2796204, description: "Raw standard base64 PNG bytes, with no data URL prefix." } },
    },
  ],
});

module.exports = {
  description: "Save matching before/after PNG screenshots to Before & After for this session. " + baselineRule,
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["title", "comparisons"],
    properties: {
      title: { type: "string", minLength: 1, maxLength: 160 },
      baselineRevision: { type: "string", minLength: 1, maxLength: 120, description: "Label for a baseline captured from an earlier revision." },
      comparisons: {
        type: "array", minItems: 1, maxItems: 8,
        items: {
          type: "object", additionalProperties: false,
          required: ["viewport", "before", "after"],
          properties: {
            viewport: { type: "string", minLength: 1, maxLength: 80, description: "Unique viewport label, e.g. 1440×900." },
            before: capture("Baseline"),
            after: capture("Updated"),
            preset: {
              type: "string", enum: devices.map((device) => device.id),
              description: "Capture preset (CSS pixels): " + devices.map((device) => device.id + " " + device.width + "×" + device.height).join(", "),
            },
            viewportSize: {
              type: "object", additionalProperties: false, required: ["width", "height"],
              description: "Browser viewport in CSS pixels, independent of the PNG dimensions and device scale.",
              properties: {
                width: { type: "integer", minimum: 1, maximum: 8192 },
                height: { type: "integer", minimum: 1, maximum: 8192 },
              },
            },
          },
        },
      },
    },
  },
};
