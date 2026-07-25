import { z } from "zod";
import { Shows, type Source } from "../catalogue/shows.ts";
import { CATEGORIES } from "../domain/categories.ts";
import { SUPPORTED_LANGUAGES } from "../domain/supported-languages.ts";
import { defineJob, type JobContext } from "./registry.ts";

/**
 * The manual admin path — the permanent escape hatch of ADR-0004.
 *
 * It exists because automation will be wrong sometimes, and because a new target
 * language has to be bootstrapped by hand on day one. It is a job rather than an
 * HTTP route: the read API is public and unauthenticated, so it is not somewhere
 * a write belongs.
 *
 * The admin path bypasses *discovery*, not the Published gate. A manually added
 * Show still needs a Confirmed language and a Category before a learner sees it.
 */

const sourceInput = z.object({
  platform: z.enum(["podcast_rss", "youtube_channel"]),
  identity: z.string().trim().min(1),
});

const addShowInput = sourceInput.extend({
  title: z.string().trim().min(1),
  description: z.string().nullish(),
  artworkUrl: z.string().nullish(),
  sourceUrl: z.string().nullish(),
  declaredLanguage: z.string().nullish(),
});

const rejectShowInput = sourceInput.extend({
  reason: z.enum(["unreachable", "language_unconfirmed", "manual"]),
});

const setCategoryInput = sourceInput.extend({
  category: z.enum(CATEGORIES),
  subcategory: z.string().nullish(),
});

const confirmLanguageInput = sourceInput.extend({
  targetLanguage: z.enum(SUPPORTED_LANGUAGES),
});

export type AddShowInput = z.input<typeof addShowInput>;
export type RejectShowInput = z.input<typeof rejectShowInput>;
export type SetCategoryInput = z.input<typeof setCategoryInput>;
export type ConfirmLanguageInput = z.input<typeof confirmLanguageInput>;
export type SourceInput = z.input<typeof sourceInput>;

/**
 * Validates a job's input and hands the body the Source it names plus a writer.
 *
 * Every job here takes a Source and acts on the one Show that has it, so this is
 * the shape they all share.
 */
function onShow<Schema extends z.ZodType<{ platform: Source["platform"]; identity: string }>, Result>(
  schema: Schema,
  act: (
    body: { shows: Shows; source: Source; input: z.output<Schema>; context: JobContext },
  ) => Promise<Result>,
) {
  return async (context: JobContext, rawInput: unknown): Promise<Result> => {
    const input = schema.parse(rawInput);
    const source: Source = { platform: input.platform, identity: input.identity };
    return act({ shows: new Shows(context.db), source, input, context });
  };
}

export const adminJobs = {
  /**
   * Adds a Show by its Source identity. Adding the same Source twice yields one
   * Show — one row per Source, for life.
   */
  "add-show": defineJob({
    run: onShow(addShowInput, async ({ shows, source, input, context }) => {
      const outcome = await shows.record({
        source,
        title: input.title,
        description: input.description,
        artworkUrl: input.artworkUrl,
        sourceUrl: input.sourceUrl,
        declaredLanguage: input.declaredLanguage,
      });
      context.log.info(
        { ...source, ...outcome },
        outcome.created ? "Show added" : "Source already known — one Show per Source",
      );
      return outcome;
    }),
  }),

  /** Records a durable rejection with a reason, keyed on Source identity. */
  "reject-show": defineJob({
    run: onShow(rejectShowInput, async ({ shows, source, input, context }) => {
      await shows.reject(source, input.reason);
      context.log.info({ ...source, reason: input.reason }, "Show rejected");
      return { rejected: true, reason: input.reason };
    }),
  }),

  /**
   * Reports whether a Source is already known to be rejected, and why.
   *
   * This is the cheap question a Sweep asks before paying for a verdict on
   * millions of feeds again (ADR-0004).
   */
  "known-rejection": defineJob({
    run: onShow(sourceInput, async ({ shows, source }) => ({
      reason: await shows.rejectionFor(source),
    })),
  }),

  /**
   * Clears a rejection, returning the Show to the catalogue with its history
   * intact. Unpublishing was a status change, so recovery is a flip (ADR-0006).
   */
  "restore-show": defineJob({
    run: onShow(sourceInput, async ({ shows, source, context }) => {
      await shows.clearRejection(source);
      context.log.info(source, "rejection cleared");
      return { restored: true };
    }),
  }),

  /**
   * Sets a Category by hand, marked so the Classifier can never clobber it
   * (ADR-0001).
   */
  "set-show-category": defineJob({
    run: onShow(setCategoryInput, async ({ shows, source, input, context }) => {
      await shows.setCategoryByHand(source, input.category, input.subcategory ?? null);
      context.log.info({ ...source, category: input.category }, "Category set by hand");
      return { category: input.category, categorySource: "manual" as const };
    }),
  }),

  /**
   * Confirms a target language by hand. How a new target language gets its first
   * Show before detection has ever seen that language.
   */
  "confirm-show-language": defineJob({
    run: onShow(confirmLanguageInput, async ({ shows, source, input, context }) => {
      await shows.confirmLanguage(source, input.targetLanguage, "manual");
      context.log.info({ ...source, targetLanguage: input.targetLanguage }, "target language confirmed by hand");
      return { targetLanguage: input.targetLanguage, signal: "manual" as const };
    }),
  }),
};
