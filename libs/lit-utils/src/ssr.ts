// Server-only entry point. It needs @lit-labs/ssr, an optional peer dependency. Importing it also
// registers renderElement as the server renderer that framework components look up.

export { cleanServerMarkup, type CleanOptions } from './lib/ssr/markup.js';
export { renderElementsInDocument, renderElementsInHtml } from './lib/ssr/page.js';
export { renderElement, renderTemplate } from './lib/ssr/render.js';
export { installLitSsrSupport, RegisteredElementRenderer } from './lib/ssr/support.js';
export type { ElementRenderValues, RenderedElement } from './lib/server-renderer.js';
