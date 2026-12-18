// #region example
import { preloadFormWidgets } from '@golemui/core';
import { widgetLoaders } from '@golemui/gui-lit'; // also registers <gui-form>
import { renderTemplate } from '@golemui/lit/ssr';
import { html } from 'lit';
import { config } from './form'; // MUST set formName

await preloadFormWidgets({ widgetLoaders }); // the render is synchronous: no awaiting loaders
const formHtml = await renderTemplate(html`<gui-form .config=${config}></gui-form>`);
// Astro: <Fragment set:html={formHtml} />. Every element carries `defer-hydration` and stays inert.
// #endregion

export { formHtml };
