// #region example
import { preloadFormWidgets } from '@golemui/core';
import { widgetLoaders } from '@golemui/gui-angular';

await preloadFormWidgets({ widgetLoaders });
// Server: renderApplication(bootstrap, { document }) with provideServerRendering() and
// provideClientHydration() in the providers.
// Client: bootstrapApplication(AppComponent, { providers: [provideClientHydration()] }).
// #endregion
