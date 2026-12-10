import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent';
import { ConfigLoader } from './config-loader';
import { registerAutoSessionName } from './extensions/auto-session-name';
import { registerBetterSessionTree } from './extensions/better-session-tree';
import { registerContextView } from './extensions/context-view';
import { registerCustomFooter } from './extensions/custom-footer';
import { registerModelSelect } from './extensions/model-select';
import { registerWorkmux } from './extensions/workmux';
import { createHostCredentialResolver, FileSubscriptionUsageStore, SubscriptionUsageApi, SubscriptionUsageCache } from './libs/subscription-usage';
import { PathUtil } from './utils/path.util';

export default function (pi: ExtensionAPI) {
  const config = new ConfigLoader();
  let latestCtx: ExtensionContext | undefined;
  const usageCache = new SubscriptionUsageCache({
    api: new SubscriptionUsageApi(createHostCredentialResolver(() => latestCtx)),
    store: new FileSubscriptionUsageStore(PathUtil.subscriptionUsageCacheDir()),
  });

  pi.on('session_start', (_event, ctx) => {
    latestCtx = ctx;
    const { error } = config.initializeConfig(ctx);
    if (error) ctx.ui.notify(error, 'error');
  });

  registerAutoSessionName(pi, { config });
  registerModelSelect(pi, { config, usageCache });
  registerCustomFooter(pi, { config, usageCache });
  registerContextView(pi, { config });
  registerBetterSessionTree(pi, config);
  registerWorkmux(pi, { config });
}
