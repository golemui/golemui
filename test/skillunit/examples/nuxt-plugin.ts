// Nuxt declares `defineNuxtPlugin` for the files of `app/plugins`.
declare function defineNuxtPlugin(plugin: () => Promise<void>): unknown;

// #region example
import { preloadFormWidgets } from '@golemui/core';
import { widgetLoaders } from '@golemui/gui-vue';

export default defineNuxtPlugin(async () => {
  await preloadFormWidgets({ widgetLoaders });
});
// #endregion
