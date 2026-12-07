import { Rpc } from "@opencode/plugin/rpc";
import { z } from "zod";

export const Review = z.object({
  id: z.string(),
  title: z.string(),
  baselineRevision: z.string().nullable(),
  createdAt: z.number(),
  comparisons: z.array(z.object({
    index: z.number().int().min(0).max(7),
    archived: z.boolean(),
    viewport: z.string(),
    width: z.number().positive(),
    height: z.number().positive(),
    preset: z.string().optional(),
    viewportSize: z.object({ width: z.number().positive(), height: z.number().positive() }).optional(),
  })),
});
export type Review = z.infer<typeof Review>;

const session = z.object({ sessionId: z.string().min(1) });
const comparison = session.extend({ id: z.uuid(), index: z.number().int().min(0).max(7) });
export type Operation = "archive" | "restore" | "delete";
export const VisualReview = Rpc.define({
  id: "before-after",
  methods: {
    list: { input: session, output: z.array(Review) },
    image: {
      input: comparison.extend({ side: z.enum(["before", "after"]) }),
      output: z.string(),
    },
    manage: {
      input: comparison.extend({ operation: z.enum(["archive", "restore", "delete"]) }),
      output: z.literal(true),
    },
  },
  events: { published: { schema: session } },
});
