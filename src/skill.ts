import type { Plugin, Skill } from "@opencode/plugin";

export const instructions = `Show UI changes in an interactive Before & After gallery in OpenCode Desktop.

Capture the baseline before editing. For completed work use a known earlier revision in a separate checkout. If there is no reliable baseline, explain that instead of inventing a comparison. Follow the user's instructions about browser access.

Capture the same viewport, scale, data, theme and scroll position after editing. Use still PNGs, at most 4 MiB and 16 megapixels each, with identical pixel dimensions within each pair. Save them inside the current workspace with fresh, unique paths for each change. In a remote session the files must be in the server workspace. Copy temporary captures there if needed. Keep the files available so the user can reopen the comparison; do not commit them unless requested.

In your reply put one fenced before-after block where the gallery belongs. Use the actual workspace-relative paths with forward slashes. Include 1–8 pairs, in display order. The viewport label is optional. Example:

\`\`\`before-after
- before: .screenshots/settings-42/desktop-before.png
  after: .screenshots/settings-42/desktop-after.png
  viewport: Desktop
- before: .screenshots/settings-42/mobile-before.png
  after: .screenshots/settings-42/mobile-after.png
  viewport: Mobile
\`\`\`

The block itself renders the gallery. No publishing call or extra image links are needed.`;

export default {
  id: "before-after",
  async setup(ctx) {
    const registration = await ctx.skill.transform(editor => {
      editor.add({
        id: "before-after" as Skill.Info["id"],
        name: "Before & After" as Skill.Info["name"],
        path: "skill://before-after/SKILL.md" as Skill.Info["path"],
        description: "Use when comparing screenshots, showing UI changes before and after edits, or creating an interactive before-and-after gallery in a reply.",
        content: instructions,
      });
    });
    return () => registration.dispose();
  },
} satisfies Plugin.Plugin;
