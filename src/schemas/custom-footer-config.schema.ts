import z from 'zod';
import { ColorHexSchema } from './shared-config.schema';

const AgentNameSchema = z
  .string()
  .refine(value => value.trim().length > 0, { message: 'Agent name must not be empty' })
  .default('DEFAULT');

const subscriptionUsageColors = {
  subUsageLow: ColorHexSchema.optional().describe('Subscription usage bar fill at up to 60% usage. Defaults to the theme success color.'),
  subUsageMedium: ColorHexSchema.optional().describe(
    'Subscription usage bar fill above 60% and up to 80% usage. Defaults to the theme warning color.',
  ),
  subUsageHigh: ColorHexSchema.optional().describe('Subscription usage bar fill above 80% usage. Defaults to the theme error color.'),
};

const CustomFooterColorsSchema = z.object({
  directory: ColorHexSchema.optional(),
  modelName: ColorHexSchema.optional(),
  agentName: ColorHexSchema.optional(),
  gitBranchBg: ColorHexSchema.optional().default('#444a73'),
  ...subscriptionUsageColors,
});

const CustomFooterIconsSchema = z.object({
  directory: z.string().optional().default(' '),
  refresh: z.string().optional().default(''),
  cache: z.string().optional().default(' '),
  cacheRead: z.string().optional().default(' '),
  cacheWrite: z.string().optional().default(' '),
});

const AnimatedIconSchema = z.enum(['ruby', 'emerald', 'diamond', 'glass', 'megamind', 'pearl', 'earth', 'sun', 'ippon-seo-nagi', 'random']);

const SubscriptionProviderIconSchema = z.enum(['auto', 'none']).describe('Show a subscription provider icon on Kitty terminals, or always use text.');
const LegacyUsageBarSchema = z.boolean().describe('Use the legacy provider-colored subscription usage bar in the footer and model selector.');

const CustomFooterDisplaySchema = z.object({
  tokens: z.boolean().optional().default(true),
  cache: z.boolean().optional().default(true),
  agentName: z.boolean().optional().default(false),
  animatedIcon: AnimatedIconSchema.optional(),
  subscriptionProviderIcon: SubscriptionProviderIconSchema.default('auto'),
  legacyUsageBar: LegacyUsageBarSchema.default(false),
});

const DEFAULT_CUSTOM_FOOTER_COLORS = CustomFooterColorsSchema.parse({});
const DEFAULT_CUSTOM_FOOTER_ICONS = CustomFooterIconsSchema.parse({});
const DEFAULT_CUSTOM_FOOTER_DISPLAY = CustomFooterDisplaySchema.parse({});

export const CustomFooterConfigSchema = z.object({
  enabled: z.boolean().default(false),
  colors: CustomFooterColorsSchema.default(DEFAULT_CUSTOM_FOOTER_COLORS),
  icons: CustomFooterIconsSchema.default(DEFAULT_CUSTOM_FOOTER_ICONS),
  display: CustomFooterDisplaySchema.default(DEFAULT_CUSTOM_FOOTER_DISPLAY),
  defaultAgentName: AgentNameSchema,
});
export type CustomFooterConfig = z.infer<typeof CustomFooterConfigSchema>;

export const DEFAULT_CUSTOM_FOOTER_CONFIG = CustomFooterConfigSchema.parse({ enabled: false });

export const PartialCustomFooterConfigSchema = z.object({
  enabled: z.boolean().optional(),
  colors: z
    .object({
      directory: ColorHexSchema.optional(),
      modelName: ColorHexSchema.optional(),
      agentName: ColorHexSchema.optional(),
      gitBranchBg: ColorHexSchema.optional(),
      ...subscriptionUsageColors,
    })
    .optional(),
  icons: z
    .object({
      directory: z.string().optional(),
      refresh: z.string().optional(),
      cache: z.string().optional(),
      cacheRead: z.string().optional(),
      cacheWrite: z.string().optional(),
    })
    .optional(),
  display: z
    .object({
      tokens: z.boolean().optional(),
      cache: z.boolean().optional(),
      agentName: z.boolean().optional(),
      animatedIcon: AnimatedIconSchema.optional(),
      subscriptionProviderIcon: SubscriptionProviderIconSchema.optional(),
      legacyUsageBar: LegacyUsageBarSchema.optional(),
    })
    .optional(),
  defaultAgentName: AgentNameSchema.optional(),
});
export type PartialCustomFooterConfig = z.infer<typeof PartialCustomFooterConfigSchema>;
