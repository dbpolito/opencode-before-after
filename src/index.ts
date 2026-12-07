import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { Plugin } from "@opencode/plugin";
import storage from "../plugins/before-after/storage.js";
import tool from "../plugins/before-after/input.js";
import { Review, VisualReview } from "./rpc";

const { description, inputSchema } = tool;
const dataDir = join(process.env.XDG_DATA_HOME || join(homedir(), ".local", "share"), "opencode", "before-after");

function run(fields: object, signal?: AbortSignal): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const child = execFile("node", ["-e", storage], {
      timeout: 20_000,
      maxBuffer: 8 * 1024 * 1024,
      signal,
      windowsHide: true,
    }, (error, stdout) => {
      if (error) {
        reject(error.code === "ENOENT" ? new Error("Before & After needs Node.js 24+ on PATH.") : error);
        return;
      }
      try {
        const reply = JSON.parse(stdout);
        if (reply.error) throw new Error(reply.error);
        resolve(reply.value);
      } catch (error) {
        reject(error);
      }
    });
    child.stdin?.on("error", () => {}); // execFile reports spawn and exit errors.
    child.stdin?.end(JSON.stringify({ ...fields, dataDir }));
  });
}

export default Plugin.define({
  id: "before-after",
  async setup(ctx) {
    const rpc = await ctx.rpc.register(VisualReview, {
      list: async ({ sessionId }, { signal }) => Review.array().parse(await run({ action: "list", sessionId }, signal)),
      image: async (input, { signal }) => {
        const image = await run({ action: "image", ...input }, signal);
        if (typeof image !== "string") throw new Error("The saved screenshot could not be loaded.");
        return image;
      },
      manage: async (input, { signal }) => {
        await run({ action: "manage", ...input }, signal);
        await rpc.events.emit("published", { sessionId: input.sessionId }).catch(console.error);
        return true as const;
      },
    });

    const tools = await ctx.tool.transform((editor) => {
      editor.namespace({ name: "before_after", description: "Save UI screenshot comparisons beside this conversation." });
      editor.add({
        name: "publish",
        options: { namespace: "before_after" },
        description,
        input: inputSchema,
        async execute(input, { sessionID, signal }) {
          const review = Review.parse(await run({
            action: "publish",
            sessionId: sessionID,
            directory: ctx.location.directory,
            input,
          }, signal));
          // The durable write has already succeeded. A notification failure should not trigger a retry.
          await rpc.events.emit("published", { sessionId: sessionID }).catch(console.error);
          const count = review.comparisons.length;
          return {
            content: `Saved ${count} ${count === 1 ? "comparison" : "comparisons"} to Before & After: ${review.title}.`,
            metadata: { id: review.id, comparisons: review.comparisons },
          };
        },
      });
    });
    return async () => { await Promise.all([tools.dispose(), rpc.dispose()]); };
  },
});
