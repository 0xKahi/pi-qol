import z from 'zod';

const BetterSessionTreeLayoutSchema = z.enum(['inline', 'overlay']);
export type BetterSessionTreeLayout = z.infer<typeof BetterSessionTreeLayoutSchema>;

/** Fraction of terminal rows available to the whole tree dialog. */
const BetterSessionTreeMaxHeightSchema = z.number().gt(0).max(1);

export const BetterSessionTreeConfigSchema = z.object({
  enabled: z.boolean().default(false),
  layout: BetterSessionTreeLayoutSchema.default('inline'),
  maxHeight: BetterSessionTreeMaxHeightSchema.default(0.4),
});
export type BetterSessionTreeConfig = z.infer<typeof BetterSessionTreeConfigSchema>;

export const DEFAULT_BETTER_SESSION_TREE_CONFIG = BetterSessionTreeConfigSchema.parse({});

export const PartialBetterSessionTreeConfigSchema = z.object({
  enabled: z.boolean().optional(),
  layout: BetterSessionTreeLayoutSchema.optional(),
  maxHeight: BetterSessionTreeMaxHeightSchema.optional(),
});
export type PartialBetterSessionTreeConfig = z.infer<typeof PartialBetterSessionTreeConfigSchema>;
